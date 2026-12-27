"""Endpoint topik utama (tabel `threads`): daftar, detail, buat, dan moderasi.

Alur data utama:
- GET  /v1/threads      : filter (`category_id`, `kind`, `search`, `sort`, `hidden_gem`)
                          -> hitung total -> LIMIT/OFFSET deterministik -> list terpaginasi
- GET  /v1/threads/{id} : muat topik -> paginasi balasan akar + seluruh turunannya -> detail
- POST /v1/threads      : otorisasi anggota/admin -> validasi Pydantic -> simpan gambar -> INSERT + commit
- DELETE /v1/threads/{id}: otorisasi admin -> DELETE cascade MySQL -> bersihkan file gambar runtime
"""
from __future__ import annotations

import math
from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Path,
    Query,
    Response,
    UploadFile,
    status,
)
from fastapi.exceptions import RequestValidationError
from pydantic import ValidationError

from config import settings
from db import execute, fetch_all, fetch_one, get_db
from deps import require_admin, require_member
from schemas import (
    DEFAULT_PAGE_LIMIT,
    MAX_PAGE_LIMIT,
    MAX_SEARCH_LENGTH,
    HiddenGemUpdate,
    ReviewCreate,
    ReviewDetail,
    ReviewKind,
    ReviewListOut,
    ReviewSummary,
    ThreadSort,
)
from upload_utils import hapus_gambar_aman, simpan_gambar_aman

router = APIRouter(prefix="/v1", tags=["reviews"])

# ===========================================================================
# BAGIAN 1: Kueri SQL Berparameter
# Klausa {where} & {order_by} hanya diisi potongan SQL statis; seluruh nilai
# filter, LIMIT, dan OFFSET dikirim lewat tuple parameter (anti SQL Injection).
# Agregat: total_replies = Bubbles (seluruh replies + balasan bercabang),
# review_count = Judges (hanya rating IS NOT NULL), avg_rating = rata-rata rating.
# ===========================================================================
SQL_LIST_REVIEWS = """
SELECT
  t.id,
  t.category_id,
  c.name AS category_name,
  c.criteria_template,
  t.author_id,
  u.display_name AS author_name,
  t.title,
  t.kind,
  t.summary,
  t.specs,
  t.image_path,
  t.store_url,
  t.is_hidden_gem,
  t.created_at,
  COUNT(r.id) AS total_replies,
  COALESCE(ROUND(AVG(CASE WHEN r.rating IS NOT NULL THEN r.rating END), 1), 0) AS avg_rating,
  COALESCE(SUM(CASE WHEN r.rating IS NOT NULL THEN 1 ELSE 0 END), 0) AS review_count
FROM threads t
JOIN categories c ON c.id = t.category_id
JOIN users u ON u.id = t.author_id
LEFT JOIN replies r ON r.thread_id = t.id
{where}
GROUP BY
  t.id, t.category_id, c.name, c.criteria_template, t.author_id, u.display_name,
  t.title, t.kind, t.summary, t.specs, t.image_path, t.store_url, t.is_hidden_gem, t.created_at
{order_by}
LIMIT %s OFFSET %s
"""

SQL_COUNT_REVIEWS = """
SELECT COUNT(*) AS total
FROM threads t
{where}
"""

# Pemetaan arah urutan (asc/desc) ke klausa ORDER BY statis + tie-breaker `t.id`
# agar urutan deterministik sebelum LIMIT ... OFFSET ...
SORT_CLAUSES: dict[str, str] = {
    "desc": "ORDER BY t.created_at DESC, t.id DESC",
    "asc": "ORDER BY t.created_at ASC, t.id ASC",
}

SQL_REVIEW_DETAIL = """
SELECT
  t.id,
  t.category_id,
  c.name AS category_name,
  c.criteria_template,
  t.author_id,
  u.display_name AS author_name,
  t.title,
  t.kind,
  t.summary,
  t.specs,
  t.image_path,
  t.store_url,
  t.is_hidden_gem,
  t.created_at,
  COUNT(r.id) AS total_replies,
  COALESCE(ROUND(AVG(CASE WHEN r.rating IS NOT NULL THEN r.rating END), 1), 0) AS avg_rating,
  COALESCE(SUM(CASE WHEN r.rating IS NOT NULL THEN 1 ELSE 0 END), 0) AS review_count
FROM threads t
JOIN categories c ON c.id = t.category_id
JOIN users u ON u.id = t.author_id
LEFT JOIN replies r ON r.thread_id = t.id
WHERE t.id = %s
GROUP BY
  t.id, t.category_id, c.name, c.criteria_template, t.author_id, u.display_name,
  t.title, t.kind, t.summary, t.specs, t.image_path, t.store_url, t.is_hidden_gem, t.created_at
"""

