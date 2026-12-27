"""Validasi dan penyimpanan gambar upload di folder lokal `uploads/`."""
from __future__ import annotations

import logging
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException, UploadFile, status

logger = logging.getLogger("forum_review_topik.uploads")

# ===========================================================================
# BAGIAN 1: Konstanta Validasi Berkas Gambar
# ===========================================================================
ALLOWED_EXTENSIONS = frozenset({".jpg", ".jpeg", ".png", ".webp"})
DEFAULT_MAX_UPLOAD_BYTES = 2 * 1024 * 1024  # 2 MB


# ===========================================================================
# BAGIAN 2: Penyimpanan Aman (Validasi -> UUID4 -> Tulis Disk)
# Validasi ekstensi dan ukuran selalu selesai sebelum byte ditulis ke disk.
# ===========================================================================
def simpan_gambar_aman(
    upload_file: UploadFile,
    upload_dir: Path,
    max_bytes: int = DEFAULT_MAX_UPLOAD_BYTES,
) -> str:
    """Validasi ekstensi & ukuran, lalu simpan dengan nama UUID4 unik.

    Tidak menulis apa pun ke disk bila validasi gagal. Mengembalikan path
    relatif untuk disimpan di MySQL, contoh: `/uploads/8c9d...webp`.
    """
    ext = Path(upload_file.filename or "").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Format gambar harus jpg, jpeg, png, atau webp",
        )

    # Baca maksimal max_bytes + 1 agar file raksasa tidak perlu dimuat penuh.
    isi = upload_file.file.read(max_bytes + 1)
    if len(isi) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ukuran gambar maksimal 2 MB",
        )
    if len(isi) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Berkas gambar kosong",
        )

    upload_dir.mkdir(parents=True, exist_ok=True)
    nama_baru = f"{uuid4().hex}{ext}"
    tujuan = upload_dir / nama_baru
    tujuan.write_bytes(isi)
    return f"/uploads/{nama_baru}"


# ===========================================================================
# BAGIAN 3: Pembersihan Aman (Anti Path-Traversal & Melindungi Gambar Seed)
# ===========================================================================
def hapus_gambar_aman(image_path: str | None, upload_dir: Path) -> None:
    """Hapus file upload runtime dengan aman (tanpa path traversal).

    Gambar seed di `/uploads/seed/` tidak dihapus agar seed tetap utuh.
    Kegagalan menghapus file hanya dicatat di log, tidak menggagalkan respons.
    """
    if not image_path or not image_path.startswith("/uploads/"):
        return

    relative = image_path[len("/uploads/") :]
    if not relative or relative.startswith("seed/"):
        return

    root = upload_dir.resolve()
    target = (root / relative).resolve()
    # Hanya izinkan file yang berada langsung di dalam folder uploads.
    if target.parent != root:
        logger.warning("Menolak penghapusan path di luar folder uploads: %s", image_path)
        return

    try:
        target.unlink(missing_ok=True)
    except OSError:
        logger.warning("Gagal menghapus file upload: %s", image_path, exc_info=True)
