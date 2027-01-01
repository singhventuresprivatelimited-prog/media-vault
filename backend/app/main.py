import os
import uuid
import hmac
import hashlib
from datetime import datetime, timezone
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

def get_current_user(authorization: str = Header(...)):
    token = authorization.replace("Bearer ", "")
    res = supabase.auth.get_user(token)
    if not res or not res.user:
        raise HTTPException(status_code=401, detail="Please log in first")
    return res.user

def require_admin(user=Depends(get_current_user)):
    profile = supabase.table("profiles").select("role").eq("id", user.id).single().execute()
    if not profile.data or profile.data["role"] != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return user

class PrepareUploadReq(BaseModel):
    preview_filename: str
    preview_type: str
    vault_filename: str
    vault_type: str

class SaveMediaReq(BaseModel):
    title: str
    media_type: str
    preview_url: str
    vault_object_key: str
    file_size_mb: float

@app.get("/api/me")
def get_my_status(user=Depends(get_current_user)):
    profile = supabase.table("profiles").select("email, role").eq("id", user.id).single().execute()
    sub = (
        supabase.table("subscriptions")
        .select("status, current_period_end")
        .eq("user_id", user.id)
        .eq("status", "active")
        .execute()
    )
    is_subscribed = len(sub.data) > 0
    return {
        "email": profile.data["email"],
        "role": profile.data["role"],
        "is_subscribed": is_subscribed,
        "current_period_end": sub.data[0]["current_period_end"] if is_subscribed else None,
    }

@app.get("/api/media")
def list_media():
    res = (
        supabase.table("media_items")
        .select("id, title, media_type, preview_url, file_size_mb")
        .order("created_at", desc=True)
        .execute()
    )
    return res.data

@app.post("/api/admin/prepare-upload")
def prepare_upload(req: PrepareUploadReq, admin=Depends(require_admin)):
    uid = str(uuid.uuid4())[:8]
    preview_key = f"{uid}_{req.preview_filename}"
    vault_key = f"{uid}_{req.vault_filename}"

    preview_put_url = get_upload_url("media-previews", preview_key, req.preview_type)
    vault_put_url = get_upload_url("media-vault", vault_key, req.vault_type)
    public_preview_url = f"{os.getenv('R2_PUBLIC_PREVIEW_URL')}/{preview_key}"

    return {
        "preview_put_url": preview_put_url,
        "vault_put_url": vault_put_url,
        "public_preview_url": public_preview_url,
        "vault_object_key": vault_key,
    }

@app.post("/api/admin/save-media")
def save_media(req: SaveMediaReq, admin=Depends(require_admin)):
    supabase.table("media_items").insert({
        "title": req.title,
        "media_type": req.media_type,
        "preview_url": req.preview_url,
        "vault_object_key": req.vault_object_key,
        "file_size_mb": req.file_size_mb,
    }).execute()
    return {"status": "saved"}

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
    sub = (
        supabase.table("subscriptions")
        .select("id")
        .eq("user_id", user.id)
        .eq("status", "active")
        .execute()
    )
    if not sub.data:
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