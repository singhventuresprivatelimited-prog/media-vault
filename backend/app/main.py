import hashlib
import hmac
import os
import uuid
from datetime import datetime, timezone
from typing import List, Optional

import boto3
from botocore.config import Config
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from supabase import Client, create_client

load_dotenv()

# ---------------------------------------------------------------------------
# Environment Configuration (Matches Existing Render Keys)
# ---------------------------------------------------------------------------
# Replace lines 18-93 of backend/app/main.py with this block:
SUPABASE_URL = os.getenv("SUPABASE_URL", "").strip()
SUPABASE_SERVICE_KEY = (
    os.getenv("SUPABASE_SERVICE_KEY") or os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
).strip()

RAW_R2_ACCOUNT = (
    os.getenv("R2_ACCOUNT_ID", "")
    .replace("https://", "")
    .replace("http://", "")
    .split(".")[0]
    .strip()
)
R2_ENDPOINT_URL = os.getenv("R2_ENDPOINT_URL", "").strip() or (
    f"https://{RAW_R2_ACCOUNT}.r2.cloudflarestorage.com" if RAW_R2_ACCOUNT else ""
)
R2_ACCESS_KEY_ID = os.getenv("R2_ACCESS_KEY_ID", "").strip()
R2_SECRET_ACCESS_KEY = os.getenv("R2_SECRET_ACCESS_KEY", "").strip()
PREVIEW_BUCKET = (
    os.getenv("R2_PREVIEW_BUCKET")
    or os.getenv("R2_BUCKET_PREVIEWS")
    or "media-previews"
).strip()
VAULT_BUCKET = (
    os.getenv("R2_VAULT_BUCKET")
    or os.getenv("R2_BUCKET_VAULT")
    or "media-vault"
).strip()
R2_PUBLIC_PREVIEW_URL = os.getenv("R2_PUBLIC_PREVIEW_URL", "").strip().rstrip("/")

INSTAMOJO_SALT = os.getenv("INSTAMOJO_SALT", "").strip()
ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:5173,https://singh-editorial-studios.vercel.app",
    ).split(",")
    if origin.strip()
]

supabase: Client = create_client(SUPABASE_URL, SUPABASE_SERVICE_KEY)

r2_client = boto3.client(
    "s3",
    endpoint_url=R2_ENDPOINT_URL,
    aws_access_key_id=R2_ACCESS_KEY_ID,
    aws_secret_access_key=R2_SECRET_ACCESS_KEY,
    config=Config(signature_version="s3v4"),
    region_name="auto",
)

app = FastAPI(title="Singh Editorial Studio API", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _delete_r2_keys(bucket: str, keys: List[Optional[str]]) -> None:
    valid_keys = [k for k in set(keys) if k]
    if not valid_keys:
        return
    for i in range(0, len(valid_keys), 1000):
        chunk = valid_keys[i : i + 1000]
        r2_client.delete_objects(
            Bucket=bucket,
            Delete={"Objects": [{"Key": key} for key in chunk], "Quiet": True},
        )


def _extract_bearer_token(authorization: Optional[str]) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing or invalid Bearer token")
    return authorization.split(" ", 1)[1].strip()


def get_current_user(authorization: Optional[str] = Header(None)):
    token = _extract_bearer_token(authorization)
    try:
        user_res = supabase.auth.get_user(token)
        if not user_res or not user_res.user:
            raise HTTPException(status_code=401, detail="Invalid or expired session")
        return user_res.user
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=401, detail=f"Auth error: {exc}") from exc


def verify_admin(user=Depends(get_current_user)):
    profile_res = (
        supabase.table("profiles")
        .select("id, role")
        .eq("id", user.id)
        .limit(1)
        .execute()
    )
    if not profile_res.data or profile_res.data[0].get("role") != "admin":
        raise HTTPException(status_code=403, detail="Admin privileges required")
    return user
# ---------------------------------------------------------------------------
# Helpers & Auth Dependencies
# ---------------------------------------------------------------------------
def _delete_r2_keys(bucket: str, keys: List[Optional[str]]) -> None:
    """Batch-delete non-empty object keys from a Cloudflare R2 bucket."""
    valid_keys = [k for k in set(keys) if k]
    if not valid_keys:
        return
    for i in range(0, len(valid_keys), 1000):
        chunk = valid_keys[i : i + 1000]
        r2_client.delete_objects(
            Bucket=bucket,
            Delete={"Objects": [{"Key": key} for key in chunk], "Quiet": True},
        )


