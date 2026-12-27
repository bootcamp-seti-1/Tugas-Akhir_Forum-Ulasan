# Panduan Docker — Fulas – Forum Ulasan

Dokumen ini berisi langkah menyiapkan Docker di Windows (WSL2), memverifikasi instalasi, lalu menjalankan **Fulas – Forum Ulasan** sebagai tiga layanan: **MySQL 8 (`db`)**, **FastAPI (`backend`)**, dan **React + Nginx (`frontend`)**.

> **Status jujur saat dokumen ini disusun**
> - Docker **belum terpasang** di mesin pengembangan ini, sehingga seluruh perintah di dokumen ini **belum diuji langsung**.
> - Berkas `Dockerfile`, `docker-compose.yml`, `nginx.conf`, dan `.dockerignore` **belum dibuat** di dalam proyek. Seluruh konfigurasi di Bagian 6–9 adalah **konfigurasi referensi lengkap** yang dapat Anda salin saat Docker sudah tersedia.
> - Selama Docker belum dipakai, jalankan aplikasi **tanpa Docker** mengikuti `README.md` Bagian 8 (MySQL di WSL + uvicorn lokal + Vite lokal).
> - Panduan ini tidak mengubah `VITE_API_URL` lokal (`frontend/.env`, default `http://localhost:8000`) dan tidak menambah endpoint apa pun ke backend.

---

## Daftar Isi

