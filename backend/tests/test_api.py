"""Pengujian integrasi API Fulas – Forum Ulasan (DB uji terpisah)."""
from __future__ import annotations

import re
from pathlib import Path

import pytest

from config import settings
from db import fetch_one, get_connection

VALID_THREAD = {
    "category_id": "1",
    "author_id": "1",
    "title": "Speaker Portabel Uji Integrasi",
    "kind": "review",
    "summary": "Ringkasan thread pengujian integrasi end-to-end.",
    "specs": "Dimensi: 12 x 8 cm | Berat: 450 g | Daya: 10 W",
    "store_url": "https://example.com/toko/speaker",
}

SEED_UPLOAD_DIR = Path(__file__).resolve().parents[1] / "uploads" / "seed"
ADMIN_HEADERS = {"X-User-Id": "4"}  # Admin_Forum
MEMBER_HEADERS = {"X-User-Id": "1"}  # Budi_Tech (anggota)


def buat_thread(client, headers=None, **overrides):
    data = {**VALID_THREAD, **overrides}
    hdrs = MEMBER_HEADERS if headers is None else headers
    return client.post("/v1/threads", data=data, headers=hdrs)


def hitung_baris(table: str, where: str = "", params: tuple = ()) -> int:
    connection = get_connection()
    try:
        if where:
            row = fetch_one(connection, f"SELECT COUNT(*) AS total FROM {table} WHERE {where}", params)
        else:
            row = fetch_one(connection, f"SELECT COUNT(*) AS total FROM {table}")
        return int(row["total"])
    finally:
        connection.close()


# ---------------------------------------------------------------------------
# Meta & health
# ---------------------------------------------------------------------------
def test_health_dan_meta(client):
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["database"] == "ok"

    users = client.get("/v1/users")
    assert users.status_code == 200
    data_users = users.json()
    # Alias kompatibilitas lama tetap mengembalikan payload identik.
    assert client.get("/v1/mock-users").json() == data_users
    assert [u["display_name"] for u in data_users] == [
        "Budi_Tech",
        "Sari_Kos",
        "Rian_Kuliner",
        "Admin_Forum",
        "Dewi_Rumah",
    ]
    assert [u["role_label"] for u in data_users] == [
        "anggota",
        "anggota",
        "anggota",
        "admin",
        "anggota",
    ]
    assert {u["role_label"] for u in data_users} == {"anggota", "admin"}
    assert set(data_users[0]) >= {"id", "display_name", "role_label", "avatar_key", "created_at"}

    categories = client.get("/v1/categories")
    assert categories.status_code == 200
    data_categories = categories.json()
    assert [c["name"] for c in data_categories] == [
        "Elektronik",
        "Kuliner",
        "Keperluan Rumah Tangga / Alat Praktis",
    ]
    assert all(c["thread_count"] == 2 for c in data_categories)
    assert all(c["criteria_template"] for c in data_categories)

    currencies = client.get("/v1/currencies")
    assert currencies.status_code == 200
    kurs = {item["code"]: item for item in currencies.json()}
    assert set(kurs) == {"IDR", "USD", "SGD", "MYR", "JPY", "EUR"}
    assert kurs["USD"]["rate_source"] == "Bank Indonesia, Kurs Transaksi (kurs jual)"
    assert kurs["JPY"]["idr_per_unit"] == "114.7363"


# ---------------------------------------------------------------------------
# Kelola kategori (khusus admin: tambah, ubah, hapus)
# ---------------------------------------------------------------------------
def test_kelola_kategori_khusus_admin(client):
    payload = {
        "name": "  Hobi & Olahraga  ",
        "description": "Peralatan olahraga dan perlengkapan hobi harian.",
        "criteria_template": "Ukuran | Berat | Material",
    }

    # Tamu (401) dan anggota (403) tidak boleh menambah, mengubah, atau menghapus kategori.
    assert client.post("/v1/categories", json=payload).status_code == 401
    assert client.post("/v1/categories", json=payload, headers=MEMBER_HEADERS).status_code == 403
    assert client.put("/v1/categories/1", json=payload, headers=MEMBER_HEADERS).status_code == 403
    assert client.delete("/v1/categories/1", headers=MEMBER_HEADERS).status_code == 403
    assert hitung_baris("categories") == 3

    # Validasi input: nama terlalu pendek atau slug invalid -> 422.
    assert client.post("/v1/categories", json={"name": "A"}, headers=ADMIN_HEADERS).status_code == 422
    assert (
        client.post(
            "/v1/categories",
            json={"name": "Valid", "slug": "Slug Salah!"},
            headers=ADMIN_HEADERS,
        ).status_code
        == 422
    )

    # Admin berhasil membuat kategori baru (slug dibuat otomatis).
    created = client.post("/v1/categories", json=payload, headers=ADMIN_HEADERS)
    assert created.status_code == 201, created.text
    cat = created.json()
    assert cat["name"] == "Hobi & Olahraga"
    assert cat["slug"] == "hobi-olahraga"
    assert cat["thread_count"] == 0
    assert hitung_baris("categories") == 4

    # Duplikat nama/slug -> 409.
    assert client.post("/v1/categories", json=payload, headers=ADMIN_HEADERS).status_code == 409

    # Admin memperbarui kategori.
    updated = client.put(
        f"/v1/categories/{cat['id']}",
        json={
            "name": "Hobi & Outdoor",
            "slug": "hobi-outdoor",
            "description": "Perlengkapan aktivitas luar ruang.",
            "criteria_template": "Dimensi | Berat | Ketahanan Air",
        },
        headers=ADMIN_HEADERS,
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["name"] == "Hobi & Outdoor"
    assert updated.json()["slug"] == "hobi-outdoor"

    # Kategori yang masih punya review aktif tidak boleh dihapus -> 409.
    assert client.delete("/v1/categories/1", headers=ADMIN_HEADERS).status_code == 409
    assert hitung_baris("categories") == 4

    # Kategori kosong dapat dihapus -> 204.
    assert client.delete(f"/v1/categories/{cat['id']}", headers=ADMIN_HEADERS).status_code == 204
    assert hitung_baris("categories") == 3
    assert client.delete(f"/v1/categories/{cat['id']}", headers=ADMIN_HEADERS).status_code == 404


def test_cors_put_dan_delete_kategori(client):
    preflight = client.options(
        "/v1/categories/1",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "PUT",
            "Access-Control-Request-Headers": "content-type,x-user-id",
        },
    )
    assert preflight.status_code == 200
    assert "PUT" in preflight.headers.get("access-control-allow-methods", "")
    assert "DELETE" in preflight.headers.get("access-control-allow-methods", "")


