-- =====================================================================
-- Fulas – Forum Ulasan — Data Awal (Seed)
-- Jalankan SETELAH db/schema.sql.
-- Alur pemuatan: kategori -> pengguna -> topik utama -> balasan (replies).
-- Sifat: idempoten (PRIMARY KEY / UNIQUE + INSERT IGNORE).
-- Format specs: "Label: Nilai | Label: Nilai" agar mudah diurai antarmuka.
-- =====================================================================

USE forum_review_topik;

-- =====================================================================
-- BAGIAN 1: Master Kategori (3 kategori awal; mudah diperluas)
-- =====================================================================
INSERT IGNORE INTO categories (id, name, slug, criteria_template, description) VALUES
  (1, 'Elektronik', 'elektronik',
   'Dimensi (P x L x T) | Berat | Material / Panel | Daya | Estimasi Ruang',
   'Monitor, laptop, aksesoris kerja, dan perangkat elektronik harian.'),
  (2, 'Kuliner', 'kuliner',
   'Profil Rasa (Pedas/Gurih/Manis) | Porsi | Catatan Alergen | Kisaran Harga',
   'Makanan, minuman, jajanan, dan rekomendasi tempat makan.'),
  (3, 'Keperluan Rumah Tangga / Alat Praktis', 'rumah-tangga',
   'Ukuran Terbuka/Lipat | Kapasitas | Material | Kemudahan Perawatan | Saran Ruang',
   'Perabot kos, alat kebersihan, dan perlengkapan praktis sehari-hari.');

-- =====================================================================
-- BAGIAN 2: Profil Pengguna (2 level peran: 4 anggota + 1 admin)
-- =====================================================================
INSERT IGNORE INTO users (id, display_name, role_label, avatar_key) VALUES
  (1, 'Budi_Tech', 'anggota', 'pixel_dev'),
  (2, 'Sari_Kos', 'anggota', 'pixel_home'),
  (3, 'Rian_Kuliner', 'anggota', 'pixel_food'),
  (4, 'Admin_Forum', 'admin', 'pixel_admin'),
  (5, 'Dewi_Rumah', 'anggota', 'pixel_rumah');

-- =====================================================================
-- BAGIAN 3: Topik Utama (6 data awal: 2 per kategori; review/tanya/info)
-- Setiap baris menyertakan kriteria produk (`specs`) sejak awal.
-- Dua topik contoh ditandai Hidden Gem (id 3 & 5) agar filter dapat diuji.
-- =====================================================================
INSERT IGNORE INTO threads
  (id, category_id, author_id, title, kind, summary, specs, image_path, store_url, is_hidden_gem, created_at) VALUES
  (1, 1, 4, 'Monitor 24 Inch IPS untuk Meja Kos', 'review',
   'Pilihan layar kerja hemat ruang untuk membaca dokumen dan ngoding harian. Sudah dipakai tiga minggu di meja 80 cm.',
   'Dimensi: 54 x 18 x 41 cm | Berat: 3,2 kg | Panel: IPS 75Hz | Daya: 24 W | Estimasi ruang: meja minimal 80 cm',
   '/uploads/seed/monitor-meja.webp', NULL, 0, '2026-12-18 09:00:00'),

  (2, 1, 1, 'TWS Bluetooth Rp250 Ribuan: Baterai & Latensi', 'review',
   'Earbud murah untuk meeting dan musik harian. Fokus penilaian: kenyamanan, baterai nyata, dan latensi saat bermain game.',
   'Dimensi case: 6 x 4,5 x 2,5 cm | Berat: 4,2 g per earbud | Bluetooth: 5.3 | Daya: 4 x 6 jam (case) | Estimasi ruang: muat di kantong kecil',
   '/uploads/seed/tws-earbud.webp', NULL, 0, '2026-12-20 19:30:00'),

  (3, 2, 3, 'Kopi Susu Gula Aren Botolan 1 Liter', 'review',
   'Kopi susu siap minum untuk stok kulkas anak kos. Manisnya sedang, aromanya harum, dan takarannya mudah diatur per gelas.',
   'Profil rasa: manis lembut, arabika medium roast | Porsi: 1 liter (4 gelas 250 ml) | Alergen: susu sapi | Harga: Rp38.000–Rp45.000 | Simpan: 5 hari di kulkas',
   '/uploads/seed/kopi-botol.webp', NULL, 1, '2026-12-21 08:15:00'),

  (4, 2, 2, 'Mie Pedas Level 3: Porsi Jumbo atau Cuma Bumbu?', 'tanya',
   'Mau coba mie pedas yang lagi ramai, tapi takut porsinya kebanyakan bumbu. Yang sudah pernah beli, mohon info level pedas dan topping favoritnya.',
   'Profil rasa: pedas gurih, level 1–5 | Porsi: 180 g basah + topping | Alergen: gluten, telur, kacang | Harga: Rp18.000–Rp25.000',
   '/uploads/seed/mie-pedas.webp', NULL, 0, '2026-12-22 12:40:00'),

  (5, 3, 2, 'Rak Lipat Serbaguna 4 Tingkat untuk Kamar Kos', 'review',
   'Rak besi lipat untuk menyimpan bumbu, buku resep, dan perlengkapan mandi. Cocok untuk kamar kos sempit yang sering berpindah.',
   'Ukuran terbuka: 60 x 30 x 118 cm | Ukuran lipat: 60 x 38 x 8 cm | Kapasitas: 5 kg per tingkat | Material: besi powder coating | Perawatan: lap kering, hindari area lembap',
   '/uploads/seed/rak-lipat.webp', NULL, 1, '2026-12-23 16:20:00'),

  (6, 3, 4, 'Panduan Memilih Rice Cooker Mini 1,2 L untuk 1–2 Orang', 'info',
   'Catatan singkat sebelum membeli rice cooker untuk kamar kos: daya listrik, kapasitas, ukuran meja, dan cara merawat inner pot.',
   'Daya: 300–400 W | Kapasitas: 1,2 L (2–3 cup) | Ukuran: maks. 25 x 25 cm | Material inner pot: aluminium berlapis anti lengket | Perawatan: lepas tutup uap, rendam inner pot',
   '/uploads/seed/rice-cooker.webp', NULL, 0, '2026-12-24 10:05:00');