SQL_COUNT_ROOT_REPLIES = """
SELECT COUNT(*) AS total
FROM replies
WHERE thread_id = %s AND parent_id IS NULL
"""

SQL_LIST_ROOT_REPLY_IDS = """
SELECT id
FROM replies
WHERE thread_id = %s AND parent_id IS NULL
ORDER BY created_at ASC, id ASC
LIMIT %s OFFSET %s
"""

# Pohon balasan untuk satu halaman: akar terpilih + seluruh balasan turunannya.
SQL_LIST_REPLIES_TREE = """
WITH RECURSIVE pohon AS (
  SELECT id FROM replies WHERE id IN ({placeholders})
  UNION ALL
  SELECT child.id
  FROM replies child
  JOIN pohon parent ON child.parent_id = parent.id
)
SELECT
  r.id,
  r.thread_id,
  r.parent_id,
  r.author_id,
  u.display_name AS author_name,
  u.avatar_key AS author_avatar,
  u.role_label AS author_role,
  r.kind,
  r.body,
  r.rating,
  r.created_at
FROM replies r
JOIN users u ON u.id = r.author_id
JOIN pohon ON pohon.id = r.id
ORDER BY r.created_at ASC, r.id ASC
"""

SQL_GET_CATEGORY = "SELECT id FROM categories WHERE id = %s"
SQL_GET_USER = "SELECT id FROM users WHERE id = %s"

SQL_INSERT_REVIEW = """
INSERT INTO threads
  (category_id, author_id, title, kind, summary, specs, image_path, store_url)
VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
"""

SQL_GET_REVIEW_IMAGE = "SELECT id, image_path FROM threads WHERE id = %s"
SQL_UPDATE_HIDDEN_GEM = "UPDATE threads SET is_hidden_gem = %s WHERE id = %s"
SQL_DELETE_REVIEW = "DELETE FROM threads WHERE id = %s"


# ===========================================================================
# BAGIAN 2: Helper Filter, Paginasi & Perakitan Detail Topik
# ===========================================================================
def _pola_like(teks: str) -> str:
    """Escape wildcard LIKE agar input pengguna dicari sebagai teks literal."""
    aman = teks.replace("!", "!!").replace("%", "!%").replace("_", "!_")
    return f"%{aman}%"


def _bangun_filter_thread(
    category_id: int | None,
    kind: str | None,
    search: str | None,
    hidden_gem: bool | None,
) -> tuple[str, tuple[object, ...]]:
    """Susun klausa WHERE dinamis dari filter aktif (nilai selalu via parameter %s)."""
    filters: list[str] = []
    params: list[object] = []
    if category_id is not None:
        filters.append("t.category_id = %s")
        params.append(category_id)
    if kind is not None:
        filters.append("t.kind = %s")
        params.append(kind)
    kata_kunci = (search or "").strip()
    if kata_kunci:
        pola = _pola_like(kata_kunci)
        filters.append("(t.title LIKE %s ESCAPE '!' OR t.summary LIKE %s ESCAPE '!')")
        params.extend((pola, pola))
    if hidden_gem is not None:
        filters.append("t.is_hidden_gem = %s")
        params.append(1 if hidden_gem else 0)
    where_sql = f"WHERE {' AND '.join(filters)}" if filters else ""
    return where_sql, tuple(params)


def _meta_halaman(total: int, limit: int, offset: int) -> dict[str, object]:
    """Hitung metadata paginasi dari total baris yang dikembalikan SQL."""
    total_pages = max(1, math.ceil(total / limit))
    return {
        "total": total,
        "limit": limit,
        "offset": offset,
        "total_pages": total_pages,
        "has_more": offset + limit < total,
    }


