"""Konfigurasi kurs dan pemformatan harga untuk payload review.

Alur: nilai nominal + kode mata uang -> kurs jual BI bertanggal ->
label mata uang asal dan estimasi Rupiah yang disimpan bersama kriteria review.
"""
from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP
import re

# ===========================================================================
# BAGIAN 1: Kurs Referensi dan Metadata Mata Uang
# ===========================================================================
# Snapshot kurs jual Bank Indonesia, diperbarui 23 Desember 2026:
# https://www.bi.go.id/id/statistik/informasi-kurs/transaksi-bi/default.aspx
# JPY pada sumber tercatat per 100 yen; nilainya dinormalisasi menjadi per 1 yen.
RATE_DATE = "2026-12-23"
RATE_SOURCE = "Bank Indonesia, Kurs Transaksi (kurs jual)"

CURRENCIES = (
    {"code": "IDR", "symbol": "Rp", "label": "Rupiah", "idr_per_unit": Decimal("1")},
    {"code": "USD", "symbol": "$", "label": "Dolar AS", "idr_per_unit": Decimal("18532.20")},
    {"code": "SGD", "symbol": "S$", "label": "Dolar Singapura", "idr_per_unit": Decimal("14244.58")},
    {"code": "MYR", "symbol": "RM", "label": "Ringgit Malaysia", "idr_per_unit": Decimal("4436.72")},
    {"code": "JPY", "symbol": "¥", "label": "Yen Jepang", "idr_per_unit": Decimal("114.7363")},
    {"code": "EUR", "symbol": "€", "label": "Euro", "idr_per_unit": Decimal("19805.36")},
)
CURRENCY_BY_CODE = {item["code"]: item for item in CURRENCIES}


# ===========================================================================
# BAGIAN 2: Konversi Nominal dan Penyusunan Kriteria Tersimpan
# ===========================================================================
def _format_nominal(amount: int, currency_code: str) -> str:
    """Format nominal tanpa pecahan; IDR memakai titik, mata uang lain koma."""
    grouping = "." if currency_code == "IDR" else ","
    digits = f"{amount:,}".replace(",", grouping)
    return f"{CURRENCY_BY_CODE[currency_code]['symbol']}{digits}"


def convert_to_idr(amount: int, currency_code: str) -> int:
    """Hitung Rupiah dengan pembulatan ke satu Rupiah terdekat."""
    rate = CURRENCY_BY_CODE[currency_code]["idr_per_unit"]
    return int((Decimal(amount) * rate).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def merge_price_into_specs(
    specs: str,
    price_min: int | None,
    price_max: int | None,
    currency_code: str,
) -> str:
    """Ganti label harga lama dan simpan nilai asal beserta estimasi IDR."""
    parts = [
        part.strip()
        for part in specs.split("|")
        if part.strip() and not re.match(r"^(kisaran\s*harga|harga)\s*:", part.strip(), re.IGNORECASE)
    ]
    if price_min is None or price_max is None:
        return " | ".join(parts)

    nominal = f"{_format_nominal(price_min, currency_code)} – {_format_nominal(price_max, currency_code)}"
    if currency_code != "IDR":
        rupiah_min = convert_to_idr(price_min, currency_code)
        rupiah_max = convert_to_idr(price_max, currency_code)
        nominal += f" (≈ {_format_nominal(rupiah_min, 'IDR')} – {_format_nominal(rupiah_max, 'IDR')})"
    parts.append(f"Kisaran Harga: {nominal}")
    return " | ".join(parts)


def currency_options() -> list[dict[str, object]]:
    """Keluarkan opsi mata uang dan metadata kurs untuk frontend."""
    return [
        {
            **item,
            "idr_per_unit": format(item["idr_per_unit"], "f"),
            "rate_date": RATE_DATE,
            "rate_source": RATE_SOURCE,
        }
        for item in CURRENCIES
    ]
