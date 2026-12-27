"""Dependency FastAPI untuk otorisasi 2 level peran: `anggota` & `admin`.

Alur otorisasi:
    header `X-User-Id` -> kueri berparameter ke tabel `users` ->
    validasi keberadaan (401) & peran (403) -> dict pengguna aktif.
"""
from __future__ import annotations

from typing import Annotated

from fastapi import Depends, Header, HTTPException, status

from db import fetch_one, get_db

# ===========================================================================
# BAGIAN 1: Konstanta Peran & Kueri Pemeriksaan Pengguna
# Sistem hanya mengakui 2 level akun aktif (tamu tidak memiliki hak tulis).
# ===========================================================================
ALLOWED_ROLES = frozenset({"anggota", "admin"})
SQL_GET_USER_ROLE = "SELECT id, display_name, role_label FROM users WHERE id = %s"


def _resolve_active_user(x_user_id: int | None, db) -> dict:
    """Ambil profil pengguna aktif dari header X-User-Id dan validasi perannya.

    Input  : header X-User-Id (integer > 0) dan koneksi DB.
    Output : dict {id, display_name, role_label}.
    Error  : 401 jika header kosong/tidak dikenal, 403 jika peran di luar skema.
    """
    if x_user_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Silakan masuk dengan profil pengguna terlebih dahulu.",
        )

    user = fetch_one(db, SQL_GET_USER_ROLE, (x_user_id,))
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Pengguna aktif tidak ditemukan. Pilih ulang profil pengguna.",
        )
    if user["role_label"] not in ALLOWED_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Peran pengguna tidak memiliki akses ke fitur ini.",
        )
    return user


# ===========================================================================
# BAGIAN 2: Dependency Otorisasi Endpoint
# - require_member: untuk aksi tulis (anggota & admin).
# - require_admin : untuk aksi moderasi/penghapusan (khusus admin).
# ===========================================================================
def require_member(
    x_user_id: Annotated[int | None, Header(alias="X-User-Id")] = None,
    db=Depends(get_db),
) -> dict:
    """Izinkan aksi membuat review/balasan bagi peran anggota dan admin."""
    return _resolve_active_user(x_user_id, db)


def require_admin(
    x_user_id: Annotated[int | None, Header(alias="X-User-Id")] = None,
    db=Depends(get_db),
) -> dict:
    """Izinkan aksi moderasi (hapus review/balasan) hanya bagi admin.

    - Tanpa header / pengguna tidak ditemukan -> 401
    - Pengguna ada tetapi role_label bukan 'admin' -> 403
    """
    user = _resolve_active_user(x_user_id, db)
    if user["role_label"] != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Hanya admin yang dapat mengelola kategori, label Hidden Gem, atau menghapus review dan balasan.",
        )
    return user

