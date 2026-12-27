"""Fulas – Forum Ulasan (MVP v0.1) — aplikasi FastAPI.

Menjalankan dari folder backend:
    uvicorn main:app --reload --host 127.0.0.1 --port 8000
"""
from __future__ import annotations

import logging
import mimetypes
from contextlib import asynccontextmanager

import pymysql
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from config import settings
from db import fetch_one, get_connection
from routers import meta, replies, threads

# ===========================================================================
# BAGIAN 1: Logging, Folder Upload & Tipe MIME Statis
# ===========================================================================
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("forum_review_topik")

# Pastikan folder upload sudah ada sebelum StaticFiles di-mount.
settings.upload_dir.mkdir(parents=True, exist_ok=True)

# Beberapa instalasi Windows belum mengenal .webp di registry mimetypes.
mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("image/jpeg", ".jpg")
mimetypes.add_type("image/jpeg", ".jpeg")
mimetypes.add_type("image/png", ".png")


# ===========================================================================
# BAGIAN 2: Siklus Hidup Aplikasi (Lifespan) & Instans FastAPI
# ===========================================================================
@asynccontextmanager
async def lifespan(_: FastAPI):
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    logger.info(
        "Fulas – Forum Ulasan API siap | DB=%s@%s:%s/%s | uploads=%s",
        settings.db_user,
        settings.db_host,
        settings.db_port,
        settings.db_name,
        settings.upload_dir,
    )
    yield


app = FastAPI(
    title="Fulas – Forum Ulasan API",
    description=(
        "Backend Fulas – Forum Ulasan untuk platform ulasan produk lintas kategori: "
        "kriteria produk di awal, peran anggota/admin, upload gambar, ulasan terstruktur, "
        "filter & paginasi topik, nested reply, dan moderasi khusus admin."
    ),
    version="0.1.0",
    lifespan=lifespan,
)

# ===========================================================================
# BAGIAN 3: Middleware CORS, Mount File Statis & Registrasi Router
# CORS mengizinkan header X-User-Id agar otorisasi anggota/admin berjalan.
# ===========================================================================
# CORS hanya untuk origin frontend lokal yang dikonfigurasi lewat CORS_ORIGINS.
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.cors_origins),
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Accept", "X-User-Id"],
)

# File gambar dilayani statis hanya dari folder uploads (bukan BLOB di MySQL).
app.mount("/uploads", StaticFiles(directory=str(settings.upload_dir)), name="uploads")

app.include_router(meta.router)
app.include_router(threads.router)
app.include_router(replies.router)


# ===========================================================================
# BAGIAN 4: Exception Handler Ramah Pengguna (Tanpa Kebocoran Stack Trace)
# ===========================================================================
@app.exception_handler(pymysql.MySQLError)
async def database_error_handler(request: Request, exc: pymysql.MySQLError):
    """Jangan bocorkan detail kredensial/stack trace MySQL ke browser."""
    logger.error(
        "Kesalahan database pada %s %s: %s",
        request.method,
        request.url.path,
        exc.__class__.__name__,
    )
    return JSONResponse(
        status_code=500,
        content={
            "detail": "Terjadi kesalahan pada server. Silakan coba beberapa saat lagi."
        },
    )


@app.exception_handler(Exception)
async def unhandled_error_handler(request: Request, exc: Exception):
    logger.exception(
        "Kesalahan tak terduga pada %s %s", request.method, request.url.path
    )
    return JSONResponse(
        status_code=500,
        content={
            "detail": "Terjadi kesalahan pada server. Silakan coba beberapa saat lagi."
        },
    )


# ===========================================================================
# BAGIAN 5: Pemeriksaan Kesehatan Layanan & Koneksi MySQL
# ===========================================================================
@app.get("/health", tags=["health"])
def health_check():
    """Cek koneksi aplikasi ke MySQL tanpa membocorkan detail error."""
    try:
        connection = get_connection()
        try:
            fetch_one(connection, "SELECT 1 AS ok")
        finally:
            connection.close()
    except pymysql.MySQLError:
        raise HTTPException(
            status_code=503,
            detail="Database tidak dapat dihubungi",
        )
    return {"status": "ok", "database": "ok", "version": app.version}