# ---------------------------------------------------------------------------
# Daftar & detail thread
# ---------------------------------------------------------------------------
def test_daftar_thread_dan_filter_kategori(client):
    semua = client.get("/v1/threads")
    assert semua.status_code == 200
    payload = semua.json()
    data = payload["items"]
    assert len(data) == 6
    assert payload["total"] == 6
    assert payload["limit"] == 10 and payload["offset"] == 0
    assert payload["total_pages"] == 1 and payload["has_more"] is False
    # Urut dari yang terbaru.
    assert data[0]["id"] == 6
    assert data[-1]["id"] == 1

    monitor = next(t for t in data if t["id"] == 1)
    assert monitor["avg_rating"] == 4.3
    assert monitor["review_count"] == 3
    assert monitor["total_replies"] == 6
    assert monitor["author_name"] == "Admin_Forum"

    mie = next(t for t in data if t["id"] == 4)
    assert mie["avg_rating"] == 0.0
    assert mie["review_count"] == 0
    assert mie["total_replies"] == 3

    kuliner_res = client.get("/v1/threads", params={"category_id": 2})
    assert kuliner_res.status_code == 200
    kuliner = kuliner_res.json()
    assert kuliner["total"] == 2 and len(kuliner["items"]) == 2
    assert all(t["category_id"] == 2 for t in kuliner["items"])
    assert {t["id"] for t in kuliner["items"]} == {3, 4}

    kosong = client.get("/v1/threads", params={"category_id": 999})
    assert kosong.status_code == 200
    assert kosong.json()["items"] == []
    assert kosong.json()["total"] == 0 and kosong.json()["total_pages"] == 1

    assert client.get("/v1/threads", params={"category_id": 0}).status_code == 422
    assert client.get("/v1/threads", params={"category_id": "abc"}).status_code == 422


def test_filter_jenis_thread_kind(client):
    review = client.get("/v1/threads", params={"kind": "review"})
    assert review.status_code == 200
    data_review = review.json()["items"]
    assert {t["id"] for t in data_review} == {1, 2, 3, 5}
    assert all(t["kind"] == "review" for t in data_review)

    tanya = client.get("/v1/threads", params={"kind": "tanya"}).json()
    assert [t["id"] for t in tanya["items"]] == [4]
    assert tanya["total"] == 1

    info = client.get("/v1/threads", params={"kind": "info"}).json()
    assert [t["id"] for t in info["items"]] == [6]
    assert info["total"] == 1

    # Kombinasi kategori + jenis topik.
    kuliner_review = client.get("/v1/threads", params={"category_id": 2, "kind": "review"}).json()
    assert [t["id"] for t in kuliner_review["items"]] == [3]
    elektronik_tanya = client.get("/v1/threads", params={"category_id": 1, "kind": "tanya"}).json()
    assert elektronik_tanya["items"] == [] and elektronik_tanya["total"] == 0

    # Agregat tetap dari server dan tidak terpengaruh filter.
    monitor = next(t for t in data_review if t["id"] == 1)
    assert monitor["avg_rating"] == 4.3
    assert monitor["review_count"] == 3
    assert monitor["total_replies"] == 6

    for kind in ("reply", "ngawur", "", "REVIEW", "review' OR '1'='1"):
        response = client.get("/v1/threads", params={"kind": kind})
        assert response.status_code == 422, f"kind={kind!r}: {response.text}"


