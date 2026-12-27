import { useEffect, useMemo, useRef, useState } from 'react'
import { createReview, getCurrencies } from '../api.js'
import { IconAlert, IconClose, IconImage, IconSparkle, IconTrash } from './Icons.jsx'
import { Spinner } from './States.jsx'
import {
  CURRENCIES,
  convertPriceRangeToIdr,
  formatDigitRibuan,
  formatPriceRange,
  getCurrencyMeta,
  MAX_REVIEW_SUMMARY_LEN,
  MIN_REVIEW_SUMMARY_LEN,
  parseCriteriaTemplate,
  templateToSpecsDraft,
} from '../utils.js'

/**
 * ===========================================================================
 * Formulir Modal Pembuatan Review Baru (Multipart + Upload Gambar Opsional)
 * Alur data:
 *   input pengguna -> validasi klien (`validasiForm` & `validasiFile`)
 *   -> `FormData` -> `createReview()` (header `X-User-Id`) -> callback `onCreated`.
 * ===========================================================================
 */

// ===========================================================================
// BAGIAN 1: Konstanta & Fungsi Validasi Klien
// ===========================================================================
const EKSTENSI_DIIZINKAN = ['jpg', 'jpeg', 'png', 'webp']
const MAKS_BYTE = 2 * 1024 * 1024
const MAKS_DIGIT_HARGA = 11

const KOSONG = {
  categoryId: '',
  title: '',
  kind: 'review',
  summary: '',
  specs: '',
  storeUrl: '',
}

function validasiFile(file) {
  if (!file) return ''
  const nama = file.name || ''
  const ext = nama.includes('.') ? nama.split('.').pop().toLowerCase() : ''
  if (!EKSTENSI_DIIZINKAN.includes(ext)) {
    return 'Format gambar harus JPG, JPEG, PNG, atau WEBP.'
  }
  if (file.size === 0) return 'File gambar kosong. Pilih gambar lain.'
  if (file.size > MAKS_BYTE) {
    return `Ukuran gambar ${(file.size / (1024 * 1024)).toFixed(2)} MB melebihi batas 2 MB.`
  }
  return ''
}

function validasiForm(values) {
  const errors = {}
  if (!values.categoryId) errors.categoryId = 'Pilih kategori terlebih dahulu.'
  const title = values.title.trim()
  if (title.length < 3) errors.title = 'Judul minimal 3 karakter.'
  else if (title.length > 120) errors.title = 'Judul maksimal 120 karakter.'
  const summary = values.summary.trim()
  if (summary.length < MIN_REVIEW_SUMMARY_LEN) {
    errors.summary = `Ringkasan minimal ${MIN_REVIEW_SUMMARY_LEN} karakter agar informatif bagi pembaca.`
  } else if (summary.length > MAX_REVIEW_SUMMARY_LEN) {
    errors.summary = `Ringkasan maksimal ${MAX_REVIEW_SUMMARY_LEN} karakter.`
  }
  const specs = values.specs.trim()
  if (specs.length < 3) errors.specs = 'Kriteria produk minimal 3 karakter. Tulis "Label: Nilai" dipisah tanda "|".'
  else if (specs.length > 2000) errors.specs = 'Kriteria produk maksimal 2000 karakter.'
  const url = values.storeUrl.trim()
  if (url) {
    if (url.length > 255) errors.storeUrl = 'URL referensi toko maksimal 255 karakter.'
    else {
      try {
        const parsed = new URL(url)
        if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('protokol')
      } catch {
        errors.storeUrl = 'URL harus diawali http:// atau https:// dan berformat valid.'
      }
    }
  }
  return errors
}

