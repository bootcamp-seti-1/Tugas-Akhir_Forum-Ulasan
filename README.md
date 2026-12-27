# Fulas – Forum Ulasan — MVP v0.1

**Fulas – Forum Ulasan** adalah platform forum ulasan produk lintas kategori dengan prinsip **"Kriteria dulu, ulasan menyusul"**: setiap topik wajib memaparkan kriteria produk di bagian paling atas sebelum pembaca menelusuri ulasan komunitas. Pengunjung dapat menjelajah sebagai **Tamu** (hanya membaca); pengguna dengan peran **anggota** dapat membuat topik review, menulis ulasan berbintang (PROS/CONS), bertanya, berbagi info, dan membalas secara bertingkat (*nested reply*); pengguna dengan peran **admin** memiliki seluruh hak anggota ditambah hak moderasi (hapus topik/balasan beserta seluruh turunannya secara *cascade*), pengelolaan kategori, dan label **Hidden Gem**.

| Lapisan | Teknologi | Lokasi |
| --- | --- | --- |
| Frontend | React 19 + Vite 8 (`@fontsource` lokal) | `frontend/` |
| Backend | FastAPI + Pydantic v2 + PyMySQL | `backend/` |
| Database | MySQL 8 (InnoDB, utf8mb4) | `db/schema.sql`, `db/seed.sql`, `db/dummy_threads.sql` (opsional demo) |
| Gaya UI | *Wa-Modern Retro + Yohaku* | `frontend/src/index.css` |

---

## Daftar Isi

