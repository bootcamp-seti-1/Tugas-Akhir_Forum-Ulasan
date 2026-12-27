"""Endpoint metadata: daftar profil pengguna (`anggota`/`admin`) dan CRUD kategori.

Alur data:
- GET    /v1/users, /v1/categories : publik (Tamu, Anggota, Admin)
- POST   /v1/categories            : khusus admin (`require_admin`) -> INSERT + commit
- PUT    /v1/categories/{id}       : khusus admin (`require_admin`) -> UPDATE + commit
- DELETE /v1/categories/{id}       : khusus admin (`require_admin`) -> cek review aktif -> DELETE
"""
from __future__ import annotations

import pymysql
from fastapi import APIRouter, Depends, HTTPException, Path, Response, status

from db import execute, fetch_all, fetch_one, get_db
from deps import require_admin
from currency import currency_options
from schemas import CategoryOut, CategoryPayload, CurrencyRateOut, UserOut

router = APIRouter(prefix="/v1", tags=["meta"])

# ===========================================================================
# BAGIAN 1: Kueri SQL Berparameter (Pengguna & Kategori)
# ===========================================================================
SQL_LIST_USERS = """
SELECT id, display_name, role_label, avatar_key, created_at
FROM users
ORDER BY id ASC
"""

SQL_LIST_CATEGORIES = """
SELECT
  c.id,
  c.name,
  c.slug,
  c.criteria_template,
  c.description,
  COALESCE(tc.total_threads, 0) AS thread_count
FROM categories c
LEFT JOIN (
  SELECT category_id, COUNT(*) AS total_threads
  FROM threads
  GROUP BY category_id
) tc ON tc.category_id = c.id
ORDER BY c.id ASC
"""

SQL_GET_CATEGORY = """
SELECT
  c.id,
  c.name,
  c.slug,
  c.criteria_template,
  c.description,
  COALESCE(tc.total_threads, 0) AS thread_count
FROM categories c
LEFT JOIN (
  SELECT category_id, COUNT(*) AS total_threads
  FROM threads
  GROUP BY category_id
) tc ON tc.category_id = c.id
WHERE c.id = %s
"""

SQL_FIND_DUPLICATE_CATEGORY = """
SELECT id FROM categories
WHERE (slug = %s OR LOWER(name) = LOWER(%s))
"""

SQL_FIND_DUPLICATE_CATEGORY_EXCLUDING = """
SELECT id FROM categories
WHERE (slug = %s OR LOWER(name) = LOWER(%s)) AND id <> %s
"""

SQL_INSERT_CATEGORY = """
INSERT INTO categories (name, slug, criteria_template, description)
VALUES (%s, %s, %s, %s)
"""

SQL_UPDATE_CATEGORY = """
UPDATE categories
SET name = %s, slug = %s, criteria_template = %s, description = %s
WHERE id = %s
"""

SQL_COUNT_CATEGORY_REVIEWS = "SELECT COUNT(*) AS total FROM threads WHERE category_id = %s"
SQL_DELETE_CATEGORY = "DELETE FROM categories WHERE id = %s"


# ===========================================================================
# BAGIAN 2: Endpoint Publik Metadata
# ===========================================================================
@router.get("/users", response_model=list[UserOut])
def list_users(db=Depends(get_db)):
    """Daftar profil pengguna dari tabel `users` (2 level peran: anggota & admin)."""
    return fetch_all(db, SQL_LIST_USERS)


@router.get("/currencies", response_model=list[CurrencyRateOut])
def list_currencies():
    """Daftar mata uang dan kurs referensi yang dipakai formulir review."""
    return currency_options()


@router.get("/mock-users", response_model=list[UserOut], include_in_schema=False)
def list_users_legacy(db=Depends(get_db)):
    """Alias kompatibilitas untuk klien lama yang masih memanggil jalur sebelumnya."""
    return fetch_all(db, SQL_LIST_USERS)


@router.get("/categories", response_model=list[CategoryOut])
def list_categories(db=Depends(get_db)):
    """Daftar kategori aktif beserta `criteria_template` dan jumlah review."""
    return fetch_all(db, SQL_LIST_CATEGORIES)


# ===========================================================================
# BAGIAN 3: Endpoint Kelola Kategori (Khusus Admin via Header X-User-Id)
# ===========================================================================
@router.post("/categories", response_model=CategoryOut, status_code=status.HTTP_201_CREATED)
def create_category(
    payload: CategoryPayload,
    _admin: dict = Depends(require_admin),
    db=Depends(get_db),
):
    """Tambahkan kategori baru (khusus admin); slug otomatis dibuat jika dikosongkan."""
    if fetch_one(db, SQL_FIND_DUPLICATE_CATEGORY, (payload.slug, payload.name)) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Nama atau slug kategori sudah digunakan.",
        )

    try:
        _, new_id = execute(
            db,
            SQL_INSERT_CATEGORY,
            (payload.name, payload.slug, payload.criteria_template, payload.description),
        )
    except pymysql.IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Nama atau slug kategori sudah digunakan.",
        ) from exc

    created = fetch_one(db, SQL_GET_CATEGORY, (new_id,))
    if created is None:  # pragma: no cover - praktis tidak terjadi
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Kategori berhasil dibuat tetapi gagal dimuat ulang.",
        )
    return created


@router.put("/categories/{category_id}", response_model=CategoryOut)
def update_category(
    payload: CategoryPayload,
    category_id: int = Path(..., gt=0),
    _admin: dict = Depends(require_admin),
    db=Depends(get_db),
):
    """Perbarui nama, slug, deskripsi, atau panduan kriteria kategori (khusus admin)."""
    if fetch_one(db, SQL_GET_CATEGORY, (category_id,)) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Kategori tidak ditemukan.",
        )
    if (
        fetch_one(
            db,
            SQL_FIND_DUPLICATE_CATEGORY_EXCLUDING,
            (payload.slug, payload.name, category_id),
        )
        is not None
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Nama atau slug kategori sudah digunakan kategori lain.",
        )

    try:
        execute(
            db,
            SQL_UPDATE_CATEGORY,
            (payload.name, payload.slug, payload.criteria_template, payload.description, category_id),
        )
    except pymysql.IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Nama atau slug kategori sudah digunakan kategori lain.",
        ) from exc

    updated = fetch_one(db, SQL_GET_CATEGORY, (category_id,))
    if updated is None:  # pragma: no cover - praktis tidak terjadi
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Kategori berhasil diperbarui tetapi gagal dimuat ulang.",
        )
    return updated


@router.delete("/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(
    category_id: int = Path(..., gt=0),
    _admin: dict = Depends(require_admin),
    db=Depends(get_db),
):
    """Hapus kategori (khusus admin); ditolak 409 jika masih memiliki review aktif."""
    if fetch_one(db, SQL_GET_CATEGORY, (category_id,)) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Kategori tidak ditemukan.",
        )

    row = fetch_one(db, SQL_COUNT_CATEGORY_REVIEWS, (category_id,))
    total_reviews = int(row["total"]) if row else 0
    if total_reviews > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Kategori masih memiliki {total_reviews} review. "
                "Hapus review di dalamnya terlebih dahulu sebelum menghapus kategori."
            ),
        )

    try:
        execute(db, SQL_DELETE_CATEGORY, (category_id,))
    except pymysql.IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Kategori masih digunakan oleh review aktif dan tidak dapat dihapus.",
        ) from exc

    return Response(status_code=status.HTTP_204_NO_CONTENT)


