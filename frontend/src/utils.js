/**
 * ===========================================================================
 * Helper Tampilan Murni (tanpa fetch, tanpa hitung ulang agregat server)
 * Berisi pemetaan jenis balasan, 2 level peran, pengurai kriteria, dan format.
 * ===========================================================================
 */

// ===========================================================================
// BAGIAN 1: Metadata Jenis Balasan & 2 Level Peran Pengguna
// ===========================================================================
export const KIND_META = {
  review: { label: 'Ulasan', className: 'badge-review', hint: 'Ulasan berbintang 1–5' },
  tanya: { label: 'Tanya', className: 'badge-tanya', hint: 'Pertanyaan untuk komunitas' },
  info: { label: 'Info', className: 'badge-info', hint: 'Informasi atau panduan' },
  reply: { label: 'Balasan', className: 'badge-reply', hint: 'Balasan bertingkat' },
}

/** Jenis balasan utama yang tersedia pada popover Filter (selaras ENUM di DB). */
export const REPLY_TYPES = ['review', 'tanya', 'info']

/** Hanya 2 level peran pengguna: `anggota` (menulis/berdiskusi) & `admin` (moderasi). */
export const ROLE_LABEL = {
  anggota: 'Anggota',
  admin: 'Admin',
}

export function roleLabel(role) {
  return ROLE_LABEL[role] || 'Anggota'
}

export function isAdmin(user) {
  return user?.role_label === 'admin'
}

/**
 * Format counter dari agregat backend (tanpa hitung ulang di frontend):
 * - `N Threads` : jumlah topik pada kategori/filter aktif.
 * - `N Judges`  : jumlah ulasan berbintang (`rating IS NOT NULL`).
 * - `N Bubbles` : jumlah seluruh replies (balasan akar + balasan bercabang).
 */
export const THREAD_LABEL = 'Threads'
export const JUDGE_LABEL = 'Judges'
export const BUBBLE_LABEL = 'Bubbles'

function formatJumlah(count, label) {
  const jumlah = Math.max(0, Math.trunc(Number(count) || 0))
  return `${jumlah} ${label}`
}

export function formatThreadCount(count) {
  return formatJumlah(count, THREAD_LABEL)
}

export function formatJudgeCount(count) {
  return formatJumlah(count, JUDGE_LABEL)
}

export function formatBubbleCount(count) {
  return formatJumlah(count, BUBBLE_LABEL)
}

// ===========================================================================
// BAGIAN 1A: State Filter Daftar Topik (default, normalisasi, indikator)
// ===========================================================================
/** Urutan waktu; label & arah harus selaras dengan ORDER BY SQL (`created_at`, `id`). */
export const SORT_OPTIONS = [
  { id: 'desc', label: 'Descending', hint: 'Terbaru → terlama (DESC)' },
  { id: 'asc', label: 'Ascending', hint: 'Terlama → terbaru (ASC)' },
]

export const DEFAULT_THREAD_FILTERS = Object.freeze({
  kind: null,
  search: '',
  sort: 'desc',
  hiddenGem: false,
})

/** Bersihkan input filter: hanya nilai valid yang dipertahankan, pencarian di-`trim()`. */
export function normalisasiFilterThread(raw) {
  const sumber = raw && typeof raw === 'object' ? raw : {}
  const kind = REPLY_TYPES.includes(sumber.kind) ? sumber.kind : null
  const search = typeof sumber.search === 'string' ? sumber.search.trim().slice(0, 100) : ''
  const sort = SORT_OPTIONS.some((opsi) => opsi.id === sumber.sort) ? sumber.sort : 'desc'
  return { kind, search, sort, hiddenGem: Boolean(sumber.hiddenGem) }
}

/** Jumlah filter non-default (termasuk urutan Ascending) untuk indikator tombol Filter. */
export function jumlahFilterAktif(filters) {
  const f = normalisasiFilterThread(filters)
  return (f.kind ? 1 : 0) + (f.search ? 1 : 0) + (f.hiddenGem ? 1 : 0) + (f.sort !== 'desc' ? 1 : 0)
}

