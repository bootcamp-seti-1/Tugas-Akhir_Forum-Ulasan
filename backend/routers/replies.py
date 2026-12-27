"""Endpoint balasan/isi thread (tabel `replies`): ulasan/tanya/info, nested reply, dan moderasi.

Hierarki istilah:
- threads : topik/ulasan utama.
- replies : isi thread (ulasan, tanya, info, maupun nested reply) — tabel ini.
- judges  : kontributor rating bintang (`rating IS NOT NULL`).
- bubbles : total seluruh replies termasuk balasan bercabang.

Alur data:
- POST   /v1/threads/{id}/replies : otorisasi anggota/admin -> validasi review & parent_id -> INSERT + commit
- DELETE /v1/replies/{id}         : otorisasi admin -> DELETE cascade seluruh nested reply
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Path, Response, status

from db import execute, fetch_one, get_db
from deps import require_admin, require_member
from schemas import ReplyCreate, ReplyOut

router = APIRouter(prefix="/v1", tags=["replies"])

# ===========================================================================
# BAGIAN 1: Kueri SQL Berparameter
# ===========================================================================
SQL_GET_REVIEW = "SELECT id FROM threads WHERE id = %s"
SQL_GET_USER = "SELECT id FROM users WHERE id = %s"
SQL_GET_PARENT = "SELECT id, thread_id FROM replies WHERE id = %s"

SQL_INSERT_REPLY = """
INSERT INTO replies (thread_id, parent_id, author_id, kind, body, rating)
VALUES (%s, %s, %s, %s, %s, %s)
"""

SQL_GET_REPLY = """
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
WHERE r.id = %s
"""

SQL_GET_REPLY_ID = "SELECT id FROM replies WHERE id = %s"
SQL_DELETE_REPLY = "DELETE FROM replies WHERE id = %s"


# ===========================================================================
# BAGIAN 2: Endpoint Tulis Balasan & Nested Reply (Anggota & Admin)
# ===========================================================================
@router.post(
    "/threads/{thread_id}/replies",
    response_model=ReplyOut,
    status_code=status.HTTP_201_CREATED,
)
def create_reply(
    payload: ReplyCreate,
    thread_id: int = Path(..., gt=0),
    active_user: dict = Depends(require_member),
    db=Depends(get_db),
):
    """Tambah balasan akar (ulasan/tanya/info) atau nested reply (parent_id terisi).

    Tahapan:
    1. Input  : payload tervalidasi Pydantic + header X-User-Id (require_member).
    2. Proses : cocokkan penulis, pastikan thread/pengguna/induk ada & se-thread, INSERT + commit.
    3. Output : baris balasan lengkap (201) atau 400/401/403/404/422.
    """
    # --- Input -> identitas penulis wajib sama dengan pengguna aktif ---
    if int(active_user["id"]) != payload.author_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Identitas penulis tidak sesuai dengan pengguna aktif.",
        )

    # --- Proses -> validasi referensi thread, pengguna, dan balasan induk ---
    if fetch_one(db, SQL_GET_REVIEW, (thread_id,)) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Review tidak ditemukan",
        )
    if fetch_one(db, SQL_GET_USER, (payload.author_id,)) is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pengguna tidak ditemukan",
        )

    # Cegah balasan lintas review atau merujuk ke balasan induk yang tidak ada.
    if payload.parent_id is not None:
        parent = fetch_one(db, SQL_GET_PARENT, (payload.parent_id,))
        if parent is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Balasan induk (parent_id) tidak ditemukan",
            )
        if int(parent["thread_id"]) != thread_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Balasan induk tidak berasal dari review yang sama",
            )

    # --- Efek -> INSERT + commit eksplisit lewat db.execute ---
    _, reply_id = execute(
        db,
        SQL_INSERT_REPLY,
        (
            thread_id,
            payload.parent_id,
            payload.author_id,
            payload.kind,
            payload.body,
            payload.rating,
        ),
    )

    # --- Output -> muat ulang baris yang baru dibuat untuk respons 201 ---
    reply = fetch_one(db, SQL_GET_REPLY, (reply_id,))
    if reply is None:  # pragma: no cover - praktis tidak terjadi
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Balasan berhasil dibuat tetapi gagal dimuat ulang",
        )
    return reply


# ===========================================================================
# BAGIAN 3: Endpoint Moderasi / Hapus Cascade (Khusus Admin)
# ===========================================================================
@router.delete("/replies/{reply_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_reply(
    reply_id: int = Path(..., gt=0),
    _admin: dict = Depends(require_admin),
    db=Depends(get_db),
):
    """Hapus balasan (khusus admin); ON DELETE CASCADE menghapus seluruh nested reply turunannya.

    Tahapan:
    1. Input  : `reply_id` + header X-User-Id admin (require_admin).
    2. Proses : pastikan balasan ada -> DELETE + commit (FK `fk_replies_parent` CASCADE).
    3. Efek   : 204 tanpa body, atau 404 bila balasan tidak ditemukan.
    """
    if fetch_one(db, SQL_GET_REPLY_ID, (reply_id,)) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Balasan tidak ditemukan",
        )

    affected, _ = execute(db, SQL_DELETE_REPLY, (reply_id,))
    if affected == 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Balasan tidak ditemukan",
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
