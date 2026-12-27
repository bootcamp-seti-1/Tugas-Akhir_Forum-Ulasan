"""Koneksi MySQL dan helper kueri berparameter.

Aturan: seluruh nilai dari pengguna dikirim sebagai parameter `%s` dalam tuple,
tidak pernah ditempel ke dalam string SQL.
"""
from __future__ import annotations

from typing import Any, Iterator, Sequence

import pymysql
from pymysql.cursors import DictCursor

from config import settings


# ===========================================================================
# BAGIAN 1: Manajemen Siklus Hidup Koneksi (1 Request = 1 Koneksi)
# Alur: FastAPI dependency membuka koneksi -> handler memakai koneksi ->
# blok `finally` menutup koneksi agar tidak terjadi kebocoran koneksi.
# ===========================================================================
def get_connection() -> pymysql.connections.Connection:
    """Membuka satu koneksi MySQL baru dengan hasil baris bertipe dict."""
    return pymysql.connect(cursorclass=DictCursor, **settings.db_params)


def get_db() -> Iterator[pymysql.connections.Connection]:
    """Dependency FastAPI: buka koneksi, tutup otomatis setelah request."""
    connection = get_connection()
    try:
        yield connection
    finally:
        connection.close()


# ===========================================================================
# BAGIAN 2: Helper Kueri Berparameter (Baca)
# Seluruh parameter dikirim sebagai tuple terpisah untuk mencegah SQL Injection.
# ===========================================================================
def fetch_all(
    connection: pymysql.connections.Connection,
    sql: str,
    params: Sequence[Any] = (),
) -> list[dict[str, Any]]:
    with connection.cursor() as cursor:
        cursor.execute(sql, tuple(params))
        return list(cursor.fetchall())


def fetch_one(
    connection: pymysql.connections.Connection,
    sql: str,
    params: Sequence[Any] = (),
) -> dict[str, Any] | None:
    with connection.cursor() as cursor:
        cursor.execute(sql, tuple(params))
        return cursor.fetchone()


# ===========================================================================
# BAGIAN 3: Helper Kueri Transaksional (Tulis / Hapus)
# Menjamin commit() eksplisit pada operasi tulis/hapus dan rollback() saat gagal.
# ===========================================================================
def execute(
    connection: pymysql.connections.Connection,
    sql: str,
    params: Sequence[Any] = (),
) -> tuple[int, int]:
    """Jalankan INSERT/UPDATE/DELETE lalu COMMIT.

    Mengembalikan (rowcount, lastrowid). Jika terjadi error, transaksi
    di-rollback dan exception diteruskan ke pemanggil.
    """
    try:
        with connection.cursor() as cursor:
            cursor.execute(sql, tuple(params))
            result = (cursor.rowcount, cursor.lastrowid or 0)
        connection.commit()
        return result
    except Exception:
        connection.rollback()
        raise
