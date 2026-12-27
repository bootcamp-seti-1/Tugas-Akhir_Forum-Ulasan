import { useEffect, useRef, useState } from 'react'
import { createCategory, updateCategory } from '../api.js'
import { IconAlert, IconClose, IconSparkle } from './Icons.jsx'
import { Spinner } from './States.jsx'

/**
 * ===========================================================================
 * Modal Tambah / Edit Kategori (Khusus Admin)
 * Alur data:
 *   input form -> validasi klien (nama wajib, slug opsional ASCII kebab-case)
 *   -> POST `/v1/categories` (mode tambah) atau PUT `/v1/categories/{id}` (mode edit)
 *   -> header `X-User-Id` diverifikasi `require_admin` di backend -> `onSaved(data)`.
 * ===========================================================================
 */
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

function buatSlugPreview(teks) {
  return String(teks || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

function validasiKategori(values) {
  const errors = {}
  const name = values.name.trim()
  if (name.length < 2) errors.name = 'Nama kategori minimal 2 karakter.'
  else if (name.length > 80) errors.name = 'Nama kategori maksimal 80 karakter.'

  const slug = values.slug.trim().toLowerCase()
  if (slug) {
    if (slug.length > 80) errors.slug = 'Slug maksimal 80 karakter.'
    else if (!SLUG_REGEX.test(slug)) {
      errors.slug = 'Slug hanya boleh berisi huruf kecil, angka, dan tanda hubung (-).'
    }
  } else if (!buatSlugPreview(name)) {
    errors.name = 'Nama kategori harus memuat huruf atau angka.'
  }

  if (values.description.trim().length > 255) {
    errors.description = 'Deskripsi maksimal 255 karakter.'
  }
  if (values.criteriaTemplate.trim().length > 1000) {
    errors.criteriaTemplate = 'Panduan kriteria maksimal 1000 karakter.'
  }
  return errors
}

// ===========================================================================
// Komponen Modal Kategori
// ===========================================================================
export function CategoryModal({ open, mode = 'create', category = null, activeUser, onClose, onSaved }) {
  const [values, setValues] = useState({ name: '', slug: '', description: '', criteriaTemplate: '' })
  const [fieldErrors, setFieldErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const guardRef = useRef(false)
  const nameRef = useRef(null)

  const isEdit = mode === 'edit' && Boolean(category)

  useEffect(() => {
    if (!open) return
    setValues({
      name: isEdit ? category.name || '' : '',
      slug: isEdit ? category.slug || '' : '',
      description: isEdit ? category.description || '' : '',
      criteriaTemplate: isEdit ? category.criteria_template || '' : '',
    })
    setFieldErrors({})
    setServerError('')
    setSubmitting(false)
    guardRef.current = false
    const timer = window.setTimeout(() => nameRef.current?.focus(), 30)
    return () => window.clearTimeout(timer)
  }, [open, isEdit, category])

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

  if (!open) return null

  const slugPreview = buatSlugPreview(values.slug || values.name)

  function ubah(field, nilai) {
    setValues((prev) => ({ ...prev, [field]: nilai }))
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev))
    if (serverError) setServerError('')
  }

  async function kirim(event) {
    event.preventDefault()
    // `guardRef` mencegah klik ganda sebelum React memperbarui state `submitting`.
    if (guardRef.current) return

    const errors = validasiKategori(values)
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) return

    if (!activeUser) {
      setServerError('Masuk sebagai admin terlebih dahulu.')
      return
    }

    guardRef.current = true
    setSubmitting(true)
    setServerError('')

    const payload = {
      name: values.name.trim(),
      slug: values.slug.trim().toLowerCase() || null,
      description: values.description.trim() || null,
      criteria_template: values.criteriaTemplate.trim() || null,
    }

    try {
      const saved = isEdit
        ? await updateCategory(category.id, payload, activeUser.id)
        : await createCategory(payload, activeUser.id)
      onSaved?.(saved, isEdit ? 'edit' : 'create')
    } catch (err) {
      setServerError(err?.message || 'Kategori gagal disimpan. Silakan coba lagi.')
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
      <div className="modal modal-md" role="dialog" aria-modal="true" aria-labelledby="cat-modal-title">
        <div className="modal-head">
          <div>
            <span className="eyebrow">
              <IconSparkle size={13} /> Kelola Kategori · Admin
            </span>
            <h2 id="cat-modal-title">{isEdit ? 'Edit Kategori' : 'Tambah Kategori Baru'}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={submitting} aria-label="Tutup formulir kategori">
            <IconClose size={18} />
          </button>
        </div>

        <form className="thread-form" onSubmit={kirim} noValidate>
          <div className="field">
            <div className="field-label-row">
              <label className="field-label" htmlFor="cm-name">
                Nama Kategori <em>*</em>
              </label>
              <span className="hint">{values.name.trim().length}/80</span>
            </div>
            <input
              id="cm-name"
              ref={nameRef}
              type="text"
              className={`input ${fieldErrors.name ? 'has-error' : ''}`}
              placeholder="Contoh: Hobi & Olahraga"
              value={values.name}
              onChange={(e) => ubah('name', e.target.value)}
              maxLength={80}
              disabled={submitting}
              aria-invalid={Boolean(fieldErrors.name)}
            />
            {fieldErrors.name ? <span className="field-error">{fieldErrors.name}</span> : null}
          </div>

          <div className="field">
            <div className="field-label-row">
              <label className="field-label" htmlFor="cm-slug">
                Slug <span className="field-optional">(opsional)</span>
              </label>
              <span className="hint">{slugPreview ? `→ ${slugPreview}` : 'otomatis dari nama'}</span>
            </div>
            <input
              id="cm-slug"
              type="text"
              className={`input ${fieldErrors.slug ? 'has-error' : ''}`}
              placeholder="hobi-olahraga"
              value={values.slug}
              onChange={(e) => ubah('slug', e.target.value)}
              maxLength={80}
              disabled={submitting}
              aria-invalid={Boolean(fieldErrors.slug)}
            />
            {fieldErrors.slug ? <span className="field-error">{fieldErrors.slug}</span> : null}
          </div>

          <div className="field">
            <div className="field-label-row">
              <label className="field-label" htmlFor="cm-desc">
                Deskripsi <span className="field-optional">(opsional)</span>
              </label>
              <span className="hint">{values.description.trim().length}/255</span>
            </div>
            <textarea
              id="cm-desc"
              className={`textarea textarea-sm ${fieldErrors.description ? 'has-error' : ''}`}
              rows={2}
              placeholder="Ringkasan produk atau topik yang cocok di kategori ini…"
              value={values.description}
              onChange={(e) => ubah('description', e.target.value)}
              maxLength={255}
              disabled={submitting}
              aria-invalid={Boolean(fieldErrors.description)}
            />
            {fieldErrors.description ? <span className="field-error">{fieldErrors.description}</span> : null}
          </div>

          <div className="field">
            <div className="field-label-row">
              <label className="field-label" htmlFor="cm-criteria">
                Panduan Kriteria <span className="field-optional">(opsional)</span>
              </label>
              <span className="hint">{values.criteriaTemplate.trim().length}/1000</span>
            </div>
            <textarea
              id="cm-criteria"
              className={`textarea textarea-sm ${fieldErrors.criteriaTemplate ? 'has-error' : ''}`}
              rows={2}
              placeholder="Ukuran | Berat | Material | Kisaran Harga"
              value={values.criteriaTemplate}
              onChange={(e) => ubah('criteriaTemplate', e.target.value)}
              maxLength={1000}
              disabled={submitting}
              aria-invalid={Boolean(fieldErrors.criteriaTemplate)}
            />
            <span className="hint">Pisahkan setiap nama kriteria dengan tanda <strong>|</strong>.</span>
            {fieldErrors.criteriaTemplate ? <span className="field-error">{fieldErrors.criteriaTemplate}</span> : null}
          </div>

          {serverError ? (
            <p className="form-error" role="alert">
              <IconAlert size={15} /> {serverError}
            </p>
          ) : null}

          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
              Batal
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? <Spinner size={15} /> : null}
              {submitting ? 'Menyimpan…' : isEdit ? 'Simpan Perubahan' : 'Tambah Kategori'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default CategoryModal
