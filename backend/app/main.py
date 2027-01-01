import os
import uuid
import hmac
import hashlib
from typing import List, Optional
from datetime import datetime, timedelta, timezone
from fastapi import FastAPI, Depends, HTTPException, Header, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from supabase import create_client, Client
import razorpay
from dotenv import load_dotenv
from .r2 import get_upload_url, get_download_url

load_dotenv()

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "https://singh-editorial-studios.vercel.app",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

supabase: Client = create_client(
    os.getenv("SUPABASE_URL"),
    os.getenv("SUPABASE_SERVICE_KEY"),
)

rzp = razorpay.Client(
    auth=(os.getenv("RAZORPAY_KEY_ID"), os.getenv("RAZORPAY_KEY_SECRET"))
)


def get_user_access(user_id: str) -> dict:
    prof_res = (
        supabase.table("profiles")
        .select("id, email, role")
        .eq("id", user_id)
        .limit(1)
        .execute()
    )
    profile = prof_res.data[0] if prof_res.data else {}
    role = str(profile.get("role") or "user").strip().lower()
    is_admin = role == "admin"

    sub_res = (
        supabase.table("subscriptions")
        .select("status, current_period_end")
        .eq("user_id", user_id)
        .eq("status", "active")
        .limit(1)
        .execute()
    )
    active_sub = sub_res.data[0] if sub_res.data else None
    sub_status = "active" if active_sub else "inactive"

    return {
        "id": user_id,
        "email": profile.get("email"),
        "role": role,
        "is_admin": is_admin,
        "subscription_status": sub_status,
        "is_subscribed": is_admin or (sub_status == "active"),
        "current_period_end": active_sub.get("current_period_end") if active_sub else None,
    }


def get_current_user(authorization: str = Header(...)):
    token = authorization.replace("Bearer ", "")
    res = supabase.auth.get_user(token)
    if not res or not res.user:
        raise HTTPException(status_code=401, detail="Please log in first")
    return res.user


def require_admin(user=Depends(get_current_user)):
    access = get_user_access(user.id)
    if not access["is_admin"]:
        raise HTTPException(status_code=403, detail="Admin access required")
    return user


def verify_instamojo_mac(data: dict, salt: str) -> bool:
    received_mac = data.get("mac", "")
    sorted_values = [
        str(v) for k, v in sorted(data.items(), key=lambda x: x[0].lower()) if k != "mac"
    ]
    message = "|".join(sorted_values).encode("utf-8")
    expected_mac = hmac.new(salt.encode("utf-8"), message, hashlib.sha1).hexdigest()
    return hmac.compare_digest(expected_mac, received_mac)


class FileUploadDescriptor(BaseModel):
    filename: str
    content_type: str


class PrepareSetUploadReq(BaseModel):
    cover: Optional[FileUploadDescriptor] = None
    files: List[FileUploadDescriptor]


class SetMediaItemInput(BaseModel):
    title: str
    media_type: str
    preview_url: str
    vault_object_key: str
    file_size_mb: float


class CreateSetReq(BaseModel):
    title: str
    cover_url: str
    items: List[SetMediaItemInput]


class AddSetItemsReq(BaseModel):
    items: List[SetMediaItemInput]


@app.get("/api/me")
def get_my_status(user=Depends(get_current_user)):
    return get_user_access(user.id)


