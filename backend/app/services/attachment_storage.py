from pathlib import Path
import uuid

from fastapi import HTTPException, UploadFile, status

from app.config import settings


ALLOWED_IMAGE_TYPES: dict[str, tuple[str, ...]] = {
    "image/png": (".png",),
    "image/jpeg": (".jpg", ".jpeg"),
    "image/webp": (".webp",),
}


def _matches_image_magic_bytes(content_type: str, data: bytes) -> bool:
    if content_type == "image/png":
        return data.startswith(b"\x89PNG\r\n\x1a\n")
    if content_type == "image/jpeg":
        return data.startswith(b"\xff\xd8\xff")
    if content_type == "image/webp":
        return len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    return False


def validate_and_save_image(
    *,
    ticket_id: int,
    upload: UploadFile,
    uploads_root: Path | None = None,
) -> tuple[str, str, str, int]:
    """Validasi tipe, magic bytes, & ukuran gambar lalu simpan ke storage lokal (D16).

    Mengembalikan tuple: (original_filename, stored_filename, content_type, file_size).
    """
    content_type = (upload.content_type or "").lower().strip()
    if content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Lampiran hanya mendukung gambar PNG, JPEG, atau WEBP",
        )

    raw_name = Path(upload.filename or "attachment").name
    suffix = Path(raw_name).suffix.lower()
    if suffix not in ALLOWED_IMAGE_TYPES[content_type]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Ekstensi file '{suffix}' tidak sesuai dengan tipe '{content_type}'",
        )

    data = upload.file.read(settings.max_attachment_size_bytes + 1)
    if not data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File lampiran kosong",
        )
    if len(data) > settings.max_attachment_size_bytes:
        max_mb = settings.max_attachment_size_bytes / (1024 * 1024)
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"Ukuran file melebihi batas maksimum {max_mb:.1f} MB",
        )

    if not _matches_image_magic_bytes(content_type, data):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Isi file bukan gambar yang valid",
        )

    root = uploads_root or Path(settings.uploads_dir)
    ticket_dir = root / "tickets" / str(ticket_id)
    ticket_dir.mkdir(parents=True, exist_ok=True)

    stored_filename = f"tickets/{ticket_id}/{uuid.uuid4().hex}{suffix}"
    target_path = (root / stored_filename).resolve()
    if not str(target_path).startswith(str(root.resolve())):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Path penyimpanan lampiran tidak valid",
        )

    target_path.write_bytes(data)
    return raw_name, stored_filename, content_type, len(data)


def resolve_attachment_path(
    stored_filename: str,
    *,
    uploads_root: Path | None = None,
) -> Path:
    root = (uploads_root or Path(settings.uploads_dir)).resolve()
    target = (root / stored_filename).resolve()
    if not str(target).startswith(str(root)) or not target.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File lampiran tidak ditemukan di server",
        )
    return target