def test_pencarian_urutan_dan_hidden_gem(client):
    # Pencarian judul/ringkasan: case-insensitive & spasi tepi diabaikan.
    monitor = client.get("/v1/threads", params={"search": "  MONITOR  "}).json()
    assert [t["id"] for t in monitor["items"]] == [1]
    assert monitor["total"] == 1

    layar = client.get("/v1/threads", params={"search": "layar kerja"}).json()
    assert [t["id"] for t in layar["items"]] == [1]

    mie = client.get("/v1/threads", params={"search": "mie"}).json()
    assert [t["id"] for t in mie["items"]] == [4]

    # Spasi saja dianggap tidak aktif (tidak menyaring apa pun).
    kosong_spasi = client.get("/v1/threads", params={"search": "   "}).json()
    assert kosong_spasi["total"] == 6

    # Wildcard LIKE dari pengguna diperlakukan sebagai teks literal.
    assert client.get("/v1/threads", params={"search": "%"}).json()["total"] == 0
    assert client.get("/v1/threads", params={"search": "_"}).json()["total"] == 0

    buat_thread(
        client,
        title="Diskon 50% Spesial Akhir Tahun",
        summary="Topik uji pencarian dengan tanda persen dan garis bawah _ literal.",
    )
    persen = client.get("/v1/threads", params={"search": "50%"}).json()
    assert [t["title"] for t in persen["items"]] == ["Diskon 50% Spesial Akhir Tahun"]
    assert client.get("/v1/threads", params={"search": "%"}).json()["total"] == 1
    assert [t["id"] for t in client.get("/v1/threads", params={"search": "_"}).json()["items"]] == [7]
    # Alias `q` tetap melayani pencarian yang sama.
    assert client.get("/v1/threads", params={"q": "monitor"}).json()["total"] == 1
    # Pencarian terlalu panjang ditolak validasi FastAPI.
    assert client.get("/v1/threads", params={"search": "x" * 101}).status_code == 422

    # Urutan waktu Ascending / Descending (default desc) dengan tie-breaker id.
    desc = client.get("/v1/threads").json()
    assert [t["id"] for t in desc["items"]] == [7, 6, 5, 4, 3, 2, 1]
    asc = client.get("/v1/threads", params={"sort": "asc"}).json()
    assert [t["id"] for t in asc["items"]] == [1, 2, 3, 4, 5, 6, 7]
    for sort_salah in ("naik", "DESC", "", "created_at; DROP TABLE threads"):
        assert client.get("/v1/threads", params={"sort": sort_salah}).status_code == 422

    # Filter Hidden Gem: seed menandai thread 3 & 5.
    gem = client.get("/v1/threads", params={"hidden_gem": "true"}).json()
    assert [t["id"] for t in gem["items"]] == [5, 3]
    assert gem["total"] == 2
    assert all(t["is_hidden_gem"] is True for t in gem["items"])
    assert [t["id"] for t in client.get("/v1/threads", params={"hidden_gem": 1}).json()["items"]] == [5, 3]

    non_gem = client.get("/v1/threads", params={"hidden_gem": "false"}).json()
    assert [t["id"] for t in non_gem["items"]] == [7, 6, 4, 2, 1]
    assert client.get("/v1/threads", params={"hidden_gem": "mungkin"}).status_code == 422

    # Kombinasi filter.
    kuliner_gem = client.get("/v1/threads", params={"category_id": 2, "hidden_gem": "true"}).json()
    assert [t["id"] for t in kuliner_gem["items"]] == [3]
    assert (
        client.get(
            "/v1/threads",
            params={"category_id": 2, "hidden_gem": "true", "kind": "tanya"},
        ).json()["total"]
        == 0
    )
    assert client.get("/v1/threads", params={"search": "rak", "hidden_gem": "true"}).json()["items"][0]["id"] == 5


def test_paginasi_daftar_thread(client):
    halaman1 = client.get("/v1/threads", params={"limit": 2, "offset": 0}).json()
    assert [t["id"] for t in halaman1["items"]] == [6, 5]
    assert halaman1["total"] == 6 and halaman1["total_pages"] == 3
    assert halaman1["limit"] == 2 and halaman1["offset"] == 0 and halaman1["has_more"] is True

    halaman2 = client.get("/v1/threads", params={"limit": 2, "offset": 2}).json()
    assert [t["id"] for t in halaman2["items"]] == [4, 3]
    assert halaman2["has_more"] is True

    halaman3 = client.get("/v1/threads", params={"limit": 2, "offset": 4}).json()
    assert [t["id"] for t in halaman3["items"]] == [2, 1]
    assert halaman3["has_more"] is False

    # Offset di luar jangkauan mengembalikan halaman kosong dengan metadata tetap benar.
    lewat = client.get("/v1/threads", params={"limit": 2, "offset": 6}).json()
    assert lewat["items"] == []
    assert lewat["total"] == 6 and lewat["total_pages"] == 3 and lewat["has_more"] is False

    # Ascending ikut terpaginasi.
    asc1 = client.get("/v1/threads", params={"limit": 2, "offset": 0, "sort": "asc"}).json()
    asc3 = client.get("/v1/threads", params={"limit": 2, "offset": 4, "sort": "asc"}).json()
    assert [t["id"] for t in asc1["items"]] == [1, 2]
    assert [t["id"] for t in asc3["items"]] == [5, 6]

    # Total mengikuti filter: hanya 4 thread review -> 2 halaman @2.
    review = client.get("/v1/threads", params={"kind": "review", "limit": 2, "offset": 0}).json()
    assert review["total"] == 4 and review["total_pages"] == 2 and review["has_more"] is True
    assert [t["id"] for t in review["items"]] == [5, 3]
    review_hal2 = client.get("/v1/threads", params={"kind": "review", "limit": 2, "offset": 2}).json()
    assert [t["id"] for t in review_hal2["items"]] == [2, 1]
    assert review_hal2["has_more"] is False

    # Gabungan semua halaman = seluruh data tanpa duplikat.
    terkumpul = []
    for offset in (0, 2, 4):
        terkumpul.extend(t["id"] for t in client.get("/v1/threads", params={"limit": 2, "offset": offset}).json()["items"])
    assert terkumpul == [6, 5, 4, 3, 2, 1]

    # Determinisme saat created_at sama: tie-breaker id DESC / ASC.
    connection = get_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute("UPDATE threads SET created_at = %s WHERE id IN (1, 2)", ("2026-01-01 00:00:00",))
        connection.commit()
    finally:
        connection.close()
    desc_sama = client.get("/v1/threads").json()["items"]
    asc_sama = client.get("/v1/threads", params={"sort": "asc"}).json()["items"]
    assert [t["id"] for t in desc_sama] == [6, 5, 4, 3, 2, 1]
    assert [t["id"] for t in asc_sama] == [1, 2, 3, 4, 5, 6]

    # Validasi limit/offset oleh FastAPI.
    for params in (
        {"limit": 0},
        {"limit": -1},
        {"limit": 51},
        {"limit": "abc"},
        {"offset": -1},
        {"offset": "abc"},
    ):
        response = client.get("/v1/threads", params=params)
        assert response.status_code == 422, f"{params}: {response.text}"