/** Apakah ada filter penyaring yang bisa membuat daftar kosong (tanpa urutan waktu). */
export function adaFilterTopik(filters) {
  const f = normalisasiFilterThread(filters)
  return Boolean(f.kind || f.search || f.hiddenGem)
}

// Batas teks agar ulasan bermakna dan tetap terkendali (selaras dengan backend schemas.py).
export const MIN_REVIEW_SUMMARY_LEN = 20
export const MAX_REVIEW_SUMMARY_LEN = 10000
export const MIN_REVIEW_REPLY_LEN = 40

// ===========================================================================
// BAGIAN 1B: Konversi & Pemformatan Kisaran Harga Multi-Mata Uang
// Default: IDR (Rupiah) dengan pemisah ribuan titik (`Rp10.000 – Rp15.000`).
// ===========================================================================
export const CURRENCIES = [
  { code: 'IDR', symbol: 'Rp', label: 'Rupiah (IDR)', separator: '.' },
  { code: 'USD', symbol: '$', label: 'Dolar AS (USD)', separator: ',' },
  { code: 'SGD', symbol: 'S$', label: 'Dolar Singapura (SGD)', separator: ',' },
  { code: 'MYR', symbol: 'RM', label: 'Ringgit (MYR)', separator: ',' },
  { code: 'JPY', symbol: '¥', label: 'Yen (JPY)', separator: ',' },
  { code: 'EUR', symbol: '€', label: 'Euro (EUR)', separator: '.' },
]

export function getCurrencyMeta(code) {
  return CURRENCIES.find((item) => item.code === code) || CURRENCIES[0]
}

/** Ambil digit saja lalu sisipkan pemisah ribuan sesuai mata uang. */
export function formatDigitRibuan(raw, currencyCode = 'IDR') {
  const digits = String(raw || '').replace(/\D+/g, '').replace(/^0+(?=\d)/, '')
  if (!digits) return ''
  const sep = getCurrencyMeta(currencyCode).separator
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, sep)
}

/** Bentuk label kisaran harga terformat, mis. `Rp10.000 – Rp15.000`. */
export function formatPriceRange(minRaw, maxRaw, currencyCode = 'IDR') {
  const meta = getCurrencyMeta(currencyCode)
  const minFmt = formatDigitRibuan(minRaw, currencyCode)
  const maxFmt = formatDigitRibuan(maxRaw, currencyCode)
  if (!minFmt && !maxFmt) return ''
  if (minFmt && maxFmt) return `${meta.symbol}${minFmt} – ${meta.symbol}${maxFmt}`
  return `${meta.symbol}${minFmt || maxFmt}`
}

/**
 * Tampilkan estimasi IDR memakai kurs yang diterima dari backend, bukan kurs kedua di UI.
 */
export function convertPriceRangeToIdr(minRaw, maxRaw, currencyCode, currencyRates) {
  const minDigits = String(minRaw || '').replace(/\D+/g, '')
  const maxDigits = String(maxRaw || '').replace(/\D+/g, '')
  if (!minDigits || !maxDigits) return ''

  const rate = currencyCode === 'IDR'
    ? '1'
    : currencyRates?.find((item) => item.code === currencyCode)?.idr_per_unit
  if (!rate || !/^\d+(?:\.\d+)?$/.test(String(rate))) return ''

  const [whole, fraction = ''] = String(rate).split('.')
  const denominator = 10n ** BigInt(fraction.length)
  const numerator = BigInt(`${whole}${fraction}`)
  const roundToRupiah = (digits) => (BigInt(digits) * numerator + denominator / 2n) / denominator
  return formatPriceRange(roundToRupiah(minDigits).toString(), roundToRupiah(maxDigits).toString(), 'IDR')
}

