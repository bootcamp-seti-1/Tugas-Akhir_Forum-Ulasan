import { useCallback, useEffect, useRef, useState } from 'react'
import {
  createReply,
  deleteReply,
  deleteReview,
  getReview,
  resolveAssetUrl,
  setHiddenGem,
} from '../api.js'
import ConfirmDialog from './ConfirmDialog.jsx'
import {
  IconAlert,
  IconBack,
  IconBubble,
  IconCheck,
  IconClose,
  IconComment,
  IconCube,
  IconExternal,
  IconGem,
  IconImage,
  IconMenu,
  IconSend,
  IconShield,
  IconSparkle,
  IconStar,
  IconTrash,
  IconUser,
} from './Icons.jsx'
import Pagination from './Pagination.jsx'
import PixelAvatar from './PixelAvatar.jsx'
import ReplyTree from './ReplyTree.jsx'
import RatingStars from './RatingStars.jsx'
import { DetailSkeleton, ErrorState, Spinner } from './States.jsx'
import {
  formatAngkaDesimal,
  formatBubbleCount,
  formatTanggalWaktu,
  isAdmin,
  KIND_META,
  MIN_REVIEW_REPLY_LEN,
  parseCriteriaTemplate,
  parseSpecs,
} from '../utils.js'

/**
 * ===========================================================================
 * Detail Review & Diskusi Balasan
 * Alur data:
 *   `reviewId` + halaman diskusi -> `getReview({ limit, offset })` -> kriteria
 *   produk di bagian atas -> ringkasan & gambar -> statistik agregasi server
 *   (Rata-rata Rating + Ulasan Berbintang) -> composer balasan (anggota/admin)
 *   -> pohon diskusi terpaginasi per balasan akar + nested reply -> moderasi.
 * Seluruh balasan turunan dari akar terpilih ikut pada halaman yang sama;
 * badge `N Bubbles` memakai `total_replies` penuh dari SQL.
 * ===========================================================================
 */
const LABEL_RATING = {
  0: 'Pilih bintang',
  1: '1 — Kecewa',
  2: '2 — Kurang',
  3: '3 — Cukup',
  4: '4 — Bagus',
  5: '5 — Sangat bagus',
}

const PLACEHOLDER_BODY = {
  review: 'PROS: Tuliskan kelebihan yang Anda alami…\nCONS: Tuliskan kekurangan atau catatan penting…',
  tanya: 'Tulis pertanyaan spesifik Anda tentang produk ini…',
  info: 'Bagikan informasi tambahan, tips, atau koreksi kriteria…',
}

// Jumlah balasan akar per halaman diskusi (selaras default `limit` backend).
const REPLIES_PAGE_SIZE = 10