def test_detail_thread_kriteria_dan_placeholder_3d(client):
    response = client.get("/v1/threads/1")
    assert response.status_code == 200
    detail = response.json()
    assert detail["title"] == "Monitor 24 Inch IPS untuk Meja Kos"
    assert detail["criteria_template"].startswith("Dimensi (P x L x T)")
    assert "Dimensi: 54 x 18 x 41 cm" in detail["specs"]
    assert detail["image_path"] == "/uploads/seed/monitor-meja.webp"
    assert detail["avg_rating"] == 4.3
    assert detail["review_count"] == 3
    assert detail["total_replies"] == 6
    assert len(detail["replies"]) == 6
    # Paginasi diskusi: 3 balasan akar (semua turunannya ikut di halaman yang sama).
    assert detail["replies_total"] == 3
    assert detail["replies_limit"] == 10 and detail["replies_offset"] == 0
    assert detail["replies_total_pages"] == 1 and detail["replies_has_more"] is False
    assert detail["view_3d"] == {"enabled": False, "label": ""}
    assert detail["is_hidden_gem"] is False
    # Semua thread seed wajib memiliki kriteria.
    for thread_id in range(1, 7):
        t = client.get(f"/v1/threads/{thread_id}").json()
        assert t["specs"], f"thread {thread_id} tidak punya specs"

    hilang = client.get("/v1/threads/99999")
    assert hilang.status_code == 404
    assert client.get("/v1/threads/0").status_code == 422
    assert client.get("/v1/threads/abc").status_code == 422


def test_paginasi_detail_thread_dan_bubbles_penuh(client):
    thread = buat_thread(client, title="Thread Uji Paginasi Diskusi").json()
    tid = thread["id"]
    roots = []
    for nomor in range(1, 13):
        dibuat = client.post(
            f"/v1/threads/{tid}/replies",
            json={
                "author_id": 1,
                "parent_id": None,
                "kind": "info",
                "body": f"Informasi diskusi nomor {nomor:02d} untuk uji paginasi.",
            },
            headers=MEMBER_HEADERS,
        )
        assert dibuat.status_code == 201, dibuat.text
        roots.append(dibuat.json()["id"])

    # Balasan bertingkat pada akar pertama (harus ikut halaman 1).
    balas1 = client.post(
        f"/v1/threads/{tid}/replies",
        json={"author_id": 2, "parent_id": roots[0], "kind": "reply", "body": "Balasan level satu pada akar pertama."},
        headers={"X-User-Id": "2"},
    ).json()
    balas2 = client.post(
        f"/v1/threads/{tid}/replies",
        json={"author_id": 3, "parent_id": balas1["id"], "kind": "reply", "body": "Balasan level dua pada akar pertama."},
        headers={"X-User-Id": "3"},
    ).json()
    # Balasan pada akar terakhir (harus ikut halaman 2).
    balas3 = client.post(
        f"/v1/threads/{tid}/replies",
        json={"author_id": 2, "parent_id": roots[11], "kind": "reply", "body": "Balasan pada akar terakhir."},
        headers={"X-User-Id": "2"},
    ).json()

    total_bubbles = 15  # 12 akar + 3 balasan bercabang

    halaman1 = client.get(f"/v1/threads/{tid}").json()
    assert halaman1["replies_total"] == 12
    assert halaman1["replies_total_pages"] == 2
    assert halaman1["replies_has_more"] is True
    assert halaman1["replies_limit"] == 10 and halaman1["replies_offset"] == 0
    # Bubbles dihitung dari seluruh replies (termasuk halaman lain & turunan).
    assert halaman1["total_replies"] == total_bubbles
    assert halaman1["review_count"] == 0 and halaman1["avg_rating"] == 0.0
    ids_hal1 = {item["id"] for item in halaman1["replies"]}
    assert ids_hal1 == set(roots[:10]) | {balas1["id"], balas2["id"]}
    assert [item["id"] for item in halaman1["replies"] if item["parent_id"] is None] == roots[:10]
    assert roots[10] not in ids_hal1 and roots[11] not in ids_hal1

    halaman2 = client.get(f"/v1/threads/{tid}", params={"limit": 10, "offset": 10}).json()
    assert halaman2["replies_total"] == 12 and halaman2["replies_total_pages"] == 2
    assert halaman2["replies_has_more"] is False and halaman2["replies_offset"] == 10
    assert halaman2["total_replies"] == total_bubbles
    assert [item["id"] for item in halaman2["replies"]] == [roots[10], roots[11], balas3["id"]]

    # Limit 5 -> 3 halaman; halaman tengah tidak membawa balasan akar pertama.
    tengah = client.get(f"/v1/threads/{tid}", params={"limit": 5, "offset": 5}).json()
    assert tengah["replies_total_pages"] == 3 and tengah["replies_has_more"] is True
    assert [item["id"] for item in tengah["replies"]] == roots[5:10]
    assert tengah["total_replies"] == total_bubbles

    # Offset di luar jangkauan -> replies kosong, agregat tetap penuh.
    lewat = client.get(f"/v1/threads/{tid}", params={"limit": 50, "offset": 100}).json()
    assert lewat["replies"] == []
    assert lewat["replies_total"] == 12 and lewat["total_replies"] == total_bubbles
    assert lewat["replies_total_pages"] == 1 and lewat["replies_has_more"] is False

    # Thread tanpa balasan -> metadata paginasi tetap aman.
    kosong = buat_thread(client, title="Thread Tanpa Balasan untuk Paginasi").json()
    detail_kosong = client.get(f"/v1/threads/{kosong['id']}").json()
    assert detail_kosong["replies"] == [] and detail_kosong["replies_total"] == 0
    assert detail_kosong["replies_total_pages"] == 1 and detail_kosong["replies_has_more"] is False
    assert detail_kosong["total_replies"] == 0

    # Validasi limit/offset pada detail oleh FastAPI.
    for params in ({"limit": 0}, {"limit": 51}, {"limit": "abc"}, {"offset": -1}, {"offset": "abc"}):
        response = client.get(f"/v1/threads/{tid}", params=params)
        assert response.status_code == 422, f"{params}: {response.text}"


