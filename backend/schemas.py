"""Model Pydantic v2 untuk validasi masukan dan kontrak respons API.

Catatan penamaan:
- `ReviewKind` / `ReviewCreate` / `ReviewSummary` / `ReviewDetail` merepresentasikan
  entri ulasan utama di tabel `threads`.
- `ReplyKind` / `ReplyCreate` / `ReplyOut` merepresentasikan isi thread
  (ulasan berbintang, tanya, info, atau nested reply) di tabel `replies`.
- `UserRole` dibatasi ketat pada 2 level: `anggota` dan `admin`.
"""
from __future__ import annotations

from datetime import datetime
import re
from typing import Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    HttpUrl,
    field_validator,
    model_validator,
)

from currency import merge_price_into_specs

# ===========================================================================
# BAGIAN 1: Literal Tipe Domain & Peran
# ===========================================================================
ReviewKind = Literal["review", "tanya", "info"]
ReplyKind = Literal["review", "tanya", "info", "reply"]
UserRole = Literal["anggota", "admin"]
CurrencyCode = Literal["IDR", "USD", "SGD", "MYR", "JPY", "EUR"]
ThreadSort = Literal["asc", "desc"]

# Batas teks agar ulasan bermakna dan tetap terkendali bagi pembaca.
MIN_REVIEW_SUMMARY_LEN = 20
MAX_REVIEW_SUMMARY_LEN = 10000
MIN_REVIEW_REPLY_LEN = 40

# Batas paginasi & pencarian topik (dipakai bersama oleh router threads).
DEFAULT_PAGE_LIMIT = 10
MAX_PAGE_LIMIT = 50
MAX_SEARCH_LENGTH = 100