1. [Arsitektur Kontainer yang Dituju](#1-arsitektur-kontainer-yang-dituju)
2. [Instalasi Docker di Windows + WSL2](#2-instalasi-docker-di-windows--wsl2)
3. [Konfigurasi `.wslconfig`](#3-konfigurasi-wslconfig)
4. [Verifikasi CLI, Daemon, dan Status Kontainer](#4-verifikasi-cli-daemon-dan-status-kontainer)
5. [Memeriksa Konsumsi CPU & Memori](#5-memeriksa-konsumsi-cpu--memori)
6. [Berkas Referensi: Docker Compose](#6-berkas-referensi-docker-compose)
7. [Berkas Referensi: Backend (FastAPI)](#7-berkas-referensi-backend-fastapi)
8. [Berkas Referensi: Frontend (React + Nginx)](#8-berkas-referensi-frontend-react--nginx)
9. [Environment & Variabel Compose](#9-environment--variabel-compose)
10. [Alur Menjalankan, Log, dan Menghentikan](#10-alur-menjalankan-log-dan-menghentikan)
11. [Bukti Persistensi Lintas Restart](#11-bukti-persistensi-lintas-restart)
12. [Checklist Kebersihan Sebelum Commit/Serah Terima](#12-checklist-kebersihan-sebelum-commitserah-terima)
13. [Tabel Diagnosis Error](#13-tabel-diagnosis-error)

---

## 1. Arsitektur Kontainer yang Dituju

```
┌──────────────────────────── Docker network (default compose) ────────────────────────────┐
│                                                                                           │
│  ┌──────────────┐        ┌─────────────────────────┐        ┌──────────────────────────┐  │
│  │ db           │        │ backend                 │        │ frontend                 │  │
│  │ mysql:8.0    │◀───────│ build ./backend         │        │ build ./frontend (multi- │  │
│  │ port 3306    │ 3306   │ uvicorn :8000           │        │ stage) → nginx :80       │  │
│  │ volume       │        │ volume uploads          │        │ file statis hasil build  │  │
│  │ db_data      │        │ /app/uploads            │        │                          │  │
│  └──────────────┘        └─────────────────────────┘        └──────────────────────────┘  │
└───────────────────────────────────────────────────────────────────────────────────────────┘
        ▲ (opsional)                    ▲                                  ▲
        │ 127.0.0.1:3307:3306           │ 127.0.0.1:8000:8000             │ 127.0.0.1:8080:80
        │ untuk alat DB di host         │ browser → API + /uploads        │ browser → UI React
```

| Layanan | Image / Build | Port host → kontainer | Data persisten | Catatan |
| --- | --- | --- | --- | --- |
| `db` | `mysql:8.0` | `127.0.0.1:3307:3306` (opsional; hindari 3306 bila MySQL WSL lokal masih jalan) | volume bernama `db_data` → `/var/lib/mysql` | Inisialisasi otomatis dari `db/schema.sql` + `db/seed.sql` saat volume masih kosong; healthcheck `mysqladmin ping` |
| `backend` | `build: ./backend` | `127.0.0.1:8000:8000` | bind mount `./backend/uploads:/app/uploads` (atau volume bernama + penyalinan seed) | `DB_HOST=db` (nama service), `env_file: ./backend/.env`, `depends_on: db (service_healthy)`, CORS memuat origin frontend kontainer (`http://localhost:8080`, `http://127.0.0.1:8080`) |
| `frontend` | `build: ./frontend` (multi-stage Node → Nginx) | `127.0.0.1:8080:80` | — (statis di dalam image) | `VITE_API_URL` di-*bake* saat build; Nginx menyajikan `dist/` dengan fallback SPA |

**Penting tentang alamat API dari browser:** `VITE_API_URL` dibaca oleh kode frontend yang berjalan **di browser pengguna**, bukan di dalam jaringan Docker. Karena itu nilainya harus alamat yang dapat dijangkau browser di host — mis. `http://localhost:8000` — **bukan** `http://backend:8000`. Sebaliknya, backend mengakses MySQL lewat nama service Compose `db` pada port `3306`.

---

## 2. Instalasi Docker di Windows + WSL2

### 2.1 Prasyarat

- Windows 11 (64-bit) atau Windows 10 22H2+ (build 19045+).
- Virtualisasi aktif di BIOS/UEFI (Intel VT-x / AMD-V).
- WSL2 terpasang dengan distro Linux (mis. Ubuntu-24.04 — sama seperti lingkungan MySQL lokal proyek ini).
- Hak administrator untuk instalasi.

### 2.2 Pasang/Perbarui WSL2

Jalankan di PowerShell **sebagai Administrator**:

```powershell
# Pasang WSL + distro default (bila belum pernah)
wsl --install

# Pastikan versi default WSL2
wsl --set-default-version 2

# Perbarui kernel/komponen WSL
wsl --update

# Cek distro & versinya (harus VERSION 2)
wsl -l -v
```

Bila Ubuntu belum ada: `wsl --install -d Ubuntu-24.04`. Setelah distro siap, buat username/password Linux seperti biasa.

### 2.3 Pasang Docker Desktop (backend WSL 2)

1. Unduh **Docker Desktop for Windows** dari situs resmi Docker, lalu jalankan installer (`Docker Desktop Installer.exe`).
2. Pada opsi instalasi, centang **Use WSL 2 instead of Hyper-V (recommended)** (bila muncul).
3. Setelah selesai, restart Windows bila diminta, lalu buka **Docker Desktop** dan tunggu sampai status di kiri bawah menunjukkan **Engine running**.
4. Buka **Settings → General**:
   - Pastikan **Use the WSL 2 based engine** tercentang.
5. Buka **Settings → Resources → WSL Integration**:
   - Aktifkan **Enable integration with my default WSL distro**.
   - Aktifkan toggle untuk distro yang dipakai (mis. **Ubuntu-24.04**).
   - Klik **Apply & restart**.
6. Opsional: **Settings → Resources → Advanced** untuk mengatur batas CPU/memori/disk Docker Desktop (lihat juga Bagian 3).

### 2.4 Pastikan `docker` tersedia di WSL

```powershell
wsl -d Ubuntu-24.04 -e docker --version
wsl -d Ubuntu-24.04 -e docker compose version
```

Jika perintah di WSL belum menemukan `docker`, periksa ulang langkah integrasi distro pada **Settings → Resources → WSL Integration**, lalu buka ulang terminal WSL.

> **Catatan konflik dengan MySQL lokal:** Lingkungan pengembangan proyek ini sudah memiliki MySQL 8 di WSL yang mendengarkan port `3306`. Saat memakai Compose, **jangan** memetakan port host `3306` untuk kontainer `db` (gunakan `3307:3306` bila perlu diakses dari host, atau tidak perlu dipetakan sama sekali karena backend mengakses `db:3306` lewat jaringan internal Compose).

---

## 3. Konfigurasi `.wslconfig`

Buat/ubah berkas `C:\Users\<nama-anda>\.wslconfig` (di PowerShell: `notepad $env:USERPROFILE\.wslconfig`). `.wslconfig` mengatur sumber daya VM WSL2 secara keseluruhan (berlaku untuk distro WSL, termasuk saat Docker Desktop memakai backend WSL2).

```ini
# %USERPROFILE%\.wslconfig
[wsl2]
# Batasi memori VM WSL2 (sesuaikan dengan RAM fisik; sisakan untuk Windows)
memory=4GB
# Jumlah prosesor virtual untuk VM WSL2
processors=2
# Swap VM WSL2
swap=2GB
# Teruskan port localhost dari WSL ke Windows (default true)
localhostForwarding=true
```

Terapkan perubahan:

```powershell
wsl --shutdown
# Tunggu beberapa detik, lalu buka lagi Docker Desktop / terminal WSL
```

Catatan:

- `wsl --shutdown` menghentikan **semua** distro WSL (termasuk layanan MySQL di dalamnya) dan akan mematikan sementara mesin Docker Desktop; jalankan ulang Docker Desktop setelahnya.
- Selain `.wslconfig`, Docker Desktop memiliki pengaturan sendiri di **Settings → Resources → Advanced** (CPU, memory, disk image). Jika keduanya diatur, gunakan nilai yang konsisten dan tidak melebihi kapasitas fisik mesin.
- Untuk mengembalikan ke default, hapus baris `memory`/`processors`/`swap` lalu `wsl --shutdown`.

---

## 4. Verifikasi CLI, Daemon, dan Status Kontainer

Jalankan di PowerShell (atau terminal WSL yang sudah terintegrasi):

```powershell
# 1) Versi CLI & Compose
docker --version
docker compose version

# 2) Client + Server (daemon) — pastikan Server muncul dan tidak ada error koneksi
docker version

# 3) Informasi daemon: Storage Driver, Cgroup, jumlah CPU, total memori, runtime
docker info

# 4) Uji fungsional paling dasar
docker run --rm hello-world
```

Hasil yang diharapkan:

- `docker --version` → `Docker version 2x.x.x, build ...`
- `docker compose version` → `Docker Compose version v2.x.x`
- `docker version` → bagian **Server** menampilkan `Engine: ...` (bukan error "Cannot connect to the Docker daemon").
- `docker info` → memuat `Server Version`, `Storage Driver`, `CPUs`, `Total Memory`, `Operating System: Docker Desktop`.
- `docker run --rm hello-world` → pesan `Hello from Docker!` lalu kontainer terhapus otomatis (`--rm`).

### 4.1 Status kontainer

```powershell
# Kontainer yang sedang berjalan
docker ps

# Semua kontainer (termasuk yang berhenti/exited) + kode keluar
docker ps -a

# Status layanan Compose (dari folder proyek yang berisi docker-compose.yml)
docker compose ps
docker compose ps -a
```

Keterangan kolom penting:

- `STATUS`: `Up ... (healthy)` untuk `db`/`backend` bila healthcheck lolos; `Up ... (unhealthy)` atau `Restarting` menandakan masalah (lihat Bagian 13).
- `PORTS`: mis. `0.0.0.0:8000->8000/tcp`, `127.0.0.1:8080->80/tcp`, `127.0.0.1:3307->3306/tcp`.
- `NAMES`: biasanya `<folder-proyek>-db-1`, `<folder-proyek>-backend-1`, `<folder-proyek>-frontend-1`.

### 4.2 Log & detail kontainer

```powershell
docker compose logs --tail=100 db
docker compose logs --tail=100 backend
docker compose logs --tail=100 frontend

# Ikuti log waktu nyata (Ctrl+C untuk berhenti melihat, kontainer tetap jalan)
docker compose logs -f backend

# Inspeksi healthcheck & environment kontainer
docker inspect --format "{{json .State.Health}}" <nama-kontainer-db>
docker compose exec backend env
```

---

## 5. Memeriksa Konsumsi CPU & Memori

```powershell
# Statistik langsung semua kontainer yang berjalan (CPU %, MEM USAGE/LIMIT, NET I/O, PIDs)
docker stats --no-stream

# Statistik khusus layanan Compose (format tabel)
docker compose stats --no-stream

# Pemakaian disk image, kontainer, volume, build cache
docker system df
docker system df -v
```

Di dalam WSL (bila perlu):

```powershell
wsl -d Ubuntu-24.04 -e free -h
wsl -d Ubuntu-24.04 -e nproc
```

Panduan sehat untuk MVP lokal: `db` biasanya paling banyak memakai memori (MySQL 8 ± 300–500 MB saat idle), `backend` (uvicorn 1 worker) ± 80–150 MB, `frontend` (Nginx) ± 10–30 MB. Jika `docker stats` menunjukkan kontainer terus naik tanpa batas atau CPU 100 % saat idle, periksa log (Bagian 13).

---

## 6. Berkas Referensi: Docker Compose

Berkas: `docker-compose.yml` di **root proyek** (sejajar `README.md` dan `db/`). Konfigurasi berikut adalah referensi yang belum diuji langsung.

```yaml
# docker-compose.yml — Fulas – Forum Ulasan
# Referensi: jalankan dari root proyek:  docker compose up -d --build
# Rahasia diambil dari file .env di root proyek (jangan di-commit).

services:
  db:
    image: mysql:8.0
    container_name: fulas-db
    restart: unless-stopped
    environment:
      MYSQL_ROOT_PASSWORD: ${DB_ROOT_PASSWORD:?Set DB_ROOT_PASSWORD di .env root}
      MYSQL_DATABASE: forum_review_topik
      MYSQL_USER: forum_app
      MYSQL_PASSWORD: ${DB_PASSWORD:?Set DB_PASSWORD di .env root}
    command:
      - --character-set-server=utf8mb4
      - --collation-server=utf8mb4_unicode_ci
    ports:
      # Opsional untuk alat DB di host. Sengaja 3307 agar tidak bentrok dengan
      # MySQL lokal WSL yang memakai 3306. Backend tetap memakai db:3306.
      - "127.0.0.1:3307:3306"
    volumes:
      # Data MySQL persisten (tidak terhapus oleh `docker compose down`)
      - db_data:/var/lib/mysql
      # Dijalankan otomatis HANYA saat volume data masih kosong (inisialisasi pertama)
      - ./db/schema.sql:/docker-entrypoint-initdb.d/01-schema.sql:ro
      - ./db/seed.sql:/docker-entrypoint-initdb.d/02-seed.sql:ro
      # Opsional (demo): aktifkan baris ini untuk memuat 7 kategori + 144 topik dummy
      # - ./db/dummy_threads.sql:/docker-entrypoint-initdb.d/03-dummy-threads.sql:ro
    healthcheck:
      test: ["CMD-SHELL", "mysqladmin ping -h 127.0.0.1 -u root -p\"$$MYSQL_ROOT_PASSWORD\" --silent"]
      interval: 10s
      timeout: 5s
      retries: 10
      start_period: 20s

  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile
    container_name: fulas-backend
    restart: unless-stopped
    env_file:
      - ./backend/.env
    environment:
      # Override eksplisit: di dalam jaringan Compose, MySQL beralamat di service `db`,
      # bukan 127.0.0.1 seperti pada backend/.env lokal.
      DB_HOST: db
      DB_PORT: "3306"
      DB_USER: forum_app
      DB_PASSWORD: ${DB_PASSWORD:?Set DB_PASSWORD di .env root}
      DB_NAME: forum_review_topik
      UPLOAD_DIR: /app/uploads
      CORS_ORIGINS: "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173,http://localhost:8080,http://127.0.0.1:8080"
    ports:
      - "127.0.0.1:8000:8000"
    volumes:
      # Bind mount: berkas seed (uploads/seed/*.webp) tetap terlihat dan file upload
      # runtime tersimpan di host. Lihat catatan volume bernama di bawah.
      - ./backend/uploads:/app/uploads
    depends_on:
      db:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3)"]
      interval: 15s
      timeout: 5s
      retries: 5
      start_period: 15s

  frontend:
    build:
      context: ./frontend
      dockerfile: Dockerfile
      args:
        # URL dari sudut pandang BROWSER di host (bukan http://backend:8000)
        VITE_API_URL: "http://localhost:8000"
    container_name: fulas-frontend
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:80"
    depends_on:
      backend:
        condition: service_healthy

volumes:
  db_data:
```

**Catatan penting konfigurasi:**

1. **Inisialisasi DB hanya sekali.** Skrip di `/docker-entrypoint-initdb.d/` (`schema.sql` lalu `seed.sql`, ditambah `dummy_threads.sql` bila baris opsional diaktifkan) dijalankan image `mysql:8.0` hanya ketika `/var/lib/mysql` masih kosong. Setelah `db_data` berisi data, mengubah `db/*.sql` atau restart tidak menjalankan ulang init. Untuk inisialisasi ulang dari nol: `docker compose down -v` (menghapus volume `db_data` — semua data hilang) lalu `docker compose up -d --build`.
2. **Urutan init:** `01-schema.sql` membuat database `forum_review_topik`, tabel `users`, `categories`, `threads`, `replies`; `02-seed.sql` memuat data awal idempoten (`INSERT IGNORE`); `03-dummy-threads.sql` (opsional, aktifkan baris volume di atas sebelum inisialisasi pertama) menambah 7 kategori + 144 topik dummy sehingga total 10 kategori dengan masing-masing 15 topik (`replies` tetap 25). Semua berkas memakai `USE forum_review_topik`.
3. **Healthcheck `db`:** `mysqladmin ping` mengembalikan sukses setelah server siap menerima koneksi; `start_period` memberi waktu inisialisasi awal. Backend baru dijalankan setelah `db` berstatus `healthy` (`depends_on: condition: service_healthy`).
4. **Koneksi backend → DB:** di dalam kontainer, `127.0.0.1` adalah kontainer backend sendiri, bukan MySQL. Karena itu `environment.DB_HOST=db` meng-override nilai `DB_HOST=127.0.0.1` yang mungkin ada di `backend/.env` lokal (di Compose, `environment` menang atas `env_file`).
5. **Volume `uploads`:**
   - **Bind mount `./backend/uploads:/app/uploads` (dipakai di atas)** — paling sederhana: gambar seed di `backend/uploads/seed/` langsung terlihat, dan gambar hasil upload tersimpan di host (masuk `.gitignore`). Cocok untuk Windows + Docker Desktop.
   - **Alternatif volume bernama** (`uploads_data:/app/uploads`): hati-hati, volume bernama yang baru dibuat **menutupi** isi `/app/uploads` dari image (termasuk `seed/`). Bila memilih ini, Anda harus menyalin `seed/` ke volume saat pertama kali (mis. lewat entrypoint atau `docker compose cp`), atau memisahkan lokasi seed. Karena itu referensi memakai bind mount.
6. **Port host:**
   - `db`: `127.0.0.1:3307:3306` — opsional; bisa dihapus bila tidak perlu mengakses MySQL dari host. Jangan ganti ke `3306:3306` bila MySQL WSL lokal masih aktif.
   - `backend`: `127.0.0.1:8000:8000` — harus sama dengan `VITE_API_URL` yang di-*bake* ke frontend dan terdaftar di `CORS_ORIGINS`.
   - `frontend`: `127.0.0.1:8080:80` — buka `http://localhost:8080`. Bila 8080 bentrok, ganti sisi kiri (mis. `8081:80`) **dan** tambahkan `http://localhost:8081` / `http://127.0.0.1:8081` ke `CORS_ORIGINS` backend.
7. **`env_file: ./backend/.env`:** pastikan file `backend/.env` ada (salin dari `backend/.env.example`). File ini tidak boleh di-commit; `.gitignore` sudah mengabaikannya. `DB_PASSWORD` di `backend/.env` sebaiknya sama dengan `DB_PASSWORD` di `.env` root, atau biarkan di-override oleh `${DB_PASSWORD}` dari root.
8. **Tidak ada `version:`** di Compose modern (field usang).

---

## 7. Berkas Referensi: Backend (FastAPI)

### 7.1 `backend/Dockerfile`

```dockerfile
# backend/Dockerfile — referensi (belum diuji)
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# Salin definisi dependensi lebih dulu agar layer pip ter-cache
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# Salin kode aplikasi (tanpa .venv/.env/cache berkat .dockerignore)
COPY . .

# Folder upload dibuat di dalam image; ditimpa bind mount saat runtime
RUN mkdir -p /app/uploads

EXPOSE 8000

# 1 worker untuk MVP; di dalam kontainer harus bind 0.0.0.0
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
```

Catatan:

- `requirements-dev.txt` (pytest/httpx) tidak diinstal ke image produksi; gunakan `requirements.txt`.
- `uvicorn` bind ke `0.0.0.0` di dalam kontainer agar port `8000` dapat dipublikasikan ke host; di host tetap dipetakan ke `127.0.0.1:8000` agar tidak terbuka ke jaringan luar.
- Jika memakai `python:3.12-slim`, modul standar `urllib.request` tersedia untuk healthcheck.

### 7.2 `backend/.dockerignore`

```gitignore
# Rahasia & konfigurasi lokal (jangan pernah masuk build context/image)
.env
.env.*

# Virtual environment & cache Python
.venv/
__pycache__/
*.py[cod]
.pytest_cache/

# Berkas pengujian (tidak diperlukan runtime)
tests/

# Upload runtime: jangan bake file upload pengguna ke image.
# Pengecualian: seed gambar tetap disertakan lewat aturan negasi di bawah
# (dibutuhkan bila tidak memakai bind mount; dengan bind mount tetap aman).
uploads/*
!uploads/seed/
!uploads/seed/**

# Lain-lain
*.log
```

> Bila Anda memilih bind mount `./backend/uploads:/app/uploads` (default referensi), isi `uploads/` image tidak terpakai saat runtime; aturan negasi `seed/` di atas tetap dipertahankan agar image mandiri (tanpa bind mount) masih memiliki gambar seed.

### 7.3 CORS untuk frontend kontainer

Backend membaca `CORS_ORIGINS` (dipisah koma). Untuk frontend kontainer di `http://localhost:8080`, origin yang harus diizinkan:

```env
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173,http://localhost:8080,http://127.0.0.1:8080
```

`main.py` sudah mengizinkan header `Content-Type`, `Accept`, `X-User-Id` dan method `GET/POST/PUT/PATCH/DELETE/OPTIONS` dengan `allow_credentials=False`. Tidak perlu mengubah kode backend untuk Docker.

---

## 8. Berkas Referensi: Frontend (React + Nginx)

### 8.1 `frontend/Dockerfile`

```dockerfile
# frontend/Dockerfile — referensi multi-stage (belum diuji)

# ---------- Tahap 1: Build produksi dengan Node ----------
FROM node:22-alpine AS build

WORKDIR /app

# VITE_* dibaca saat `vite build`, jadi harus tersedia sebagai ARG/ENV di tahap build.
# Default http://localhost:8000 = alamat backend dari sudut pandang browser di host.
ARG VITE_API_URL=http://localhost:8000
ENV VITE_API_URL=${VITE_API_URL}

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# ---------- Tahap 2: Sajikan statis dengan Nginx ----------
FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
```

### 8.2 `frontend/nginx.conf`

```nginx
# frontend/nginx.conf — referensi (belum diuji)
server {
    listen 80;
    server_name _;

    root /usr/share/nginx/html;
    index index.html;

    # Kompresi aset teks
    gzip on;
    gzip_types text/plain text/css application/javascript application/json image/svg+xml;
    gzip_min_length 1024;

    # Cache panjang untuk aset ber-hash dari Vite
    location /assets/ {
        expires 30d;
        add_header Cache-Control "public, immutable";
        try_files $uri =404;
    }

    # Fallback SPA: rute apa pun diarahkan ke index.html
    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

Catatan:

- **Base URL API:** `VITE_API_URL` di-*bake* ke bundle saat `RUN npm run build` (Vite mengganti `import.meta.env.VITE_API_URL` secara statis). Mengubah nilai `ARG`/`ENV` di `docker-compose.yml` wajib diikuti `docker compose up -d --build` (bukan sekadar restart). Nilai default `http://localhost:8000` membuat browser memanggil backend yang dipublikasikan di host port 8000.
- **Tidak ada proxy `/api` di Nginx:** frontend memanggil `http://localhost:8000` secara langsung (CORS di backend). Ini sejalan dengan `frontend/src/api.js` yang tidak memakai path relatif.
- **Gambar upload:** `resolveAssetUrl()` di `api.js` membentuk `http://localhost:8000/uploads/...`, dilayani oleh backend (bukan Nginx frontend).
- **Origin CORS:** browser mengirim `Origin: http://localhost:8080` (atau `http://127.0.0.1:8080`). Pastikan keduanya ada di `CORS_ORIGINS` backend (lihat 7.3).
- **Font lokal:** `@fontsource` ikut ter-bundle ke `dist/assets/*.woff2`, sehingga tidak ada permintaan eksternal.

### 8.3 `frontend/.dockerignore`

```gitignore
node_modules/
dist/
.vite/
.env
.env.*
npm-debug.log*
*.log
```

---

## 9. Environment & Variabel Compose

### 9.1 `.env` di root proyek (khusus interpolasi Compose)

Compose otomatis membaca `.env` di folder yang sama dengan `docker-compose.yml`. File ini sudah tercakup `.gitignore` root (`/.env` → pola `.env`).

```env
# .env (root proyek) — JANGAN di-commit. Ganti dengan kata sandi kuat.
DB_ROOT_PASSWORD=ganti_dengan_password_root_mysql
DB_PASSWORD=ganti_dengan_password_forum_app
```

Variabel ini dipakai untuk `MYSQL_ROOT_PASSWORD`, `MYSQL_PASSWORD`, dan `DB_PASSWORD` backend. Jangan menuliskan kata sandi asli di dokumentasi atau berkas yang di-commit.

### 9.2 `backend/.env` (dibaca via `env_file`)

Salin dari `backend/.env.example` (sudah ada di proyek), lalu isi nilai lokal. Nilai yang relevan untuk Compose:

```env
DB_HOST=127.0.0.1          # akan di-override menjadi `db` oleh docker-compose.yml
DB_PORT=3306
DB_USER=forum_app
DB_PASSWORD=ganti_dengan_password_forum_app
DB_NAME=forum_review_topik
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173
MAX_UPLOAD_BYTES=2097152
UPLOAD_DIR=                 # di-override menjadi /app/uploads di dalam kontainer
```

### 9.3 Ringkasan variabel lingkungan kontainer

| Variabel | Layanan | Nilai di Compose | Sumber |
| --- | --- | --- | --- |
| `MYSQL_ROOT_PASSWORD` | `db` | `${DB_ROOT_PASSWORD}` | `.env` root |
| `MYSQL_DATABASE` | `db` | `forum_review_topik` | tetap di compose |
| `MYSQL_USER` / `MYSQL_PASSWORD` | `db` | `forum_app` / `${DB_PASSWORD}` | compose + `.env` root |
| `DB_HOST` | `backend` | `db` | override `environment` |
| `DB_PORT` | `backend` | `3306` | override `environment` |
| `DB_USER` / `DB_NAME` | `backend` | `forum_app` / `forum_review_topik` | override `environment` |
| `DB_PASSWORD` | `backend` | `${DB_PASSWORD}` | `.env` root |
| `UPLOAD_DIR` | `backend` | `/app/uploads` | override `environment` |
| `CORS_ORIGINS` | `backend` | 4 origin lokal + `localhost:8080` + `127.0.0.1:8080` | override `environment` |
| `MAX_UPLOAD_BYTES` | `backend` | `2097152` (dari `backend/.env`) | `env_file` |
| `VITE_API_URL` | `frontend` (build arg) | `http://localhost:8000` | `docker-compose.yml` `build.args` |

Validasi hasil interpolasi tanpa menjalankan kontainer:

```powershell
docker compose config
```

Perintah ini menampilkan konfigurasi final; **berhati-hatilah** karena nilai password ikut tercetak di layar — jangan menempelkan outputnya ke dokumen publik.

---

## 10. Alur Menjalankan, Log, dan Menghentikan

### 10.1 Prasyarat sebelum `up`

1. Docker Desktop berjalan (**Engine running**).
2. Berkas referensi sudah dibuat di proyek: `docker-compose.yml`, `.env` (root), `backend/Dockerfile`, `backend/.dockerignore`, `frontend/Dockerfile`, `frontend/nginx.conf`, `frontend/.dockerignore`.
3. `backend/.env` ada (salin dari `backend/.env.example`).
4. Port host yang dipakai (`8000`, `8080`, `3307`) tidak dipakai proses lain. Hentikan dulu backend/uvicorn lokal (8000) dan Vite lokal (5173) bila ingin menjalankan versi kontainer; MySQL WSL lokal di 3306 boleh tetap jalan karena kontainer dipetakan ke 3307.

### 10.2 Build & jalankan

Dari root proyek:

```powershell
docker compose up -d --build
```

Arti opsi:

- `--build` — membangun ulang image `backend` dan `frontend` dari Dockerfile (wajib setelah mengubah kode atau `VITE_API_URL`).
- `-d` — berjalan di latar belakang (*detached*).

Urutan yang terjadi:

1. Compose membuat network & volume `db_data` (bila belum ada).
2. `db` start → MySQL menjalankan `01-schema.sql` + `02-seed.sql` (hanya saat volume kosong) → healthcheck `mysqladmin ping` sampai `healthy`.
3. `backend` dibangun lalu start setelah `db` healthy → `/health` dipoll sampai `healthy`.
4. `frontend` dibangun (Node `npm ci` + `npm run build`, lalu disalin ke Nginx) → start setelah `backend` healthy.
5. Akses:
   - Frontend: <http://localhost:8080>
   - Backend health: <http://localhost:8000/health> → `{"status":"ok","database":"ok","version":"0.1.0"}`
   - Swagger: <http://localhost:8000/docs>
   - MySQL dari host (opsional): `127.0.0.1:3307`, user `forum_app` / `root`.

### 10.3 Pantau status & log

```powershell
docker compose ps
# Tunggu sampai db & backend (dan frontend) berstatus healthy/Up

docker compose logs -f db
docker compose logs -f backend
docker compose logs -f frontend
# atau semua layanan sekaligus:
docker compose logs -f --tail=100
```

Cek cepat dari host:

```powershell
Invoke-RestMethod "http://127.0.0.1:8000/health"
Invoke-RestMethod "http://127.0.0.1:8000/v1/threads?limit=2&offset=0" | ConvertTo-Json -Depth 5
Invoke-WebRequest "http://127.0.0.1:8080" -UseBasicParsing | Select-Object StatusCode
```

Cek isi DB di dalam kontainer:

```powershell
docker compose exec db mysql -u forum_app -p forum_review_topik -e "SELECT COUNT(*) AS threads FROM threads; SELECT COUNT(*) AS replies FROM replies; SELECT COUNT(*) AS categories FROM categories; SELECT COUNT(*) AS users FROM users;"
# → threads 6, replies 25, categories 3, users 5 (baseline schema + seed)
# Bila baris opsional dummy_threads.sql diaktifkan: threads 150, replies 25, categories 10, users 5
```

### 10.4 Menghentikan & menyalakan ulang **tanpa menghapus data**

```powershell
# Hentikan & hapus kontainer + network, TETAPI volume db_data TETAP ADA
docker compose down

# Nyalakan lagi tanpa build ulang
docker compose up -d

# Atau restart layanan tertentu saja
docker compose restart backend
docker compose restart db
```

> **Jangan pakai `docker compose down -v`** kecuali Anda memang ingin menghapus volume `db_data` (semua data MySQL hilang) dan memaksa inisialisasi ulang dari `schema.sql` + `seed.sql`. `down` tanpa `-v` tidak menghapus volume maupun file di bind mount `./backend/uploads`.

### 10.5 Membangun ulang setelah perubahan kode

```powershell
# Backend berubah (Python)
docker compose up -d --build backend

# Frontend berubah (React) atau VITE_API_URL berubah
docker compose up -d --build frontend

# Semua layanan
docker compose up -d --build
```

---

## 11. Bukti Persistensi Lintas Restart

Tujuan: membuktikan bahwa data MySQL (volume `db_data`) dan gambar upload (bind mount `./backend/uploads`) **tidak hilang** setelah kontainer dimatikan dan dinyalakan lagi.

### 11.1 Skenario manual melalui UI

1. Jalankan `docker compose up -d --build`, tunggu semua sehat, buka <http://localhost:8080>.
2. Pilih profil **Admin_Forum** (admin) atau anggota, buat topik baru **dengan gambar** dan catat judul/id-nya (mis. "Uji Persistensi Docker").
3. Tambahkan satu balasan pada topik tersebut.
4. Matikan seluruh layanan **tanpa menghapus volume**:
   ```powershell
   docker compose down
   docker compose ps -a          # kontainer sudah tidak ada; volume belum diperiksa di sini
   docker volume ls | Select-String "db_data"
   ```
5. Nyalakan kembali:
   ```powershell
   docker compose up -d
   docker compose ps             # tunggu db & backend healthy
   ```
6. Buka lagi <http://localhost:8080> → topik "Uji Persistensi Docker", balasannya, rating, dan gambar `/uploads/<uuid>.<ext>` masih ada.
7. Bersihkan topik uji lewat tombol **Hapus Review** admin (atau `DELETE /v1/threads/{id}`) agar data kembali ke seed murni.

### 11.2 Skenario otomatis (PowerShell 7+ / `pwsh`)

> Blok ini memakai parameter `-Form` pada `Invoke-RestMethod` yang tersedia di **PowerShell 7+ (`pwsh`)**. Di Windows PowerShell 5.1, jalankan blok yang sama lewat `pwsh` atau ganti langkah `POST /v1/threads` dengan `curl.exe -X POST ... -F "category_id=1" -F "author_id=4" ...` (atau gunakan UI di <http://localhost:8080>).

```powershell
# 1) Pastikan layanan hidup & sehat
docker compose up -d --build
docker compose ps

# 2) Buat topik uji via API (admin id 4 di seed) — multipart
$headers = @{ "X-User-Id" = "4" }
$form = @{
  category_id = "1"
  author_id   = "4"
  title       = "Uji Persistensi Docker"
  kind        = "review"
  summary     = "Topik uji untuk membuktikan data MySQL tetap ada setelah docker compose down lalu up kembali."
  specs       = "Dimensi: 10 x 10 cm | Berat: 1 kg | Material: uji"
}
$created = Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:8000/v1/threads" -Headers $headers -Form $form
$idBaru = $created.id
"Topik dibuat dengan id=$idBaru"

# 3) Matikan kontainer TANPA -v (volume db_data tetap)
docker compose down

# 4) Nyalakan lagi
docker compose up -d
# Tunggu hingga backend healthy (maksimal ~120 detik)
$status = ""
for ($i = 0; $i -lt 40 -and $status -ne "healthy"; $i++) {
  Start-Sleep -Seconds 3
  $status = docker inspect --format "{{.State.Health.Status}}" fulas-backend 2>$null
}
if ($status -ne "healthy") { throw "Backend tidak sehat: $status (cek: docker compose logs backend)" }
docker compose ps

# 5) Verifikasi topik masih ada
$detail = Invoke-RestMethod "http://127.0.0.1:8000/v1/threads/$idBaru"
"Setelah restart: id=$($detail.id) title=$($detail.title)"

# 6) Bersihkan data uji
Invoke-RestMethod -Method Delete -Uri "http://127.0.0.1:8000/v1/threads/$idBaru" -Headers $headers
```

Kriteria lulus:

- `GET /v1/threads/{idBaru}` setelah `down` → `up` mengembalikan **200** dengan judul yang sama.
- `SELECT COUNT(*) FROM threads` sebelum dan sesudah restart sama (kecuali topik uji yang ditambahkan/dihapus).
- File gambar hasil upload (bila diuji) masih ada di `backend/uploads/` dan dapat diakses lewat `http://localhost:8000/uploads/<nama-file>`.

### 11.3 Variasi mati total

```powershell
# Hentikan Docker Desktop / wsl --shutdown, lalu buka lagi Docker Desktop
wsl --shutdown
# ... tunggu, buka Docker Desktop, tunggu Engine running ...
docker compose up -d
docker compose ps
```

Volume `db_data` tetap tersimpan di Docker Desktop sehingga data tetap ada.

---

## 12. Checklist Kebersihan Sebelum Commit/Serah Terima

- [ ] **`.env` asli tidak ikut ke-commit / image:** `backend/.env`, root `.env`, dan `frontend/.env` sudah ada di `.gitignore`; `.dockerignore` backend & frontend juga mengecualikan `.env` dan `.env.*`.
- [ ] **Tidak ada rahasia di file yang di-commit:** `Dockerfile`, `docker-compose.yml`, `nginx.conf`, `.env.example` hanya memuat placeholder (`ganti_dengan_password_...`).
- [ ] **Build context bersih:** `.venv/`, `node_modules/`, `dist/`, `__pycache__/`, `.pytest_cache/`, `*.pyc`, `*.log` tidak masuk ke image (lihat `.dockerignore`).
- [ ] **Upload runtime tidak di-bake:** `backend/uploads/*` selain `seed/` tidak masuk image; `.gitignore` root sudah mengabaikan upload runtime dan tetap menyertakan `backend/uploads/seed/**`.
- [ ] **Dokumen & PDF PRD tidak diubah** dan tidak perlu ikut build context (`PRD ...pdf`, `probl.docx`, `Problems.docx` tetap di root, tidak disalin ke image karena context hanya `./backend` dan `./frontend`).
- [ ] **Tidak ada data uji tertinggal** di DB kontainer setelah uji persistensi (kembali ke 6 threads / 25 replies / 3 categories / 5 users untuk baseline seed, atau 150 threads / 25 replies / 10 categories / 5 users bila `dummy_threads.sql` ikut dimuat; boleh juga volume dihapus dengan `down -v` bila ingin bersih total).
- [ ] **`docker compose config`** valid tanpa error interpolasi (password wajib terisi).
- [ ] **Volume & image tidak menumpuk:** cek `docker system df`; bersihkan build cache bila perlu:
  ```powershell
  docker builder prune            # hapus build cache yang tidak terpakai (aman)
  docker image prune              # hapus image dangling (aman)
  # HATI-HATI: `docker system prune -a --volumes` akan menghapus volume termasuk db_data!
  ```
- [ ] **Tidak menjalankan `docker compose down -v`** kecuali memang ingin menghapus seluruh data DB.
- [ ] **Port default tidak bentrok** dengan layanan lokal (MySQL WSL 3306, uvicorn lokal 8000, Vite 5173).
- [ ] **Tidak ada endpoint palsu** `/v1/models` yang ditambahkan; kebisingan `/v1/models` dari OpenCode ditangani sesuai `Cek-404-v1-models.md`.
- [ ] **Status Git:** proyek belum diinisialisasi sebagai repo Git; jangan `git init`/commit/push tanpa konfirmasi pemilik proyek.

---

## 13. Tabel Diagnosis Error

### 13.1 Masalah database (500 / 503) & kesehatan layanan

| Gejala | Penyebab umum | Cara diagnosis | Solusi |
| --- | --- | --- | --- |
| `GET /health` → **503** `"Database tidak dapat dihubungi"` | Kontainer `db` belum siap / mati; `DB_HOST` masih `127.0.0.1`; password salah; `db` unhealthy | `docker compose ps`; `docker compose logs db`; `docker compose logs backend`; `docker compose exec backend env \| Select-String DB_` | Tunggu `db` `healthy`; pastikan `environment.DB_HOST=db` menang atas `env_file`; samakan `DB_PASSWORD` root `.env` dengan `MYSQL_PASSWORD`; restart `docker compose up -d` |
| Endpoint API → **500** `"Terjadi kesalahan pada server..."` | Tabel belum dibuat (init script tidak jalan); koneksi DB putus; error SQL | `docker compose logs backend` (detail hanya di log); `docker compose exec db mysql -u forum_app -p forum_review_topik -e "SHOW TABLES;"` | Pastikan volume pertama kali kosong saat `up`; jika tabel tidak ada: `docker compose down -v` lalu `docker compose up -d --build` (menghapus data); jangan arahkan DB ke database lama yang belum dimigrasikan |
| `db` terus `unhealthy` / `Restarting` | Port 3306 host bentrok (bila dipetakan 3306); volume korup; password kosong | `docker compose logs db`; `docker compose ps`; cek `.env` root terisi | Ganti mapping ke `3307:3306` atau hapus `ports`; pastikan `DB_ROOT_PASSWORD` & `DB_PASSWORD` tidak kosong; bila perlu `docker compose down -v` untuk inisialisasi ulang |
| Data seed tidak muncul setelah `up` | Volume `db_data` sudah ada dari percobaan sebelumnya (init tidak dijalankan ulang); seed gagal dimuat | `docker compose logs db \| Select-String "init"`; hitung baris via `docker compose exec db mysql ...` | Lakukan inisialisasi ulang `docker compose down -v` lalu `up -d --build`; atau muat manual `docker compose exec -T db mysql -u root -p... < db/seed.sql` (hati-hati) |
| Backend gagal start: `pydantic`/`ValidationError` env | `DB_PASSWORD` kosong/`${DB_PASSWORD:?}` tidak terisi | `docker compose config`; `docker compose logs backend` | Isi `.env` root dengan `DB_ROOT_PASSWORD` & `DB_PASSWORD`; salin `backend/.env.example` → `backend/.env` |
| `env_file` error: `backend/.env not found` | `backend/.env` belum dibuat | `Test-Path backend\.env` | `Copy-Item backend\.env.example backend\.env` lalu isi nilai lokal (jangan commit) |
| Frontend terbuka tetapi API gagal (CORS / "Tidak dapat terhubung") | `CORS_ORIGINS` tidak memuat `http://localhost:8080`; `VITE_API_URL` salah; backend belum sehat | Buka DevTools → Console/Network; `docker compose logs backend`; `docker compose exec backend env \| Select-String CORS` | Tambahkan origin frontend ke `CORS_ORIGINS`, `docker compose up -d --build backend`; pastikan `build.args.VITE_API_URL=http://localhost:8000` (bukan `http://backend:8000`) lalu rebuild frontend |
| Frontend menampilkan halaman lama setelah ubah `VITE_API_URL` | Nilai di-*bake* saat build; restart saja tidak cukup | Cek bundle: `docker compose exec frontend grep -r "localhost:8000" /usr/share/nginx/html/assets` | `docker compose up -d --build frontend` |
| Gambar seed 404 di kontainer | Volume bernama kosong menutupi `/app/uploads/seed/` image | `docker compose exec backend ls /app/uploads` | Gunakan bind mount `./backend/uploads:/app/uploads` (referensi) atau salin `seed/` ke volume |
| Upload gambar hilang setelah `down`/`up` | Folder upload tidak dipersistensi (tidak ada mount) | `docker inspect` bagian Mounts | Tambahkan volume/bind mount `/app/uploads` |

### 13.2 Port bentrok & masalah umum

| Gejala | Penyebab umum | Cara diagnosis | Solusi |
| --- | --- | --- | --- |
| `Bind for 0.0.0.0:8000 failed: port is already allocated` / `ports are not available` | Uvicorn lokal (backend non-Docker) masih berjalan di 8000, atau proses lain memakai 8000 | `Get-NetTCPConnection -LocalPort 8000 -State Listen \| Select-Object OwningProcess` lalu `Get-Process -Id <PID>` | Hentikan uvicorn lokal, atau ganti mapping host mis. `8001:8000` **lalu** sesuaikan `build.args.VITE_API_URL=http://localhost:8001` dan `CORS_ORIGINS`; rebuild frontend & backend |
| `Bind for 0.0.0.0:3306 failed` / `3307` terpakai | MySQL WSL lokal memakai 3306; alat lain memakai 3307 | `Get-NetTCPConnection -LocalPort 3306,3307 -State Listen` (PowerShell) atau `wsl -e ss -ltnp` | Jangan petakan 3306 (hapus `ports` db atau pakai `3307:3306`); ganti ke port host lain bila 3307 terpakai |
| `Bind for 0.0.0.0:8080 failed` | Aplikasi lain di host memakai 8080 | `Get-NetTCPConnection -LocalPort 8080 -State Listen` | Ganti ke `8081:80`, tambahkan `http://localhost:8081` & `http://127.0.0.1:8081` ke `CORS_ORIGINS`, rebuild backend |
| `Cannot connect to the Docker daemon` | Docker Desktop belum selesai start / WSL integration mati | `docker version`; cek ikon Docker Desktop | Tunggu **Engine running**; buka ulang Docker Desktop; periksa **Settings → Resources → WSL Integration**; `wsl --shutdown` lalu buka lagi |
| `docker: command not found` di WSL | Integrasi distro belum aktif | `wsl -l -v`; Docker Desktop → WSL Integration | Aktifkan toggle distro, **Apply & restart**, buka terminal WSL baru |
| Build frontend gagal `npm ci` (lockfile) | `package-lock.json` tidak sinkron dengan `package.json` | `docker compose logs` / output build | Jalankan `npm install` di `frontend/` lokal untuk memperbarui lockfile lalu build ulang |
| Build backend gagal `pip install` | Salah nama paket / jaringan | Output `docker compose build backend` | Periksa `requirements.txt`, koneksi internet/DNS Docker |
| `docker compose up` gagal `Set DB_PASSWORD di .env root` | `.env` root belum dibuat / kosong | `Test-Path .env`; `Get-Content .env` (hati-hati rahasia) | Buat `.env` root dengan `DB_ROOT_PASSWORD` & `DB_PASSWORD` |
| Log backend ramai `GET /v1/models 404` | Bukan bug Fulas; discovery provider OpenCode/vLLM ke port 8000 | `README.md` endpoint vs `/v1/models`; lihat `Cek-404-v1-models.md` | Putus/arahkan ulang provider OpenCode; **jangan** ubah `VITE_API_URL` atau menambah endpoint palsu |
| `db` sehat, backend sehat, tetapi halaman frontend kosong / 404 saat refresh | Konfigurasi Nginx salah / `try_files` tidak ada | `docker compose logs frontend`; `docker compose exec frontend cat /etc/nginx/conf.d/default.conf` | Pastikan `nginx.conf` disalin ke `/etc/nginx/conf.d/default.conf` dan memuat `try_files $uri $uri/ /index.html;` |
| Port kontainer terlihat `0.0.0.0:...` padahal ingin lokal saja | Mapping tidak memakai `127.0.0.1:` | `docker compose ps` | Gunakan format `"127.0.0.1:8000:8000"`, `"127.0.0.1:8080:80"`, `"127.0.0.1:3307:3306"` |

### 13.3 Perintah diagnosis cepat (satu blok)

```powershell
docker compose ps
docker compose logs --tail=80 db
docker compose logs --tail=80 backend
docker compose logs --tail=40 frontend
docker compose exec db mysqladmin ping -h 127.0.0.1 -u root -p"$env:DB_ROOT_PASSWORD" --silent
Invoke-RestMethod "http://127.0.0.1:8000/health"
Invoke-WebRequest "http://127.0.0.1:8080" -UseBasicParsing | Select-Object StatusCode
docker stats --no-stream
```

---

*Panduan ini bersifat referensi dan belum diuji di lingkungan tanpa Docker. Setelah Docker terpasang, buat berkas konfigurasi di atas lalu verifikasi setiap langkah, terutama inisialisasi DB, CORS, persistensi `db_data` + uploads, dan pembersihan data uji.*