@app.get("/api/sets")
def list_sets():
    sets_res = (
        supabase.table("media_sets")
        .select("id, title, cover_url, created_at")
        .order("created_at", desc=True)
        .execute()
    )
    items_res = (
        supabase.table("media_items")
        .select("id, set_id, title, media_type, preview_url, file_size_mb, created_at")
        .order("created_at", desc=False)
        .execute()
    )

    items_by_set = {}
    ungrouped_items = []
    for item in items_res.data or []:
        sid = item.get("set_id")
        if sid:
            items_by_set.setdefault(sid, []).append(item)
        else:
            ungrouped_items.append(item)

    result = []
    for s in sets_res.data or []:
        set_items = items_by_set.get(s["id"], [])
        photo_count = sum(1 for i in set_items if "video" not in (i.get("media_type") or "").lower())
        video_count = sum(1 for i in set_items if "video" in (i.get("media_type") or "").lower())
        result.append({
            "id": s["id"],
            "title": s["title"],
            "cover_url": s["cover_url"],
            "created_at": s["created_at"],
            "items": set_items,
            "photo_count": photo_count,
            "video_count": video_count,
            "total_count": len(set_items),
        })

    # Keep any legacy single-file uploads visible as standalone folders
    for legacy in ungrouped_items:
        is_vid = "video" in (legacy.get("media_type") or "").lower()
        result.append({
            "id": f"legacy_{legacy['id']}",
            "title": legacy["title"],
            "cover_url": legacy["preview_url"],
            "created_at": legacy.get("created_at"),
            "items": [legacy],
            "photo_count": 0 if is_vid else 1,
            "video_count": 1 if is_vid else 0,
            "total_count": 1,
            "is_legacy": True,
        })

    return result


@app.post("/api/admin/prepare-set-upload")
def prepare_set_upload(req: PrepareSetUploadReq, admin=Depends(require_admin)):
    cover_payload = None
    if req.cover:
        cover_uid = str(uuid.uuid4())[:8]
        cover_key = f"cover_{cover_uid}_{req.cover.filename}"
        cover_put_url = get_upload_url("media-previews", cover_key, req.cover.content_type)
        public_cover_url = f"{os.getenv('R2_PUBLIC_PREVIEW_URL')}/{cover_key}"
        cover_payload = {
            "cover_put_url": cover_put_url,
            "public_cover_url": public_cover_url,
        }

    prepared_files = []
    for f in req.files:
        uid = str(uuid.uuid4())[:8]
        preview_key = f"{uid}_{f.filename}"
        vault_key = f"{uid}_{f.filename}"
        preview_put_url = get_upload_url("media-previews", preview_key, f.content_type)
        vault_put_url = get_upload_url("media-vault", vault_key, f.content_type)
        public_preview_url = f"{os.getenv('R2_PUBLIC_PREVIEW_URL')}/{preview_key}"
        prepared_files.append({
            "filename": f.filename,
            "content_type": f.content_type,
            "preview_put_url": preview_put_url,
            "vault_put_url": vault_put_url,
            "public_preview_url": public_preview_url,
            "vault_object_key": vault_key,
        })

    return {
        "cover": cover_payload,
        "files": prepared_files,
    }


@app.post("/api/admin/create-set")
def create_set(req: CreateSetReq, admin=Depends(require_admin)):
    if not req.items:
        raise HTTPException(status_code=400, detail="Please attach at least one photo or video to the set.")

    set_res = (
        supabase.table("media_sets")
        .insert({
            "title": req.title.strip(),
            "cover_url": req.cover_url,
        })
        .execute()
    )
    if not set_res.data:
        raise HTTPException(status_code=500, detail="Failed to create set folder.")

    set_id = set_res.data[0]["id"]
    rows = [
        {
            "set_id": set_id,
            "title": item.title,
            "media_type": item.media_type,
            "preview_url": item.preview_url,
            "vault_object_key": item.vault_object_key,
            "file_size_mb": item.file_size_mb,
        }
        for item in req.items
    ]
    supabase.table("media_items").insert(rows).execute()
    return {"status": "created", "set_id": set_id, "count": len(rows)}


@app.post("/api/admin/sets/{set_id}/items")
def add_items_to_set(set_id: str, req: AddSetItemsReq, admin=Depends(require_admin)):
    if not req.items:
        raise HTTPException(status_code=400, detail="No items provided.")

    rows = [
        {
            "set_id": set_id,
            "title": item.title,
            "media_type": item.media_type,
            "preview_url": item.preview_url,
            "vault_object_key": item.vault_object_key,
            "file_size_mb": item.file_size_mb,
        }
        for item in req.items
    ]
    supabase.table("media_items").insert(rows).execute()
    return {"status": "added", "count": len(rows)}