// ===========================================================================
// BAGIAN 2: Komponen Modal ReviewForm
// ===========================================================================
export function ReviewForm({ open, categories, defaultCategoryId, activeUser, onClose, onCreated }) {
  // --- State Formulir, Pratinjau Berkas & Anti-Double Submit ---
  const [values, setValues] = useState({ ...KOSONG, categoryId: defaultCategoryId ? String(defaultCategoryId) : '' })
  const [priceCurrency, setPriceCurrency] = useState('IDR')
  const [currencyRates, setCurrencyRates] = useState([])
  const [currencyLoading, setCurrencyLoading] = useState(false)
  const [currencyError, setCurrencyError] = useState('')
  const [priceMin, setPriceMin] = useState('')
  const [priceMax, setPriceMax] = useState('')
  const [file, setFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [fileError, setFileError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const guardRef = useRef(false)
  const titleRef = useRef(null)
  const fileInputRef = useRef(null)

  // Reset form setiap kali modal dibuka dan fokuskan input judul.
  useEffect(() => {
    if (!open) return
    const awal = defaultCategoryId ? String(defaultCategoryId) : categories[0]?.id ? String(categories[0].id) : ''
    setValues({ ...KOSONG, categoryId: awal })
    setPriceCurrency('IDR')
    setCurrencyRates([])
    setCurrencyError('')
    setPriceMin('')
    setPriceMax('')
    setFile(null)
    setPreviewUrl('')
    setFileError('')
    setFieldErrors({})
    setServerError('')
    setSubmitting(false)
    guardRef.current = false
    const timer = window.setTimeout(() => titleRef.current?.focus(), 30)
    return () => window.clearTimeout(timer)
  }, [open, defaultCategoryId, categories])

  // Ambil kurs terpusat dari backend agar pratinjau dan nilai tersimpan sejalan.
  useEffect(() => {
    if (!open) return undefined
    let aktif = true
    setCurrencyLoading(true)
    getCurrencies()
      .then((data) => {
        if (!aktif) return
        setCurrencyRates(Array.isArray(data) ? data : [])
        setCurrencyError('')
        setCurrencyLoading(false)
      })
      .catch((err) => {
        if (!aktif) return
        setCurrencyError(err?.message || 'Kurs mata uang gagal dimuat.')
        setCurrencyLoading(false)
      })
    return () => {
      aktif = false
    }
  }, [open])

  // Tutup modal via Escape (terkunci saat sedang mengirim) & kunci scroll latar.
  useEffect(() => {
    if (!open) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape' && !guardRef.current) onClose?.()
    }
    window.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [open, onClose])

  // Cleanup URL objek blob pratinjau agar tidak terjadi kebocoran memori.
  useEffect(() => {
    if (!previewUrl) return undefined
    return () => URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  const kategoriTerpilih = useMemo(
    () => categories.find((c) => String(c.id) === String(values.categoryId)) || null,
    [categories, values.categoryId],
  )
  const templateDraft = kategoriTerpilih?.criteria_template ? templateToSpecsDraft(kategoriTerpilih.criteria_template) : ''
  const contohKriteria = parseCriteriaTemplate(kategoriTerpilih?.criteria_template)
  const priceRangeLabel = formatPriceRange(priceMin, priceMax, priceCurrency)
  const priceRangeIdr = convertPriceRangeToIdr(priceMin, priceMax, priceCurrency, currencyRates)
  const activeCurrency = getCurrencyMeta(priceCurrency)

  if (!open) return null

  // --- Handler Perubahan Input & File ---
  function ubah(field, nilai) {
    setValues((prev) => ({ ...prev, [field]: nilai }))
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev))
    if (serverError) setServerError('')
  }

  function pilihFile(event) {
    const selected = event.target.files?.[0] || null
    if (!selected) return
    const pesan = validasiFile(selected)
    if (pesan) {
      setFile(null)
      setPreviewUrl('')
      setFileError(pesan)
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }
    setFileError('')
    setFile(selected)
    setPreviewUrl(URL.createObjectURL(selected))
    if (serverError) setServerError('')
  }

  function hapusGambar() {
    setFile(null)
    setPreviewUrl('')
    setFileError('')
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  function pakaiTemplate() {
    if (!templateDraft) return
    ubah('specs', templateDraft)
  }

  // --- Handler Pengiriman ke Backend ---
  async function kirim(event) {
    event.preventDefault()
    if (guardRef.current) return

    const errors = validasiForm(values)
    const minAmount = priceMin.replace(/\D+/g, '')
    const maxAmount = priceMax.replace(/\D+/g, '')
    if (Boolean(minAmount) !== Boolean(maxAmount)) {
      errors.priceRange = 'Isi harga minimum dan maksimum untuk melengkapi kisaran.'
    } else if (minAmount && maxAmount) {
      if (minAmount.length > MAKS_DIGIT_HARGA || maxAmount.length > MAKS_DIGIT_HARGA) {
        errors.priceRange = `Setiap nilai harga maksimal ${MAKS_DIGIT_HARGA} digit.`
      } else if (Number(maxAmount) < Number(minAmount)) {
        errors.priceRange = 'Harga maksimum harus sama dengan atau lebih besar dari harga minimum.'
      } else if (priceCurrency !== 'IDR' && !currencyRates.some((item) => item.code === priceCurrency)) {
        errors.priceRange = currencyError || 'Kurs mata uang belum tersedia. Coba muat ulang formulir.'
      }
    }
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) {
      setServerError('')
      return
    }
    if (fileError) return
    if (!activeUser) {
      setServerError('Pilih profil pengguna di kanan atas terlebih dahulu.')
      return
    }

    guardRef.current = true
    setSubmitting(true)
    setServerError('')

    const formData = new FormData()
    formData.append('category_id', values.categoryId)
    formData.append('author_id', String(activeUser.id))
    formData.append('title', values.title.trim())
    formData.append('kind', values.kind)
    formData.append('summary', values.summary.trim())
    formData.append('specs', values.specs.trim())
    formData.append('store_url', values.storeUrl.trim())
    if (minAmount && maxAmount) {
      formData.append('price_min', minAmount)
      formData.append('price_max', maxAmount)
      formData.append('currency_code', priceCurrency)
    }
    if (file) formData.append('image', file, file.name)

    try {
      const created = await createReview(formData, activeUser.id)
      onCreated?.(created)
    } catch (err) {
      setServerError(err?.message || 'Review gagal dibuat. Silakan coba lagi.')
    } finally {
      guardRef.current = false
      setSubmitting(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose?.()
      }}
    >
      <div className="modal modal-lg" role="dialog" aria-modal="true" aria-labelledby="review-form-title">
        <div className="modal-head">
          <div>
            <span className="eyebrow">
              <IconSparkle size={13} /> Kriteria dulu, ulasan menyusul
            </span>
            <h2 id="review-form-title">Tulis Review Baru</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={submitting} aria-label="Tutup formulir">
            <IconClose size={18} />
          </button>
        </div>

        <form className="thread-form" onSubmit={kirim} noValidate>
          <div className="form-row-2">
            <div className="field">
              <label className="field-label" htmlFor="rf-category">
                Kategori <em>*</em>
              </label>
              <select
                id="rf-category"
                className={`input ${fieldErrors.categoryId ? 'has-error' : ''}`}
                value={values.categoryId}
                onChange={(e) => ubah('categoryId', e.target.value)}
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.categoryId)}
              >
                <option value="" disabled>
                  Pilih kategori…
                </option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
              {fieldErrors.categoryId ? <span className="field-error">{fieldErrors.categoryId}</span> : null}
            </div>

            <div className="field">
              <label className="field-label" htmlFor="rf-kind">
                Jenis Review <em>*</em>
              </label>
              <select
                id="rf-kind"
                className="input"
                value={values.kind}
                onChange={(e) => ubah('kind', e.target.value)}
                disabled={submitting}
              >
                <option value="review">Ulasan — ajak komunitas menilai PROS &amp; CONS</option>
                <option value="tanya">Tanya — cari jawaban sebelum membeli</option>
                <option value="info">Info — bagikan panduan atau temuan</option>
              </select>
            </div>
          </div>

          <div className="field">
            <div className="field-label-row">
              <label className="field-label" htmlFor="rf-title">
                Judul Review <em>*</em>
              </label>
              <span className="hint">{values.title.trim().length}/120</span>
            </div>
            <input
              id="rf-title"
              ref={titleRef}
              type="text"
              className={`input ${fieldErrors.title ? 'has-error' : ''}`}
              placeholder="Contoh: Headset Over-Ear Rp400 Ribuan untuk Meeting & Musik"
              value={values.title}
              onChange={(e) => ubah('title', e.target.value)}
              maxLength={120}
              disabled={submitting}
              aria-invalid={Boolean(fieldErrors.title)}
            />
            {fieldErrors.title ? <span className="field-error">{fieldErrors.title}</span> : null}
          </div>

          <div className="field">
            <div className="field-label-row">
              <label className="field-label" htmlFor="rf-summary">
                Ringkasan <em>*</em>
              </label>
              <span
                className={`hint ${values.summary.trim().length >= MIN_REVIEW_SUMMARY_LEN ? 'hint-ok' : ''}`}
              >
                {values.summary.trim().length}/{MIN_REVIEW_SUMMARY_LEN} min · maks {MAX_REVIEW_SUMMARY_LEN}
              </span>
            </div>
            <textarea
              id="rf-summary"
              className={`textarea ${fieldErrors.summary ? 'has-error' : ''}`}
              rows={3}
              placeholder="Ceritakan secara lengkap konteks pemakaian, pengalaman utama, atau alasan review ini dibuat (minimal 20 karakter)…"
              value={values.summary}
              onChange={(e) => ubah('summary', e.target.value)}
              maxLength={MAX_REVIEW_SUMMARY_LEN}
              disabled={submitting}
              aria-invalid={Boolean(fieldErrors.summary)}
            />
            {fieldErrors.summary ? <span className="field-error">{fieldErrors.summary}</span> : null}
          </div>

          <div className="field">
            <div className="field-label-row">
              <label className="field-label" htmlFor="rf-price-min">
                Kisaran Harga <span className="field-optional">(opsional · otomatis masuk ke kriteria)</span>
              </label>
              <span className="price-preview" aria-live="polite">
                <span>{priceRangeLabel ? `Preview: ${priceRangeLabel}` : 'Format otomatis'}</span>
                {priceRangeIdr && priceCurrency !== 'IDR' ? <span>≈ {priceRangeIdr}</span> : null}
              </span>
            </div>
            <div className="price-range-row">
              <select
                id="rf-currency"
                className="input price-currency-select"
                value={priceCurrency}
                onChange={(e) => {
                  setPriceCurrency(e.target.value)
                  setFieldErrors((prev) => ({ ...prev, priceRange: undefined }))
                }}
                disabled={submitting || currencyLoading}
                aria-label="Pilih mata uang"
              >
                {CURRENCIES.map((cur) => (
                  <option key={cur.code} value={cur.code}>
                    {cur.code} ({cur.symbol})
                  </option>
                ))}
              </select>
              <div className="price-input-wrap">
                <span className="price-prefix">{activeCurrency.symbol}</span>
                <input
                  id="rf-price-min"
                  type="text"
                  inputMode="numeric"
                  className="input price-input"
                  placeholder={priceCurrency === 'IDR' ? '10.000' : '10'}
                  value={priceMin}
                  onChange={(e) => {
                    setPriceMin(formatDigitRibuan(e.target.value, priceCurrency))
                    setFieldErrors((prev) => ({ ...prev, priceRange: undefined }))
                  }}
                  disabled={submitting}
                  aria-label={`Harga minimum (${priceCurrency})`}
                  aria-invalid={Boolean(fieldErrors.priceRange)}
                  aria-describedby={fieldErrors.priceRange ? 'rf-price-error' : undefined}
                />
              </div>
              <span className="price-sep" aria-hidden="true">
                –
              </span>
              <div className="price-input-wrap">
                <span className="price-prefix">{activeCurrency.symbol}</span>
                <input
                  id="rf-price-max"
                  type="text"
                  inputMode="numeric"
                  className="input price-input"
                  placeholder={priceCurrency === 'IDR' ? '15.000' : '15'}
                  value={priceMax}
                  onChange={(e) => {
                    setPriceMax(formatDigitRibuan(e.target.value, priceCurrency))
                    setFieldErrors((prev) => ({ ...prev, priceRange: undefined }))
                  }}
                  disabled={submitting}
                  aria-label={`Harga maksimum (${priceCurrency})`}
                  aria-invalid={Boolean(fieldErrors.priceRange)}
                  aria-describedby={fieldErrors.priceRange ? 'rf-price-error' : undefined}
                />
              </div>
            </div>
            {currencyLoading ? <span className="hint">Memuat kurs referensi…</span> : null}
            {currencyError ? (
              <span className="field-error" role="status">
                {currencyError} Konversi selain IDR tersedia setelah koneksi pulih.
              </span>
            ) : currencyRates[0]?.rate_source ? (
              <span className="hint">
                Konversi menggunakan {currencyRates[0].rate_source}, {currencyRates[0].rate_date}.
              </span>
            ) : null}
            {fieldErrors.priceRange ? (
              <span id="rf-price-error" className="field-error" role="alert">
                {fieldErrors.priceRange}
              </span>
            ) : null}
          </div>

          <div className="field">
            <div className="field-label-row">
              <label className="field-label" htmlFor="rf-specs">
                Kriteria Produk <em>*</em>
              </label>
              <span className="hint">{values.specs.trim().length}/2000</span>
            </div>
            <textarea
              id="rf-specs"
              className={`textarea ${fieldErrors.specs ? 'has-error' : ''}`}
              rows={4}
              placeholder="Dimensi: 20 x 18 cm | Berat: 250 g | Bahan: Kulit sintetis"
              value={values.specs}
              onChange={(e) => ubah('specs', e.target.value)}
              maxLength={2000}
              disabled={submitting}
              aria-invalid={Boolean(fieldErrors.specs)}
              aria-describedby="rf-specs-help"
            />
            <div id="rf-specs-help" className="spec-help">
              <p>
                Tulis pasangan <strong>Label: Nilai</strong> dan pisahkan dengan tanda <strong>|</strong>. Kriteria ini
                tampil di bagian paling atas review sebelum ulasan dibaca.
              </p>
              {kategoriTerpilih ? (
                <div className="spec-help-template">
                  <span className="spec-help-title">Panduan kategori {kategoriTerpilih.name}:</span>
                  <div className="template-chips">
                    {contohKriteria.map((item, idx) => (
                      <span className="template-chip" key={idx}>
                        {item.label}
                      </span>
                    ))}
                  </div>
                  {templateDraft ? (
                    <button type="button" className="link-btn" onClick={pakaiTemplate} disabled={submitting}>
                      <IconSparkle size={13} /> Pakai format kriteria kategori ini
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
            {fieldErrors.specs ? <span className="field-error">{fieldErrors.specs}</span> : null}
          </div>

          <div className="form-row-2">
            <div className="field">
              <label className="field-label" htmlFor="rf-store-url">
                Tautan Referensi Toko <span className="field-optional">(opsional)</span>
              </label>
              <input
                id="rf-store-url"
                type="url"
                className={`input ${fieldErrors.storeUrl ? 'has-error' : ''}`}
                placeholder="https://toko.example/produk"
                value={values.storeUrl}
                onChange={(e) => ubah('storeUrl', e.target.value)}
                maxLength={255}
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.storeUrl)}
              />
              {fieldErrors.storeUrl ? <span className="field-error">{fieldErrors.storeUrl}</span> : null}
            </div>

            <div className="field">
              <span className="field-label" id="rf-image-label">
                Gambar Produk <span className="field-optional">(opsional)</span>
              </span>
              <div className="upload-box">
                <input
                  ref={fileInputRef}
                  id="rf-image"
                  type="file"
                  className="sr-only"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  onChange={pilihFile}
                  disabled={submitting}
                  aria-labelledby="rf-image-label"
                  aria-describedby="rf-image-help"
                />
                {previewUrl ? (
                  <div className="upload-preview">
                    <img src={previewUrl} alt="Pratinjau gambar produk yang akan diunggah" />
                    <div className="upload-preview-info">
                      <span className="upload-name">{file?.name}</span>
                      <span className="hint">{((file?.size || 0) / 1024).toFixed(0)} KB · siap diunggah</span>
                      <div className="row-gap">
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => fileInputRef.current?.click()} disabled={submitting}>
                          Ganti
                        </button>
                        <button type="button" className="btn btn-ghost-danger btn-sm" onClick={hapusGambar} disabled={submitting}>
                          <IconTrash size={13} /> Hapus
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <button type="button" className="upload-trigger" onClick={() => fileInputRef.current?.click()} disabled={submitting}>
                    <IconImage size={22} />
                    <span>
                      <strong>Pilih gambar produk</strong>
                      <small>.jpg, .jpeg, .png, .webp — maksimal 2 MB</small>
                    </span>
                  </button>
                )}
              </div>
              <span id="rf-image-help" className="hint">
                Nama file diacak otomatis oleh server saat disimpan.
              </span>
              {fileError ? (
                <span className="field-error" role="alert">
                  <IconAlert size={13} /> {fileError}
                </span>
              ) : null}
            </div>
          </div>

          {serverError ? (
            <p className="form-error" role="alert">
              <IconAlert size={15} /> {serverError}
            </p>
          ) : null}

          <div className="modal-actions">
            <span className="hint modal-actions-hint">
              Dibuat sebagai <strong>{activeUser?.display_name || 'Pengguna'}</strong>
            </span>
            <div className="row-gap">
              <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
                Batal
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? <Spinner size={15} /> : <IconSparkle size={15} />}
                {submitting ? 'Menerbitkan…' : 'Terbitkan Review'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}

export default ReviewForm