def _extract_bearer_token(authorization: Optional[str]) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing or invalid Bearer token")
    return authorization.split(" ", 1)[1].strip()


def get_current_user(authorization: Optional[str] = Header(None)):
    token = _extract_bearer_token(authorization)
    try:
        user_res = supabase.auth.get_user(token)
        if not user_res or not user_res.user:
            raise HTTPException(status_code=401, detail="Invalid or expired session")
        return user_res.user
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Authentication failed") from exc


def verify_admin(user=Depends(get_current_user)):
    profile_res = (
        supabase.table("profiles")
        .select("id, role")
        .eq("id", user.id)
        .single()
        .execute()
    )
    if not profile_res.data or profile_res.data.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Admin privileges required")
    return user


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------
class FileSpec(BaseModel):
    filename: str
    content_type: str


class PrepareSetUploadRequest(BaseModel):
    cover: Optional[FileSpec] = None
    items: List[FileSpec] = []


class MediaItemInput(BaseModel):
    title: Optional[str] = None
    media_type: str = "image"
    preview_key: str
    vault_key: str


class CreateSetRequest(BaseModel):
    title: str
    description: Optional[str] = ""
    cover_key: Optional[str] = None
    items: List[MediaItemInput]


class AppendSetItemsRequest(BaseModel):
    items: List[MediaItemInput]


class UpdateSetRequest(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    cover_key: Optional[str] = None


# ---------------------------------------------------------------------------
# Health Check
# ---------------------------------------------------------------------------
@app.get("/health")
def health_check():
    return {"status": "ok", "studio": "Singh Editorial Studio"}

@app.get("/api/me")
def get_my_access(user=Depends(get_current_user)):
    profile_res = (
        supabase.table("profiles")
        .select("role")
        .eq("id", user.id)
        .limit(1)
        .execute()
    )
    role = profile_res.data[0].get("role") if profile_res.data else "user"

    sub_res = (
        supabase.table("subscriptions")
        .select("status")
        .eq("user_id", user.id)
        .eq("status", "active")
        .limit(1)
        .execute()
    )

    return {
        "user_id": user.id,
        "role": role,
        "is_admin": role == "admin",
        "is_subscribed": bool(sub_res.data),
    }
# ---------------------------------------------------------------------------
# Admin Endpoints: Create, Append, Edit & Delete Sets / Items
# ---------------------------------------------------------------------------
@app.post("/admin/prepare-set-upload")
def prepare_set_upload(
    payload: PrepareSetUploadRequest, admin=Depends(verify_admin)
):
    batch_id = uuid.uuid4().hex
    cover_upload = None

    if payload.cover:
        ext = os.path.splitext(payload.cover.filename)[1] or ".jpg"
        cover_key = f"covers/{batch_id}_{uuid.uuid4().hex}{ext}"
        cover_put_url = r2_client.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": PREVIEW_BUCKET,
                "Key": cover_key,
                "ContentType": payload.cover.content_type,
            },
            ExpiresIn=3600,
        )
        cover_upload = {
            "cover_key": cover_key,
            "put_url": cover_put_url,
            "public_url": f"{R2_PUBLIC_PREVIEW_URL}/{cover_key}",
        }

    item_uploads = []
    for item in payload.items:
        ext = os.path.splitext(item.filename)[1] or ".jpg"
        item_uuid = uuid.uuid4().hex
        preview_key = f"previews/{batch_id}/{item_uuid}{ext}"
        vault_key = f"vault/{batch_id}/{item_uuid}{ext}"

        preview_put_url = r2_client.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": PREVIEW_BUCKET,
                "Key": preview_key,
                "ContentType": item.content_type,
            },
            ExpiresIn=3600,
        )
        vault_put_url = r2_client.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": VAULT_BUCKET,
                "Key": vault_key,
                "ContentType": item.content_type,
            },
            ExpiresIn=3600,
        )
        item_uploads.append(
            {
                "filename": item.filename,
                "preview_key": preview_key,
                "preview_put_url": preview_put_url,
                "preview_public_url": f"{R2_PUBLIC_PREVIEW_URL}/{preview_key}",
                "vault_key": vault_key,
                "vault_put_url": vault_put_url,
            }
        )

    return {"cover": cover_upload, "items": item_uploads}