-- =====================================================================
-- BAGIAN 4: Balasan / Isi Thread (replies: ulasan PROS/CONS, tanya, info & nested reply)
-- Relasi parent_id membentuk balasan bertingkat hingga 4 level.
-- =====================================================================
INSERT IGNORE INTO replies
  (id, thread_id, parent_id, author_id, kind, body, rating, created_at) VALUES
  -- Review 1: Monitor 24 inch (avg 5,4,4 = 4.3; 3 ulasan; 6 balasan)
  (1, 1, NULL, 1, 'review',
   'PROS: Warna panel akurat setelah kalibrasi ringan, bezel tipis, dan teks dokumen tajam.\nCONS: Kabel HDMI bawaan pendek dan stand belum bisa diatur tinggi. Cukup pas di meja 80 cm.',
   5, '2026-12-18 10:10:00'),
  (2, 1, 1, 2, 'reply',
   'Kak, kaki stand-nya bisa dilepas untuk dipasang arm VESA 100 x 100? Mejaku sempit soalnya.',
   NULL, '2026-12-18 11:02:00'),
  (3, 1, 2, 1, 'reply',
   'Bisa. Bagian belakang sudah ada lubang VESA 100 x 100, tapi kabelnya tetap perlu ruang ke bawah.',
   NULL, '2026-12-18 11:25:00'),
  (4, 1, 3, 2, 'reply',
   'Mantap, terima kasih infonya! Berarti tinggal beli bracket tambahan.',
   NULL, '2026-12-18 12:05:00'),
  (5, 1, NULL, 3, 'review',
   'PROS: Cukup terang untuk kamar kos dengan jendela kecil, tidak panas saat dipakai lama.\nCONS: Speaker bawaannya tipis, jadi pakai speaker terpisah. Rating 4 untuk pengalaman kerja harian.',
   4, '2026-12-19 08:40:00'),
  (6, 1, NULL, 4, 'review',
   'PROS: Konsumsi daya rendah dan panel IPS tetap nyaman untuk membaca.\nCONS: Belum ada USB-C PD, jadi siapkan adaptor sendiri. Cocok untuk meja belajar minimal 80 cm.',
   4, '2026-12-19 13:15:00'),

  -- Review 2: TWS (avg 4,3 = 3.5; 2 ulasan; 4 balasan)
  (7, 2, NULL, 3, 'review',
   'PROS: Suara musik enak, mikrofon cukup jernih untuk meeting, dan case ringkas.\nCONS: Latensi game FPS terasa di mode hemat daya; harus pakai mode low latency. Baterai bertahan sekitar 4,5 jam di volume 60%.',
   4, '2026-12-20 20:15:00'),
  (8, 2, 7, 1, 'reply',
   'Mode low latency-nya bikin baterai turun lebih cepat nggak?',
   NULL, '2026-12-20 21:00:00'),
  (9, 2, 8, 3, 'reply',
   'Turun sekitar 30–40 menit dibanding mode normal, masih oke untuk sesi 2 jam.',
   NULL, '2026-12-20 21:20:00'),
  (10, 2, NULL, 2, 'review',
   'PROS: Ringan di telinga dan pairing cepat.\nCONS: Kalau dipakai lari, earbud kanan agak longgar; ganti eartip ukuran lebih besar. Nyaman untuk kerja di depan laptop.',
   3, '2026-12-21 07:10:00'),

  -- Review 3: Kopi susu botolan (avg 4,4,5 = 4.3; 3 ulasan; 4 balasan)
  (11, 3, NULL, 1, 'review',
   'PROS: Manisnya nggak berlebihan, aroma kopinya masih terasa, dan praktis disimpan di kulkas.\nCONS: Mengandung susu sapi sehingga tidak untuk lactose intolerant; harus dihabiskan 5 hari. Porsi 1 liter pas untuk 4 gelas.',
   4, '2026-12-21 09:00:00'),
  (12, 3, 11, 3, 'reply',
   'Setuju. Kalau dibiarkan di suhu ruang lebih dari 2 jam, rasa susunya cepat berubah kecut.',
   NULL, '2026-12-21 09:40:00'),
  (13, 3, NULL, 2, 'review',
   'PROS: Rasanya seperti kopi susu kedai, gula arennya wangi.\nCONS: Bagi yang suka pahit, ini terlalu manis. Tambahkan satu shot espresso kalau mau lebih kuat. Kemasan botol kokoh.',
   4, '2026-12-22 07:30:00'),
  (14, 3, NULL, 4, 'review',
   'PROS: Komposisi gula aren asli dan takaran per gelas mudah diatur.\nCONS: Label tanggal kedaluwarsa ada di bawah botol, mudah terlewat. Simpan di rak kulkas, bukan pintu.',
   5, '2026-12-22 10:15:00'),

  -- Review 4: Mie pedas (tanya; belum ada ulasan bintang; 3 balasan)
  (15, 4, NULL, 2, 'tanya',
   'Aku suka pedas tapi porsi jumbo sering meninggalkan bumbu di dasar mangkuk. Untuk yang sudah coba, level 3 itu pedasnya masih bisa dinikmati atau sudah menutupi rasa kaldu? Share juga topping yang paling worth it ya.',
   NULL, '2026-12-22 13:05:00'),
  (16, 4, 15, 3, 'reply',
   'Level 3 masih pedas gurih, belum menyengat seperti level 5. Kalau porsi jumbo, minta bumbu dipisah supaya mie tidak terlalu berminyak di bagian bawah.',
   NULL, '2026-12-22 13:45:00'),
  (17, 4, 15, 1, 'reply',
   'Untuk topping, telur rebus dan pangsit goreng paling aman. Ayamnya enak tapi potongannya agak kecil untuk harga segitu.',
   NULL, '2026-12-22 14:20:00'),

  -- Review 5: Rak lipat (avg 4,4 = 4.0; 2 ulasan; 4 balasan)
  (18, 5, NULL, 1, 'review',
   'PROS: Kokoh untuk rak bumbu dan buku resep, mudah dilipat saat pindahan, dan perakitan cuma 15 menit.\nCONS: Belum ada roda dan bagian bawah bisa goyang kalau tidak dikencangkan penuh. Letakkan di area kering, bukan samping kompor.',
   4, '2026-12-23 17:00:00'),
  (19, 5, 18, 2, 'reply',
   'Perlu bor dinding nggak buat mengunci raknya?',
   NULL, '2026-12-23 17:40:00'),
  (20, 5, 19, 1, 'reply',
   'Nggak wajib. Aku tambahkan karet alas anti slip di kaki rak dan kencangkan baut dengan kunci L sampai mentok.',
   NULL, '2026-12-23 18:05:00'),
  (21, 5, NULL, 4, 'review',
   'PROS: Ukuran 60 cm pas di sudut kamar kos dan kapasitas 5 kg per tingkat realistis untuk perabot ringan.\nCONS: Jangan taruh barang berat di tingkat paling atas karena mudah miring. Ringkas saat dilipat ke belakang pintu.',
   4, '2026-12-24 08:30:00'),

  -- Review 6: Panduan rice cooker (info; belum ada ulasan bintang; 4 balasan)
  (22, 6, NULL, 4, 'info',
   'Panduan singkat sebelum membeli: pilih kapasitas 1,2 L untuk 1–2 orang, pastikan inner pot bisa dilepas, dan cek panjang kabel minimal 80 cm. Untuk kamar kos berdaya 450 VA, pilih rice cooker 300–400 W agar tidak memicu MCB saat bersamaan dengan setrika.',
   NULL, '2026-12-24 10:30:00'),
  (23, 6, NULL, 2, 'tanya',
   'Kalau sering masak nasi campur jagung atau oat, apakah cukup pakai mode cook yang sama?',
   NULL, '2026-12-24 11:05:00'),
  (24, 6, 23, 4, 'reply',
   'Bisa, tapi tambahkan air sekitar 10–15% dan aduk sekali setelah 10 menit agar bagian bawah tidak menempel. Untuk oat, gunakan takaran 1:2 dengan air.',
   NULL, '2026-12-24 11:35:00'),
  (25, 6, NULL, 3, 'info',
   'Tips perawatan: lepas tutup uap dan bilas setelah dipakai supaya tidak berbau. Keringkan sebelum ditutup kembali. Jangan merendam bagian kabel atau body rice cooker.',
   NULL, '2026-12-24 13:10:00');
