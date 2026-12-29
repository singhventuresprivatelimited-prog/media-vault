import os
import boto3
from botocore.config import Config
from dotenv import load_dotenv

load_dotenv()

s3 = boto3.client(
    service_name="s3",
    endpoint_url=f"https://{os.getenv('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com",
    aws_access_key_id=os.getenv("R2_ACCESS_KEY_ID"),
    aws_secret_access_key=os.getenv("R2_SECRET_ACCESS_KEY"),
    config=Config(signature_version="s3v4"),
    region_name="auto",
)

def get_upload_url(bucket: str, object_key: str, content_type: str) -> str:
    """Creates a 5-minute link allowing the Admin browser to upload directly to R2."""
    return s3.generate_presigned_url(
        ClientMethod="put_object",
        Params={
            "Bucket": bucket,
            "Key": object_key,
            "ContentType": content_type,
        },
        ExpiresIn=300,
    )

def get_download_url(object_key: str, filename: str) -> str:
    """Creates a 60-second link forcing the browser to download the paid file."""
    return s3.generate_presigned_url(
        ClientMethod="get_object",
        Params={
            "Bucket": "media-vault",
            "Key": object_key,
            "ResponseContentDisposition": f'attachment; filename="{filename}"',
        },
        ExpiresIn=60,
    )