@app.post("/admin/create-set")
def create_set(payload: CreateSetRequest, admin=Depends(verify_admin)):
    if not payload.items:
        raise HTTPException(status_code=400, detail="At least one media item is required")

    cover_key = payload.cover_key or payload.items[0].preview_key
    cover_url = f"{R2_PUBLIC_PREVIEW_URL}/{cover_key}"

    try:
        set_res = (
            supabase.table("media_sets")
            .insert(
                {
                    "title": payload.title.strip(),
                    "description": (payload.description or "").strip(),
                    "cover_key": cover_key,
                    "cover_url": cover_url,
                }
            )
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=500, detail=f"media_sets insert error: {exc}"
        ) from exc

    if not set_res.data:
        raise HTTPException(status_code=500, detail="Failed to create set record")

    created_set = set_res.data[0]
    set_id = created_set["id"]

    rows = [
        {
            "set_id": set_id,
            "title": item.title or payload.title.strip(),
            "media_type": item.media_type,
            "preview_key": item.preview_key,
            "preview_url": f"{R2_PUBLIC_PREVIEW_URL}/{item.preview_key}",
            "vault_key": item.vault_key,
        }
        for item in payload.items
    ]

    try:
        items_res = supabase.table("media_items").insert(rows).execute()
    except Exception as exc:
        raise HTTPException(
            status_code=500, detail=f"media_items insert error: {exc}"
        ) from exc

    return {"set": created_set, "items": items_res.data or []}


@app.post("/admin/sets/{set_id}/items")
def append_items_to_set(
    set_id: str, payload: AppendSetItemsRequest, admin=Depends(verify_admin)
):
    existing_set = (
        supabase.table("media_sets")
        .select("id, title, cover_key")
        .eq("id", set_id)
        .single()
        .execute()
    )
    if not existing_set.data:
        raise HTTPException(status_code=404, detail="Published set not found")

    if not payload.items:
        raise HTTPException(status_code=400, detail="No items provided to append")

    rows = [
        {
            "set_id": set_id,
            "title": item.title or existing_set.data["title"],
            "media_type": item.media_type,
            "preview_key": item.preview_key,
            "preview_url": f"{R2_PUBLIC_PREVIEW_URL}/{item.preview_key}",
            "vault_key": item.vault_key,
        }
        for item in payload.items
    ]
    inserted = supabase.table("media_items").insert(rows).execute()

    if not existing_set.data.get("cover_key") and rows:
        first_key = rows[0]["preview_key"]
        supabase.table("media_sets").update(
            {
                "cover_key": first_key,
                "cover_url": f"{R2_PUBLIC_PREVIEW_URL}/{first_key}",
            }
        ).eq("id", set_id).execute()

    return {"status": "appended", "set_id": set_id, "items": inserted.data or []}


@app.patch("/admin/sets/{set_id}")
def update_publish_set(
    set_id: str, payload: UpdateSetRequest, admin=Depends(verify_admin)
):
    existing = (
        supabase.table("media_sets")
        .select("id, cover_key")
        .eq("id", set_id)
        .single()
        .execute()
    )
    if not existing.data:
        raise HTTPException(status_code=404, detail="Published set not found")

    updates = {}
    if payload.title is not None:
        updates["title"] = payload.title.strip()
    if payload.description is not None:
        updates["description"] = payload.description.strip()
    if payload.cover_key is not None:
        updates["cover_key"] = payload.cover_key
        updates["cover_url"] = f"{R2_PUBLIC_PREVIEW_URL}/{payload.cover_key}"
        old_cover = existing.data.get("cover_key")
        if old_cover and old_cover != payload.cover_key:
            _delete_r2_keys(PREVIEW_BUCKET, [old_cover])

    if not updates:
        return {"status": "no_changes", "set": existing.data}

    res = (
        supabase.table("media_sets")
        .update(updates)
        .eq("id", set_id)
        .execute()
    )
    return {"status": "updated", "set": res.data[0] if res.data else updates}


@app.delete("/admin/sets/{set_id}")
def delete_publish_set(set_id: str, admin=Depends(verify_admin)):
    set_res = (
        supabase.table("media_sets")
        .select("id, cover_key")
        .eq("id", set_id)
        .single()
        .execute()
    )
    if not set_res.data:
        raise HTTPException(status_code=404, detail="Published set not found")

    items_res = (
        supabase.table("media_items")
        .select("id, preview_key, vault_key")
        .eq("set_id", set_id)
        .execute()
    )
    items = items_res.data or []

    preview_keys = [set_res.data.get("cover_key")] + [
        item.get("preview_key") for item in items
    ]
    vault_keys = [item.get("vault_key") for item in items]

    _delete_r2_keys(PREVIEW_BUCKET, preview_keys)
    _delete_r2_keys(VAULT_BUCKET, vault_keys)

    supabase.table("media_items").delete().eq("set_id", set_id).execute()
    supabase.table("media_sets").delete().eq("id", set_id).execute()

    return {"status": "deleted", "set_id": set_id, "removed_items": len(items)}


