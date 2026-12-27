-- =====================================================================
-- Fulas – Forum Ulasan — Skema Basis Data (MySQL 8.x / InnoDB / utf8mb4)
-- Alur relasi:
--   categories (1) -> threads/review (N) -> replies (N)
--   users      (1) -> threads/review (N) & replies (N)
--
-- Hierarki istilah:
--   threads : topik / ulasan utama (tabel `threads`).
--   replies : seluruh isi thread — ulasan, tanya, info, maupun nested
--             reply (tabel `replies`, relasi parent_id ke replies.id).
--   judges  : kontributor rating bintang, yaitu baris replies dengan
--             `rating IS NOT NULL` (hanya kind = 'review').
--   bubbles : total seluruh replies termasuk balasan bercabang.
-- =====================================================================

CREATE DATABASE IF NOT EXISTS forum_review_topik
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE forum_review_topik;

-- =====================================================================
-- BAGIAN 1: Profil Pengguna (users)
-- Hanya 2 level peran yang diizinkan:
--   - anggota: melihat konten, membuat review, menulis balasan & nested reply
--   - admin  : seluruh hak anggota + moderasi penghapusan review & balasan
-- =====================================================================
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  display_name VARCHAR(50) NOT NULL UNIQUE,
  role_label ENUM('anggota', 'admin') NOT NULL DEFAULT 'anggota',
  avatar_key VARCHAR(30) NOT NULL DEFAULT 'default',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

-- =====================================================================
-- BAGIAN 2: Master Kategori (categories)
-- Menyimpan daftar kategori ruang ulasan (dinamis: dapat ditambah tanpa
-- mengubah logika inti aplikasi) beserta panduan kriteria bawaan.
-- =====================================================================
CREATE TABLE IF NOT EXISTS categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  slug VARCHAR(80) NOT NULL UNIQUE,
  criteria_template TEXT NULL,
  description VARCHAR(255) NULL
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

-- =====================================================================
-- BAGIAN 3: Review / Topik Utama (threads)
-- - kind membatasi jenis topik utama: 'review', 'tanya', atau 'info'.
-- - ON DELETE RESTRICT menjaga master kategori dan penulis tidak terhapus
--   selama masih memiliki review aktif.
-- - Gambar disimpan sebagai path relatif (/uploads/...) agar DB tetap ringan.
-- =====================================================================
CREATE TABLE IF NOT EXISTS threads (
  id INT AUTO_INCREMENT PRIMARY KEY,
  category_id INT NOT NULL,
  author_id INT NOT NULL,
  title VARCHAR(120) NOT NULL,
  kind ENUM('review', 'tanya', 'info') NOT NULL DEFAULT 'review',
  summary TEXT NOT NULL,
  specs TEXT NULL,
  image_path VARCHAR(255) NULL,
  store_url VARCHAR(255) NULL,
  is_hidden_gem TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_threads_category
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
  CONSTRAINT fk_threads_author
    FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE RESTRICT,
  INDEX idx_threads_cat_created (category_id, created_at DESC)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

-- =====================================================================
-- BAGIAN 4: Balasan / Isi Thread (replies)
-- - parent_id NULL   -> balasan akar (kind 'review' / 'tanya' / 'info').
-- - parent_id terisi -> nested reply (kind = 'reply') ke balasan lain.
-- - Hapus review (threads) -> seluruh replies di dalamnya terhapus (CASCADE).
-- - Hapus balasan (parent) -> seluruh nested reply turunannya terhapus (CASCADE).
-- - Constraint CHECK menjaga konsistensi: hanya kind='review' yang memiliki
--   rating 1–5; kind lain wajib rating NULL.
-- =====================================================================
CREATE TABLE IF NOT EXISTS replies (
  id INT AUTO_INCREMENT PRIMARY KEY,
  thread_id INT NOT NULL,
  parent_id INT NULL,
  author_id INT NOT NULL,
  kind ENUM('review', 'tanya', 'info', 'reply') NOT NULL DEFAULT 'review',
  body TEXT NOT NULL,
  rating TINYINT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_replies_thread
    FOREIGN KEY (thread_id) REFERENCES threads(id) ON DELETE CASCADE,
  CONSTRAINT fk_replies_parent
    FOREIGN KEY (parent_id) REFERENCES replies(id) ON DELETE CASCADE,
  CONSTRAINT fk_replies_author
    FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT chk_replies_rating
    CHECK (rating IS NULL OR (rating BETWEEN 1 AND 5)),
  CONSTRAINT chk_replies_rating_kind
    CHECK (
      (kind = 'review' AND rating IS NOT NULL)
      OR (kind <> 'review' AND rating IS NULL)
    ),
  INDEX idx_replies_thread_created (thread_id, created_at ASC),
  INDEX idx_replies_parent (parent_id)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;
