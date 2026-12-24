"""Idempotent uploader for the Kaayko store.

Writes WebP files to Firebase Storage under ``kaaykoStoreTShirtImages/{productID}/``
and writes the matching ``kaaykoproducts`` Firestore document.

A product that already exists is the owner's, edited in Kortex. Re-running a
folder over it changes nothing that already has a value unless that field is
named with --overwrite, and never puts a hidden or sold-out product back on
sale. Old images are kept: History in Kortex can only restore a photo that
still exists. Every change here is written to ``product_audit`` like any other.
"""

from __future__ import annotations

import hashlib
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

import firebase_admin
from firebase_admin import credentials, firestore, storage

COLLECTION = "kaaykoproducts"
STORAGE_PREFIX = "kaaykoStoreTShirtImages"
DEFAULT_BUCKET = "kaaykostore.firebasestorage.app"


@dataclass
class ProductRecord:
    product_id: str
    title: str
    description: str
    actual_price: float
    product_type: str
    category: str
    tags: list[str]
    available_sizes: list[str]
    available_colors: list[str]
    max_quantity: int
    is_available: bool
    webp_files: list[Path]            # full-res WebPs (3600px)
    preview_files: list[Path] = None  # 1600px previews, parallel to webp_files


_initialized = False


def init_app(service_account_path: str, bucket_name: Optional[str] = None) -> None:
    global _initialized
    if _initialized:
        return
    cred = credentials.Certificate(service_account_path)
    firebase_admin.initialize_app(cred, {"storageBucket": bucket_name or DEFAULT_BUCKET})
    _initialized = True


# What --overwrite may name. isAvailable and soldOut are deliberately absent.
OVERWRITABLE = {
    "title": ("title",), "description": ("description",), "price": ("actualPrice",),
    "type": ("productType", "category"), "tags": ("tags",), "sizes": ("availableSizes",),
    "colors": ("availableColors",), "quantity": ("maxQuantity", "stockQuantity"),
    "images": ("imgSrc", "previewSrc"),
}
NEVER_CHANGED = ("isAvailable", "soldOut")


class UploadRefused(Exception):
    """The existing product must not be written from a folder."""


def record_fields(record: ProductRecord) -> dict:
    return {
        "title": record.title,
        "description": record.description,
        # actualPrice is the price. pricing.js reads it, then the type's registry price, then refuses.
        "actualPrice": record.actual_price,
        "productType": record.product_type,
        "category": record.category,
        "tags": record.tags,
        "availableSizes": record.available_sizes,
        "availableColors": record.available_colors,
        "maxQuantity": record.max_quantity,
        "stockQuantity": record.max_quantity,
    }


def plan_update(existing: dict, fields: dict, overwrite=()) -> tuple[dict, list[str], bool]:
    """(fields to write, fields kept although the folder differs, replace the photos?). Writes nothing."""
    if existing.get("kreatorId"):
        raise UploadRefused("this is a seller's listing; it cannot be written from a folder")
    allowed = {f for name in overwrite for f in OVERWRITABLE[name]}
    write, kept = {}, []
    for key, value in fields.items():
        if existing.get(key) == value:
            continue
        if key not in existing or existing[key] is None or key in allowed:
            write[key] = value
        else:
            kept.append(key)
    replace_images = not existing.get("imgSrc") or "imgSrc" in allowed
    if replace_images and existing.get("imgSrc"):
        if existing.get("colorOptions"):
            raise UploadRefused("its photos are tied to shirt colours; change them in Kortex")
        if any("_admin" in str(u) for u in existing["imgSrc"]):
            raise UploadRefused("its photos were set in Kortex; change them there")
    if not replace_images:
        kept.append("photos")
    return write, kept, replace_images


def upload_product(record: ProductRecord, overwrite=()) -> dict:
    """Create the product, or fill in what an existing one is missing. Returns what happened."""
    bucket = storage.bucket()
    db = firestore.client()
    doc_ref = db.collection(COLLECTION).document(record.product_id)
    fields = record_fields(record)
    if not fields["availableSizes"]:
        raise UploadRefused("no sizes: checkout would accept any size at all")

    first = doc_ref.get()
    replace_images = plan_update(first.to_dict(), fields, overwrite)[2] if first.exists else True

    prefix = f"{STORAGE_PREFIX}/{record.product_id}/"

    from urllib.parse import quote

    def _upload(local: Path, dest: str) -> str:
        blob = bucket.blob(dest)
        blob.cache_control = "public, max-age=31536000, immutable"
        blob.upload_from_filename(str(local), content_type="image/webp")
        return f"https://firebasestorage.googleapis.com/v0/b/{bucket.name}/o/{quote(dest, safe='')}?alt=media"

    # A short content hash in the filename changes the URL when the picture
    # changes (uploads are cached as immutable for a year), and keeps every
    # earlier photo in place. Each image yields TWO files:
    #   <index>_<hash>.webp          → full-res (3600px) — used in zoom modal
    #   <index>_<hash>.preview.webp  → preview (1600px)  — used in carousels
    img_src: list[str] = []
    preview_src: list[str] = []
    if replace_images:
        previews = record.preview_files or []
        for index, full in enumerate(record.webp_files):
            h = hashlib.sha1(full.read_bytes()).hexdigest()[:10]
            img_src.append(_upload(full, f"{prefix}{index}_{h}.webp"))
            if index < len(previews):
                preview_src.append(_upload(previews[index], f"{prefix}{index}_{h}.preview.webp"))

    audit_ref = db.collection("product_audit").document()

    @firestore.transactional
    def commit(tx):
        snap = doc_ref.get(transaction=tx)
        before = snap.to_dict() if snap.exists else {}
        if snap.exists:
            # Read again inside the transaction: Kortex may have changed it during the upload.
            write, kept, images = plan_update(before, fields, overwrite)
            if images and not replace_images:
                raise UploadRefused("its photos changed during the upload; run it again")
        else:
            write, kept, images = {**fields, "isAvailable": record.is_available, "productID": record.product_id}, [], True
        if images:
            write.update({"imgSrc": img_src, "previewSrc": preview_src})
        changes = {k: {"from": before.get(k), "to": v} for k, v in write.items() if before.get(k) != v}
        if not changes:
            return [], kept
        stamp = {"updatedAt": firestore.SERVER_TIMESTAMP, "updatedBy": "store_upload.py"}
        if snap.exists:
            tx.update(doc_ref, {**write, **stamp})
        else:
            tx.create(doc_ref, {**write, **stamp, "votes": 0, "createdAt": firestore.SERVER_TIMESTAMP})
        tx.create(audit_ref, {
            "productId": record.product_id, "productTitle": write.get("title") or before.get("title") or "",
            "uid": None, "email": "store_upload.py", "at": firestore.SERVER_TIMESTAMP,
            "source": "uploader", "changes": changes,
        })
        return sorted(changes), kept

    changed, kept = commit(db.transaction())
    return {
        "product_id": record.product_id, "doc_id": doc_ref.id, "created": not first.exists,
        "changed": changed, "kept": kept,
        "hidden": bool(first.exists and (first.to_dict() or {}).get("isAvailable") is False),
        "imgSrc": img_src, "previewSrc": preview_src,
    }