@app.delete("/admin/items/{item_id}")
def delete_media_item(item_id: str, admin=Depends(verify_admin)):
    item_res = (
        supabase.table("media_items")
        .select("id, set_id, preview_key, vault_key")
        .eq("id", item_id)
        .single()
        .execute()
    )
    if not item_res.data:
        raise HTTPException(status_code=404, detail="Media item not found")

    item = item_res.data
    set_id = item.get("set_id")
    preview_key = item.get("preview_key")

    _delete_r2_keys(PREVIEW_BUCKET, [preview_key])
    _delete_r2_keys(VAULT_BUCKET, [item.get("vault_key")])

    supabase.table("media_items").delete().eq("id", item_id).execute()

    parent_set = (
        supabase.table("media_sets")
        .select("id, cover_key")
        .eq("id", set_id)
        .single()
        .execute()
    )
    if parent_set.data and parent_set.data.get("cover_key") == preview_key:
        remaining = (
            supabase.table("media_items")
            .select("preview_key, preview_url")
            .eq("set_id", set_id)
            .limit(1)
            .execute()
        )
        if remaining.data:
            supabase.table("media_sets").update(
                {
                    "cover_key": remaining.data[0]["preview_key"],
                    "cover_url": remaining.data[0]["preview_url"],
                }
            ).eq("id", set_id).execute()
        else:
            supabase.table("media_sets").update(
                {"cover_key": None, "cover_url": None}
            ).eq("id", set_id).execute()

    return {"status": "deleted", "item_id": item_id, "set_id": set_id}


# ---------------------------------------------------------------------------
# Subscriber Download Endpoint
# ---------------------------------------------------------------------------
@app.post("/api/media/{media_id}/download")
def download_vault_media(media_id: str, user=Depends(get_current_user)):
    profile_res = (
        supabase.table("profiles")
        .select("role")
        .eq("id", user.id)
        .single()
        .execute()
    )
    is_admin = bool(profile_res.data and profile_res.data.get("role") == "admin")

    if not is_admin:
        sub_res = (
            supabase.table("subscriptions")
            .select("status")
            .eq("user_id", user.id)
            .eq("status", "active")
            .limit(1)
            .execute()
        )
        if not sub_res.data:
            raise HTTPException(
                status_code=403, detail="Active membership required for full-res access"
            )

    item_res = (
        supabase.table("media_items")
        .select("id, vault_key, title")
        .eq("id", media_id)
        .single()
        .execute()
    )
    if not item_res.data:
        raise HTTPException(status_code=404, detail="Media item not found")

    vault_key = item_res.data["vault_key"]
    signed_url = r2_client.generate_presigned_url(
        "get_object",
        Params={"Bucket": VAULT_BUCKET, "Key": vault_key},
        ExpiresIn=300,
    )
    return {"download_url": signed_url, "title": item_res.data.get("title")}


# ---------------------------------------------------------------------------
# Instamojo Payment Webhook
# ---------------------------------------------------------------------------
@app.post("/api/webhooks/instamojo")
async def instamojo_webhook(request: Request):
    form_data = await request.form()
    data = dict(form_data)
    mac_provided = data.pop("mac", "")

    if INSTAMOJO_SALT:
        sorted_vals = "|".join(str(data[k]) for k in sorted(data.keys()))
        mac_calculated = hmac.new(
            INSTAMOJO_SALT.encode("utf-8"),
            sorted_vals.encode("utf-8"),
            hashlib.sha1,
        ).hexdigest()
        if not hmac.compare_digest(mac_provided, mac_calculated):
            raise HTTPException(status_code=400, detail="Invalid Instamojo MAC signature")

    status = data.get("status", "")
    buyer_email = (data.get("buyer") or data.get("buyer_email") or "").strip().lower()
    payment_id = data.get("payment_id", "")

    if status == "Credit" and buyer_email:
        profile_res = (
            supabase.table("profiles")
            .select("id")
            .eq("email", buyer_email)
            .limit(1)
            .execute()
        )
        if profile_res.data:
            user_id = profile_res.data[0]["id"]
            supabase.table("subscriptions").upsert(
                {
                    "user_id": user_id,
                    "status": "active",
                    "payment_id": payment_id,
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                },
                on_conflict="user_id",
            ).execute()

    return {"received": True}