# ---------------------------------------------------------------------------
# Upload gambar & pembuatan thread
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("ext", [".jpg", ".jpeg", ".png", ".webp", ".JPG"])
def test_buat_thread_dengan_gambar_valid(client, ext):
    isi = (SEED_UPLOAD_DIR / "tws-earbud.webp").read_bytes()
    response = client.post(
        "/v1/threads",
        data={**VALID_THREAD, "title": "  Produk dengan Lampiran Gambar  ", "store_url": "   "},
        files={"image": (f"foto-produk{ext}", isi, "application/octet-stream")},
        headers=MEMBER_HEADERS,
    )
    assert response.status_code == 201, response.text
    thread = response.json()
    assert thread["title"] == "Produk dengan Lampiran Gambar"
    assert thread["store_url"] is None
    assert thread["category_name"] == "Elektronik"
    assert thread["author_name"] == "Budi_Tech"
    assert thread["avg_rating"] == 0.0
    assert thread["review_count"] == 0
    assert thread["total_replies"] == 0
    assert thread["replies"] == []
    assert thread["view_3d"]["enabled"] is False

    image_path = thread["image_path"]
    assert re.fullmatch(r"/uploads/[0-9a-f]{32}\.(jpg|jpeg|png|webp)", image_path)
    file_on_disk = settings.upload_dir / Path(image_path).name
    assert file_on_disk.exists()
    assert file_on_disk.read_bytes() == isi

    # File dapat diakses lewat mount statis /uploads.
    static = client.get(image_path)
    assert static.status_code == 200
    assert static.content == isi
    assert static.headers["content-type"].startswith("image/")

    # Data benar-benar tersimpan di MySQL.
    assert hitung_baris("threads") == 7
    assert hitung_baris("threads", "id = %s", (thread["id"],)) == 1


def test_buat_thread_tanpa_gambar_dan_store_url_valid(client):
    response = buat_thread(
        client,
        title="  Thread Tanpa Gambar  ",
        summary="  Ringkasan dengan spasi di tepi yang harus dibersihkan.  ",
        specs="  Dimensi: 10 cm | Berat: 200 g  ",
        store_url="https://example.com/produk",
    )
    assert response.status_code == 201, response.text
    data = response.json()
    assert data["title"] == "Thread Tanpa Gambar"
    assert data["summary"].startswith("Ringkasan dengan spasi")
    assert data["summary"].endswith("dibersihkan.")
    assert data["specs"] == "Dimensi: 10 cm | Berat: 200 g"
    assert data["image_path"] is None
    assert data["store_url"].rstrip("/") == "https://example.com/produk"


def test_kisaran_harga_dikonversi_dan_disimpan_sebagai_kriteria(client):
    response = buat_thread(
        client,
        price_min="10",
        price_max="15",
        currency_code="USD",
        specs="Dimensi: 12 x 8 cm | Kisaran Harga: nilai lama",
    )

    assert response.status_code == 201, response.text
    specs = response.json()["specs"]
    assert specs == "Dimensi: 12 x 8 cm | Kisaran Harga: $10 – $15 (≈ Rp185.322 – Rp277.983)"


@pytest.mark.parametrize(
    "overrides",
    [
        {"price_min": "10"},
        {"price_max": "15"},
        {"price_min": "16", "price_max": "15"},
        {"price_min": "0", "price_max": "15"},
        {"price_min": "10", "price_max": "15", "currency_code": "XXX"},
        {"price_min": "100000000000", "price_max": "100000000001"},
        {"specs": "x" * 2000, "price_min": "1", "price_max": "2"},
    ],
)
def test_kisaran_harga_tidak_valid_ditolak(client, overrides):
    before = hitung_baris("threads")
    response = buat_thread(client, **overrides)

    assert response.status_code == 422, response.text
    assert hitung_baris("threads") == before


@pytest.mark.parametrize(
    ("overrides", "expected"),
    [
        ({"title": "   "}, 422),
        ({"title": "AB"}, 422),
        ({"summary": "   "}, 422),
        ({"summary": "abc"}, 422),
        ({"summary": "Terlalu singkat."}, 422),
        ({"specs": "  "}, 422),
        ({"kind": "ngawur"}, 422),
        ({"store_url": "javascript:alert(1)"}, 422),
        ({"store_url": "bukan-url"}, 422),
        ({"category_id": "0"}, 422),
        ({"author_id": "-2"}, 422),
        ({"author_id": "abc"}, 422),
        ({"category_id": "999"}, 400),
        ({"author_id": "999"}, 403),
    ],
)
def test_buat_thread_input_tidak_valid_ditolak(client, overrides, expected):
    before_threads = hitung_baris("threads")
    before_files = list(settings.upload_dir.iterdir())
    response = buat_thread(client, **overrides)
    assert response.status_code == expected, response.text
    assert hitung_baris("threads") == before_threads
    assert list(settings.upload_dir.iterdir()) == before_files


def test_ringkasan_review_maksimal_10000_karakter(client):
    # Tepat 10.000 karakter diterima, termasuk teks multibyte utf8mb4 (10.000 emoji = 40.000 byte).
    for isi in ("a" * 10000, "😀" * 10000):
        response = buat_thread(client, summary=isi)
        assert response.status_code == 201, response.text
        assert len(response.json()["summary"]) == 10000

    # 10.001 karakter ditolak tanpa menulis baris baru.
    before = hitung_baris("threads")
    ditolak = buat_thread(client, summary="a" * 10001)
    assert ditolak.status_code == 422, ditolak.text
    assert "10000" in ditolak.text
    assert hitung_baris("threads") == before