# ===========================================================================
# BAGIAN 2: Model Masukan (Request Payload)
# Seluruh teks dibersihkan dengan .strip(), panjang dibatasi, dan field asing
# ditolak via `extra="forbid"` (menghasilkan HTTP 422).
# ===========================================================================
class ReviewCreate(BaseModel):
    """Payload multipart/form-data untuk pembuatan review baru (POST /v1/threads)."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    category_id: int = Field(..., gt=0)
    author_id: int = Field(..., gt=0)
    title: str = Field(..., min_length=3, max_length=120)
    kind: ReviewKind = "review"
    summary: str = Field(..., min_length=MIN_REVIEW_SUMMARY_LEN, max_length=MAX_REVIEW_SUMMARY_LEN)
    specs: str = Field(..., min_length=3, max_length=2000)
    store_url: HttpUrl | None = None
    price_min: int | None = Field(default=None, gt=0, le=99999999999)
    price_max: int | None = Field(default=None, gt=0, le=99999999999)
    currency_code: CurrencyCode = "IDR"

    @field_validator("title")
    @classmethod
    def rapikan_judul(cls, nilai: str) -> str:
        bersih = nilai.strip()
        if len(bersih) < 3:
            raise ValueError("Judul review minimal 3 karakter")
        if len(bersih) > 120:
            raise ValueError("Judul review maksimal 120 karakter")
        return bersih

    @field_validator("summary")
    @classmethod
    def rapikan_ringkasan(cls, nilai: str) -> str:
        bersih = nilai.strip()
        if len(bersih) < MIN_REVIEW_SUMMARY_LEN:
            raise ValueError(f"Ringkasan review minimal {MIN_REVIEW_SUMMARY_LEN} karakter agar informatif")
        if len(bersih) > MAX_REVIEW_SUMMARY_LEN:
            raise ValueError(f"Ringkasan review maksimal {MAX_REVIEW_SUMMARY_LEN} karakter")
        return bersih

    @field_validator("specs")
    @classmethod
    def rapikan_kriteria(cls, nilai: str) -> str:
        bersih = nilai.strip()
        if len(bersih) < 3:
            raise ValueError("Kriteria produk minimal 3 karakter")
        if len(bersih) > 2000:
            raise ValueError("Kriteria produk maksimal 2000 karakter")
        return bersih

    @model_validator(mode="after")
    def cek_kisaran_harga(self) -> "ReviewCreate":
        if (self.price_min is None) != (self.price_max is None):
            raise ValueError("Harga minimum dan maksimum harus diisi berpasangan")
        if self.price_min is not None and self.price_max is not None and self.price_max < self.price_min:
            raise ValueError("Harga maksimum harus sama dengan atau lebih besar dari harga minimum")
        if len(self.persisted_specs) > 2000:
            raise ValueError("Kriteria produk maksimal 2000 karakter setelah kisaran harga ditambahkan")
        return self

    @property
    def persisted_specs(self) -> str:
        """Kriteria akhir yang disimpan, termasuk kisaran harga dan estimasi IDR."""
        return merge_price_into_specs(
            self.specs,
            self.price_min,
            self.price_max,
            self.currency_code,
        )

    @field_validator("store_url", mode="before")
    @classmethod
    def kosongkan_url_opsional(cls, nilai: object) -> object:
        # String kosong dari FormData diperlakukan sebagai NULL di basis data.
        if isinstance(nilai, str):
            bersih = nilai.strip()
            return bersih or None
        return nilai

    @field_validator("store_url")
    @classmethod
    def batasi_panjang_url(cls, nilai: HttpUrl | None) -> HttpUrl | None:
        if nilai is not None and len(str(nilai)) > 255:
            raise ValueError("URL referensi toko maksimal 255 karakter")
        return nilai


class ReplyCreate(BaseModel):
    """Payload JSON untuk balasan akar atau nested reply (POST /v1/threads/{id}/replies)."""

    model_config = ConfigDict(extra="forbid")

    author_id: int = Field(..., gt=0)
    parent_id: int | None = Field(default=None, gt=0)
    kind: ReplyKind = "review"
    body: str = Field(..., min_length=3, max_length=2000)
    rating: int | None = Field(default=None, ge=1, le=5)

    @field_validator("body")
    @classmethod
    def bersihkan_body(cls, nilai: str) -> str:
        bersih = nilai.strip()
        if len(bersih) < 3:
            raise ValueError("Isi balasan minimal 3 karakter")
        if len(bersih) > 2000:
            raise ValueError("Isi balasan maksimal 2000 karakter")
        return bersih

    @model_validator(mode="after")
    def cek_konsistensi(self) -> "ReplyCreate":
        # Jaga agar aturan aplikasi selaras dengan CHECK constraint di MySQL.
        if self.kind == "review" and self.rating is None:
            raise ValueError("Ulasan (review) wajib menyertakan rating 1 sampai 5")
        if self.kind == "review" and len(self.body) < MIN_REVIEW_REPLY_LEN:
            raise ValueError(
                f"Isi ulasan minimal {MIN_REVIEW_REPLY_LEN} karakter agar membantu pembaca mengambil keputusan"
            )
        if self.kind != "review" and self.rating is not None:
            raise ValueError("Rating hanya boleh diisi untuk jenis ulasan (review)")
        if self.kind == "reply" and self.parent_id is None:
            raise ValueError("Balasan (reply) wajib menyertakan parent_id")
        if self.kind != "reply" and self.parent_id is not None:
            raise ValueError("parent_id hanya boleh diisi untuk balasan (reply)")
        return self


class HiddenGemUpdate(BaseModel):
    """Payload JSON untuk menandai atau melepas sticker Hidden Gem (khusus admin)."""

    model_config = ConfigDict(extra="forbid")

    is_hidden_gem: bool


# ===========================================================================
# BAGIAN 3: Model Keluaran (Response Payload)
# Agregat berasal dari SQL (tidak dihitung ulang di frontend):
# - `total_replies`: Bubbles — seluruh balasan (replies) termasuk balasan bercabang.
# - `review_count` : Judges  — hanya baris dengan `rating IS NOT NULL`.
# - `avg_rating`   : rata-rata rating berbintang (1 desimal).
# ===========================================================================
SLUG_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def buat_slug(teks: str) -> str:
    """Ubah nama kategori bebas menjadi slug URL ASCII lowercase bertanda hubung."""
    kecil = teks.strip().lower()
    diganti = re.sub(r"[^a-z0-9]+", "-", kecil)
    return diganti.strip("-")[:80]


class CategoryPayload(BaseModel):
    """Payload JSON untuk tambah/ubah kategori oleh admin."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(..., min_length=2, max_length=80)
    slug: str | None = Field(default=None, max_length=80)
    criteria_template: str | None = Field(default=None, max_length=1000)
    description: str | None = Field(default=None, max_length=255)

    @field_validator("name")
    @classmethod
    def rapikan_nama(cls, nilai: str) -> str:
        bersih = nilai.strip()
        if len(bersih) < 2:
            raise ValueError("Nama kategori minimal 2 karakter")
        if len(bersih) > 80:
            raise ValueError("Nama kategori maksimal 80 karakter")
        return bersih

    @field_validator("slug", "criteria_template", "description", mode="before")
    @classmethod
    def kosongkan_teks_opsional(cls, nilai: object) -> object:
        if isinstance(nilai, str):
            bersih = nilai.strip()
            return bersih or None
        return nilai

    @field_validator("slug")
    @classmethod
    def validasi_slug(cls, nilai: str | None) -> str | None:
        if nilai is None:
            return None
        normal = nilai.lower()
        if not SLUG_PATTERN.fullmatch(normal):
            raise ValueError("Slug hanya boleh berisi huruf kecil, angka, dan tanda hubung (-)")
        return normal

    @model_validator(mode="after")
    def isi_slug_otomatis(self) -> "CategoryPayload":
        # Buat slug otomatis dari nama jika pengguna tidak mengisinya secara manual.
        if not self.slug:
            otomatis = buat_slug(self.name)
            if not otomatis:
                raise ValueError("Nama kategori harus memuat huruf atau angka untuk membentuk slug")
            self.slug = otomatis
        return self