@app.post("/api/webhooks/instamojo")
async def instamojo_webhook(request: Request):
    form = await request.form()
    payload = dict(form)

    salt = os.getenv("INSTAMOJO_SALT", "").strip()
    if salt and not verify_instamojo_mac(payload, salt):
        raise HTTPException(status_code=400, detail="Invalid Instamojo MAC signature")

    if payload.get("status") == "Credit":
        buyer_email = payload.get("buyer")
        payment_id = payload.get("payment_id")

        if buyer_email:
            prof_res = (
                supabase.table("profiles")
                .select("id")
                .eq("email", buyer_email)
                .limit(1)
                .execute()
            )
            if prof_res.data:
                user_id = prof_res.data[0]["id"]
                now = datetime.now(timezone.utc)
                period_end = (now + timedelta(days=7)).isoformat()

                existing = (
                    supabase.table("subscriptions")
                    .select("id")
                    .eq("user_id", user_id)
                    .limit(1)
                    .execute()
                )
                if existing.data:
                    supabase.table("subscriptions").update({
                        "status": "active",
                        "razorpay_subscription_id": payment_id,
                        "current_period_end": period_end,
                        "updated_at": now.isoformat(),
                    }).eq("user_id", user_id).execute()
                else:
                    supabase.table("subscriptions").insert({
                        "user_id": user_id,
                        "razorpay_subscription_id": payment_id,
                        "plan_id": "instamojo_7day",
                        "status": "active",
                        "current_period_end": period_end,
                    }).execute()

    return {"status": "ok"}


@app.post("/api/subscriptions/create")
def create_subscription(user=Depends(get_current_user)):
    sub = rzp.subscription.create({
        "plan_id": os.getenv("RAZORPAY_PLAN_ID"),
        "total_count": 12,
        "customer_notify": 1,
        "notes": {"user_id": user.id},
    })
    supabase.table("subscriptions").insert({
        "user_id": user.id,
        "razorpay_subscription_id": sub["id"],
        "plan_id": os.getenv("RAZORPAY_PLAN_ID"),
        "status": sub["status"],
    }).execute()
    return {
        "subscription_id": sub["id"],
        "key_id": os.getenv("RAZORPAY_KEY_ID"),
    }


@app.post("/api/webhooks/razorpay")
async def razorpay_webhook(request: Request, x_razorpay_signature: str = Header(...)):
    body = await request.body()
    expected = hmac.new(
        os.getenv("RAZORPAY_WEBHOOK_SECRET").encode(),
        body,
        hashlib.sha256,
    ).hexdigest()

    if not hmac.compare_digest(expected, x_razorpay_signature):
        raise HTTPException(status_code=400, detail="Invalid signature")

    payload = await request.json()
    event = payload.get("event")

    if event in ("subscription.activated", "subscription.charged", "subscription.halted", "subscription.cancelled"):
        sub_entity = payload["payload"]["subscription"]["entity"]
        period_end = None
        if sub_entity.get("current_end"):
            period_end = datetime.fromtimestamp(sub_entity["current_end"], tz=timezone.utc).isoformat()

        supabase.table("subscriptions").update({
            "status": sub_entity["status"],
            "current_period_end": period_end,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }).eq("razorpay_subscription_id", sub_entity["id"]).execute()

    return {"status": "ok"}


@app.post("/api/media/{media_id}/download")
def download_media(media_id: str, user=Depends(get_current_user)):
    access = get_user_access(user.id)
    if not access["is_subscribed"]:
        raise HTTPException(status_code=403, detail="Subscription required")

    media = supabase.table("media_items").select("*").eq("id", media_id).single().execute()
    if not media.data:
        raise HTTPException(status_code=404, detail="File not found")

    key = media.data["vault_object_key"]
    clean_filename = key.split("_", 1)[-1]
    signed_url = get_download_url(key, clean_filename)

    supabase.table("download_logs").insert({
        "user_id": user.id,
        "media_id": media_id,
    }).execute()

    return {"download_url": signed_url}