// ===========================================================================
// BAGIAN 2: Pengurai Kriteria Produk & Template Kategori
// Alur: string "Label: Nilai | Label: Nilai" -> array objek `{ label, value }`.
// ===========================================================================
export function parseSpecs(specs) {
  if (!specs) return []
  return String(specs)
    .split('|')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const idx = part.indexOf(':')
      if (idx === -1) return { label: 'Catatan', value: part }
      return { label: part.slice(0, idx).trim() || 'Catatan', value: part.slice(idx + 1).trim() }
    })
    .filter((item) => item.value)
}

/** Pecah template kriteria kategori ("Label A | Label B") untuk panduan input UI. */
export function parseCriteriaTemplate(template) {
  if (!template) return []
  return String(template)
    .split('|')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const idx = part.indexOf(':')
      if (idx === -1) return { label: part, value: '' }
      return { label: part.slice(0, idx).trim() || part.trim(), value: part.slice(idx + 1).trim() }
    })
}

/** Ubah template kategori menjadi kerangka teks "Label: | Label:" siap diisi pengguna. */
export function templateToSpecsDraft(template) {
  return parseCriteriaTemplate(template)
    .map((item) => (item.value ? `${item.label}: ${item.value}` : `${item.label}:`))
    .join(' | ')
}

// ===========================================================================
// BAGIAN 3: Pemformatan Tanggal, Waktu & Angka
// ===========================================================================
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

function keDate(nilai) {
  if (!nilai) return null
  // Backend mengirim "YYYY-MM-DD HH:MM:SS" (waktu lokal server MySQL).
  const normalized = typeof nilai === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(nilai) ? nilai.replace(' ', 'T') : nilai
  const date = new Date(normalized)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatTanggal(nilai) {
  const date = keDate(nilai)
  if (!date) return '-'
  return `${date.getDate()} ${BULAN[date.getMonth()]} ${date.getFullYear()}`
}

export function formatTanggalWaktu(nilai) {
  const date = keDate(nilai)
  if (!date) return '-'
  const jam = String(date.getHours()).padStart(2, '0')
  const menit = String(date.getMinutes()).padStart(2, '0')
  return `${formatTanggal(nilai)} · ${jam}.${menit}`
}

export function formatWaktuRelatif(nilai) {
  const date = keDate(nilai)
  if (!date) return '-'
  const detik = Math.floor((Date.now() - date.getTime()) / 1000)
  if (detik < 60) return 'baru saja'
  const menit = Math.floor(detik / 60)
  if (menit < 60) return `${menit} menit lalu`
  const jam = Math.floor(menit / 60)
  if (jam < 24) return `${jam} jam lalu`
  const hari = Math.floor(jam / 24)
  if (hari < 7) return `${hari} hari lalu`
  return formatTanggal(nilai)
}

export function formatAngkaDesimal(nilai, digit = 1) {
  const angka = Number(nilai)
  return Number.isFinite(angka) ? angka.toFixed(digit) : '0.0'
}

// ===========================================================================
// BAGIAN 4: Pemisah Baris Kelebihan (PROS) & Kekurangan (CONS)
// Memudahkan pemindaian visual pada balasan berjenis ulasan.
// ===========================================================================
export function pisahProsCons(body) {
  const teks = String(body || '').trim()
  const lines = teks.split(/\r?\n/)
  const pros = []
  const cons = []
  const lain = []
  let mode = null
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    const m = line.match(/^(PROS|CONS|KELEBIHAN|KEKURANGAN)\s*:?\s*(.*)$/i)
    if (m) {
      const kata = m[1].toUpperCase()
      mode = kata === 'PROS' || kata === 'KELEBIHAN' ? 'pros' : 'cons'
      const sisa = m[2].trim()
      if (sisa) (mode === 'pros' ? pros : cons).push(sisa)
      continue
    }
    if (mode === 'pros') pros.push(line)
    else if (mode === 'cons') cons.push(line)
    else lain.push(line)
  }
  return { pros, cons, lain }
}