def ambil_detail_review(
    db,
    review_id: int,
    limit: int = DEFAULT_PAGE_LIMIT,
    offset: int = 0,
) -> dict | None:
    """Ambil satu topik + agregat penuh + satu halaman pohon balasan (beserta turunannya).

    Tahapan:
    1. Input  : `review_id` + paginasi `limit`/`offset` untuk balasan akar.
    2. Proses : ambil topik & agregat -> hitung balasan akar -> ambil ID akar halaman ini
                -> recursive CTE mengumpulkan akar terpilih beserta seluruh balasan turunannya.
    3. Output : dict detail (termasuk field `replies*`), atau None bila topik tidak ada.
    """
    # --- Input -> topik beserta agregat SQL (Bubbles, Judges, avg_rating) ---
    review = fetch_one(db, SQL_REVIEW_DETAIL, (review_id,))
    if review is None:
        return None

    # --- Proses -> paginasi balasan akar, lalu ambil pohonnya secara rekursif ---
    total_row = fetch_one(db, SQL_COUNT_ROOT_REPLIES, (review_id,))
    replies_total = int(total_row["total"]) if total_row else 0

    roots = (
        fetch_all(db, SQL_LIST_ROOT_REPLY_IDS, (review_id, limit, offset))
        if replies_total > 0
        else []
    )
    root_ids = [int(row["id"]) for row in roots]
    replies: list[dict] = []
    if root_ids:
        placeholders = ", ".join(["%s"] * len(root_ids))
        replies = fetch_all(
            db,
            SQL_LIST_REPLIES_TREE.format(placeholders=placeholders),
            tuple(root_ids),
        )

    # --- Output -> metadata halaman + bentuk respons ReviewDetail ---
    meta = _meta_halaman(replies_total, limit, offset)
    detail = dict(review)
    detail["is_hidden_gem"] = bool(detail.get("is_hidden_gem"))
    detail["replies"] = replies
    detail["replies_total"] = replies_total
    detail["replies_limit"] = limit
    detail["replies_offset"] = offset
    detail["replies_total_pages"] = meta["total_pages"]
    detail["replies_has_more"] = meta["has_more"]
    detail["view_3d"] = {"enabled": False, "label": ""}
    return detail


# ===========================================================================
# BAGIAN 3: Endpoint Baca (Publik — dapat diakses Tamu, Anggota, dan Admin)
# ===========================================================================
@router.get("/threads", response_model=ReviewListOut)
def list_reviews(
    category_id: int | None = Query(default=None, gt=0),
    kind: ReviewKind | None = Query(default=None, description="Filter jenis topik: review, tanya, atau info"),
    search: str | None = Query(
        default=None,
        max_length=MAX_SEARCH_LENGTH,
        description="Pencarian judul/ringkasan topik; spasi tepi diabaikan dan wildcard diperlakukan literal",
    ),
    q: str | None = Query(
        default=None,
        max_length=MAX_SEARCH_LENGTH,
        include_in_schema=False,
        description="Alias kompatibilitas untuk parameter `search`",
    ),
    sort: ThreadSort = Query(
        default="desc",
        description="Urutan waktu: desc (terbaru dulu) atau asc (terlama dulu)",
    ),
    hidden_gem: bool | None = Query(
        default=None,
        description="true = hanya topik Hidden Gem; false = hanya non-Hidden Gem",
    ),
    limit: int = Query(default=DEFAULT_PAGE_LIMIT, ge=1, le=MAX_PAGE_LIMIT),
    offset: int = Query(default=0, ge=0),
    db=Depends(get_db),
):
    """Daftar topik terpaginasi beserta agregat SQL (Judges, rating, Bubbles).

    Filter hanya disisipkan ke WHERE bila aktif; `total` & `total_pages` dihitung
    dari hasil filter yang sama sehingga counter `N Threads` konsisten.
    """
    kata_kunci = search if (search or "").strip() else q
    where_sql, params = _bangun_filter_thread(category_id, kind, kata_kunci, hidden_gem)

    total_row = fetch_one(db, SQL_COUNT_REVIEWS.format(where=where_sql), params)
    total = int(total_row["total"]) if total_row else 0

    sql = SQL_LIST_REVIEWS.format(where=where_sql, order_by=SORT_CLAUSES[sort])
    items = fetch_all(db, sql, (*params, limit, offset))
    meta = _meta_halaman(total, limit, offset)
    return {"items": items, **meta}


@router.get("/threads/{thread_id}", response_model=ReviewDetail)
def get_review(
    thread_id: int = Path(..., gt=0),
    limit: int = Query(default=DEFAULT_PAGE_LIMIT, ge=1, le=MAX_PAGE_LIMIT),
    offset: int = Query(default=0, ge=0),
    db=Depends(get_db),
):
    """Detail topik: kriteria, ringkasan, statistik penuh, dan satu halaman diskusi.

    `limit`/`offset` memaginasi balasan akar (`parent_id IS NULL`) beserta seluruh
    balasan turunannya. `total_replies` (Bubbles) dan agregat rating selalu dihitung
    penuh dari seluruh replies, bukan hanya halaman yang sedang tampil.
    """
    detail = ambil_detail_review(db, thread_id, limit, offset)
    if detail is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Review tidak ditemukan",
        )
    return detail