1. [Problem, Tujuan, Visi & Misi](#1-problem-tujuan-visi--misi)
2. [Analisis Desain: Wa-Modern Retro + Yohaku](#2-analisis-desain-wa-modern-retro--yohaku)
3. [Alur Pembangunan & Alur Berjalan End-to-End](#3-alur-pembangunan--alur-berjalan-end-to-end)
4. [Bedah Kode 3 Sesi: Database → Backend → Frontend](#4-bedah-kode-3-sesi-database--backend--frontend)
5. [Daftar Variabel Penting](#5-daftar-variabel-penting)
6. [Penjelasan Fungsi Tiap File](#6-penjelasan-fungsi-tiap-file)
7. [Jabaran Lengkap Seluruh Endpoint](#7-jabaran-lengkap-seluruh-endpoint)
8. [Cara Menjalankan Tanpa Docker](#8-cara-menjalankan-tanpa-docker)
9. [Fitur Belum Ada & Harapan Depan](#9-fitur-belum-ada--harapan-depan)

---

## 1. Problem, Tujuan, Visi & Misi

### 1.1 Problem

- **Ulasan produk berserakan dan sulit dibandingkan.** Ulasan di marketplace, media sosial, dan grup chat bercampur antara pujian singkat, pertanyaan, dan informasi tanpa struktur yang sama.
- **Pembaca tidak mendapatkan konteks sebelum membaca opini.** Spesifikasi penting (dimensi, daya, porsi, alergen, harga) sering terkubur di tengah ulasan atau tidak disebut sama sekali.
- **Diskusi tidak berjenjang.** Tanggapan atas ulasan sering hilang di antara komentar lain sehingga percakapan sulit diikuti.
- **Moderasi dan kategorisasi tidak konsisten.** Konten berkualitas ("tersembunyi tapi berharga") tidak mudah ditandai, dan kategori sering kaku atau terikat kode aplikasi.

### 1.2 Tujuan

1. Menyediakan forum ulasan lintas kategori di mana **kriteria produk selalu tampil di atas** ulasan dan gambar.
2. Menyediakan dua tingkat peran yang tegas: **anggota** (menulis & berdiskusi) dan **admin** (moderasi, kategori, Hidden Gem); **Tamu** hanya membaca.
3. Menyediakan diskusi berjenjang (*nested reply*) dengan batas kedalaman visual yang tetap rapi.
4. Menyajikan statistik agregat yang **dihitung di server** (MySQL) dan dipakai konsisten di UI: `Threads`, `Judges`, `Bubbles`, dan `avg_rating`.
5. Menjaga keamanan dasar: kueri SQL berparameter (`%s` + tuple), validasi input ketat (`extra="forbid"`), commit eksplisit, validasi upload gambar (ekstensi, ukuran, nama UUID4), CORS terbatas, dan pesan error ramah tanpa membocorkan stack trace/kredensial.
6. Menyediakan kategori dinamis (tambah/ubah/hapus oleh admin) lengkap dengan `criteria_template` sebagai panduan kriteria.

### 1.3 Visi

Menjadi ruang rujukan ulasan produk komunitas yang **terstruktur, jujur, dan mudah dipindai** — tempat pembaca melihat kriteria dan angka terlebih dahulu, lalu memahami pengalaman nyata komunitas dengan cepat.

### 1.4 Misi

- Menempatkan **kriteria produk, ringkasan, dan foto** sebagai bagian utama setiap topik.
- Memisahkan dengan jelas **topik utama (`threads`)** dari **isi diskusi (`replies`)**.
- Memberi ruang bagi beragam kontribusi: **ulasan berbintang, pertanyaan, informasi, dan balasan bertingkat**.
- Menjaga kualitas lewat **moderasi admin** dan penanda **Hidden Gem**.
- Menghadirkan antarmuka **Wa-Modern Retro + Yohaku** yang tenang, tipografis, aksesibel, dan responsif hingga layar ponsel 390 px.

### 1.5 Glosarium Hierarki Data

| Istilah | Arti | Wujud di sistem |
| --- | --- | --- |
| **threads** | Topik / ulasan utama | Tabel `threads`; `kind ∈ {review, tanya, info}` |
| **replies** | Seluruh isi thread: ulasan, tanya, info, dan nested reply | Tabel `replies`; `parent_id IS NULL` = balasan akar (`review`/`tanya`/`info`), `parent_id` terisi = nested reply (`kind = 'reply'`) |
| **judges** | Kontributor rating bintang | Baris `replies` dengan `rating IS NOT NULL` (hanya `kind = 'review'`); dihitung sebagai `review_count` |
| **bubbles** | Total seluruh `replies` termasuk balasan bercabang | `COUNT(*)` seluruh baris `replies` per thread; dihitung sebagai `total_replies` |

> **Penting:** `replies_total` / `replies_limit` / `replies_offset` / `replies_total_pages` / `replies_has_more` pada detail topik adalah metadata **paginasi balasan akar** (`parent_id IS NULL`). Setiap balasan akar yang tampil selalu membawa seluruh turunannya (diambil lewat *recursive CTE*). Sebaliknya, `total_replies` (Bubbles) dan `avg_rating`/`review_count` selalu dihitung dari **seluruh** `replies` topik tersebut, bukan hanya halaman yang sedang tampil.

---

## 2. Analisis Desain: Wa-Modern Retro + Yohaku

Seluruh token desain didefinisikan di `frontend/src/index.css` (`:root`) dan dipakai konsisten lintas komponen.

### 2.1 Palet Warna

| Token CSS | Hex | Peran dalam antarmuka |
| --- | --- | --- |
| `--washi` | `#FBF8F3` | Warna dasar kertas *washi*; latar utama halaman |
| `--indigo` / `--ink` | `#1B2A4A` | Teks utama, judul, garis dan aksen utama |
| `--indigo-soft` | `#33456B` | Teks sekunder-tegas, ikon, tombol hantu |
| `--vermilion` | `#D0352A` | Aksen tindakan utama (tombol primer, eyebrow, highlight) |
| `--vermilion-dark` | `#AD2A21` | Hard-shadow & hover tombol bahaya/primer |
| `--matcha` | `#2E5A44` | Aksen hijau tenang (badge info, status positif) |
| `--matcha-dark` | `#234735` | Turunan matcha untuk kontras |
| `--tatami` | `#F4EEE3` | Latar panel hangat, hover, area placeholder |
| `--surface` | `#FFFDF9` | Latar kartu/panel di atas washi |
| `--surface-2` | `#F8F3EA` | Latar turunan (input, skeleton, baris bergantian) |
| `--line` | `#E5DCCD` | Garis pemisah halus (1 px) |
| `--line-strong` | `#D3C6B1` | Garis lebih tegas untuk tombol outline & batas input |
| `--muted` | `#6A6557` | Keterangan, metadata, teks sekunder |
| `--muted-2` | `#8A8475` | Teks tersier / placeholder |
| `--gold` | `#C98A2B` | Aksen emas (Hidden Gem, bintang rating, detail hangat) |

**Rasio dan nuansa:** nuansa kertas hangat (`washi`, `tatami`, `surface`) mendominasi ± 85 % layar; indigo menjadi tinta utama dengan kontras tinggi terhadap washi; vermilion dipakai hemat hanya untuk aksi/penekanan; matcha dan gold menjadi aksen pendukung. Hard shadow 3 px (`0 3px 0 var(--vermilion-dark)`) memberi kesan **tombol "stiker" retro** tanpa bergantung pada gradien berat. `::selection` memakai vermilion transparan (`rgba(208, 53, 42, 0.18)`).

### 2.2 Tipografi

| Peran | Font | Bobot yang dimuat | Fallback |
| --- | --- | --- | --- |
| Display / judul | **Shippori Mincho** | 600, 700 | `'Iowan Old Style'`, `'Times New Roman'`, serif |
| Isi / UI | **Zen Kaku Gothic New** | 400, 500, 700 | `'Segoe UI'`, `system-ui`, `-apple-system`, sans-serif |

- Font dimuat **lokal** lewat `@fontsource/shippori-mincho` dan `@fontsource/zen-kaku-gothic-new` di `frontend/src/main.jsx` → tidak bergantung CDN, tetap tajam saat offline, dan tidak menimbulkan FOUT berat.
- `body`: ukuran dasar `15.5px`, `line-height: 1.65`, `-webkit-font-smoothing: antialiased`, `text-rendering: optimizeLegibility`.
- Judul merek `.brand-title` memakai serif 21 px; judul artikel/topik memakai serif; **isi ulasan, metadata, tombol, dan form memakai sans** agar padat dan mudah dipindai.
- `.eyebrow` memakai sans 11 px, `font-weight: 700`, `letter-spacing: 0.12em`, `text-transform: uppercase`, warna vermilion — menjadi penanda bagian (mis. "RUANG ULASAN", "ULASAN, TANYA & BALASAN").
- Skala jarak dan radius konsisten: `--radius-sm: 8px`, `--radius-md: 12px`, `--radius-lg: 18px`, `--radius-xl: 24px`; bayangan `--shadow-xs` hingga `--shadow-lg` berbasis indigo transparan agar tidak kotor di atas kertas hangat.

### 2.3 Empty Space (*Yohaku* / 余白)

*Yohaku* berarti ruang kosong yang disengaja agar konten bernapas dan fokus. Penerapannya terukur:

- **Header** (`.app-header-inner`): `max-width: 1240px`, `margin: 0 auto`, `padding: 14px 32px`, jarak antarelemen `20px`.
- **Tubuh halaman** (`.app-body`): `max-width: 1240px`, `padding: 34px 32px 56px`, grid dua kolom `304px minmax(0, 1fr)` dengan `gap: 34px`. Sidebar kategori `position: sticky; top: 102px`.
- **Mode membaca** (`.app-body.is-reading`): satu kolom fokus `max-width: 960px` — sidebar disembunyikan dan dipindahkan ke *drawer* lewat tombol "Kategori", sehingga artikel review dan diskusi mendapat lebar baca ideal.
- **Ruang antarblok**: kartu, form, dan daftar memakai grid `gap` 12–24 px; tidak ada elemen yang menempel ke tepi layar.
- **Breakpoint responsif**:
  - `≤ 1060px`: dekorasi pixel margin disembunyikan, grid menjadi `244px minmax(0, 1fr)`, gap 24 px, padding samping 24 px, `.brand-sub` disembunyikan.
  - `≤ 880px`: grid satu kolom (sidebar di atas daftar), navigasi kategori menjadi baris horizontal yang dapat digeser (`overflow-x: auto`), padding samping 18 px.
  - `≤ 680px`: tata letak ponsel (diuji pada 390×844 tanpa *overflow* horizontal); tombol dan badge menyesuaikan lebar.
- **`prefers-reduced-motion: reduce`**: animasi/transisi dipangkas bagi pengguna yang memintanya.

### 2.4 Ciri *Wa-Modern Retro*

- **Latar kertas bertekstur halus**: `.app-shell` memakai `background-image: radial-gradient(rgba(27, 42, 74, 0.055) 1px, transparent 1.5px)` dengan `background-size: 22px 22px` — pola titik mikro yang mengingatkan kertas berpetak tanpa mengganggu teks.
- **Aksen pixel hanya di margin**: `.app-shell::before` dan `::after` adalah garis pixel vertikal `8px` di tepi kiri/kanan (lewat `repeating-linear-gradient`), `pointer-events: none`, `z-index: 0`, `opacity: 0.5`; di layar ≤ 1060 px disembunyikan. Prinsipnya: **dekorasi tidak pernah masuk ke dalam area konten**.
- **Header bergaris**: `.header-stripe` dan latar header memakai motif garis/anyaman tipis (tatami/indigo) untuk kesan pita *tenun*.
- **Tombol bergaya stiker**: pil (`border-radius: 999px`), garis tepi 1,5 px, dan *hard shadow* 3 px ke bawah; saat ditekan bergeser 1 px (`translateY(1px)`).
- **Kartu & sudut**: kartu bersudut lembut (radius 12–18 px) dengan border 1 px `--line` dan bayangan sangat halus.
- **Avatar pixel deterministik**: `PixelAvatar.jsx` menghasilkan matriks 5×5 simetris kiri-kanan dari hash FNV-1a atas `avatar_key`/nama dengan palet warna hangat (indigo, vermilion, matcha, gold, dan latar kertas bernuansa washi/tatami) — murni SVG, tanpa aset eksternal.
- **Ikon pixel/SVG inline**: `Icons.jsx` menyediakan 25 ikon SVG ringan (termasuk `IconGem` untuk Hidden Gem, `IconBubble`, `IconCube` untuk placeholder 3D) tanpa pustaka eksternal.
- **Placeholder 3D bergaya**: tombol `btn-3d` bergaris putus-putus dengan latar anyaman diagonal (`.btn-3d:disabled` memakai `repeating-linear-gradient(135deg, ...)`) — jujur menandai fitur yang belum aktif.
- **Kartu review beraksen**: badge jenis (`badge-review`, `badge-tanya`, `badge-info`, `badge-reply`), stiker Hidden Gem bergaya emas, serta garis aksen vermilion pada elemen penting.

### 2.5 Aksesibilitas & Ergonomi

- Tautan lompat `.skip-link` ("Lewati ke konten") muncul saat fokus.
- `:focus-visible` memakai `--focus-ring` (`0 0 0 3px rgba(27, 42, 74, 0.22)`).
- Elemen status memakai `aria-live="polite"`, error memakai `role="alert"`.
- Tombol ikon memiliki `aria-label`; dialog konfirmasi memakai `role="dialog"`/`aria-modal` dan dapat ditutup dengan Escape saat tidak sibuk.
- Bintang rating memiliki label aksesibel; warna tidak menjadi satu-satunya pembeda (badge memuat teks).

---

## 3. Alur Pembangunan & Alur Berjalan End-to-End

### 3.1 Alur Pembangunan Proyek

1. **Perumusan kebutuhan (PRD):** menetapkan MVP v0.1 — kriteria produk di awal, 2 level peran, kategori dinamis, topik + balasan bertingkat, upload gambar, Hidden Gem, dan statistik agregat.
2. **Perancangan basis data (`db/`):** memodelkan `users`, `categories`, `threads`, `replies` lengkap dengan FK, CHECK, indeks, dan aturan cascade; menyiapkan `seed.sql` idempoten (6 topik, 25 replies, 3 kategori, 5 pengguna) serta `dummy_threads.sql` idempoten untuk demo (7 kategori tambahan + 144 topik dummy sehingga total 10 kategori dengan masing-masing 15 topik).
3. **Pembangunan backend (`backend/`):** menyusun `config.py` → `db.py` → `deps.py` → `schemas.py` → `upload_utils.py`/`currency.py` → router `meta.py`, `threads.py`, `replies.py` → `main.py`; dilengkapi 61 test integrasi (`pytest`) dengan basis data uji terpisah.
4. **Pembangunan frontend (`frontend/`):** menyusun `api.js` (satu-satunya pemanggil `fetch`) → `utils.js` → state akar `App.jsx` → komponen presentasi (`HeaderBar`, `CategorySidebar`, `ReviewList`, `ReviewForm`, `ReviewDetail`, `ReplyTree`, dst.) → `index.css` bertema Wa-Modern Retro + Yohaku.
5. **Integrasi & E2E:** verifikasi alur baca/tulis/moderasi, paginasi topik & diskusi, toggle Hidden Gem, upload gambar, dan tampilan mobile 390×844.
6. **Dokumentasi & kebersihan:** README ini, `DOCKER_GUIDE.md`, `Cek-404-v1-models.md`, serta pembersihan data uji dari basis data utama.

### 3.2 Alur Berjalan End-to-End (Saat Aplikasi Dipakai)

```
Browser (http://localhost:5173)
  │
  ├─ index.html → src/main.jsx (muat font lokal + index.css) → <App />
  │
  ├─ App.jsx memasang 3 efek utama:
  │    1) getUsers()      → GET /v1/users        → pilih profil aktif / Tamu
  │    2) getCategories() → GET /v1/categories   → pilih kategori pertama
  │    3) getReviews()    → GET /v1/threads?...  → kartu topik + counter + paginasi
  │
  ├─ api.js: fetch(`${API_BASE}${path}`, ...) → header X-User-Id (bila ada) → JSON / Error ramah
  │
  ▼
FastAPI (http://127.0.0.1:8000)
  main.py (CORS, /uploads statis, router meta/threads/replies, exception handler)
    → deps.require_member / require_admin (validasi X-User-Id ke tabel users)
    → router (validasi Pydantic, kueri %s + tuple)
    → db.get_db() (1 request = 1 koneksi) → fetch_all/fetch_one/execute (commit/rollback)
  ▼
MySQL 8 (forum_review_topik)  +  filesystem backend/uploads/
```

**Contoh alur nyata:**

- **Membuka daftar topik:** pengguna memilih kategori/filter/halaman → `App.jsx` memanggil `getReviews({categoryId, kind, search, sort, hiddenGem, limit, offset})` → backend menyusun klausa `WHERE` dari filter aktif, menghitung `total`, lalu `SELECT ... LEFT JOIN replies ... GROUP BY ... ORDER BY created_at DESC, id DESC LIMIT %s OFFSET %s` → `ReviewList` menampilkan kartu, counter `N Threads`, dan paginasi.
- **Membaca detail & diskusi:** klik kartu → `App.jsx` merender `ReviewDetail` (`key=reviewId`) → `getReview(reviewId, {limit: 10, offset})` → backend memuat topik + agregat penuh, memilih ID balasan akar halaman ini, lalu *recursive CTE* mengumpulkan seluruh subtree-nya → `PanelKriteria` tampil paling atas, diikuti ringkasan, foto, `BarStatistik`, `Composer`, `ReplyTree`, dan paginasi diskusi.
- **Membuat review baru:** tombol "Review" di header → `ReviewForm` (multipart) → validasi klien → `createReview(formData)` dengan `X-User-Id` → `require_member` → `ReviewCreate` (validasi ketat) → `simpan_gambar_aman` (bila ada gambar) → `INSERT INTO threads` + `commit()` → jika INSERT gagal, file gambar dihapus kembali → `201 ReviewDetail` → `App` menutup modal, mereset filter ke halaman 1, memilih kategori topik baru, dan membuka detailnya.
- **Mengirim ulasan/tanya/info/nested reply:** `Composer` (balasan akar) atau `FormBalasan` di `ReplyTree` → `createReply(reviewId, payload)` → `require_member` → `ReplyCreate` memeriksa konsistensi `kind`/`rating`/`parent_id` → backend memastikan topik ada (404), pengguna ada (400), induk ada dan berasal dari topik yang sama (400) → `INSERT INTO replies` + `commit()` → `201 ReplyOut` → `ReviewDetail` memuat ulang halaman diskusi yang tepat (balasan akar baru melompat ke halaman terakhir; nested reply menyegarkan halaman aktif) dan memberi tahu `App` agar statistik kartu kategori/topik ikut segar.
- **Moderasi admin:** tombol "Tandai/Lepas Hidden Gem" → `PATCH /v1/threads/{id}/hidden-gem`; tombol hapus review/balasan → `ConfirmDialog` → `DELETE /v1/threads/{id}` atau `DELETE /v1/replies/{id}` → `require_admin` → MySQL menghapus turunan secara `CASCADE`; untuk topik, gambar runtime di disk ikut dibersihkan dengan aman (gambar `seed/` dilindungi).
- **Gambar produk:** file disimpan ke `backend/uploads/<uuid4>.<ext>` dan diakses lewat mount statis `GET /uploads/<nama_file>`; frontend membentuk URL absolut via `resolveAssetUrl()`.

---

## 4. Bedah Kode 3 Sesi: Database → Backend → Frontend

### Bagian 1 — Session Database (`db/schema.sql`, `db/seed.sql`, `db/dummy_threads.sql`)

**Berkas:** `db/schema.sql` (116 baris), `db/seed.sql` (163 baris), dan `db/dummy_threads.sql` (688 baris; data demo opsional). Basis data `forum_review_topik`, InnoDB, `utf8mb4_unicode_ci`.

#### Tabel & relasi

```
categories (1) ──< threads (N) ──< replies (N) ──< replies (nested, parent_id)
users      (1) ──< threads.author_id
users      (1) ──< replies.author_id
```

| Tabel | Kolom kunci | Constraint / indeks |
| --- | --- | --- |
| `users` | `id`, `display_name` (unik, ≤ 50), `role_label ENUM('anggota','admin')`, `avatar_key`, `created_at` | `PRIMARY KEY (id)`, `UNIQUE (display_name)` |
| `categories` | `id`, `name` (≤ 80), `slug` (unik, ≤ 80), `criteria_template TEXT`, `description VARCHAR(255)` | `PRIMARY KEY (id)`, `UNIQUE (slug)` |
| `threads` | `id`, `category_id`, `author_id`, `title` (≤ 120), `kind ENUM('review','tanya','info')`, `summary TEXT`, `specs TEXT`, `image_path VARCHAR(255)`, `store_url VARCHAR(255)`, `is_hidden_gem TINYINT(1)` default 0, `created_at` | `fk_threads_category` → `categories(id) ON DELETE RESTRICT`; `fk_threads_author` → `users(id) ON DELETE RESTRICT`; `idx_threads_cat_created (category_id, created_at DESC)` |
| `replies` | `id`, `thread_id`, `parent_id NULL`, `author_id`, `kind ENUM('review','tanya','info','reply')`, `body TEXT`, `rating TINYINT NULL`, `created_at` | `fk_replies_thread` → `threads(id) ON DELETE CASCADE`; `fk_replies_parent` → `replies(id) ON DELETE CASCADE`; `fk_replies_author` → `users(id) ON DELETE RESTRICT`; `chk_replies_rating` (`rating IS NULL OR rating BETWEEN 1 AND 5`); `chk_replies_rating_kind` (`(kind='review' AND rating IS NOT NULL) OR (kind<>'review' AND rating IS NULL)`); `idx_replies_thread_created (thread_id, created_at ASC)`; `idx_replies_parent (parent_id)` |

**Makna aturan:**

- Kategori dan penulis **tidak bisa dihapus** selama masih memiliki topik/balasan (`ON DELETE RESTRICT`), sehingga integritas data terjaga.
- Menghapus **topik** otomatis menghapus seluruh `replies` di dalamnya (`fk_replies_thread CASCADE`).
- Menghapus **balasan induk** otomatis menghapus seluruh nested reply turunannya (`fk_replies_parent CASCADE`), berapa pun kedalamannya.
- `CHECK` menjaga konsistensi domain: hanya `kind='review'` yang boleh punya rating 1–5; `tanya`, `info`, dan `reply` wajib `rating NULL`. Aturan ini dicerminkan juga di `ReplyCreate` (Pydantic).

#### Data seed (`db/seed.sql`)

Idempoten (`INSERT IGNORE` + PK/UNIQUE), urutan pemuatan: kategori → pengguna → topik → balasan.

- **5 pengguna:** `Budi_Tech` (anggota), `Sari_Kos` (anggota), `Rian_Kuliner` (anggota), `Admin_Forum` (admin, id 4), `Dewi_Rumah` (anggota).
- **3 kategori:** Elektronik (`elektronik`), Kuliner (`kuliner`), Keperluan Rumah Tangga / Alat Praktis (`rumah-tangga`) — masing-masing memiliki `criteria_template` dipisah `|`.
- **6 topik:** 2 per kategori; Elektronik: 2 `review`; Kuliner: 1 `review` + 1 `tanya`; Rumah Tangga: 1 `review` + 1 `info`. Topik id **3** dan **5** ditandai `is_hidden_gem = 1`. Semua topik memiliki `specs` format `"Label: Nilai | Label: Nilai"` dan gambar `/uploads/seed/*.webp`.
- **25 replies** (termasuk ulasan PROS/CONS, tanya, info, nested reply). Ringkasan agregat seed:

| Thread | Kategori | Kind | avg_rating | Judges (`review_count`) | Bubbles (`total_replies`) | Balasan akar |
| --- | --- | --- | --- | --- | --- | --- |
| 1 — Monitor 24 Inch IPS untuk Meja Kos | Elektronik | review | 4.3 | 3 | 6 | 3 |
| 2 — TWS Bluetooth Rp250 Ribuan | Elektronik | review | 3.5 | 2 | 4 | 2 |
| 3 — Kopi Susu Gula Aren Botolan 1 Liter (Hidden Gem) | Kuliner | review | 4.3 | 3 | 4 | 3 |
| 4 — Mie Pedas Level 3: Porsi Jumbo atau Cuma Bumbu? | Kuliner | tanya | 0.0 | 0 | 3 | 1 |
| 5 — Rak Lipat Serbaguna 4 Tingkat (Hidden Gem) | Rumah Tangga | review | 4.0 | 2 | 4 | 2 |
| 6 — Panduan Rice Cooker Mini 1,2 L | Rumah Tangga | info | 0.0 | 0 | 4 | 3 |

> Urutan daftar `desc` seed: id 6 → 5 → 4 → 3 → 2 → 1. Filter `hidden_gem=true` menghasilkan id 5 lalu 3 (karena `created_at` id 5 lebih baru).

#### Data dummy (`db/dummy_threads.sql`)

Berkas terpisah agar `seed.sql` tetap ringan sebagai baseline pengujian. Sifatnya idempoten (`INSERT IGNORE` + ID eksplisit) dan dijalankan **setelah** `schema.sql` + `seed.sql`.

- **7 kategori tambahan (id 4–10):** Fashion & Pakaian (`fashion-pakaian`), Kesehatan & Perawatan Diri (`kesehatan-perawatan-diri`), Hobi & Olahraga (`hobi-olahraga`), Buku & Alat Tulis (`buku-alat-tulis`), Gaming & Aksesoris (`gaming-aksesoris`), Otomotif & Aksesoris (`otomotif-aksesoris`), dan Travel & Outdoor (`travel-outdoor`). Total menjadi **10 kategori**.
- **144 topik dummy (id 7–150):** 13 topik tambahan untuk masing-masing kategori 1–3 (yang sudah punya 2 topik seed) dan 15 topik untuk masing-masing kategori 4–10. Hasil akhir: **15 topik per kategori, total 150 topik**.
- **Komposisi:** kategori baru 4–10 masing-masing mendapat 9 `review`, 3 `tanya`, 3 `info`; kategori 1–3 mendapat 13 topik dummy tambahan (7 `review`, 3 `tanya`, 3 `info`). Satu Hidden Gem dummy per kategori (indeks topik ke-5) ditambah Hidden Gem seed id 3 & 5 → total **12 Hidden Gem**. Judul, ringkasan, dan `specs` disusun spesifik per topik dengan format `"Label: Nilai | ..."`.
- **Tidak menambah balasan:** `replies` tetap 25 dari seed; topik dummy memakai `image_path = NULL`, `store_url = NULL`, dan `created_at` lebih lama daripada topik seed (2026-01-10 s.d. 2026-12-04) sehingga 6 topik seed tetap tampil paling atas pada urutan `desc`.

> Basis data uji `forum_review_topik_test` (dipakai `pytest`) hanya memuat `schema.sql` + `seed.sql`, sehingga asersi baseline (3 kategori, 6 topik, 25 replies) tetap berlaku. Muat `dummy_threads.sql` hanya ke basis data pengembangan/demo.

#### Catatan migrasi dari basis data lama

Basis data pengembangan sudah dimigrasikan ke skema terbaru (tabel `replies`, FK `fk_replies_*`, CHECK `chk_replies_*`, dan indeks `idx_replies_*`); basis data uji lama sudah dihapus. Untuk basis data lama yang masih memakai skema sebelumnya, lakukan rename tabel/constraint setara sebelum menjalankan backend terbaru. Bila basis data hanya berisi data seed, cara tercepat adalah membuat ulang dari `db/schema.sql` lalu memuat `db/seed.sql`.

---

### Bagian 2 — Session Backend (`backend/`, FastAPI + Pydantic v2 + PyMySQL)

Struktur: `main.py`, `config.py`, `db.py`, `deps.py`, `schemas.py`, `upload_utils.py`, `currency.py`, `routers/{meta,threads,replies}.py`, `tests/{conftest.py,test_api.py}`.

#### `config.py` — konfigurasi & `.env`

- `load_dotenv(BASE_DIR / ".env", override=False)` → variabel environment OS tetap menang atas `.env` (dimanfaatkan `pytest` untuk mengarahkan `DB_NAME` ke basis data uji).
- `_env_int` memvalidasi angka positif; `_env_origins` memecah `CORS_ORIGINS` dipisah koma; `_env_upload_dir` mengubah path relatif menjadi absolut terhadap folder `backend`.
- `Settings` immutable (`frozen=True`) dengan properti `db_params`: `charset="utf8mb4"`, `connect_timeout=5`, `read_timeout=15`, `write_timeout=15`, `autocommit=False` — semua tulis/hapus wajib `commit()` eksplisit.

#### `db.py` — koneksi & helper kueri

- `get_connection()` → `pymysql.connect(cursorclass=DictCursor, **settings.db_params)`.
- `get_db()` dependency: buka koneksi, `yield`, tutup di `finally` (1 request = 1 koneksi).
- `fetch_all` / `fetch_one` / `execute` **selalu** memakai `cursor.execute(sql, tuple(params))`; `execute()` melakukan `commit()` setelah berhasil dan `rollback()` saat exception. Mengembalikan `(rowcount, lastrowid)`.

#### `deps.py` — otorisasi 2 level

- `ALLOWED_ROLES = {"anggota", "admin"}`; `SQL_GET_USER_ROLE` membaca `id, display_name, role_label` berdasarkan header `X-User-Id`.
- `require_member`: header kosong / pengguna tidak ditemukan → **401**; peran tidak dikenal → **403**; mengembalikan dict pengguna aktif.
- `require_admin`: memanggil `_resolve_active_user` lalu mensyaratkan `role_label == "admin"` → selain admin **403** dengan pesan "Hanya admin yang dapat mengelola kategori, label Hidden Gem, atau menghapus review dan balasan."

#### `schemas.py` — kontrak & validasi Pydantic v2

- Literal domain: `ReviewKind = Literal["review","tanya","info"]`, `ReplyKind = Literal["review","tanya","info","reply"]`, `UserRole = Literal["anggota","admin"]`, `CurrencyCode = Literal["IDR","USD","SGD","MYR","JPY","EUR"]`, `ThreadSort = Literal["asc","desc"]`.
- Konstanta: `MIN_REVIEW_SUMMARY_LEN = 20`, `MAX_REVIEW_SUMMARY_LEN = 10000`, `MIN_REVIEW_REPLY_LEN = 40`, `DEFAULT_PAGE_LIMIT = 10`, `MAX_PAGE_LIMIT = 50`, `MAX_SEARCH_LENGTH = 100`, `SLUG_PATTERN = ^[a-z0-9]+(?:-[a-z0-9]+)*$`.
- Seluruh model input memakai `ConfigDict(extra="forbid", ...)` → field asing/typo ditolak **422**, teks di-`strip()`.
- `ReviewCreate` (multipart): validasi judul (3–120), ringkasan (20–10.000), kriteria/specs (3–2000), `store_url` (`HttpUrl | None`, string kosong → `None`, ≤ 255), `price_min`/`price_max` (`> 0`, ≤ 99.999.999.999, wajib berpasangan dan `max ≥ min`), `currency_code` default `IDR`; properti `persisted_specs` memanggil `merge_price_into_specs(...)` dan total panjangnya tetap ≤ 2000.
- `ReplyCreate` (JSON): `author_id > 0`, `parent_id > 0 | None`, `body` 3–2000 (setelah strip), `rating` 1–5 | None; aturan silang: `review` wajib `rating` dan `body ≥ 40`; non-`review` wajib `rating = None`; `reply` wajib `parent_id`; non-`reply` wajib `parent_id = None`.
- `HiddenGemUpdate`: `is_hidden_gem: bool`.
- `CategoryPayload`: `name` 2–80; `slug` opsional (huruf kecil/angka/tanda hubung, ≤ 80, otomatis dibentuk `buat_slug(name)` bila kosong); `criteria_template` ≤ 1000; `description` ≤ 255; string kosong opsional → `None`.
- Model keluaran: `UserOut`, `CurrencyRateOut`, `CategoryOut` (+ `thread_count`), `ReviewSummary`, `ReviewListOut`, `ReplyOut`, `View3DStatus`, `ReviewDetail` (mewarisi `ReviewSummary` + `criteria_template`, `replies[]`, `replies_total/limit/offset/total_pages/has_more`, `view_3d`).

#### `upload_utils.py` — keamanan berkas upload

- `ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}`, default `2 MB`.
- `simpan_gambar_aman(upload_file, upload_dir, max_bytes)`: periksa ekstensi (case-insensitive) → baca `max_bytes + 1` byte (hindari memuat file raksasa) → tolak ukuran > batas (400 "Ukuran gambar maksimal 2 MB") → tolak kosong (400 "Berkas gambar kosong") → tulis `uploads/<uuid4().hex><ext>` → kembalikan `/uploads/<nama>`.
- `hapus_gambar_aman(image_path, upload_dir)`: hanya memproses path berawalan `/uploads/`, menolak `seed/`, meresolusi target dan memastikan `target.parent == root` (anti path traversal), `unlink(missing_ok=True)`; kegagalan hanya dicatat ke log.

#### `currency.py` — kisaran harga multi-mata uang

- Snapshot kurs jual Bank Indonesia `RATE_DATE = "2026-12-23"`, `RATE_SOURCE = "Bank Indonesia, Kurs Transaksi (kurs jual)"`; mata uang: IDR (1), USD (18532.20), SGD (14244.58), MYR (4436.72), JPY (114.7363 per 1 yen), EUR (19805.36).
- `merge_price_into_specs(specs, price_min, price_max, currency_code)`: membuang label harga lama, memformat nominal asal (IDR titik, lainnya koma), menambahkan estimasi Rupiah untuk non-IDR (dibulatkan `ROUND_HALF_UP` ke Rupiah terdekat), lalu menambahkan `Kisaran Harga: ...` ke string `specs` yang disimpan.
- `currency_options()` → daftar `{code, symbol, label, idr_per_unit (str), rate_date, rate_source}` untuk `GET /v1/currencies`.

#### `routers/meta.py` — pengguna & kategori

- `GET /v1/users` (publik) → daftar pengguna urut `id`.
- `GET /v1/currencies` (publik) → metadata kurs.
- `GET /v1/mock-users` → alias tersembunyi (`include_in_schema=False`) untuk kompatibilitas klien lama.
- `GET /v1/categories` → kategori + `thread_count` lewat subkueri `LEFT JOIN`.
- `POST /v1/categories` (admin) → cek duplikat nama (case-insensitive) atau slug → 409 "Nama atau slug kategori sudah digunakan."; `INSERT` + commit → 201 `CategoryOut`.
- `PUT /v1/categories/{category_id}` (admin) → 404 bila tidak ada; cek duplikat mengecualikan `id` sendiri → 409; `UPDATE` + commit → 200 `CategoryOut`.
- `DELETE /v1/categories/{category_id}` (admin) → 404 bila tidak ada; hitung `threads` di kategori → 409 dengan jumlah review bila masih ada; `DELETE` + commit (menangkap `IntegrityError` → 409) → 204.

#### `routers/threads.py` — topik utama

- **Kueri SQL statis + parameter tuple.** `{where}` dan `{order_by}` hanya diisi potongan statis dari kode; nilai filter/limit/offset selalu lewat `%s`.
- `SQL_LIST_REVIEWS` / `SQL_REVIEW_DETAIL`: `JOIN categories`, `JOIN users`, `LEFT JOIN replies r`, menghitung `total_replies = COUNT(r.id)`, `avg_rating = COALESCE(ROUND(AVG(CASE WHEN r.rating IS NOT NULL THEN r.rating END), 1), 0)`, `review_count = COALESCE(SUM(CASE WHEN r.rating IS NOT NULL THEN 1 ELSE 0 END), 0)`.
- `_pola_like(teks)`: escape `!`, `%`, `_` agar pencarian `LIKE ... ESCAPE '!'` memperlakukan wildcard sebagai teks literal.
- `_bangun_filter_thread(category_id, kind, search, hidden_gem)`: menyusun `WHERE` dinamis (kategori, jenis, `title/summary LIKE`, hidden gem) + tuple params.
- `SORT_CLAUSES`: `desc → ORDER BY t.created_at DESC, t.id DESC`, `asc → ORDER BY t.created_at ASC, t.id ASC` (tie-breaker `id` agar deterministik sebelum `LIMIT/OFFSET`).
- `_meta_halaman(total, limit, offset)`: `total_pages = max(1, ceil(total/limit))`, `has_more = offset + limit < total`.
- `ambil_detail_review(db, review_id, limit, offset)`:
  1. Ambil topik & agregat penuh (None → 404).
  2. Hitung `replies_total` = jumlah balasan akar (`parent_id IS NULL`).
  3. Ambil ID akar halaman ini (`ORDER BY created_at ASC, id ASC LIMIT %s OFFSET %s`).
  4. Jalankan *recursive CTE* `SQL_LIST_REPLIES_TREE` (`WITH RECURSIVE pohon AS (... UNION ALL ...)`) untuk mengumpulkan akar terpilih + seluruh turunannya, urut kronologis.
  5. Bentuk detail: `replies`, `replies_total`, `replies_limit`, `replies_offset`, `replies_total_pages`, `replies_has_more`, `view_3d = {"enabled": False, "label": ""}`.
- `GET /v1/threads`: query `category_id`, `kind`, `search` (alias tersembunyi `q`; `search` diutamakan), `sort` (`desc` default), `hidden_gem`, `limit` 1–50 (default 10), `offset ≥ 0` → `ReviewListOut`.
- `GET /v1/threads/{thread_id}`: detail + paginasi balasan akar; 404 "Review tidak ditemukan".
- `POST /v1/threads` (multipart, `require_member`): validasi manual via `ReviewCreate` (error dikonversi ke `RequestValidationError` → 422); `author_id` wajib sama dengan pengguna aktif (403); kategori & pengguna dicek (400); simpan gambar bila ada; `INSERT INTO threads` + commit; bila INSERT/commit gagal, gambar dihapus kembali; kembalikan `ReviewDetail` 201 (halaman diskusi default).
- `PATCH /v1/threads/{thread_id}/hidden-gem` (admin): 404 bila tidak ada; `UPDATE is_hidden_gem` + commit; kembalikan `ReviewDetail` 200.
- `DELETE /v1/threads/{thread_id}` (admin): 404 bila tidak ada; `DELETE` + commit (replies ikut terhapus `CASCADE`); `hapus_gambar_aman` untuk gambar runtime; 204 tanpa body.

#### `routers/replies.py` — balasan & nested reply

- Kueri: `SQL_GET_REVIEW`, `SQL_GET_USER`, `SQL_GET_PARENT`, `SQL_INSERT_REPLY`, `SQL_GET_REPLY` (JOIN `users` untuk `author_name`, `author_avatar`, `author_role`), `SQL_GET_REPLY_ID`, `SQL_DELETE_REPLY`.
- `POST /v1/threads/{thread_id}/replies` (JSON, `require_member`, tag `replies`):
  - `author_id` wajib sama dengan pengguna aktif → 403.
  - Topik tidak ada → 404 "Review tidak ditemukan"; pengguna tidak ada → 400.
  - Bila `parent_id` terisi: induk tidak ada → 400 "Balasan induk (parent_id) tidak ditemukan"; induk dari topik lain → 400 "Balasan induk tidak berasal dari review yang sama".
  - `INSERT INTO replies` + commit → muat ulang baris → 201 `ReplyOut`.
- `DELETE /v1/replies/{reply_id}` (admin): 404 "Balasan tidak ditemukan" bila tidak ada; `DELETE` + commit → 204; nested reply turunan ikut terhapus lewat `fk_replies_parent CASCADE`.

#### `main.py` — perakitan aplikasi

- Logging terstruktur, pembuatan `upload_dir`, registrasi MIME gambar (termasuk `.webp` untuk Windows).
- `FastAPI(title="Fulas – Forum Ulasan API", version="0.1.0", lifespan=...)`; lifespan memastikan folder upload ada dan mencatat target DB (tanpa password).
- `CORSMiddleware`: origin dari `settings.cors_origins` (default `http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:4173`, `http://127.0.0.1:4173`), `allow_credentials=False`, method `GET/POST/PUT/PATCH/DELETE/OPTIONS`, header `Content-Type`, `Accept`, `X-User-Id`.
- Mount statis `/uploads` → `settings.upload_dir`.
- Include router `meta`, `threads`, `replies`.
- Exception handler `pymysql.MySQLError` dan `Exception` → selalu **500** `{"detail": "Terjadi kesalahan pada server. Silakan coba beberapa saat lagi."}`; detail hanya masuk log server (tidak ada stack trace/kredensial ke browser).
- `GET /health` → `SELECT 1`; sukses `{"status":"ok","database":"ok","version":"0.1.0"}`, gagal koneksi DB → **503** `{"detail":"Database tidak dapat dihubungi"}`.

#### Test suite (`backend/tests/`)

- `conftest.py`: sebelum mengimpor `config`/`main`, set `DB_NAME=forum_review_topik_test` dan `UPLOAD_DIR=<temp>/forum_review_topik_test_uploads`; fixture membuat ulang tabel dari `db/schema.sql` + memuat `db/seed.sql` ke basis data uji, lalu menyediakan `TestClient`. Basis data utama tidak tersentuh.
- `test_api.py`: **25 fungsi test / 61 kasus** (parameterisasi) mencakup health & meta, CRUD kategori khusus admin + CORS PUT/DELETE, filter/pencarian/urutan/Hidden Gem/paginasi topik, detail + placeholder 3D, paginasi diskusi + Bubbles penuh, upload gambar valid (jpg/jpeg/png/webp), validasi input & harga multi-mata uang, batas ringkasan review 10.000 karakter (termasuk teks multibyte utf8mb4; 10.001 ditolak 422), penolakan upload (ekstensi salah, > 2 MB, kosong), ulasan berbintang & agregasi rating, validasi `ReplyCreate`, validasi referensi & `parent_id`, moderasi hanya admin, hapus balasan cascade hingga terdalam, hapus topik cascade + pembersihan file upload, input berisi SQL injection diperlakukan sebagai data, Hidden Gem khusus admin, dan CORS hanya origin terkonfigurasi.
- Status terakhir: **61 passed, 1 warning** (peringatan deprecation dari dependensi httpx/starlette, bukan kegagalan).

---

### Bagian 3 — Session Frontend (`frontend/`, React 19 + Vite 8)

#### `src/api.js` — satu-satunya lapisan HTTP

- `API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/+$/, '')`.
- `pesanErrorDariDetail(detail, fallback)`: menerjemahkan detail validasi Pydantic/FastAPI menjadi pesan Indonesia yang ramah (memetakan nama field: `title → Judul`, `body → Isi balasan`, `rating → Rating`, dst.).
- `request(path, options, fallback)`: `fetch`; bila jaringan gagal → error "Tidak dapat terhubung ke server..."; `204` → `null`; parse JSON bila `content-type` JSON; `!response.ok` → Error dengan `status` & `data`.
- `userHeader(actorId)` → `{ 'X-User-Id': String(actorId) }` bila ada, kosong untuk Tamu.
- Fungsi publik: `getUsers`, `getCategories`, `getCurrencies`, `createCategory`, `updateCategory`, `deleteCategory`, `getReviews` (hanya mengirim parameter aktif; `kind`/`search` di-trim; `sort=asc` & `hidden_gem=true` hanya bila aktif; `limit` & `offset` selalu dikirim), `getReview(id, {limit, offset})`, `createReview(formData, actorId)`, `setHiddenGem(id, bool, actorId)`, `deleteReview(id, actorId)`, `createReply(reviewId, payload, actorId)`, `deleteReply(replyId, actorId)`, `resolveAssetUrl(path)`.

#### `src/utils.js` — helper tampilan murni

- `KIND_META` (label/class/hint untuk `review`, `tanya`, `info`, `reply`), `REPLY_TYPES = ['review','tanya','info']`, `ROLE_LABEL`, `roleLabel()`, `isAdmin()`.
- Konstanta & format counter: `THREAD_LABEL='Threads'`, `JUDGE_LABEL='Judges'`, `BUBBLE_LABEL='Bubbles'`, `formatThreadCount`, `formatJudgeCount`, `formatBubbleCount`.
- Filter: `SORT_OPTIONS`, `DEFAULT_THREAD_FILTERS` (`{kind:null, search:'', sort:'desc', hiddenGem:false}`), `normalisasiFilterThread`, `jumlahFilterAktif`, `adaFilterTopik`.
- Batas teks: `MIN_REVIEW_SUMMARY_LEN = 20`, `MAX_REVIEW_SUMMARY_LEN = 10000`, `MIN_REVIEW_REPLY_LEN = 40` (disinkronkan dengan `backend/schemas.py`).
- Mata uang: `CURRENCIES` (IDR/USD/SGD/MYR/JPY/EUR, simbol & pemisah), `getCurrencyMeta`, `formatDigitRibuan`, `formatPriceRange`, `convertPriceRangeToIdr` (memakai `currencyRates` dari server + `BigInt` agar presisi).
- Kriteria: `parseSpecs` (`"Label: Nilai | ..."` → `{label, value}[]`), `parseCriteriaTemplate`, `templateToSpecsDraft`.
- Waktu & angka: `formatTanggal`, `formatTanggalWaktu`, `formatWaktuRelatif`, `formatAngkaDesimal`.
- `pisahProsCons(body)`: memisahkan baris PROS/KELEBIHAN dan CONS/KEKURANGAN (dengan/tanpa titik dua, multi-baris) menjadi `{pros, cons, lain}` untuk tampilan ulasan.

#### `src/App.jsx` — akar state & orkestrasi

- State: profil pengguna (`users`, `usersLoading`, `usersError`, `usersReloadKey`, `activeUserId`), kategori (`categories`, `categoriesLoading`, `categoriesError`, `categoriesReloadKey`), navigasi/filter/daftar (`selectedCategoryId`, `filters`, `page`, `listMeta`, `selectedReviewId`, `reviews`, `reviewsLoading`, `reviewsError`, `reviewsReloadKey`), modal & drawer (`formOpen`, `categoryDrawerOpen`, `categoryModal`, `deletingCategory`, `catDeleteBusy`, `catDeleteError`), toast (`toasts` + timer ref).
- `STORAGE_KEY = 'forum_review_topik_active_user'`, `GUEST_VALUE = 'tamu'`, `PAGE_SIZE = 10`; `bacaPreferensiPengguna()` mengembalikan `undefined` (belum ada preferensi → profil pertama), `null` (Tamu), atau id angka.
- 3 efek pemuatan: pengguna → kategori (pilih kategori pertama) → daftar topik (kategori + filter + halaman; bila `page > total_pages` dikembalikan ke halaman terakhir).
- Handler: `handleChangeUser`, `handleSelectCategory`, `handleApplyFilter`, `handlePageChange`, `handleOpenReview`, `handleBack`, `handleHome`, `handleOpenForm`/`handleCloseForm`, `handleCreated` (tutup modal, reset filter, pilih kategori topik baru, reload, buka detail), `handleReviewsChanged` (segarkan daftar + kategori tanpa spinner penuh), `handleReviewDeleted`, serta CRUD kategori (`handleAddCategory`, `handleEditCategory`, `handleCategorySaved`, `handleRequestDeleteCategory`, `handleConfirmDeleteCategory` dengan guard anti double-submit).
- Tata letak: saat daftar → sidebar kategori + `ReviewList`; saat detail (`isReadingDetail`) → satu kolom `.is-reading`, sidebar menjadi drawer; `HeaderBar`, `ReviewForm`, `CategoryModal`, `ConfirmDialog`, `ToastStack`, footer "Fulas – Forum Ulasan · Kriteria dulu, ulasan menyusul."

#### Komponen (`src/components/`)

- **`HeaderBar.jsx`** — merek "Fulas / Forum Ulasan", pemilih profil (Tamu / anggota / admin), tombol "Review" hanya bila pengguna aktif (bukan Tamu).
- **`CategorySidebar.jsx`** — daftar kategori + pencarian langsung, batas 4 item awal (`MAKS_KATEGORI_AWAL = 4`) yang bisa diperluas lewat tombol "Lainnya" / "Tampilkan lebih sedikit", skeleton saat loading; tombol tambah/edit/hapus kategori hanya untuk admin. **Untuk mengubah jumlah kategori yang tampil di awalan**, ubah konstanta `MAKS_KATEGORI_AWAL` di bagian atas `frontend/src/components/CategorySidebar.jsx` (mis. `10` agar seluruh kategori langsung tampil), lalu restart `npm.cmd run dev` atau jalankan ulang `npm.cmd run build`. Tidak ada perubahan backend yang diperlukan.
- **`CategoryModal.jsx`** — modal tambah/edit kategori (khusus admin): validasi nama, slug opsional ASCII kebab-case dengan pratinjau otomatis, `criteria_template`, `description`; memanggil `createCategory`/`updateCategory`; `SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/`.
- **`ReviewList.jsx`** — panel daftar topik: header "Ruang Ulasan", judul kategori, counter `N Threads`, `FilterPopover` (jenis review, urutan Descending/Ascending, Hidden Gem, pencarian; tombol Terapkan/Bersihkan + indikator jumlah filter aktif), `KartuReview` (kategori, badge jenis, Hidden Gem, judul, ringkasan, specs singkat, rating `avg_rating` + `N Judges` + `N Bubbles`, penulis, tanggal), kondisi loading/error/kosong/paginasi.
- **`ReviewForm.jsx`** — modal multipart buat review: validasi klien (`validasiForm`, `validasiFile`: ekstensi jpg/jpeg/png/webp, ≤ 2 MB, tidak kosong), pilihan kategori, jenis (`review`/`tanya`/`info`), judul, ringkasan (20–10.000 karakter, `maxLength={MAX_REVIEW_SUMMARY_LEN}`), kriteria (tombol isi dari `criteria_template` kategori), kisaran harga multi-mata uang (pratinjau format + estimasi IDR dari `GET /v1/currencies`), `store_url`, unggah gambar dengan pratinjau; guard anti double-submit; memanggil `createReview(formData, activeUser.id)`.
- **`ReviewDetail.jsx`** — halaman baca topik:
  - `PanelKriteria`: mengurai `detail.specs` via `parseSpecs` dan menampilkannya **paling atas** sebelum ringkasan/gambar/diskusi.
  - `HeroGambar`: gambar `resolveAssetUrl(detail.image_path)` dengan fallback placeholder dan caption.
  - `BarStatistik`: `avg_rating` (RatingStars), `N Judges`, `N Bubbles` (`detail.total_replies`), jumlah balasan akar, tombol placeholder `view_3d` (nonaktif).
  - `Composer`: balasan akar oleh pengguna aktif — pilih jenis (Ulasan/Tanya/Info, placeholder & label tombol berubah; `LABEL_RATING`, `PLACEHOLDER_BODY`), bintang 1–5 untuk Ulasan, textarea dengan batas minimal (ulasan ≥ 40 karakter), validasi & kirim.
  - Bagian diskusi: `ReplyTree`, paginasi diskusi per balasan akar (`REPLIES_PAGE_SIZE = 10`), badge `N Bubbles` memakai `detail.total_replies`.
  - State: `detail`, `loading`, `error`, `reloadKey`, `repliesPage`, `repliesLoading`, `repliesError`, `confirm` (`{tipe:'review'}` atau `{tipe:'reply', reply}`), `confirmBusy`, `confirmError`, `gemBusy`, guard ref, `skipSignatureRef` (mencegah efek memuat ganda setelah `refreshDetail`).
  - `kirimBalasan(payload)`: `createReply` → balasan akar baru diarahkan ke halaman terakhir; nested reply menyegarkan halaman aktif; memberi tahu `App` lewat `onReviewsChanged`.
  - `handleToggleHiddenGem`: `setHiddenGem` lalu **merge** field topik terbaru sambil mempertahankan state `replies*` halaman aktif (tidak reset ke halaman 1), lalu `refreshDetail` opsional.
  - `eksekusiHapus`: hapus review (`deleteReview` → `onReviewDeleted`) atau balasan (`deleteReply` → `refreshDetail` lalu `onReviewsChanged`), dengan `ConfirmDialog` yang menyebut jumlah turunan yang ikut terhapus.
- **`ReplyTree.jsx`** — pohon balasan dari array datar:
  - `bangunPohonBalasan(replies)`: mengelompokkan berdasarkan `parent_id` menjadi node `{ ...reply, children }`; akar adalah `parent_id == null`; balasan yatim (induk tidak ada di halaman) tetap ditampilkan sebagai akar agar tidak hilang.
  - `BalasanItem`: render rekursif dengan `MAKS_LEVEL_INDENTASI = 3`; menampilkan avatar pixel, nama, peran (badge Admin), jenis, bintang (bila `rating`), isi (via `IsiBalasan` yang memisahkan PROS/CONS), waktu, tombol "Balas" (pengguna aktif) dan "Hapus" (admin).
  - `FormBalasan`: textarea balasan untuk `parent_id` tertentu; `onSubmit(parentReply, body)` → `handleReply` di `ReviewDetail` (`kind:'reply'`, `rating:null`).
- **`ConfirmDialog.jsx`** — dialog konfirmasi umum (dipakai untuk hapus review, balasan, kategori): properti `open`, `title`, `message`, `confirmLabel`, `busy`, `error`, `onConfirm`, `onCancel`; terkunci saat `busy`.
- **`Pagination.jsx`** — kontrol "Sebelumnya · nomor halaman (dengan elipsis) · Berikutnya"; `daftarHalaman(page, totalPages)`; hanya tampil bila `totalPages > 1`.
- **`PixelAvatar.jsx`** — avatar pixel 5×5 simetris deterministik dari hash `avatar_key`/nama; palet indigo/vermilion/matcha/gold.
- **`RatingStars.jsx`** — tampilan 5 bintang; membulatkan `value` ke bilangan bulat terdekat (`Math.round`) untuk menentukan bintang terisi. Tidak menghitung rata-rata sendiri — nilai `avg_rating` atau `rating` selalu berasal dari server.
- **`States.jsx`** — `Spinner`, `SkeletonCard`, `ReviewListSkeleton`, `DetailSkeleton`, `EmptyState`, `ErrorState`.
- **`Icons.jsx`** — 25 ikon SVG inline (`IconPlus`, `IconStar`, `IconComment`, `IconReply`, `IconBubble`, `IconGem`, `IconCube`, `IconShield`, `IconTrash`, `IconFilter`, `IconSearch`, `IconMenu`, dst.).

#### `src/index.css` & `src/main.jsx` & konfigurasi

- `main.jsx`: impor 5 berkas font lokal (`shippori-mincho` 600/700; `zen-kaku-gothic-new` 400/500/700), `index.css`, lalu render `<App />` di dalam `<StrictMode>`.
- `index.css` (3.653 baris): token `:root`, reset, komponen tombol/badge/form/kartu/toast/dialog, layout shell/header/sidebar/footer, seluruh kelas `.reply-*` untuk pohon balasan, media query 1060/880/680 px, dan `prefers-reduced-motion`.
- `index.html`: `lang="id"`, meta description, `theme-color #FBF8F3`, favicon `/favicon.svg`, `<title>Fulas – Forum Ulasan</title>`.
- `vite.config.js`: plugin React; dev `127.0.0.1:5173`, preview `127.0.0.1:4173`, `strictPort: true`.
- `package.json`: skrip `dev`, `build`, `preview`; dependensi `react`, `react-dom`, `@fontsource/shippori-mincho`, `@fontsource/zen-kaku-gothic-new`; devDependencies `vite`, `@vitejs/plugin-react`.

---

## 5. Daftar Variabel Penting

### 5.1 Variabel Environment

**Backend — `backend/.env`** (salin dari `backend/.env.example`; jangan pernah commit `.env` asli):

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `DB_HOST` | `127.0.0.1` | Host MySQL |
| `DB_PORT` | `3306` | Port MySQL (harus bilangan bulat > 0) |
| `DB_USER` | `forum_app` | Pengguna MySQL aplikasi |
| `DB_PASSWORD` | `""` | Kata sandi MySQL (wajib diisi di `.env` lokal) |
| `DB_NAME` | `forum_review_topik` | Nama basis data |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173` | Daftar origin dipisah koma; garis miring akhir dipangkas |
| `MAX_UPLOAD_BYTES` | `2097152` (2 MB) | Batas ukuran gambar upload |
| `UPLOAD_DIR` | `backend/uploads` (absolut) | Folder penyimpanan gambar; path relatif dihitung dari folder `backend/` |
| `TEST_DB_NAME` (pytest) | `forum_review_topik_test` | Basis data uji; `conftest.py` juga menimpa `DB_NAME` & `UPLOAD_DIR` sebelum impor `main` |

**Frontend — `frontend/.env` (opsional):**

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `VITE_API_URL` | `http://localhost:8000` | Base URL backend FastAPI; garis miring akhir dipangkas (`API_BASE`) |

> **Catatan isolasi:** jangan mengubah `VITE_API_URL` menjadi alamat lain hanya untuk mengakali error `/v1/models` dari tool eksternal. Ikuti `Cek-404-v1-models.md`.

### 5.2 State & Konstanta Penting Frontend

**`App.jsx`**

| Nama | Nilai awal | Fungsi |
| --- | --- | --- |
| `PAGE_SIZE` | `10` | Jumlah topik per halaman daftar |
| `STORAGE_KEY` / `GUEST_VALUE` | `'forum_review_topik_active_user'` / `'tamu'` | Penyimpanan preferensi profil di `localStorage` |
| `users`, `usersLoading`, `usersError`, `usersReloadKey` | `[]`, `true`, `''`, `0` | Daftar profil & status muat |
| `activeUserId` | preferensi tersimpan (`undefined`/`null`/angka) | `undefined` → pilih profil pertama; `null` → Tamu |
| `categories`, `categoriesLoading`, `categoriesError`, `categoriesReloadKey` | `[]`, `true`, `''`, `0` | Daftar kategori & status muat |
| `selectedCategoryId` | `null` → kategori pertama | Kategori aktif |
| `filters` | `DEFAULT_THREAD_FILTERS` | `{kind, search, sort, hiddenGem}` |
| `page`, `listMeta` | `1`, `{total:0, totalPages:1}` | Halaman aktif & metadata server |
| `selectedReviewId` | `null` | Bila terisi → mode baca detail (`is-reading`) |
| `reviews`, `reviewsLoading`, `reviewsError`, `reviewsReloadKey` | `[]`, `true`, `''`, `0` | Daftar topik halaman aktif |
| `formOpen`, `categoryDrawerOpen`, `categoryModal`, `deletingCategory`, `catDeleteBusy`, `catDeleteError` | `false`/`null`/… | Modal & drawer |
| `toasts`, `toastSeq`, `toastTimers` | `[]`, ref, Map | Notifikasi (maks. 3 tampil, auto dismiss 4,5 dtk) |
| `activeUser` | `useMemo` | Objek pengguna aktif atau `null` (Tamu) |

**`ReviewDetail.jsx`**

| Nama | Nilai | Fungsi |
| --- | --- | --- |
| `REPLIES_PAGE_SIZE` | `10` | Jumlah balasan akar per halaman diskusi |
| `detail` | `null` → `ReviewDetail` | Data topik + halaman diskusi |
| `repliesPage`, `repliesLoading`, `repliesError` | `1`, `false`, `''` | Paginasi & status halaman diskusi |
| `reloadKey` | `0` | Pemicu muat ulang detail |
| `confirm` | `null` / `{tipe:'review'}` / `{tipe:'reply', reply}` | Target dialog konfirmasi hapus |
| `confirmBusy`, `confirmError`, `gemBusy` | `false`, `''`, `false` | Status aksi moderasi |
| `deleteGuardRef`, `gemGuardRef` | `useRef(false)` | Anti double-submit |
| `skipSignatureRef` | `useRef('')` | Menandai `reviewId|reloadKey|repliesPage` yang baru diisi `refreshDetail` agar efek tidak memuat ganda |
| `jumlahBalasan` | `Number(detail.total_replies) \|\| 0` | Badge **Bubbles** (seluruh balasan) |

**State komponen lain:** `ReviewForm` (`values`, `priceCurrency`, `currencyRates`, `priceMin`, `priceMax`, `file`, `previewUrl`, `fieldErrors`, `serverError`, `submitting`, `guardRef`), `ReplyTree` (`replyTargetId` di `ReviewTree`/`BalasanItem`, `FormBalasan` lokal), `CategoryModal` (`values`, `errors`, `submitting`, `serverError`), `CategorySidebar` (kata kunci pencarian, status diperluas), `HeaderBar` (select profil), `FilterPopover` (`open`, `draft`).

### 5.3 Kontrak Payload & Respons

#### `ReviewCreate` — `POST /v1/threads` (`multipart/form-data`)

| Field | Tipe | Aturan |
| --- | --- | --- |
| `category_id` | int | wajib, `> 0`, harus ada di `categories` (400 bila tidak) |
| `author_id` | int | wajib, `> 0`, harus sama dengan pengguna aktif (`X-User-Id`) → selain itu 403 |
| `title` | str | wajib, 3–120 karakter setelah trim |
| `kind` | enum | `review` (default) / `tanya` / `info` |
| `summary` | str | wajib, 20–10.000 karakter |
| `specs` | str | wajib, 3–2000 karakter; format `"Label: Nilai | Label: Nilai"`; hasil akhir + kisaran harga ≤ 2000 |
| `store_url` | str? | opsional, `http://`/`https://` valid, ≤ 255 karakter; string kosong → `NULL` |
| `price_min`, `price_max` | int? | opsional, harus berpasangan, `> 0`, ≤ 99.999.999.999, `max ≥ min` |
| `currency_code` | enum | default `IDR`; `IDR`/`USD`/`SGD`/`MYR`/`JPY`/`EUR` |
| `image` | file? | opsional; `.jpg/.jpeg/.png/.webp`; ≤ `MAX_UPLOAD_BYTES` (default 2 MB); tidak kosong; nama disimpan `<uuid4>.<ext>` |

#### `ReplyCreate` — `POST /v1/threads/{thread_id}/replies` (`application/json`)

| Field | Tipe | Aturan |
| --- | --- | --- |
| `author_id` | int | wajib, `> 0`, harus sama dengan pengguna aktif → 403 |
| `parent_id` | int? | wajib untuk `kind='reply'` dan harus `null` untuk jenis lain; induk harus ada & `thread_id` sama (400) |
| `kind` | enum | `review` (default) / `tanya` / `info` (balasan akar) / `reply` (nested) |
| `body` | str | wajib, 3–2000 karakter setelah trim; khusus `review` minimal 40 karakter |
| `rating` | int? | 1–5; **wajib** untuk `review`; **wajib `null`** untuk `tanya`/`info`/`reply` |

#### `CategoryPayload` — `POST/PUT /v1/categories`

| Field | Tipe | Aturan |
| --- | --- | --- |
| `name` | str | wajib, 2–80 karakter; unik case-insensitive (409) |
| `slug` | str? | opsional, ≤ 80, pola `^[a-z0-9]+(?:-[a-z0-9]+)*$`; bila kosong dibentuk otomatis dari `name`; unik (409) |
| `criteria_template` | str? | opsional, ≤ 1000; string kosong → `NULL` |
| `description` | str? | opsional, ≤ 255; string kosong → `NULL` |

#### `HiddenGemUpdate` — `PATCH /v1/threads/{id}/hidden-gem`

`{ "is_hidden_gem": true | false }` (field lain ditolak 422).

#### Respons

- **`ReviewListOut`** (`GET /v1/threads`): `{ items: ReviewSummary[], total, limit, offset, total_pages, has_more }`.
- **`ReviewSummary`**: `id`, `category_id`, `category_name`, `author_id`, `author_name`, `title`, `kind`, `summary`, `specs`, `image_path`, `store_url`, `is_hidden_gem`, `created_at`, `total_replies` (Bubbles), `avg_rating` (1 desimal), `review_count` (Judges).
- **`ReviewDetail`** (`GET /v1/threads/{id}`, `POST /v1/threads`, `PATCH hidden-gem`): seluruh field `ReviewSummary` + `criteria_template`, `replies: ReplyOut[]`, `replies_total` (jumlah balasan akar), `replies_limit`, `replies_offset`, `replies_total_pages`, `replies_has_more`, `view_3d: { enabled: false, label: "" }`.
- **`ReplyOut`**: `id`, `thread_id`, `parent_id`, `author_id`, `author_name`, `author_avatar`, `author_role`, `kind`, `body`, `rating`, `created_at`.
- **`UserOut`**: `id`, `display_name`, `role_label`, `avatar_key`, `created_at`.
- **`CategoryOut`**: `id`, `name`, `slug`, `criteria_template`, `description`, `thread_count`.
- **`CurrencyRateOut`**: `code`, `symbol`, `label`, `idr_per_unit` (string desimal), `rate_date`, `rate_source`.
- **`Health`**: `{ "status": "ok", "database": "ok", "version": "0.1.0" }`.
- **Error standar:** `{ "detail": "<pesan>" }` atau `{ "detail": [ { "loc": [...], "msg": "...", "type": "..." } ] }` untuk 422. Error 500 selalu pesan generik.

#### Kode status yang dipakai

| Kode | Makna |
| --- | --- |
| 200 | Baca/ubah berhasil |
| 201 | Topik/kategori/balasan berhasil dibuat |
| 204 | Hapus berhasil (tanpa body) |
| 400 | Referensi tidak valid (kategori/pengguna/induk tidak ada), validasi upload (ekstensi/ukuran/kosong) |
| 401 | Header `X-User-Id` kosong atau pengguna tidak ditemukan |
| 403 | Peran tidak cukup (`require_admin`), atau `author_id` tidak cocok dengan pengguna aktif |
| 404 | Topik/balasan/kategori tidak ditemukan |
| 409 | Duplikat nama/slug kategori, atau kategori masih memiliki topik |
| 422 | Validasi Pydantic/query/path gagal (field asing, panjang, rentang, enum) |
| 500 | Kesalahan server/DB (pesan generik) |
| 503 | `/health` gagal menghubungi MySQL |

---

## 6. Penjelasan Fungsi Tiap File

### Root proyek

| File | Fungsi |
| --- | --- |
| `README.md` | Dokumentasi utama: problem/tujuan/visi/misi, analisis desain, alur, bedah kode, variabel, fungsi file, endpoint, cara menjalankan tanpa Docker, fitur mendatang |
| `DOCKER_GUIDE.md` | Panduan Docker Windows + WSL2 + konfigurasi referensi kontainerisasi (belum diuji karena Docker belum terpasang) |
| `Cek-404-v1-models.md` | Langkah mendiagnosis & memutus provider/Base URL OpenCode yang memanggil `/v1/models` ke API forum |
| `.gitignore` | Mengabaikan `.env`, `.venv`, `node_modules`, `dist`, cache, upload runtime (kecuali `.gitkeep` & `uploads/seed/**`) |
| `PRD ...pdf`, `probl.docx`, `Problems.docx` | Dokumen produk/keluhan asli — **tidak diubah** |

### `db/`

| File | Fungsi |
| --- | --- |
| `db/schema.sql` | Membuat database `forum_review_topik` + tabel `users`, `categories`, `threads`, `replies` dengan FK, CHECK, indeks |
| `db/seed.sql` | Data awal idempoten: 3 kategori, 5 pengguna, 6 topik, 25 balasan (termasuk Hidden Gem id 3 & 5) |
| `db/dummy_threads.sql` | Data demo idempoten (opsional, dimuat setelah seed): 7 kategori tambahan + 144 topik dummy → total 10 kategori, masing-masing 15 topik (150 topik; 12 Hidden Gem; balasan tetap 25) |

### `backend/`

| File | Fungsi |
| --- | --- |
| `backend/main.py` | Instans FastAPI, lifespan, CORS, mount `/uploads`, include router, exception handler 500 generik, `/health` |
| `backend/config.py` | Memuat `.env` + environment OS menjadi `Settings` immutable (DB, CORS, upload) |
| `backend/db.py` | Koneksi PyMySQL (`DictCursor`), dependency `get_db`, helper `fetch_all`/`fetch_one`/`execute` dengan commit/rollback |
| `backend/deps.py` | `require_member` & `require_admin` berbasis header `X-User-Id` |
| `backend/schemas.py` | Seluruh model Pydantic input/output, batas validasi, dan helper `buat_slug` |
| `backend/upload_utils.py` | `simpan_gambar_aman` (validasi ekstensi/ukuran → UUID4) dan `hapus_gambar_aman` (anti path traversal, lindungi `seed/`) |
| `backend/currency.py` | Kurs referensi BI, konversi ke IDR, `merge_price_into_specs`, `currency_options` |
| `backend/routers/__init__.py` | Penanda paket router |
| `backend/routers/meta.py` | Endpoint pengguna, mata uang, kategori (baca publik; CRUD kategori khusus admin) |
| `backend/routers/threads.py` | Endpoint topik: daftar terfilter & terpaginasi, detail + pohon balasan (recursive CTE), buat (multipart), Hidden Gem, hapus cascade |
| `backend/routers/replies.py` | Endpoint balasan: buat balasan akar/nested reply, hapus cascade khusus admin |
| `backend/requirements.txt` | Dependensi runtime (FastAPI, uvicorn, PyMySQL, python-dotenv, python-multipart, Pydantic) |
| `backend/requirements-dev.txt` | Dependensi runtime + pytest/httpx untuk pengujian |
| `backend/.env.example` | Contoh konfigurasi lokal tanpa kredensial asli |
| `backend/uploads/.gitkeep` | Menjaga folder upload tetap ada di repositori |
| `backend/uploads/seed/*.webp` | 6 gambar produk bawaan seed (tidak dihapus oleh `hapus_gambar_aman`) |

### `backend/tests/`

| File | Fungsi |
| --- | --- |
| `backend/tests/conftest.py` | Fixture DB uji terpisah `forum_review_topik_test`, folder upload temp, muat ulang schema+seed, `TestClient` |
| `backend/tests/test_api.py` | 25 fungsi test (61 kasus) untuk seluruh kontrak API, keamanan, upload, cascade, CORS |

### `frontend/` (konfigurasi & aset)

| File | Fungsi |
| --- | --- |
| `frontend/index.html` | Kerangka HTML (`lang="id"`), metadata, favicon, `<title>Fulas – Forum Ulasan</title>` |
| `frontend/package.json` | Identitas `fulas-forum-ulasan-frontend`, skrip `dev`/`build`/`preview`, dependensi |
| `frontend/package-lock.json` | Kunci versi dependensi npm |
| `frontend/vite.config.js` | Konfigurasi Vite (plugin React, host/port dev 5173 & preview 4173, `strictPort`) |
| `frontend/.env.example` | Contoh `VITE_API_URL=http://localhost:8000` |
| `frontend/public/favicon.svg` | Ikon situs Fulas |

### `frontend/src/`

| File | Fungsi |
| --- | --- |
| `frontend/src/main.jsx` | Titik masuk React; impor font lokal + `index.css`; render `<App />` dalam `StrictMode` |
| `frontend/src/App.jsx` | State global, efek pemuatan, navigasi daftar/detail, modal, drawer, toast, CRUD kategori |
| `frontend/src/api.js` | Semua panggilan `fetch()` ke FastAPI, header `X-User-Id`, pemetaan pesan error |
| `frontend/src/utils.js` | Helper murni: metadata jenis, filter, counter, mata uang, kriteria, tanggal, PROS/CONS |
| `frontend/src/index.css` | Token desain & seluruh gaya Wa-Modern Retro + Yohaku, termasuk kelas `.reply-*` & responsif |

### `frontend/src/components/`

| File | Fungsi |
| --- | --- |
| `App` terkait: `HeaderBar.jsx` | Header merek, pemilih profil, tombol buat review |
| `CategorySidebar.jsx` | Sidebar/drawer kategori dengan pencarian & aksi admin |
| `CategoryModal.jsx` | Modal tambah/edit kategori (admin) |
| `ReviewList.jsx` | Daftar kartu topik, `KartuReview`, `FilterPopover`, counter & paginasi |
| `ReviewForm.jsx` | Modal buat topik baru (multipart, harga multi-mata uang, gambar) |
| `ReviewDetail.jsx` | Detail topik: kriteria, statistik, composer balasan akar, diskusi, moderasi |
| `ReplyTree.jsx` | Pohon balasan rekursif, `IsiBalasan`, `FormBalasan`, `bangunPohonBalasan` |
| `ConfirmDialog.jsx` | Dialog konfirmasi aksi destruktif |
| `Pagination.jsx` | Navigasi halaman dengan elipsis |
| `PixelAvatar.jsx` | Avatar pixel deterministik |
| `RatingStars.jsx` | Tampilan bintang rating |
| `States.jsx` | Spinner, skeleton, empty state, error state |
| `Icons.jsx` | Kumpulan ikon SVG inline |

---

## 7. Jabaran Lengkap Seluruh Endpoint

Base URL lokal: `http://127.0.0.1:8000` (atau `http://localhost:8000`). Semua endpoint `/v1` mengembalikan JSON langsung (tanpa wrapper). Path parameter `{id}` bertipe integer `> 0` (selain itu **422**).

**Aturan otorisasi global**

- Endpoint publik (baca) dapat dipanggil tanpa header.
- Endpoint tulis (`POST /v1/threads`, `POST /v1/threads/{id}/replies`) memerlukan header `X-User-Id` milik pengguna ber-`role_label ∈ {anggota, admin}`, dan nilai `author_id` di body/form **harus sama** dengan id tersebut (selain itu 403 "Identitas penulis tidak sesuai dengan pengguna aktif.").
- Endpoint admin (`POST/PUT/DELETE /v1/categories*`, `PATCH .../hidden-gem`, `DELETE /v1/threads/{id}`, `DELETE /v1/replies/{id}`) memerlukan `X-User-Id` milik `admin`.
- Tanpa header / pengguna tidak ditemukan → **401**; pengguna ada tetapi bukan admin pada endpoint admin → **403**.
- Semua endpoint yang menyentuh DB dapat mengembalikan **500** dengan pesan generik bila terjadi kesalahan server/DB.

### 7.1 `GET /health`

- **Auth:** publik. **Query/body:** —
- **200:** `{"status":"ok","database":"ok","version":"0.1.0"}`
- **503:** `{"detail":"Database tidak dapat dihubungi"}` (MySQL tidak dapat dihubungi).

### 7.2 `GET /v1/users`

- **Auth:** publik. **Query/body:** —
- **200:** array `UserOut`: `[{id, display_name, role_label, avatar_key, created_at}, ...]` urut `id`.

### 7.3 `GET /v1/currencies`

- **Auth:** publik. **Query/body:** —
- **200:** array `CurrencyRateOut` (IDR, USD, SGD, MYR, JPY, EUR) dengan `idr_per_unit`, `rate_date = "2026-12-23"`, `rate_source`.

### 7.4 `GET /v1/mock-users` (alias tersembunyi)

- **Auth:** publik. Tidak muncul di OpenAPI (`include_in_schema=False`).
- **200:** sama dengan `GET /v1/users`. Dipertahankan untuk kompatibilitas klien lama.

### 7.5 `GET /v1/categories`

- **Auth:** publik. **Query/body:** —
- **200:** array `CategoryOut`: `id`, `name`, `slug`, `criteria_template`, `description`, `thread_count` urut `id`.

### 7.6 `POST /v1/categories`

- **Auth:** admin (`X-User-Id`). **Body JSON:** `CategoryPayload` (`name` wajib 2–80; `slug` opsional; `criteria_template` opsional ≤ 1000; `description` opsional ≤ 255).
- **201:** `CategoryOut` kategori baru (`thread_count: 0`).
- **401** tanpa header/pengguna tidak ditemukan · **403** bukan admin · **409** nama atau slug sudah digunakan · **422** validasi gagal (mis. field asing, nama < 2, slug tidak valid).
- **Contoh:** `POST /v1/categories` header `X-User-Id: 4`, body `{"name":"Fashion","criteria_template":"Bahan | Ukuran | Perawatan"}` → slug otomatis `fashion`.

### 7.7 `PUT /v1/categories/{category_id}`

- **Auth:** admin. **Path:** `category_id > 0`. **Body JSON:** `CategoryPayload`.
- **200:** `CategoryOut` terbaru (termasuk `thread_count` aktual).
- **401/403** · **404** kategori tidak ditemukan · **409** nama/slug bentrok dengan kategori lain · **422** validasi.

### 7.8 `DELETE /v1/categories/{category_id}`

- **Auth:** admin. **Path:** `category_id > 0`.
- **204:** tanpa body.
- **401/403** · **404** kategori tidak ditemukan · **409** kategori masih memiliki topik (`"Kategori masih memiliki N review. Hapus review di dalamnya terlebih dahulu sebelum menghapus kategori."`) · **422** path tidak valid.

### 7.9 `GET /v1/threads`

- **Auth:** publik.
- **Query opsional:**

| Parameter | Tipe | Default | Aturan |
| --- | --- | --- | --- |
| `category_id` | int | — | `> 0`; hanya topik di kategori tersebut |
| `kind` | enum | — | `review` / `tanya` / `info` |
| `search` | str | — | ≤ 100 karakter; trim; cari di `title` atau `summary`; `%`/`_` literal |
| `q` | str | — | alias tersembunyi untuk `search` (tidak tampil di OpenAPI); bila keduanya dikirim, `search` diutamakan |
| `sort` | enum | `desc` | `desc` = terbaru dulu; `asc` = terlama dulu (tie-break `id`) |
| `hidden_gem` | bool | — | `true` hanya Hidden Gem; `false` hanya non-Hidden Gem |
| `limit` | int | `10` | 1–50 |
| `offset` | int | `0` | ≥ 0 |

- **200:** `ReviewListOut` = `{items: ReviewSummary[], total, limit, offset, total_pages, has_more}`. Tanpa hasil: `items: []`, `total: 0`, `total_pages: 1`, `has_more: false`. `total` adalah sumber counter `N Threads`.
- **422:** nilai query di luar batas/enum tidak valid (mis. `limit=0`, `limit=51`, `offset=-1`, `sort=naik`).

### 7.10 `GET /v1/threads/{thread_id}`

- **Auth:** publik. **Path:** `thread_id > 0`.
- **Query:** `limit` (1–50, default 10) & `offset` (≥ 0, default 0) — memaginasi **balasan akar** (`parent_id IS NULL`), urut `created_at ASC, id ASC`; seluruh turunan akar terpilih selalu disertakan.
- **200:** `ReviewDetail`: field `ReviewSummary` + `criteria_template`, `replies[]` (`ReplyOut`), `replies_total` (jumlah akar), `replies_limit`, `replies_offset`, `replies_total_pages`, `replies_has_more`, `view_3d {enabled:false,label:""}`. `total_replies` (Bubbles), `avg_rating`, `review_count` selalu agregat **penuh**.
- **404:** `{"detail":"Review tidak ditemukan"}` · **422:** path/query tidak valid.

### 7.11 `POST /v1/threads`

- **Auth:** anggota/admin (`X-User-Id`). **Body:** `multipart/form-data` sesuai `ReviewCreate` (lihat 5.3): field wajib `category_id`, `author_id`, `title`, `summary`, `specs`; opsional `kind` (default `review`), `store_url`, `price_min`, `price_max`, `currency_code` (default `IDR`), `image` (file).
- **201:** `ReviewDetail` topik baru (halaman diskusi default, `replies: []`).
- **400:** kategori tidak ditemukan; pengguna tidak ditemukan; format gambar bukan jpg/jpeg/png/webp; ukuran > batas; berkas kosong.
- **401** tanpa header/pengguna tidak ditemukan · **403** bukan anggota/admin atau `author_id ≠` pengguna aktif · **422** validasi field (judul, ringkasan, specs, URL, harga tidak berpasangan/terbalik, mata uang/kind tidak valid, field asing).
- **Catatan:** `specs` yang disimpan dapat memuat tambahan `Kisaran Harga: ...` (beserta estimasi IDR untuk non-IDR) hasil `merge_price_into_specs`; bila INSERT gagal, file gambar yang sudah ditulis dihapus kembali.

### 7.12 `PATCH /v1/threads/{thread_id}/hidden-gem`

- **Auth:** admin. **Path:** `thread_id > 0`. **Body JSON:** `{"is_hidden_gem": true|false}` (`HiddenGemUpdate`).
- **200:** `ReviewDetail` terbaru (halaman diskusi default, `limit=10, offset=0`).
- **401/403** · **404** review tidak ditemukan · **422** body tidak valid/field asing.

### 7.13 `DELETE /v1/threads/{thread_id}`

- **Auth:** admin. **Path:** `thread_id > 0`.
- **204:** tanpa body. MySQL menghapus topik + seluruh `replies` (`ON DELETE CASCADE`); gambar runtime di `uploads/` ikut dihapus aman (gambar `/uploads/seed/...` tidak dihapus).
- **401/403** · **404** review tidak ditemukan · **422** path tidak valid.

### 7.14 `POST /v1/threads/{thread_id}/replies`

- **Auth:** anggota/admin (`X-User-Id`). **Path:** `thread_id > 0`. **Body JSON:** `ReplyCreate`:
  - Balasan akar: `{"author_id": 1, "kind": "review", "body": "...", "rating": 5}` atau `kind: "tanya"|"info"` tanpa `rating` (atau `rating: null`).
  - Nested reply: `{"author_id": 1, "parent_id": 12, "kind": "reply", "body": "...", "rating": null}`.
- **201:** `ReplyOut` lengkap (`id`, `thread_id`, `parent_id`, `author_id`, `author_name`, `author_avatar`, `author_role`, `kind`, `body`, `rating`, `created_at`).
- **400:** pengguna tidak ditemukan; `parent_id` tidak ditemukan ("Balasan induk (parent_id) tidak ditemukan"); induk berasal dari review lain.
- **401/403** (termasuk `author_id ≠` pengguna aktif) · **404** review tidak ditemukan ("Review tidak ditemukan") · **422** validasi: `kind=review` tanpa rating / body < 40; non-review dengan rating; `kind=reply` tanpa `parent_id`; non-reply dengan `parent_id`; body < 3 atau > 2000; field asing.

### 7.15 `DELETE /v1/replies/{reply_id}`

- **Auth:** admin. **Path:** `reply_id > 0`.
- **204:** tanpa body; nested reply turunan ikut terhapus (`fk_replies_parent CASCADE`).
- **401/403** · **404** `{"detail":"Balasan tidak ditemukan"}` · **422** path tidak valid.

### 7.16 Endpoint statis & dokumentasi

| Method | Path | Keterangan |
| --- | --- | --- |
| `GET` | `/uploads/{nama_file}` | File statis dari `UPLOAD_DIR` (gambar seed & hasil upload). `200` bila ada, `404` bila tidak. |
| `GET` | `/docs` | Swagger UI interaktif |
| `GET` | `/redoc` | ReDoc |
| `GET` | `/openapi.json` | Skema OpenAPI 3 |

---

## 8. Cara Menjalankan Tanpa Docker

Prasyarat: **Python 3.11+**, **Node.js 20+ & npm**, **MySQL 8.x** (dapat berjalan di WSL Ubuntu atau instalasi native Windows). Panduan Docker terpisah ada di `DOCKER_GUIDE.md`.

### 8.1 Siapkan MySQL & Basis Data

**Opsi A — MySQL di WSL (konfigurasi yang dipakai pengembangan ini):**

```powershell
# Dari PowerShell Windows; jalankan sebagai root di distro WSL (mis. Ubuntu-24.04)
wsl.exe -u root -e mysql -e "CREATE USER IF NOT EXISTS 'forum_app'@'%' IDENTIFIED BY 'ganti_dengan_password_anda';"
wsl.exe -u root -e mysql -e "CREATE DATABASE IF NOT EXISTS forum_review_topik CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
wsl.exe -u root -e mysql -e "GRANT ALL PRIVILEGES ON forum_review_topik.* TO 'forum_app'@'%'; FLUSH PRIVILEGES;"
```

Lalu muat skema & seed langsung dari dalam WSL (redirect `<` menjaga UTF-8 tetap utuh, termasuk karakter seperti `–` pada data seed):

```bash
# Di dalam WSL (bash), dari folder proyek yang di-mount di /mnt/c
cd "/mnt/c/Users/acerr/Desktop/Bootcamp/Industrial Software Engineer/Last Project"
mysql --default-character-set=utf8mb4 -u root < db/schema.sql
mysql --default-character-set=utf8mb4 -u root < db/seed.sql
# Opsional (data demo): 7 kategori tambahan + 144 topik dummy
mysql --default-character-set=utf8mb4 -u root < db/dummy_threads.sql
```

Atau dari PowerShell tanpa meninggalkan shell:

```powershell
wsl.exe -u root -e bash -lc "cd '/mnt/c/Users/acerr/Desktop/Bootcamp/Industrial Software Engineer/Last Project' && mysql --default-character-set=utf8mb4 < db/schema.sql && mysql --default-character-set=utf8mb4 < db/seed.sql"
# Opsional (data demo):
wsl.exe -u root -e bash -lc "cd '/mnt/c/Users/acerr/Desktop/Bootcamp/Industrial Software Engineer/Last Project' && mysql --default-character-set=utf8mb4 < db/dummy_threads.sql"
```

> Hindari mengirim isi `db/seed.sql` lewat pipe PowerShell 5.1 (`Get-Content ... | wsl.exe ...`) karena encoding output default dapat mengubah karakter non-ASCII pada data seed. Gunakan redirect `<` di atas.

**Opsi B — MySQL native Windows:** jalankan perintah `mysql -u root -p` lalu jalankan `db/schema.sql` dan `db/seed.sql` (mis. `mysql --default-character-set=utf8mb4 -u root -p < db\schema.sql`), lalu opsional `db\dummy_threads.sql`.

**Verifikasi isi database:**

```sql
USE forum_review_topik;
-- Setelah schema.sql + seed.sql (baseline)
SELECT COUNT(*) AS users FROM users;            -- 5
SELECT COUNT(*) AS categories FROM categories;  -- 3
SELECT COUNT(*) AS threads FROM threads;        -- 6
SELECT COUNT(*) AS replies FROM replies;        -- 25

-- Setelah dummy_threads.sql (opsional, data demo)
SELECT COUNT(*) AS categories FROM categories;  -- 10
SELECT COUNT(*) AS threads FROM threads;        -- 150 (15 per kategori)
SELECT COUNT(*) AS replies FROM replies;        -- 25 (tidak berubah)
```

**Siapkan basis data uji (untuk `pytest`):**

```sql
CREATE DATABASE IF NOT EXISTS forum_review_topik_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
GRANT ALL PRIVILEGES ON forum_review_topik_test.* TO 'forum_app'@'%';
FLUSH PRIVILEGES;
```

> Catatan: `conftest.py` terhubung **langsung** ke basis data uji `forum_review_topik_test` (perintah `CREATE DATABASE` dan `USE` di `db/schema.sql` sengaja dilewati), lalu menghapus dan membuat ulang tabel dari `db/schema.sql` serta memuat `db/seed.sql` sebelum setiap test. Karena itu basis data uji harus sudah ada dan `DB_USER` memiliki hak atasnya; basis data utama `forum_review_topik` tidak tersentuh.

### 8.2 Konfigurasi & Jalankan Backend

```powershell
cd "C:\Users\acerr\Desktop\Bootcamp\Industrial Software Engineer\Last Project\backend"

# 1) Siapkan .env dari contoh, lalu isi DB_PASSWORD Anda (jangan commit .env)
Copy-Item .env.example .env
notepad .env

# 2) Buat virtual environment & pasang dependensi
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt   # runtime saja
# .\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt  # bila ingin menjalankan pytest

# 3) Jalankan API
.\.venv\Scripts\python.exe -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

Di WSL/Linux:

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

Verifikasi: <http://127.0.0.1:8000/health> → `{"status":"ok","database":"ok","version":"0.1.0"}`; Swagger di <http://127.0.0.1:8000/docs>.

Isi `backend/.env` minimum:

```env
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=forum_app
DB_PASSWORD=ganti_dengan_password_mysql_anda
DB_NAME=forum_review_topik
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173
MAX_UPLOAD_BYTES=2097152
UPLOAD_DIR=
```

### 8.3 Konfigurasi & Jalankan Frontend

```powershell
cd "..\frontend"
npm.cmd install
# Opsional: bila backend bukan http://localhost:8000, salin .env.example → .env lalu ubah VITE_API_URL
npm.cmd run dev        # http://127.0.0.1:5173
```

Build produksi & pratinjau:

```powershell
npm.cmd run build      # hasil di frontend/dist
npm.cmd run preview    # http://127.0.0.1:4173
```

Di WSL/Linux ganti `npm.cmd` dengan `npm`.

> Origin `http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:4173`, `http://127.0.0.1:4173` sudah diizinkan CORS secara default. Jika membuka frontend dari origin lain, tambahkan ke `CORS_ORIGINS` di `backend/.env` lalu restart backend.

### 8.4 Menjalankan Pengujian Backend

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -q
# Hasil terakhir: 61 passed, 1 warning (deprecation httpx/starlette)
```

`pytest` memakai database terpisah `forum_review_topik_test` dan folder upload sementara di direktori temp OS, sehingga database utama `forum_review_topik` dan folder `backend/uploads/` tidak tersentuh.

### 8.5 Troubleshooting Ringkas

| Gejala | Penyebab umum | Solusi |
| --- | --- | --- |
| `GET /health` → 503 | MySQL belum berjalan / kredensial `.env` salah | Cek `wsl -u root systemctl status mysql` (atau layanan MySQL Windows), cocokkan `DB_HOST/PORT/USER/PASSWORD/NAME` |
| Frontend menampilkan "Tidak dapat terhubung ke server..." | Backend belum jalan atau `VITE_API_URL` salah | Jalankan uvicorn di port 8000, cek `.env` frontend |
| Error CORS di console browser | Origin frontend tidak terdaftar | Tambahkan origin ke `CORS_ORIGINS`, restart backend |
| `address already in use` port 8000/5173 | Proses lain memakai port | Hentikan proses lama (`Get-NetTCPConnection -LocalPort 8000`; `Stop-Process -Id <PID>`) |
| `pip`/`python` tidak dikenali | Python belum di PATH / gunakan launcher | Pakai `py -m venv .venv` atau path Python penuh |
| `npm.ps1 cannot be loaded` (PowerShell) | Kebijakan eksekusi skrip | Gunakan `npm.cmd` seperti contoh di atas |
| `GET /v1/models` → 404 di log | Bukan endpoint Fulas; berasal dari tool/provider OpenCode | Ikuti `Cek-404-v1-models.md` (jangan ubah `VITE_API_URL`) |

---

## 9. Fitur Belum Ada & Harapan Depan

### 9.1 Fitur yang Belum Ada di MVP v0.1

- **Penampil 3D produk:** `ReviewDetail.view_3d` masih `{"enabled": false, "label": ""}`; tombol `btn-3d` di UI nonaktif (placeholder bergaya anyaman).
- **Autentikasi & sesi sungguhan:** identitas pengguna dipilih dari daftar profil dan dikirim lewat header `X-User-Id` tanpa kata sandi/token; belum ada registrasi, login, atau manajemen sesi.
- **Ubah (edit) topik, balasan, dan kategori oleh non-admin** — topik/balasan belum memiliki endpoint `PUT/PATCH` konten (hanya kategori yang bisa diedit admin, dan Hidden Gem untuk topik).
- **Hapus oleh pemilik konten:** penghapusan saat ini khusus admin.
- **Unggah beberapa gambar / galeri / kompresi gambar sisi klien** — baru satu gambar opsional per topik.
- **Validasi konten gambar mendalam** (magic bytes / pemindaian malware) — saat ini berbasis ekstensi & ukuran.
- **Kurs mata uang otomatis:** kurs adalah snapshot statis `2026-12-23`; belum ada pembaruan berkala dari API Bank Indonesia.
- **Notifikasi, mention, langganan topik, tanda "jawaban terbaik".**
- **Pencarian lanjutan** (filter harga/rating, tag, pencarian balasan) dan **sorting selain waktu** (mis. rating tertinggi).
- **Rate limiting, audit log, soft delete, moderasi konten otomatis.**
- **Mode gelap / tema alternatif**, PWA/offline.
- **Kontainerisasi nyata (Dockerfile & compose) serta CI/CD** — panduan tersedia di `DOCKER_GUIDE.md`, tetapi berkas Docker belum dibuat dan belum diuji karena Docker belum terpasang.
- **Repo Git & alur kolaborasi** — proyek belum diinisialisasi sebagai repositori Git; belum ada commit, branch, atau remote.

### 9.2 Harapan Depan

1. **Autentikasi aman** (JWT/sesi) menggantikan header `X-User-Id`, dengan peran tetap `anggota`/`admin`.
2. **Penampil 3D ringan** (mis. WebGL/model viewer) yang memanfaatkan `view_3d` tanpa membebani halaman daftar.
3. **Edit & hapus terbatas pemilik** (dengan moderasi admin) serta riwayat perubahan.
4. **Kontainerisasi teruji** menggunakan konfigurasi referensi di `DOCKER_GUIDE.md` (MySQL 8 + FastAPI + React/Nginx) dan otomasi CI (lint, pytest, build).
5. **Kurs mata uang terjadwal** dan dukungan format harga yang lebih kaya.
6. **Pencarian & filter yang lebih kaya** (rentang harga, rating minimal, tag) serta rekomendasi Hidden Gem berbasis komunitas.
7. **Peningkatan aksesibilitas & internasionalisasi** (pilihan bahasa, audit kontras, uji pembaca layar).
8. **Skalabilitas**: connection pool MySQL, caching agregat, object storage untuk gambar, dan observability (metrics/log terpusat).

---

*Fulas – Forum Ulasan · Kriteria dulu, ulasan menyusul.*