// ===========================================================================
// BAGIAN 1: Panel Kriteria Produk (Selalu di Atas Ulasan)
// ===========================================================================
function PanelKriteria({ detail }) {
  const specs = parseSpecs(detail.specs)
  const template = parseCriteriaTemplate(detail.criteria_template)
  const status3d = detail.view_3d || { enabled: false, label: '' }
  const label3d = status3d.label || ''

  return (
    <section className="criteria-panel" aria-labelledby="kriteria-title">
      <div className="criteria-head">
        <div>
          <span className="eyebrow">
            <IconSparkle size={13} /> Kriteria Produk · dibaca sebelum ulasan
          </span>
          <h2 id="kriteria-title">Kriteria yang dinilai</h2>
        </div>
        <div className="view3d">
          <button
            type="button"
            className="btn btn-3d"
            disabled={!status3d.enabled}
            aria-disabled={!status3d.enabled}
            title="3D View"
          >
            <IconCube size={16} /> 3D View
          </button>
          {label3d ? (
            <span className="view3d-note">{label3d}</span>
          ) : null}
        </div>
      </div>

      {specs.length ? (
        <dl className="spec-grid">
          {specs.map((item, idx) => (
            <div className="spec-row" key={`${item.label}-${idx}`}>
              <dt>{item.label}</dt>
              <dd>{item.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="spec-empty">Pembuat review belum mencantumkan rincian kriteria.</p>
      )}

      {detail.criteria_template ? (
        <div className="criteria-template">
          <span className="criteria-template-label">Panduan kriteria {detail.category_name}</span>
          <div className="template-chips">
            {template.map((item, idx) => (
              <span className="template-chip" key={idx}>
                {item.value ? `${item.label}: ${item.value}` : `${item.label}: …`}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  )
}

// ===========================================================================
// BAGIAN 2: Gambar Produk & Bar Statistik Agregasi Server
// ===========================================================================
function HeroGambar({ detail }) {
  const [gagal, setGagal] = useState(false)
  const url = resolveAssetUrl(detail.image_path)
  if (!url) return null

  return (
    <figure className="hero-figure">
      {gagal ? (
        <div className="hero-fallback">
          <IconImage size={26} />
          <span>Gambar produk tidak dapat dimuat.</span>
        </div>
      ) : (
        <img src={url} alt={`Foto produk untuk ${detail.title}`} onError={() => setGagal(true)} loading="lazy" />
      )}
      <figcaption>
        <IconImage size={13} /> Foto produk dari pembuat review
      </figcaption>
    </figure>
  )
}

function BarStatistik({ detail }) {
  // Seluruh angka dihitung oleh SQL di server (rating IS NOT NULL), tidak dihitung ulang di frontend.
  const rating = Number(detail.avg_rating) || 0
  const reviewCount = Number(detail.review_count) || 0
  return (
    <div className="stat-bar" aria-label="Ringkasan statistik review dari server">
      <div className="stat-cell stat-main">
        <span className="stat-label">Rata-rata Rating</span>
        <div className="stat-rating-line">
          <strong className="stat-big">{formatAngkaDesimal(rating)}</strong>
          <span className="stat-of">/ 5</span>
          <RatingStars value={rating} size={18} />
        </div>
        <span className="stat-note">
          {reviewCount > 0 ? `Dari ${reviewCount} ulasan berbintang` : 'Belum ada ulasan berbintang'}
        </span>
      </div>
      <div className="stat-cell">
        <span className="stat-label">Ulasan Berbintang</span>
        <strong className="stat-mid">{reviewCount}</strong>
        <span className="stat-note">ulasan PROS/CONS</span>
      </div>
    </div>
  )
}

// ===========================================================================
// BAGIAN 3: Composer Balasan Akar (Ulasan / Tanya / Info)
// Tahapan: input (jenis, rating, isi) -> validasi klien -> `onSubmit(payload)`
// ke ReviewDetail -> efek (bersihkan form + pesan berhasil).
// Hanya tampil bagi pengguna aktif (`anggota` atau `admin`).
// ===========================================================================
function Composer({ activeUser, onSubmit }) {
  const [kind, setKind] = useState('review')
  const [rating, setRating] = useState(0)
  const [hover, setHover] = useState(0)
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [berhasil, setBerhasil] = useState('')
  const guardRef = useRef(false)

  function pilihKind(next) {
    setKind(next)
    setError('')
    setBerhasil('')
    if (next !== 'review') setRating(0)
  }

  async function kirim(event) {
    event.preventDefault()
    // Cegah pengiriman ganda apabila pengguna menekan tombol beberapa kali berurutan.
    if (guardRef.current) return
    const bersih = body.trim()
    if (kind === 'review' && (!rating || rating < 1 || rating > 5)) {
      setError('Ulasan wajib diberi rating bintang 1 sampai 5.')
      return
    }
    if (kind === 'review' && bersih.length < MIN_REVIEW_REPLY_LEN) {
      setError(`Isi ulasan minimal ${MIN_REVIEW_REPLY_LEN} karakter agar lebih informatif dan membantu pembaca lain.`)
      return
    }
    if (bersih.length < 3) {
      setError('Isi balasan minimal 3 karakter.')
      return
    }
    if (bersih.length > 2000) {
      setError('Isi balasan maksimal 2000 karakter.')
      return
    }
    guardRef.current = true
    setSubmitting(true)
    setError('')
    setBerhasil('')
    try {
      await onSubmit({
        kind,
        body: bersih,
        rating: kind === 'review' ? rating : null,
      })
      setBody('')
      setRating(0)
      setHover(0)
      setBerhasil(kind === 'review' ? 'Ulasan berhasil diterbitkan.' : 'Balasan berhasil diterbitkan.')
    } catch (err) {
      setError(err?.message || 'Balasan gagal dikirim. Coba lagi.')
    } finally {
      guardRef.current = false
      setSubmitting(false)
    }
  }

  const bintangTampil = hover || rating

  return (
    <form className="composer" onSubmit={kirim} aria-labelledby="composer-title">
      <div className="composer-head">
        <div>
          <span className="eyebrow">Tulis Kontribusi</span>
          <h3 id="composer-title">Suarakan pengalaman Anda</h3>
        </div>
        <span className="composer-as">
          <PixelAvatar name={activeUser?.display_name || '?'} avatarKey={activeUser?.avatar_key || ''} size={26} />
          Sebagai <strong>{activeUser?.display_name || 'Pengguna'}</strong>
        </span>
      </div>

      <div className="kind-tabs" role="tablist" aria-label="Jenis balasan">
        {[
          { id: 'review', label: 'Ulasan', icon: <IconStar size={14} filled /> },
          { id: 'tanya', label: 'Tanya', icon: <IconComment size={14} /> },
          { id: 'info', label: 'Info', icon: <IconSparkle size={14} /> },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={kind === tab.id}
            className={`kind-tab ${kind === tab.id ? 'is-active' : ''}`}
            onClick={() => pilihKind(tab.id)}
            disabled={submitting}
          >
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {kind === 'review' ? (
        <div className="rating-picker">
          <span className="field-label" id="rating-label">
            Rating Anda <em>*</em>
          </span>
          <div className="rating-picker-row" role="radiogroup" aria-labelledby="rating-label">
            <div className="rating-buttons" onMouseLeave={() => setHover(0)}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={rating === n}
                  aria-label={`${n} bintang`}
                  className={`star-btn ${n <= bintangTampil ? 'is-on' : ''}`}
                  onClick={() => {
                    setRating(n)
                    setError('')
                  }}
                  onMouseEnter={() => setHover(n)}
                  disabled={submitting}
                >
                  <IconStar size={24} filled={n <= bintangTampil} />
                </button>
              ))}
            </div>
            <span className="rating-picker-label">{LABEL_RATING[bintangTampil]}</span>
            {rating > 0 ? (
              <button type="button" className="link-btn" onClick={() => setRating(0)} disabled={submitting}>
                <IconClose size={13} /> Reset
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="field">
        <label className="field-label" htmlFor="composer-body">
          {kind === 'review' ? 'Ulasan PROS & CONS' : kind === 'tanya' ? 'Pertanyaan' : 'Informasi'} <em>*</em>
        </label>
        <textarea
          id="composer-body"
          className="textarea"
          rows={kind === 'review' ? 5 : 3}
          placeholder={PLACEHOLDER_BODY[kind]}
          value={body}
          onChange={(e) => {
            setBody(e.target.value)
            if (error) setError('')
            if (berhasil) setBerhasil('')
          }}
          maxLength={2000}
          disabled={submitting}
          aria-describedby="composer-hint"
        />
        <div className="field-foot">
          <span id="composer-hint" className="hint">
            {kind === 'review'
              ? 'Gunakan awalan "PROS:" dan "CONS:" agar ulasan mudah dipindai.'
              : kind === 'tanya'
                ? 'Tulis pertanyaan yang spesifik dan sopan.'
                : 'Pastikan informasi dapat dipertanggungjawabkan.'}
          </span>
          <span
            className={`hint ${kind === 'review' && body.trim().length >= MIN_REVIEW_REPLY_LEN ? 'hint-ok' : ''}`}
          >
            {kind === 'review'
              ? `${body.trim().length}/${MIN_REVIEW_REPLY_LEN} min · maks 2000`
              : `${body.trim().length}/2000`}
          </span>
        </div>
      </div>

      {error ? (
        <p className="form-error" role="alert">
          <IconAlert size={15} /> {error}
        </p>
      ) : null}
      {berhasil ? (
        <p className="form-success" role="status">
          <IconCheck size={15} /> {berhasil}
        </p>
      ) : null}

      <div className="composer-actions">
        <span className="hint">
          {kind === 'review'
            ? ''
            : kind === 'tanya'
              ? 'Ditampilkan sebagai pertanyaan di diskusi review ini.'
              : 'Ditampilkan sebagai informasi di diskusi review ini.'}
        </span>
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? <Spinner size={15} /> : <IconSend size={15} />}
          {submitting ? 'Mengirim…' : kind === 'review' ? 'Kirim Ulasan' : kind === 'tanya' ? 'Kirim Pertanyaan' : 'Kirim Info'}
        </button>
      </div>
    </form>
  )
}

// ===========================================================================
// BAGIAN 4: Komponen Utama ReviewDetail (State, Aksi Balasan & Moderasi)
// ===========================================================================
export function ReviewDetail({
  reviewId,
  activeUser,
  onBack,
  onOpenCategoryDrawer,
  onReviewDeleted,
  onReviewsChanged,
  notify,
}) {
  const [detail, setDetail] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [repliesPage, setRepliesPage] = useState(1)
  const [repliesLoading, setRepliesLoading] = useState(false)
  const [repliesError, setRepliesError] = useState('')
  const [confirm, setConfirm] = useState(null)
  const [confirmBusy, setConfirmBusy] = useState(false)
  const [confirmError, setConfirmError] = useState('')
  const [gemBusy, setGemBusy] = useState(false)
  const deleteGuardRef = useRef(false)
  const gemGuardRef = useRef(false)
  // Tanda tangan halaman yang baru saja diisi lewat `refreshDetail` agar efek tidak memuat ulang dua kali.
  const skipSignatureRef = useRef('')

  // --- Pengambilan Data Detail Review & Halaman Diskusi ---
  useEffect(() => {
    const signature = `${reviewId}|${reloadKey}|${repliesPage}`
    if (skipSignatureRef.current === signature) {
      skipSignatureRef.current = ''
      setRepliesLoading(false)
      return undefined
    }
    let aktif = true
    const adaDetail = detail !== null
    const offset = (repliesPage - 1) * REPLIES_PAGE_SIZE
    if (adaDetail) {
      setRepliesLoading(true)
      setRepliesError('')
    } else {
      setLoading(true)
      setError('')
    }
    getReview(reviewId, { limit: REPLIES_PAGE_SIZE, offset })
      .then((data) => {
        if (!aktif) return
        const totalPages = Math.max(1, Number(data?.replies_total_pages) || 1)
        // Halaman di luar jangkauan (mis. balasan dihapus) diarahkan ke halaman terakhir.
        if (repliesPage > totalPages) {
          setRepliesPage(totalPages)
          return
        }
        setDetail(data)
        setLoading(false)
        setRepliesLoading(false)
      })
      .catch((err) => {
        if (!aktif) return
        if (adaDetail) {
          setRepliesError(err?.message || 'Halaman diskusi gagal dimuat.')
          setRepliesLoading(false)
        } else {
          setError(err?.message || 'Detail review gagal dimuat.')
          setLoading(false)
        }
      })
    return () => {
      aktif = false
    }
    // `detail` sengaja tidak masuk dependensi: hanya untuk membedakan muat awal vs pindah halaman diskusi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewId, reloadKey, repliesPage])

  const refreshDetail = useCallback(
    async (targetPage = repliesPage) => {
      let halaman = Math.max(1, Math.trunc(Number(targetPage) || 1))
      const muat = (h) =>
        getReview(reviewId, { limit: REPLIES_PAGE_SIZE, offset: (h - 1) * REPLIES_PAGE_SIZE })
      let data = await muat(halaman)
      const totalPages = Math.max(1, Number(data?.replies_total_pages) || 1)
      if (halaman > totalPages) {
        halaman = totalPages
        data = await muat(halaman)
      }
      setDetail(data)
      setRepliesError('')
      setRepliesLoading(false)
      if (halaman !== repliesPage) {
        skipSignatureRef.current = `${reviewId}|${reloadKey}|${halaman}`
        setRepliesPage(halaman)
      }
      return data
    },
    [reviewId, repliesPage, reloadKey],
  )

  // --- Aksi Kirim Balasan Akar / Nested Reply ---
  // Tahapan: input payload -> createReply (POST) -> muat ulang halaman diskusi yang tepat.
  async function kirimBalasan(payload) {
    if (!activeUser) {
      throw new Error('Pilih profil pengguna di kanan atas terlebih dahulu untuk ikut berdiskusi.')
    }
    const reply = await createReply(reviewId, { author_id: activeUser.id, ...payload }, activeUser.id)
    try {
      // Balasan akar baru -> lompat ke halaman terakhir; nested reply -> segarkan halaman aktif.
      let targetPage = repliesPage
      if (payload.parent_id == null) {
        const totalRootBaru = (Number(detail?.replies_total) || 0) + 1
        targetPage = Math.max(1, Math.ceil(totalRootBaru / REPLIES_PAGE_SIZE))
      }
      let data = await refreshDetail(targetPage)
      if (payload.parent_id == null && Number(data?.replies_total_pages) > targetPage) {
        data = await refreshDetail(Number(data.replies_total_pages))
      }
      onReviewsChanged?.()
    } catch {
      notify?.('Balasan tersimpan, tetapi detail terbaru gagal dimuat. Muat ulang halaman bila perlu.', 'error')
    }
    return reply
  }

  async function handleKirimUtama(payload) {
    await kirimBalasan(payload)
    const label = payload.kind === 'review' ? 'Ulasan' : payload.kind === 'tanya' ? 'Pertanyaan' : 'Info'
    notify?.(`${label} berhasil diterbitkan.`, 'sukses')
  }

  async function handleReply(parentReply, body) {
    await kirimBalasan({ parent_id: parentReply.id, kind: 'reply', body, rating: null })
    notify?.('Balasan berhasil dikirim.', 'sukses')
  }

  // --- Aksi Toggle Sticker Hidden Gem (Khusus Admin) ---
  async function handleToggleHiddenGem() {
    if (!detail || !activeUser || !isAdmin(activeUser) || gemGuardRef.current) return
    gemGuardRef.current = true
    setGemBusy(true)
    const nextValue = !detail.is_hidden_gem
    try {
      const updated = await setHiddenGem(reviewId, nextValue, activeUser.id)
      // Merge field topik terbaru tanpa menimpa halaman diskusi yang sedang dibuka (tidak reset ke halaman 1).
      setDetail((prev) => {
        if (!prev) return updated
        return {
          ...prev,
          ...updated,
          replies: prev.replies,
          replies_total: prev.replies_total,
          replies_limit: prev.replies_limit,
          replies_offset: prev.replies_offset,
          replies_total_pages: prev.replies_total_pages,
          replies_has_more: prev.replies_has_more,
        }
      })
      onReviewsChanged?.()
      notify?.(
        nextValue
          ? 'Review ditandai sebagai Hidden Gem.'
          : 'Label Hidden Gem dilepas dari review ini.',
        'sukses',
      )
      try {
        await refreshDetail(repliesPage)
      } catch {
        /* merge lokal tetap valid; pengguna dapat memuat ulang bila perlu */
      }
    } catch (err) {
      notify?.(err?.message || 'Gagal memperbarui label Hidden Gem.', 'error')
    } finally {
      gemGuardRef.current = false
      setGemBusy(false)
    }
  }

  // --- Aksi Moderasi / Pembersihan (Khusus Admin) ---
  function bukaKonfirmasiHapusReview() {
    setConfirmError('')
    setConfirm({ tipe: 'review' })
  }

  function bukaKonfirmasiHapusReply(reply) {
    setConfirmError('')
    setConfirm({ tipe: 'reply', reply })
  }

  async function eksekusiHapus() {
    if (!confirm || confirmBusy || deleteGuardRef.current) return
    deleteGuardRef.current = true
    setConfirmBusy(true)
    setConfirmError('')
    try {
      if (confirm.tipe === 'review') {
        await deleteReview(reviewId, activeUser?.id)
        setConfirm(null)
        notify?.(`Review "${detail?.title || ''}" dihapus beserta seluruh balasannya.`, 'sukses')
        onReviewDeleted?.(reviewId)
      } else {
        const punyaAnak = (detail?.replies || []).some((item) => item.parent_id === confirm.reply.id)
        await deleteReply(confirm.reply.id, activeUser?.id)
        setConfirm(null)
        try {
          await refreshDetail()
        } catch {
          setReloadKey((k) => k + 1)
        }
        onReviewsChanged?.()
        notify?.(punyaAnak ? 'Balasan beserta seluruh balasan turunannya dihapus.' : 'Balasan dihapus.', 'sukses')
      }
    } catch (err) {
      setConfirmError(err?.message || 'Penghapusan gagal. Coba lagi.')
    } finally {
      deleteGuardRef.current = false
      setConfirmBusy(false)
    }
  }

  if (loading) {
    return (
      <section className="detail-panel" aria-label="Detail review">
        <div className="detail-topbar">
          <button type="button" className="btn btn-outline btn-sm drawer-trigger-btn" onClick={onOpenCategoryDrawer}>
            <IconMenu size={16} /> Kategori
          </button>
          <button type="button" className="btn btn-ghost btn-sm back-btn" onClick={onBack}>
            <IconBack size={16} /> Kembali ke daftar
          </button>
        </div>
        <DetailSkeleton />
      </section>
    )
  }

  if (error || !detail) {
    return (
      <section className="detail-panel" aria-label="Detail review">
        <div className="detail-topbar">
          <button type="button" className="btn btn-outline btn-sm drawer-trigger-btn" onClick={onOpenCategoryDrawer}>
            <IconMenu size={16} /> Kategori
          </button>
          <button type="button" className="btn btn-ghost btn-sm back-btn" onClick={onBack}>
            <IconBack size={16} /> Kembali ke daftar
          </button>
        </div>
        <ErrorState
          title="Detail review gagal dimuat"
          message={error || 'Review tidak ditemukan atau sudah dihapus.'}
          onRetry={() => setReloadKey((k) => k + 1)}
          retryLabel="Muat ulang"
        />
      </section>
    )
  }

  const kind = KIND_META[detail.kind] || KIND_META.info
  const jumlahBalasan = Number(detail.total_replies) || 0
  const bolehModerasi = isAdmin(activeUser)
  const punyaBalasan =
    confirm?.tipe === 'reply' && (detail.replies || []).some((item) => item.parent_id === confirm.reply.id)

  return (
    <section className="detail-panel" aria-label="Detail review">
      <div className="detail-topbar">
        <button type="button" className="btn btn-outline btn-sm drawer-trigger-btn" onClick={onOpenCategoryDrawer}>
          <IconMenu size={16} /> Kategori
        </button>
        <button type="button" className="btn btn-ghost btn-sm back-btn" onClick={onBack}>
          <IconBack size={16} /> Kembali ke daftar
        </button>
      </div>

      <article className="thread-article">
        {/* --- Kepala Review: Kategori, Jenis, Sticker Hidden Gem & Aksi Admin --- */}
        <header className="article-head">
          <div className="article-head-top">
            <div className="article-badges">
              <span className={`badge ${kind.className}`}>{kind.label}</span>
              {detail.is_hidden_gem ? (
                <span className="gem-sticker" title="Direkomendasikan Admin sebagai Hidden Gem">
                  <IconGem size={14} /> Hidden Gem
                </span>
              ) : null}
              <span className="article-cat">{detail.category_name}</span>
            </div>
            {bolehModerasi ? (
              <div className="article-admin-actions">
                <button
                  type="button"
                  className={`btn btn-sm ${detail.is_hidden_gem ? 'btn-gem-active' : 'btn-outline'}`}
                  onClick={handleToggleHiddenGem}
                  disabled={gemBusy}
                >
                  {gemBusy ? <Spinner size={14} /> : <IconGem size={14} />}
                  {detail.is_hidden_gem ? 'Lepas Hidden Gem' : 'Tandai Hidden Gem'}
                </button>
                <button type="button" className="btn btn-ghost-danger btn-sm" onClick={bukaKonfirmasiHapusReview}>
                  <IconTrash size={14} /> Hapus Review
                </button>
              </div>
            ) : null}
          </div>
          <h1 className="article-title">{detail.title}</h1>
          <div className="article-meta">
            <PixelAvatar name={detail.author_name} avatarKey={detail.author_name} size={30} />
            <span>
              Dibuat oleh <strong>{detail.author_name}</strong>
            </span>
            <span className="dot-sep" aria-hidden="true">
              ·
            </span>
            <span>{formatTanggalWaktu(detail.created_at)}</span>
          </div>
        </header>

        {/* --- Kriteria Produk (Selalu di Atas Sebelum Ulasan & Gambar) --- */}
        <PanelKriteria detail={detail} />

        {/* --- Ringkasan, Tautan Toko & Foto Produk --- */}
        <div className="article-grid">
          <div className="article-main">
            <section className="article-summary" aria-labelledby="ringkasan-title">
              <h2 id="ringkasan-title">Ringkasan</h2>
              <p>{detail.summary}</p>
              {detail.store_url ? (
                <a className="store-link" href={detail.store_url} target="_blank" rel="noopener noreferrer nofollow">
                  <IconExternal size={14} /> Lihat referensi produk di toko
                </a>
              ) : null}
            </section>
            <HeroGambar detail={detail} />
          </div>
        </div>

        {/* --- Ringkasan Statistik Server --- */}
        <BarStatistik detail={detail} />

        {/* --- Composer Kontribusi atau Pemberitahuan Tamu --- */}
        {activeUser ? (
          <Composer key={detail.id} activeUser={activeUser} onSubmit={handleKirimUtama} />
        ) : (
          <div className="composer-guest" role="status">
            <span className="composer-guest-icon" aria-hidden="true">
              <IconUser size={20} />
            </span>
            <div>
              <strong>Anda membaca sebagai Tamu</strong>
              <p>Pilih profil pengguna di kanan atas untuk menulis ulasan, bertanya, atau membalas di review ini.</p>
            </div>
          </div>
        )}

        {/* --- Daftar Balasan & Nested Reply (Dipaginasi per Balasan Akar) --- */}
        <section className="discussion" aria-labelledby="diskusi-title" aria-busy={repliesLoading || undefined}>
          <div className="discussion-head">
            <div>
              <span className="eyebrow">Ulasan, Tanya &amp; Balasan</span>
              <h2 id="diskusi-title">Diskusi Komunitas</h2>
            </div>
            <span
              className="discussion-count"
              aria-label={`Jumlah ${formatBubbleCount(jumlahBalasan)}`}
              title="Bubbles: seluruh komentar & balasan bercabang (termasuk balasan turunan)"
            >
              <IconBubble size={14} /> {formatBubbleCount(jumlahBalasan)}
            </span>
          </div>

          {repliesError ? (
            <ErrorState
              title="Halaman diskusi gagal dimuat"
              message={repliesError}
              onRetry={() => setReloadKey((k) => k + 1)}
            />
          ) : (
            <>
              {repliesLoading ? (
                <div className="list-loading" role="status" aria-live="polite">
                  <Spinner size={14} /> Memuat halaman diskusi…
                </div>
              ) : null}
              <div className={`discussion-page ${repliesLoading ? 'is-loading' : ''}`}>
                <ReplyTree
                  replies={detail.replies}
                  activeUser={activeUser}
                  onReply={handleReply}
                  onDeleteReply={bukaKonfirmasiHapusReply}
                />
              </div>
              <Pagination
                page={repliesPage}
                totalPages={Math.max(1, Number(detail.replies_total_pages) || 1)}
                onPageChange={setRepliesPage}
                loading={repliesLoading}
                label="Paginasi diskusi"
                className="pagination-discussion"
              />
            </>
          )}
        </section>

        {bolehModerasi ? (
          <footer className="article-footer">
            <IconShield size={14} /> Mode admin: menghapus review atau balasan akan menghapus seluruh balasan di bawahnya.
          </footer>
        ) : null}
      </article>

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.tipe === 'review' ? 'Hapus review ini?' : 'Hapus balasan ini?'}
        message={
          confirm?.tipe === 'review'
            ? `Review "${detail.title}" beserta seluruh ${formatBubbleCount(jumlahBalasan)} di dalamnya akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.`
            : punyaBalasan
              ? 'Balasan ini memiliki balasan lanjutan. Seluruh balasan di bawahnya juga akan dihapus permanen.'
              : 'Balasan ini akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.'
        }
        confirmLabel={confirm?.tipe === 'review' ? 'Ya, Hapus Review' : 'Ya, Hapus Balasan'}
        busy={confirmBusy}
        error={confirmError}
        onConfirm={eksekusiHapus}
        onCancel={() => {
          if (!confirmBusy) {
            setConfirm(null)
            setConfirmError('')
          }
        }}
      />
    </section>
  )
}

export default ReviewDetail
