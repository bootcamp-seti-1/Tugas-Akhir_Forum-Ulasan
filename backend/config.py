"""Konfigurasi aplikasi dari environment / backend/.env.

Tidak ada kredensial yang di-hardcode di sini. File `.env` hanya untuk lokal
dan tidak boleh di-commit; gunakan `.env.example` sebagai acuan.
"""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent

# ===========================================================================
# BAGIAN 1: Pemuatan Environment & Nilai Default Aman
# override=False memastikan variabel environment OS (mis. saat pengujian)
# tetap diprioritaskan daripada isi file lokal `.env`.
# ===========================================================================
load_dotenv(BASE_DIR / ".env", override=False)

DEFAULT_CORS_ORIGINS = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
)
DEFAULT_MAX_UPLOAD_BYTES = 2 * 1024 * 1024  # 2 MB


# ===========================================================================
# BAGIAN 2: Helper Parsing & Validasi Nilai Environment
# Alur: string env -> sanitasi/konversi tipe -> nilai bertipe valid.
# ===========================================================================
def _env_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        value = int(raw)
    except ValueError as exc:
        raise RuntimeError(f"Nilai environment {name} harus berupa angka bulat") from exc
    if value <= 0:
        raise RuntimeError(f"Nilai environment {name} harus lebih dari 0")
    return value


def _env_origins(name: str, default: tuple[str, ...]) -> tuple[str, ...]:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    origins = tuple(item.strip().rstrip("/") for item in raw.split(",") if item.strip())
    return origins or default


def _env_upload_dir() -> Path:
    raw = (os.getenv("UPLOAD_DIR") or "").strip()
    if not raw:
        return (BASE_DIR / "uploads").resolve()
    path = Path(raw)
    if not path.is_absolute():
        path = BASE_DIR / path
    return path.resolve()


# ===========================================================================
# BAGIAN 3: Struktur Konfigurasi Immutable (Settings)
# ===========================================================================
@dataclass(frozen=True)
class Settings:
    db_host: str
    db_port: int
    db_user: str
    db_password: str
    db_name: str
    cors_origins: tuple[str, ...]
    max_upload_bytes: int
    upload_dir: Path

    @property
    def db_params(self) -> dict:
        return {
            "host": self.db_host,
            "port": self.db_port,
            "user": self.db_user,
            "password": self.db_password,
            "database": self.db_name,
            "charset": "utf8mb4",
            "connect_timeout": 5,
            "read_timeout": 15,
            "write_timeout": 15,
            "autocommit": False,
        }


# ===========================================================================
# BAGIAN 4: Inisialisasi Singleton Settings Aplikasi
# ===========================================================================
def load_settings() -> Settings:
    return Settings(
        db_host=(os.getenv("DB_HOST") or "127.0.0.1").strip(),
        db_port=_env_int("DB_PORT", 3306),
        db_user=(os.getenv("DB_USER") or "forum_app").strip(),
        db_password=os.getenv("DB_PASSWORD") or "",
        db_name=(os.getenv("DB_NAME") or "forum_review_topik").strip(),
        cors_origins=_env_origins("CORS_ORIGINS", DEFAULT_CORS_ORIGINS),
        max_upload_bytes=_env_int("MAX_UPLOAD_BYTES", DEFAULT_MAX_UPLOAD_BYTES),
        upload_dir=_env_upload_dir(),
    )


settings = load_settings()