# ===========================================================================
# BAGIAN 4: Endpoint Tulis (Khusus Anggota & Admin via header X-User-Id)
# ===========================================================================
@router.post(
    "/threads",
    response_model=ReviewDetail,
    status_code=status.HTTP_201_CREATED,
)
def create_review(
    category_id: Annotated[int, Form()],
    author_id: Annotated[int, Form()],
    title: Annotated[str, Form()],
    summary: Annotated[str, Form()],
    specs: Annotated[str, Form()],
    price_min: Annotated[int | None, Form()] = None,
    price_max: Annotated[int | None, Form()] = None,
    currency_code: Annotated[str, Form()] = "IDR",
    kind: Annotated[str, Form()] = "review",
    store_url: Annotated[str | None, Form()] = None,
    image: Annotated[UploadFile | None, File()] = None,
    active_user: dict = Depends(require_member),
    db=Depends(get_db),
):
    """Buat review baru melalui multipart/form-data + gambar opsional.

    Keamanan:
    - Otorisasi peran ditegakkan via `require_member` dan dicocokkan dengan `author_id`.
    - Field teks divalidasi oleh `ReviewCreate` (extra="forbid", strip, batas panjang).
    - Validasi gambar selesai sebelum file ditulis; jika INSERT gagal, file dibersihkan.
    """
    try:
        review = ReviewCreate(
            category_id=category_id,
            author_id=author_id,
            title=title,
            kind=kind,
            summary=summary,
            specs=specs,
            store_url=store_url,
            price_min=price_min,
            price_max=price_max,
            currency_code=currency_code,
        )
    except ValidationError as exc:
        raise RequestValidationError(exc.errors()) from exc

    if int(active_user["id"]) != review.author_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Identitas penulis tidak sesuai dengan pengguna aktif.",
        )
    if fetch_one(db, SQL_GET_CATEGORY, (review.category_id,)) is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Kategori tidak ditemukan",
        )
    if fetch_one(db, SQL_GET_USER, (review.author_id,)) is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pengguna tidak ditemukan",
        )

    image_path: str | None = None
    if image is not None and (image.filename or "").strip():
        image_path = simpan_gambar_aman(
            image,
            settings.upload_dir,
            settings.max_upload_bytes,
        )

    store_url_value = str(review.store_url) if review.store_url is not None else None
    try:
        _, new_id = execute(
            db,
            SQL_INSERT_REVIEW,
            (
                review.category_id,
                review.author_id,
                review.title,
                review.kind,
                review.summary,
                review.persisted_specs,
                image_path,
                store_url_value,
            ),
        )
    except Exception:
        # Cegah file yatim di disk bila transaksi INSERT/COMMIT gagal.
        hapus_gambar_aman(image_path, settings.upload_dir)
        raise

    detail = ambil_detail_review(db, new_id)
    if detail is None:  # pragma: no cover - praktis tidak terjadi
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Review berhasil dibuat tetapi gagal dimuat ulang",
        )
    return detail


# ===========================================================================
# BAGIAN 5: Endpoint Moderasi & Label Hidden Gem (Khusus Admin)
# ===========================================================================
@router.patch("/threads/{thread_id}/hidden-gem", response_model=ReviewDetail)
def update_hidden_gem(
    payload: HiddenGemUpdate,
    thread_id: int = Path(..., gt=0),
    _admin: dict = Depends(require_admin),
    db=Depends(get_db),
):
    """Tandai atau lepas sticker Hidden Gem pada suatu review (khusus admin)."""
    if fetch_one(db, SQL_GET_REVIEW_IMAGE, (thread_id,)) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Review tidak ditemukan",
        )

    execute(db, SQL_UPDATE_HIDDEN_GEM, (1 if payload.is_hidden_gem else 0, thread_id))
    detail = ambil_detail_review(db, thread_id)
    if detail is None:  # pragma: no cover - praktis tidak terjadi
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Status Hidden Gem berhasil diperbarui tetapi gagal dimuat ulang",
        )
    return detail


@router.delete("/threads/{thread_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_review(
    thread_id: int = Path(..., gt=0),
    _admin: dict = Depends(require_admin),
    db=Depends(get_db),
):
    """Hapus review (khusus admin); ON DELETE CASCADE menghapus seluruh balasan di bawahnya."""
    row = fetch_one(db, SQL_GET_REVIEW_IMAGE, (thread_id,))
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Review tidak ditemukan",
        )

    affected, _ = execute(db, SQL_DELETE_REVIEW, (thread_id,))
    if affected == 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Review tidak ditemukan",
        )

    hapus_gambar_aman(row.get("image_path"), settings.upload_dir)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