def test_upload_menolak_ekstensi_salah_ukuran_berlebih_dan_kosong(client):
    before_files = set(settings.upload_dir.iterdir())
    before_threads = hitung_baris("threads")

    for filename, content in (
        ("virus.txt", b"bukan gambar"),
        ("animasi.gif", b"GIF89a"),
        ("tanpa-ekstensi", b"data"),
        ("kosong.png", b""),
        ("besar.png", b"0" * (settings.max_upload_bytes + 1)),
    ):
        response = client.post(
            "/v1/threads",
            data=VALID_THREAD,
            files={"image": (filename, content, "application/octet-stream")},
            headers=MEMBER_HEADERS,
        )
        assert response.status_code == 400, f"{filename}: {response.text}"

    # Tidak ada file atau baris DB yang tertulis saat validasi gagal.
    assert set(settings.upload_dir.iterdir()) == before_files
    assert hitung_baris("threads") == before_threads

    # Tepat 2 MB masih diperbolehkan.
    pas = client.post(
        "/v1/threads",
        data={**VALID_THREAD, "title": "Thread Gambar Tepat 2 MB"},
        files={"image": ("pas.png", b"x" * settings.max_upload_bytes, "image/png")},
        headers=MEMBER_HEADERS,
    )
    assert pas.status_code == 201, pas.text
    assert (settings.upload_dir / Path(pas.json()["image_path"]).name).stat().st_size == settings.max_upload_bytes


# ---------------------------------------------------------------------------
# Balasan (replies), rating, nested reply
# ---------------------------------------------------------------------------
def test_ulasan_berbintang_dan_agregasi_rating_server(client):
    # Thread 4 (Kuliner) seed-nya belum punya ulasan bintang.
    awal = client.get("/v1/threads/4").json()
    assert awal["avg_rating"] == 0.0 and awal["review_count"] == 0 and awal["total_replies"] == 3

    review1 = client.post(
        "/v1/threads/4/replies",
        json={
            "author_id": 1,
            "parent_id": None,
            "kind": "review",
            "body": "  PROS: Pedasnya pas dan aroma bumbunya sedap.\nCONS: Porsi bumbu agak berlebih.  ",
            "rating": 5,
        },
        headers=MEMBER_HEADERS,
    )
    assert review1.status_code == 201, review1.text
    ulasan1 = review1.json()
    assert ulasan1["parent_id"] is None
    assert ulasan1["rating"] == 5
    assert ulasan1["author_name"] == "Budi_Tech"
    assert ulasan1["author_avatar"] == "pixel_dev"
    assert review1.json()["body"].startswith("PROS: Pedasnya pas dan aroma")

    review2 = client.post(
        "/v1/threads/4/replies",
        json={
            "author_id": 3,
            "parent_id": None,
            "kind": "review",
            "body": "PROS: Harga ramah di kantong mahasiswa.\nCONS: Kuah dan mie terlalu berminyak.",
            "rating": 2,
        },
        headers={"X-User-Id": "3"},
    )
    assert review2.status_code == 201

    # Balasan & info tidak boleh memengaruhi rata-rata/jumlah ulasan.
    reply = client.post(
        "/v1/threads/4/replies",
        json={
            "author_id": 2,
            "parent_id": ulasan1["id"],
            "kind": "reply",
            "body": "Setuju, minta bumbu dipisah ya.",
            "rating": None,
        },
        headers={"X-User-Id": "2"},
    )
    assert reply.status_code == 201
    assert reply.json()["parent_id"] == ulasan1["id"]
    assert reply.json()["rating"] is None

    info = client.post(
        "/v1/threads/4/replies",
        json={"author_id": 4, "kind": "info", "body": "Info tambahan untuk pembeli."},
        headers=ADMIN_HEADERS,
    )
    assert info.status_code == 201

    detail = client.get("/v1/threads/4").json()
    assert detail["avg_rating"] == 3.5
    assert detail["review_count"] == 2
    assert detail["total_replies"] == 7
    assert len(detail["replies"]) == 7

    # Daftar thread memakai agregasi server yang sama.
    daftar = client.get("/v1/threads", params={"category_id": 2}).json()
    mie = next(t for t in daftar["items"] if t["id"] == 4)
    assert mie["avg_rating"] == 3.5
    assert mie["review_count"] == 2
    assert mie["total_replies"] == 7


@pytest.mark.parametrize(
    "payload",
    [
        {"author_id": 1, "parent_id": None, "kind": "review", "body": "PROS: Bagus banget.", "rating": 5},
        {"author_id": 1, "parent_id": None, "kind": "review", "body": "   ", "rating": 5},
        {"author_id": 1, "parent_id": None, "kind": "review", "body": "Isi ulasan valid", "rating": None},
        {"author_id": 1, "parent_id": None, "kind": "review", "body": "Isi ulasan valid", "rating": 0},
        {"author_id": 1, "parent_id": None, "kind": "review", "body": "Isi ulasan valid", "rating": 6},
        {"author_id": 1, "parent_id": 1, "kind": "review", "body": "Isi ulasan valid", "rating": 4},
        {"author_id": 1, "parent_id": 1, "kind": "reply", "body": "Balasan valid", "rating": 4},
        {"author_id": 1, "parent_id": None, "kind": "reply", "body": "Balasan valid", "rating": None},
        {"author_id": 1, "parent_id": None, "kind": "info", "body": "Info valid", "rating": 3},
        {"author_id": 1, "parent_id": None, "kind": "info", "body": "ab", "rating": None},
        {"author_id": 0, "parent_id": None, "kind": "info", "body": "Info valid", "rating": None},
        {"author_id": 1, "parent_id": -1, "kind": "reply", "body": "Balasan valid", "rating": None},
        {"author_id": 1, "parent_id": None, "kind": "review", "body": "Isi ulasan valid", "rating": 4, "is_admin": True},
        {"author_id": 1, "parent_id": None, "kind": "info"},
    ],
)
def test_reply_input_tidak_valid_422(client, payload):
    before = hitung_baris("replies")
    response = client.post("/v1/threads/1/replies", json=payload, headers=MEMBER_HEADERS)
    assert response.status_code == 422, response.text
    assert hitung_baris("replies") == before


