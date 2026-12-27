/**
 * ===========================================================================
 * Pusat Komunikasi HTTP API (Satu-satunya pemanggil `fetch()` di frontend)
 * Alur data: komponen UI -> fungsi di modul ini -> FastAPI (/v1) -> JSON / Error.
 * Seluruh operasi tulis/hapus menyertakan header `X-User-Id` agar otorisasi
 * 2 level peran (`anggota` dan `admin`) diverifikasi oleh server.
 * ===========================================================================
 */

// ===========================================================================
// BAGIAN 1: Konfigurasi Base URL & Pemetaan Pesan Error Ramah
// ===========================================================================
export const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/+$/, '')

/** Ubah detail validasi Pydantic / FastAPI menjadi pesan singkat berbahasa Indonesia. */
function pesanErrorDariDetail(detail, fallback) {
  if (typeof detail === 'string' && detail.trim()) return detail
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0]
    const loc = Array.isArray(first?.loc) ? first.loc[first.loc.length - 1] : ''
    const labels = {
      title: 'Judul',
      summary: 'Ringkasan',
      specs: 'Kriteria produk',
      store_url: 'Tautan toko',
      kind: 'Jenis',
      category_id: 'Kategori',
      author_id: 'Profil pengguna',
      body: 'Isi balasan',
      rating: 'Rating',
      parent_id: 'Balasan induk',
      image: 'Gambar',
      price_min: 'Harga minimum',
      price_max: 'Harga maksimum',
      currency_code: 'Mata uang',
      name: 'Nama kategori',
      slug: 'Slug kategori',
      description: 'Deskripsi kategori',
      criteria_template: 'Panduan kriteria',
      search: 'Pencarian',
      q: 'Pencarian',
      sort: 'Urutan waktu',
      hidden_gem: 'Filter Hidden Gem',
      limit: 'Batas halaman',
      offset: 'Offset halaman',
    }
    const label = labels[loc] || loc
    const msg = String(first?.msg || '')
    if (msg.startsWith('Value error, ')) return msg.slice('Value error, '.length)
    if (msg.includes('at least') || msg.includes('too short')) {
      return `${label || 'Isian'} terlalu pendek atau kosong. Mohon lengkapi.`
    }
    if (msg.includes('at most') || msg.includes('too long')) {
      return `${label || 'Isian'} terlalu panjang.`
    }
    if (msg.includes('greater than') || msg.includes('less than')) {
      return `${label || 'Isian'} berada di luar rentang yang diizinkan.`
    }
    if (msg.includes('URL') || msg.includes('url')) {
      return `${label || 'Isian'} harus berupa URL http:// atau https:// yang valid.`
    }
    if (msg.includes('Extra inputs')) {
      return 'Ada data yang tidak dikenali oleh server.'
    }
    return `${label || 'Isian'} tidak valid. Mohon periksa kembali.`
  }
  return fallback
}

// ===========================================================================
// BAGIAN 2: Helper Request & Header Identitas Pengguna Aktif
// ===========================================================================
function userHeader(actorId) {
  return actorId === null || actorId === undefined || actorId === ''
    ? {}
    : { 'X-User-Id': String(actorId) }
}

async function request(path, options = {}, fallback = 'Permintaan tidak dapat diproses.') {
  let response
  try {
    response = await fetch(`${API_BASE}${path}`, options)
  } catch {
    const error = new Error(
      `Tidak dapat terhubung ke server. Pastikan backend berjalan di ${API_BASE} lalu coba lagi.`,
    )
    error.status = 0
    throw error
  }

  // 204 No Content (respons DELETE sukses) tidak memiliki body JSON.
  if (response.status === 204) return null

  const contentType = response.headers.get('content-type') || ''
  const isJson = contentType.includes('application/json')
  let data = null
  if (isJson) {
    try {
      data = await response.json()
    } catch {
      data = null
    }
  }

  if (!response.ok) {
    const error = new Error(pesanErrorDariDetail(data?.detail, fallback))
    error.status = response.status
    error.data = data
    throw error
  }
  return data
}

// ===========================================================================
// BAGIAN 3: Endpoint Metadata (Pengguna & Kategori)
// ===========================================================================
/** GET /v1/users — daftar profil pengguna (`anggota` dan `admin`). */
export function getUsers() {
  return request(
    '/v1/users',
    { method: 'GET', headers: { Accept: 'application/json' } },
    'Gagal memuat profil pengguna.',
  )
}

/** GET /v1/categories — daftar kategori beserta `criteria_template` dan jumlah review. */
export function getCategories() {
  return request(
    '/v1/categories',
    { method: 'GET', headers: { Accept: 'application/json' } },
    'Gagal memuat kategori.',
  )
}

/** GET /v1/currencies — metadata mata uang dan kurs referensi dari backend. */
export function getCurrencies() {
  return request(
    '/v1/currencies',
    { method: 'GET', headers: { Accept: 'application/json' } },
    'Gagal memuat konfigurasi mata uang.',
  )
}

/** POST /v1/categories — khusus admin: tambahkan kategori ruang ulasan baru. */
export function createCategory(payload, actorId) {
  return request(
    '/v1/categories',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...userHeader(actorId) },
      body: JSON.stringify(payload),
    },
    'Kategori gagal ditambahkan.',
  )
}

