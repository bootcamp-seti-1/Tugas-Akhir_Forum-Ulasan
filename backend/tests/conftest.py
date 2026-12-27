"""Fixture pengujian integrasi.

Pengujian memakai basis data TERPISAH `forum_review_topik_test` (sesuai PRD
Bab 16) dan folder upload sementara di direktori temp OS, sehingga data utama
`forum_review_topik` tidak tersentuh.
"""
from __future__ import annotations

import os
import shutil
import tempfile
from pathlib import Path

import pymysql
import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_DIR = BACKEND_DIR.parent

TEST_DB_NAME = os.environ.get("TEST_DB_NAME", "forum_review_topik_test")
TEST_UPLOAD_DIR = Path(tempfile.gettempdir()) / "forum_review_topik_test_uploads"
TEST_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

# Wajib di-set SEBELUM `config` / `main` diimpor.
os.environ["DB_NAME"] = TEST_DB_NAME
os.environ["UPLOAD_DIR"] = str(TEST_UPLOAD_DIR)

from config import settings  # noqa: E402
from main import app  # noqa: E402

DROP_TABLES = (
    "DROP TABLE IF EXISTS replies",
    "DROP TABLE IF EXISTS threads",
    "DROP TABLE IF EXISTS categories",
    "DROP TABLE IF EXISTS users",
)


def _split_sql(text: str) -> list[str]:
    """Pisahkan perintah SQL dengan menghormati string literal & komentar."""
    statements: list[str] = []
    buffer: list[str] = []
    in_string = False
    i = 0
    length = len(text)

    while i < length:
        ch = text[i]
        if in_string:
            buffer.append(ch)
            if ch == "\\" and i + 1 < length:
                buffer.append(text[i + 1])
                i += 2
                continue
            if ch == "'":
                if i + 1 < length and text[i + 1] == "'":
                    buffer.append("'")
                    i += 2
                    continue
                in_string = False
            i += 1
            continue

        if ch == "'":
            in_string = True
            buffer.append(ch)
            i += 1
            continue
        if ch == "-" and i + 1 < length and text[i + 1] == "-":
            newline = text.find("\n", i)
            if newline == -1:
                break
            i = newline + 1
            buffer.append("\n")
            continue
        if ch == ";":
            statement = "".join(buffer).strip()
            if statement:
                statements.append(statement)
            buffer = []
            i += 1
            continue
        buffer.append(ch)
        i += 1

    leftover = "".join(buffer).strip()
    if leftover:
        statements.append(leftover)
    return statements


def _executable_statements(sql_path: Path) -> list[str]:
    result = []
    for statement in _split_sql(sql_path.read_text(encoding="utf-8")):
        upper = statement.lstrip().upper()
        if upper.startswith("CREATE DATABASE") or upper.startswith("USE "):
            continue
        result.append(statement)
    return result


def _kosongkan_folder_upload() -> None:
    for item in TEST_UPLOAD_DIR.iterdir():
        if item.is_dir():
            shutil.rmtree(item, ignore_errors=True)
        else:
            item.unlink(missing_ok=True)


def reset_database() -> None:
    """Kembalikan DB uji ke kondisi schema + seed awal."""
    try:
        connection = pymysql.connect(
            host=settings.db_host,
            port=settings.db_port,
            user=settings.db_user,
            password=settings.db_password,
            database=settings.db_name,
            charset="utf8mb4",
            autocommit=True,
        )
    except pymysql.MySQLError as exc:
        raise RuntimeError(
            f"Tidak dapat terhubung ke DB uji `{TEST_DB_NAME}`. "
            "Buat DB uji dan beri akses ke DB_USER terlebih dahulu "
            "(lihat README bagian Pengujian)."
        ) from exc

    try:
        with connection.cursor() as cursor:
            for statement in DROP_TABLES:
                cursor.execute(statement)
            for sql_file in (PROJECT_DIR / "db" / "schema.sql", PROJECT_DIR / "db" / "seed.sql"):
                for statement in _executable_statements(sql_file):
                    cursor.execute(statement)
    finally:
        connection.close()


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def _isolasi_setiap_test():
    _kosongkan_folder_upload()
    reset_database()
    yield
    _kosongkan_folder_upload()