def test_reply_validasi_referensi_dan_parent(client):
    before = hitung_baris("replies")
    payload_reply = {"author_id": 1, "parent_id": 99999, "kind": "reply", "body": "Balasan valid", "rating": None}
    r = client.post("/v1/threads/1/replies", json=payload_reply, headers=MEMBER_HEADERS)
    assert r.status_code == 400
    assert "induk" in r.json()["detail"].lower()

    # Balasan id 15 milik review 4, tidak boleh dijadikan induk di review 1.
    r = client.post(
        "/v1/threads/1/replies",
        json={"author_id": 1, "parent_id": 15, "kind": "reply", "body": "Balasan lintas review", "rating": None},
        headers=MEMBER_HEADERS,
    )
    assert r.status_code == 400
    assert "review yang sama" in r.json()["detail"]

    # Penyamaran author_id berbeda dari header X-User-Id wajib ditolak (403).
    r = client.post(
        "/v1/threads/1/replies",
        json={"author_id": 999, "parent_id": None, "kind": "info", "body": "Info dari user berbeda.", "rating": None},
        headers=MEMBER_HEADERS,
    )
    assert r.status_code == 403

    r = client.post(
        "/v1/threads/99999/replies",
        json={"author_id": 1, "parent_id": None, "kind": "info", "body": "Info di review hilang.", "rating": None},
        headers=MEMBER_HEADERS,
    )
    assert r.status_code == 404
    assert hitung_baris("replies") == before


# ---------------------------------------------------------------------------
# Hapus & cascade (khusus admin)
# ---------------------------------------------------------------------------
def test_moderasi_hanya_admin(client):
    # Tamu (tanpa identitas / identitas tidak dikenal) ditolak pada operasi tulis & hapus (401).
    assert client.post("/v1/threads", data=VALID_THREAD).status_code == 401
    assert client.post(
        "/v1/threads/1/replies",
        json={"author_id": 1, "kind": "info", "body": "Tamu tidak boleh menulis."},
    ).status_code == 401
    assert client.delete("/v1/threads/1").status_code == 401
    assert client.delete("/v1/replies/1").status_code == 401
    assert client.delete("/v1/threads/1", headers={"X-User-Id": "999"}).status_code == 401
    assert client.delete("/v1/threads/1", headers={"X-User-Id": "abc"}).status_code == 422

    # Anggota tidak boleh menghapus review maupun balasan.
    for path in ("/v1/threads/1", "/v1/replies/1"):
        ditolak = client.delete(path, headers=MEMBER_HEADERS)
        assert ditolak.status_code == 403
        assert "admin" in ditolak.json()["detail"].lower()
    assert hitung_baris("threads") == 6
    assert hitung_baris("replies") == 25

    # Anggota tidak boleh menyamar sebagai author_id lain.
    assert buat_thread(client, headers=MEMBER_HEADERS, author_id="2").status_code == 403

    # Anggota tetap boleh membuat review dan berkomentar dengan identitas sendiri.
    dibuat = buat_thread(client, title="Review Anggota Tetap Boleh")
    assert dibuat.status_code == 201
    komentar = client.post(
        "/v1/threads/1/replies",
        json={"author_id": 1, "kind": "info", "body": "Komentar anggota tetap boleh."},
        headers=MEMBER_HEADERS,
    )
    assert komentar.status_code == 201
    assert hitung_baris("replies") == 26

    # Admin boleh menghapus balasan (cascade turunannya) dan thread.
    hapus_reply = client.delete("/v1/replies/1", headers=ADMIN_HEADERS)
    assert hapus_reply.status_code == 204
    assert hapus_reply.content == b""
    # Balasan 1 + turunan 2,3,4 terhapus; tersisa 26 - 4 = 22.
    assert hitung_baris("replies") == 22

    hapus_thread = client.delete("/v1/threads/6", headers=ADMIN_HEADERS)
    assert hapus_thread.status_code == 204
    # Thread 6 punya balasan 22-25 (4 balasan) -> 22 - 4 = 18.
    assert hitung_baris("threads", "id = %s", (6,)) == 0
    assert hitung_baris("replies") == 18
    assert client.delete("/v1/threads/99999", headers=ADMIN_HEADERS).status_code == 404


def test_hapus_reply_cascade_sampai_balasan_terdalam(client):
    thread = buat_thread(client, title="Review untuk Uji Hapus Balasan").json()
    tid = thread["id"]
    review = client.post(
        f"/v1/threads/{tid}/replies",
        json={"author_id": 1, "kind": "review", "body": "PROS: Build quality kokoh untuk harga ini.\nCONS: Kabel bawaan terasa cukup pendek.", "rating": 4},
        headers=MEMBER_HEADERS,
    ).json()
    l1 = client.post(
        f"/v1/threads/{tid}/replies",
        json={"author_id": 2, "parent_id": review["id"], "kind": "reply", "body": "Balasan level satu."},
        headers={"X-User-Id": "2"},
    ).json()
    l2 = client.post(
        f"/v1/threads/{tid}/replies",
        json={"author_id": 3, "parent_id": l1["id"], "kind": "reply", "body": "Balasan level dua."},
        headers={"X-User-Id": "3"},
    ).json()
    l3 = client.post(
        f"/v1/threads/{tid}/replies",
        json={"author_id": 4, "parent_id": l2["id"], "kind": "reply", "body": "Balasan level tiga."},
        headers=ADMIN_HEADERS,
    ).json()

    detail = client.get(f"/v1/threads/{tid}").json()
    assert len(detail["replies"]) == 4
    assert {item["id"]: item["parent_id"] for item in detail["replies"]} == {
        review["id"]: None,
        l1["id"]: review["id"],
        l2["id"]: l1["id"],
        l3["id"]: l2["id"],
    }
    assert hitung_baris("replies", "thread_id = %s", (tid,)) == 4

    hapus = client.delete(f"/v1/replies/{review['id']}", headers=ADMIN_HEADERS)
    assert hapus.status_code == 204
    assert hapus.content == b""
    assert hitung_baris("replies", "thread_id = %s", (tid,)) == 0
    assert client.delete(f"/v1/replies/{review['id']}", headers=ADMIN_HEADERS).status_code == 404
    assert client.delete("/v1/replies/99999", headers=ADMIN_HEADERS).status_code == 404