/** PUT /v1/categories/{id} — khusus admin: perbarui data kategori yang sudah ada. */
export function updateCategory(categoryId, payload, actorId) {
  return request(
    `/v1/categories/${encodeURIComponent(categoryId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...userHeader(actorId) },
      body: JSON.stringify(payload),
    },
    'Kategori gagal diperbarui.',
  )
}

/** DELETE /v1/categories/{id} — khusus admin: hapus kategori tanpa review aktif. */
export function deleteCategory(categoryId, actorId) {
  return request(
    `/v1/categories/${encodeURIComponent(categoryId)}`,
    { method: 'DELETE', headers: { Accept: 'application/json', ...userHeader(actorId) } },
    'Kategori gagal dihapus.',
  )
}

// ===========================================================================
// BAGIAN 4: Endpoint Review Utama (Baca, Buat, Hapus)
// Hanya parameter filter yang aktif yang dikirim (tidak ada nilai kosong):
// - `kind`, `search` (di-trim), `sort=asc`, dan `hidden_gem=true` bersifat opsional.
// - `limit` & `offset` selalu dikirim untuk paginasi yang eksplisit.
// ===========================================================================
/** GET /v1/threads — daftar topik terpaginasi + agregat SQL (`items`, `total`, `total_pages`, ...). */
export function getReviews({
  categoryId = null,
  kind = null,
  search = '',
  sort = 'desc',
  hiddenGem = false,
  limit = 10,
  offset = 0,
} = {}) {
  const params = new URLSearchParams()
  if (categoryId !== null && categoryId !== undefined && categoryId !== '') {
    params.set('category_id', String(categoryId))
  }
  const jenisAktif = typeof kind === 'string' ? kind.trim() : ''
  if (jenisAktif) {
    params.set('kind', jenisAktif)
  }
  const kataKunci = typeof search === 'string' ? search.trim() : ''
  if (kataKunci) {
    params.set('search', kataKunci)
  }
  // Server memakai default `desc`; hanya arah `asc` yang perlu dikirim eksplisit.
  if (sort === 'asc') {
    params.set('sort', 'asc')
  }
  if (hiddenGem) {
    params.set('hidden_gem', 'true')
  }
  params.set('limit', String(limit))
  params.set('offset', String(offset))
  return request(
    `/v1/threads?${params.toString()}`,
    { method: 'GET', headers: { Accept: 'application/json' } },
    'Gagal memuat daftar review.',
  )
}

/** GET /v1/threads/{id} — detail topik + satu halaman diskusi (balasan akar & seluruh turunannya). */
export function getReview(reviewId, { limit = 10, offset = 0 } = {}) {
  const params = new URLSearchParams()
  params.set('limit', String(limit))
  params.set('offset', String(offset))
  return request(
    `/v1/threads/${encodeURIComponent(reviewId)}?${params.toString()}`,
    { method: 'GET', headers: { Accept: 'application/json' } },
    'Gagal memuat detail review.',
  )
}

/** POST /v1/threads — multipart/form-data (field teks + gambar opsional) oleh anggota/admin. */
export function createReview(formData, actorId = null) {
  const resolvedActorId = actorId ?? formData?.get?.('author_id')
  return request(
    '/v1/threads',
    {
      method: 'POST',
      body: formData,
      headers: { Accept: 'application/json', ...userHeader(resolvedActorId) },
    },
    'Review gagal dibuat. Periksa kembali isian Anda.',
  )
}

/** PATCH /v1/threads/{id}/hidden-gem — khusus admin: tandai atau lepas sticker Hidden Gem. */
export function setHiddenGem(reviewId, isHiddenGem, actorId) {
  return request(
    `/v1/threads/${encodeURIComponent(reviewId)}/hidden-gem`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...userHeader(actorId) },
      body: JSON.stringify({ is_hidden_gem: Boolean(isHiddenGem) }),
    },
    'Gagal memperbarui label Hidden Gem.',
  )
}

/** DELETE /v1/threads/{id} — admin menghapus review; relasi MySQL menghapus seluruh balasan turunannya. */
export function deleteReview(reviewId, actorId) {
  return request(
    `/v1/threads/${encodeURIComponent(reviewId)}`,
    { method: 'DELETE', headers: { Accept: 'application/json', ...userHeader(actorId) } },
    'Review gagal dihapus.',
  )
}

// ===========================================================================
// BAGIAN 5: Endpoint Balasan Thread & Nested Reply (Buat & Hapus)
// ===========================================================================
/** POST /v1/threads/{id}/replies — JSON balasan akar (ulasan/tanya/info) atau nested reply. */
export function createReply(reviewId, payload, actorId = null) {
  const resolvedActorId = actorId ?? payload?.author_id
  return request(
    `/v1/threads/${encodeURIComponent(reviewId)}/replies`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...userHeader(resolvedActorId) },
      body: JSON.stringify(payload),
    },
    'Balasan gagal dikirim. Periksa kembali isian Anda.',
  )
}

/** DELETE /v1/replies/{id} — admin menghapus balasan; relasi MySQL menghapus seluruh balasan turunannya. */
export function deleteReply(replyId, actorId) {
  return request(
    `/v1/replies/${encodeURIComponent(replyId)}`,
    { method: 'DELETE', headers: { Accept: 'application/json', ...userHeader(actorId) } },
    'Balasan gagal dihapus.',
  )
}

// ===========================================================================
// BAGIAN 6: Helper URL Aset Gambar Statis
// ===========================================================================
/** Bentuk URL absolut untuk path gambar relatif `/uploads/...` dari backend. */
export function resolveAssetUrl(path) {
  if (!path) return null
  if (/^https?:\/\//i.test(path)) return path
  return `${API_BASE}${path.startsWith('/') ? '' : '/'}${path}`
}