class UserOut(BaseModel):
    id: int
    display_name: str
    role_label: UserRole
    avatar_key: str
    created_at: datetime


class CurrencyRateOut(BaseModel):
    code: CurrencyCode
    symbol: str
    label: str
    idr_per_unit: str
    rate_date: str
    rate_source: str


class CategoryOut(BaseModel):
    id: int
    name: str
    slug: str
    criteria_template: str | None = None
    description: str | None = None
    thread_count: int = Field(default=0, ge=0)


class ReviewSummary(BaseModel):
    id: int
    category_id: int
    category_name: str
    author_id: int
    author_name: str
    title: str
    kind: ReviewKind
    summary: str
    specs: str | None = None
    image_path: str | None = None
    store_url: str | None = None
    is_hidden_gem: bool = False
    created_at: datetime
    total_replies: int = Field(default=0, ge=0)
    avg_rating: float = Field(default=0.0, ge=0, le=5)
    review_count: int = Field(default=0, ge=0)


class ReviewListOut(BaseModel):
    """Respons terpaginasi `GET /v1/threads` (total mengikuti kategori & filter aktif)."""

    items: list[ReviewSummary]
    total: int = Field(ge=0)
    limit: int = Field(ge=1)
    offset: int = Field(ge=0)
    total_pages: int = Field(ge=1)
    has_more: bool


class ReplyOut(BaseModel):
    id: int
    thread_id: int
    parent_id: int | None = None
    author_id: int
    author_name: str
    author_avatar: str = "default"
    author_role: UserRole = "anggota"
    kind: ReplyKind
    body: str
    rating: int | None = Field(default=None, ge=1, le=5)
    created_at: datetime


class View3DStatus(BaseModel):
    enabled: bool = False
    label: str = ""


class ReviewDetail(ReviewSummary):
    criteria_template: str | None = None
    replies: list[ReplyOut] = Field(default_factory=list)
    # Paginasi diskusi berbasis balasan akar (parent_id NULL); setiap akar membawa seluruh turunannya.
    replies_total: int = Field(default=0, ge=0)
    replies_limit: int = Field(default=DEFAULT_PAGE_LIMIT, ge=1)
    replies_offset: int = Field(default=0, ge=0)
    replies_total_pages: int = Field(default=1, ge=1)
    replies_has_more: bool = False
    view_3d: View3DStatus = Field(default_factory=View3DStatus)