def test_hapus_thread_cascade_dan_file_upload_bersih(client):
    isi = (SEED_UPLOAD_DIR / "kopi-botol.webp").read_bytes()
    dibuat = client.post(
        "/v1/threads",
        data=VALID_THREAD,
        files={"image": ("produk.webp", isi, "image/webp")},
        headers=MEMBER_HEADERS,
    )
    assert dibuat.status_code == 201
    thread = dibuat.json()
    tid = thread["id"]
    image_path = thread["image_path"]
    file_on_disk = settings.upload_dir / Path(image_path).name
    assert file_on_disk.exists()

    review = client.post(
        f"/v1/threads/{tid}/replies",
        json={"author_id": 2, "kind": "review", "body": "PROS: Rasanya enak dan kopi tetap terasa.\nCONS: Terlalu manis bila tidak pakai es.", "rating": 5},
        headers={"X-User-Id": "2"},
    ).json()
    client.post(
        f"/v1/threads/{tid}/replies",
        json={"author_id": 1, "parent_id": review["id"], "kind": "reply", "body": "Balasan atas ulasan."},
        headers=MEMBER_HEADERS,
    )
    assert hitung_baris("replies", "thread_id = %s", (tid,)) == 2

    hapus = client.delete(f"/v1/threads/{tid}", headers=ADMIN_HEADERS)
    assert hapus.status_code == 204
    assert hapus.content == b""
    assert hitung_baris("threads", "id = %s", (tid,)) == 0
    assert hitung_baris("replies", "thread_id = %s", (tid,)) == 0
    assert not file_on_disk.exists()
    assert client.get(image_path).status_code == 404
    assert client.get(f"/v1/threads/{tid}").status_code == 404
    assert client.delete(f"/v1/threads/{tid}", headers=ADMIN_HEADERS).status_code == 404
    assert hitung_baris("threads") == 6


# ---------------------------------------------------------------------------
# Keamanan dasar
# ---------------------------------------------------------------------------
def test_input_berisi_sql_injection_diperlakukan_sebagai_data(client):
    payload = "'; DROP TABLE threads; --"
    response = buat_thread(client, title=f"Uji {payload}"[:120], summary=f"Ringkasan {payload}")
    assert response.status_code == 201, response.text
    thread = response.json()
    assert payload in thread["title"]
    assert payload in thread["summary"]

    reply = client.post(
        f"/v1/threads/{thread['id']}/replies",
        json={"author_id": 1, "kind": "info", "body": f"Isi {payload} aman."},
        headers=MEMBER_HEADERS,
    )
    assert reply.status_code == 201
    assert payload in reply.json()["body"]

    # Tabel tetap utuh dan thread seed masih bisa dibaca.
    assert hitung_baris("threads") == 7
    assert client.get("/v1/threads/1").status_code == 200


def test_hidden_gem_khusus_admin(client):
    # Tamu (401) dan anggota (403) tidak boleh mengubah label Hidden Gem.
    assert client.patch("/v1/threads/1/hidden-gem", json={"is_hidden_gem": True}).status_code == 401
    assert (
        client.patch(
            "/v1/threads/1/hidden-gem",
            json={"is_hidden_gem": True},
            headers=MEMBER_HEADERS,
        ).status_code
        == 403
    )
    assert client.get("/v1/threads/1").json()["is_hidden_gem"] is False

    # Review tidak ditemukan -> 404.
    assert (
        client.patch(
            "/v1/threads/99999/hidden-gem",
            json={"is_hidden_gem": True},
            headers=ADMIN_HEADERS,
        ).status_code
        == 404
    )

    # Admin menandai review sebagai Hidden Gem -> tampil di detail & daftar.
    on = client.patch(
        "/v1/threads/1/hidden-gem",
        json={"is_hidden_gem": True},
        headers=ADMIN_HEADERS,
    )
    assert on.status_code == 200, on.text
    assert on.json()["is_hidden_gem"] is True
    daftar = client.get("/v1/threads", params={"category_id": 1}).json()
    assert next(t for t in daftar["items"] if t["id"] == 1)["is_hidden_gem"] is True
    assert client.get("/v1/threads", params={"hidden_gem": "true"}).json()["total"] == 3

    # Admin melepas label Hidden Gem -> kembali False.
    off = client.patch(
        "/v1/threads/1/hidden-gem",
        json={"is_hidden_gem": False},
        headers=ADMIN_HEADERS,
    )
    assert off.status_code == 200, off.text
    assert off.json()["is_hidden_gem"] is False


def test_cors_hanya_origin_lokal_terkonfigurasi(client):
    preflight = client.options(
        "/v1/threads",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,x-user-id",
        },
    )
    assert preflight.status_code == 200
    assert preflight.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert "POST" in preflight.headers.get("access-control-allow-methods", "")

    asing = client.get("/v1/categories", headers={"Origin": "http://evil.example"})
    assert asing.status_code == 200
    assert "access-control-allow-origin" not in asing.headers
