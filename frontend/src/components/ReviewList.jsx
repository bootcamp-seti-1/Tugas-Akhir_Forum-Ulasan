import { useEffect, useRef, useState } from 'react'
import { resolveAssetUrl } from '../api.js'
import {
  IconCheck,
  IconClose,
  IconComment,
  IconEdit,
  IconFilter,
  IconGem,
  IconImage,
  IconSearch,
} from './Icons.jsx'
import Pagination from './Pagination.jsx'
import PixelAvatar from './PixelAvatar.jsx'
import RatingStars from './RatingStars.jsx'
import { EmptyState, ErrorState, ReviewListSkeleton, Spinner } from './States.jsx'
import {
  adaFilterTopik,
  DEFAULT_THREAD_FILTERS,
  formatJudgeCount,
  formatThreadCount,
  formatWaktuRelatif,
  jumlahFilterAktif,
  KIND_META,
  normalisasiFilterThread,
  parseSpecs,
  REPLY_TYPES,
  SORT_OPTIONS,
} from '../utils.js'

/**
 * ===========================================================================
 * Daftar Topik, Filter Popover, & Paginasi
 * Alur data:
 *   `reviews` + metadata server (`totalThreads`, `page`, `totalPages`)
 *   -> counter `N Threads` dari `total` server (bukan hitung ulang di frontend)
 *   -> tombol Filter membuka popover: cari topik, jenis, urutan waktu, Hidden Gem
 *   -> Apply/Bersihkan hanya mengirim parameter aktif; paginasi memuat offset baru.
 * ===========================================================================
 */
const FILTER_OPTIONS = [
  { id: '', label: 'Semua Jenis', hint: 'Tampilkan ulasan, tanya, dan info' },
  ...REPLY_TYPES.map((id) => ({ id, ...KIND_META[id] })),
]

// ===========================================================================
// BAGIAN 1: Kartu Ringkasan Satu Topik
// Metrik: rating | 💬 <review_count> Judges — hanya balasan ber-rating (SQL).
// ===========================================================================
function KartuReview({ review, onOpen }) {
  const kind = KIND_META[review.kind] || KIND_META.info
  const specs = parseSpecs(review.specs)
  const rating = Number(review.avg_rating) || 0
  const reviewCount = Number(review.review_count) || 0
  const gambar = resolveAssetUrl(review.image_path)

  return (
    <article className={`thread-card kind-${review.kind}`}>
      <div className="thread-card-top">
        <span className={`badge ${kind.className}`}>{kind.label}</span>
        {review.is_hidden_gem ? (
          <span className="gem-sticker gem-sticker-sm" title="Direkomendasikan Admin sebagai Hidden Gem">
            <IconGem size={12} /> Hidden Gem
          </span>
        ) : null}
        <span className="thread-cat">{review.category_name}</span>
        <span className="thread-time">{formatWaktuRelatif(review.created_at)}</span>
      </div>

      <div className="thread-card-body">
        <div className="thread-card-main">
          <h3 className="thread-card-title">
            <button type="button" className="thread-open-btn" onClick={() => onOpen(review.id)}>
              {review.title}
            </button>
          </h3>
          <p className="thread-summary">{review.summary}</p>

          {specs.length ? (
            <div className="spec-chips" aria-label="Kriteria produk">
              {specs.slice(0, 3).map((item, idx) => (
                <span className="spec-chip" key={`${item.label}-${idx}`}>
                  <span className="spec-chip-label">{item.label}</span>
                  {item.value.length > 28 ? `${item.value.slice(0, 28)}…` : item.value}
                </span>
              ))}
              {specs.length > 3 ? <span className="spec-more">+{specs.length - 3} kriteria</span> : null}
            </div>
          ) : null}
        </div>

        {gambar ? (
          <div className="thread-thumb" aria-hidden="true">
            <img src={gambar} alt="" loading="lazy" />
            <span className="thread-thumb-tag">
              <IconImage size={12} /> Foto
            </span>
          </div>
        ) : null}
      </div>

      <div className="thread-card-foot">
        <div className="thread-metrics">
          <span className="metric-rating">
            <RatingStars value={rating} size={14} />
            <strong>{rating.toFixed(1)}</strong>
          </span>
          <span className="metric-sep" aria-hidden="true" />
          <span
            className="metric-judges"
            aria-label={formatJudgeCount(reviewCount)}
            title="Judges: jumlah ulasan berbintang (rating IS NOT NULL) pada topik ini"
          >
            <IconComment size={14} /> {formatJudgeCount(reviewCount)}
          </span>
        </div>
        <div className="thread-author">
          <PixelAvatar name={review.author_name} avatarKey={review.author_name} size={22} />
          <span>{review.author_name}</span>
        </div>
      </div>
    </article>
  )
}

// ===========================================================================
// BAGIAN 2: Tombol "Filter" & Popover Filter Topik (Apply / Bersihkan)
// Pilihan sementara di `draft`; pencarian di-`trim()` dan parameter kosong
// tidak pernah dikirim ke server.
// ===========================================================================
function draftDariFilter(filters) {
  const f = normalisasiFilterThread(filters)
  return { kind: f.kind || '', search: f.search, sort: f.sort, hiddenGem: f.hiddenGem }
}

function FilterPopover({ filters, onApply }) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(() => draftDariFilter(filters))
  const wrapRef = useRef(null)
  const btnRef = useRef(null)
  const activeCount = jumlahFilterAktif(filters)

  useEffect(() => {
    if (open) setDraft(draftDariFilter(filters))
  }, [open, filters])

  // Tutup popover saat klik di luar area atau menekan tombol Escape.
  useEffect(() => {
    if (!open) return undefined
    function onDocMouseDown(event) {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) setOpen(false)
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        setOpen(false)
        btnRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onDocMouseDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  function tutup() {
    setOpen(false)
    btnRef.current?.focus()
  }

  function terapkan(event) {
    event?.preventDefault?.()
    onApply?.(
      normalisasiFilterThread({
        kind: draft.kind || null,
        search: draft.search,
        sort: draft.sort,
        hiddenGem: draft.hiddenGem,
      }),
    )
    tutup()
  }

  function bersihkan() {
    const bersih = normalisasiFilterThread(DEFAULT_THREAD_FILTERS)
    setDraft(draftDariFilter(bersih))
    onApply?.(bersih)
    tutup()
  }

  const draftCount = jumlahFilterAktif(draft)

  return (
    <div className="filter-wrap" ref={wrapRef}>
      <button
        ref={btnRef}
        type="button"
        className={`btn btn-outline btn-sm filter-btn ${activeCount ? 'is-active' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={activeCount ? `Filter topik (${activeCount} filter aktif)` : 'Filter topik'}
        onClick={() => setOpen((prev) => !prev)}
      >
        <IconFilter size={15} />
        <span>Filter</span>
        {activeCount ? (
          <span className="filter-indicator" aria-hidden="true">
            {activeCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <form className="filter-popover" role="dialog" aria-label="Filter topik" onSubmit={terapkan}>
          <div className="filter-popover-head">
            <div>
              <span className="filter-popover-title">Filter Topik</span>
              <span className="filter-popover-sub">Cari, saring, lalu terapkan</span>
            </div>
            <button type="button" className="icon-btn filter-close" onClick={tutup} aria-label="Tutup filter">
              <IconClose size={15} />
            </button>
          </div>

          {/* --- Pencarian Topik (judul/ringkasan; spasi tepi di-trim sebelum dikirim) --- */}
          <div className="filter-field">
            <label className="filter-section-label" htmlFor="filter-search">
              Cari Topik
            </label>
            <div className="filter-search">
              <IconSearch size={15} />
              <input
                id="filter-search"
                type="search"
                className="filter-search-input"
                placeholder="Cari judul atau ringkasan…"
                value={draft.search}
                maxLength={100}
                autoComplete="off"
                onChange={(event) => setDraft((prev) => ({ ...prev, search: event.target.value }))}
              />
              {draft.search ? (
                <button
                  type="button"
                  className="filter-search-clear"
                  onClick={() => setDraft((prev) => ({ ...prev, search: '' }))}
                  aria-label="Hapus kata kunci"
                >
                  <IconClose size={13} />
                </button>
              ) : null}
            </div>
          </div>

          {/* --- Jenis Review: Semua Jenis / Ulasan / Tanya / Info --- */}
          <div className="filter-field">
            <span className="filter-section-label">Jenis Review</span>
            <div className="filter-options" role="radiogroup" aria-label="Pilih jenis review">
              {FILTER_OPTIONS.map((option) => {
                const selected = draft.kind === option.id
                return (
                  <button
                    key={option.id || 'semua'}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`filter-option filter-option-sm ${selected ? 'is-selected' : ''}`}
                    onClick={() => setDraft((prev) => ({ ...prev, kind: option.id }))}
                  >
                    <span className={`filter-radio ${selected ? 'is-on' : ''}`} aria-hidden="true">
                      {selected ? <IconCheck size={12} /> : null}
                    </span>
                    <span className="filter-option-text">
                      <strong>{option.label}</strong>
                      <small>{option.hint}</small>
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* --- Urutan Waktu: label & arah selaras ORDER BY SQL --- */}
          <div className="filter-field">
            <span className="filter-section-label" id="filter-sort-label">
              Urutan Waktu
            </span>
            <div className="filter-segment" role="radiogroup" aria-labelledby="filter-sort-label">
              {SORT_OPTIONS.map((option) => {
                const selected = draft.sort === option.id
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`filter-seg-btn ${selected ? 'is-selected' : ''}`}
                    onClick={() => setDraft((prev) => ({ ...prev, sort: option.id }))}
                  >
                    <strong>{option.label}</strong>
                    <small>{option.hint}</small>
                  </button>
                )
              })}
            </div>
          </div>

          {/* --- Filter Hidden Gem --- */}
          <button
            type="button"
            role="switch"
            aria-checked={draft.hiddenGem}
            className={`filter-switch-row ${draft.hiddenGem ? 'is-on' : ''}`}
            onClick={() => setDraft((prev) => ({ ...prev, hiddenGem: !prev.hiddenGem }))}
          >
            <span className="filter-switch-icon" aria-hidden="true">
              <IconGem size={15} />
            </span>
            <span className="filter-option-text">
              <strong>Hidden Gem</strong>
              <small>Hanya topik rekomendasi admin</small>
            </span>
            <span className={`filter-switch ${draft.hiddenGem ? 'is-on' : ''}`} aria-hidden="true">
              <span className="filter-switch-knob" />
            </span>
          </button>

          <div className="filter-actions">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={bersihkan}
              disabled={activeCount === 0 && draftCount === 0}
            >
              Bersihkan
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Apply
            </button>
          </div>
        </form>
      ) : null}
    </div>
  )
}

// ===========================================================================
// BAGIAN 3: Komponen Utama ReviewList
// Menangani state loading (awal & pindah halaman), error, kosong (umum /
// filter aktif), daftar kartu, dan kontrol paginasi.
// ===========================================================================
export function ReviewList({
  reviews,
  loading,
  error,
  onRetry,
  selectedCategory,
  activeUser,
  filters = DEFAULT_THREAD_FILTERS,
  onApplyFilter,
  page = 1,
  totalPages = 1,
  totalThreads = 0,
  onPageChange,
  onOpenReview,
  onCreateReview,
}) {
  const judul = selectedCategory ? selectedCategory.name : 'Topik Terbaru'
  const deskripsi = selectedCategory
    ? selectedCategory.description
    : 'Ulasan produk lintas kategori — baca kriteria di atas, lalu bandingkan pengalaman komunitas.'

  const filter = normalisasiFilterThread(filters)
  const filterPenyaring = adaFilterTopik(filter)
  const kindInfo = filter.kind ? KIND_META[filter.kind] : null
  const namaKategori = selectedCategory?.name || 'kategori ini'

  let emptyTitle = selectedCategory ? `Belum ada topik di ${selectedCategory.name}` : 'Belum ada topik di forum ini'
  let emptyDescription = selectedCategory
    ? 'Jadilah yang pertama membuka review di kategori ini. Sertakan kriteria produk agar ulasan mudah dibandingkan.'
    : 'Mulai review pertama: tulis kriteria produk, lalu ajak komunitas memberi ulasan PROS & CONS.'

  if (filterPenyaring) {
    if (filter.search) {
      emptyTitle = `Tidak ada topik untuk "${filter.search}"`
    } else if (kindInfo && filter.hiddenGem) {
      emptyTitle = `Belum ada ${kindInfo.label.toLowerCase()} Hidden Gem di ${namaKategori}`
    } else if (kindInfo) {
      emptyTitle = `Belum ada ${kindInfo.label.toLowerCase()} di ${namaKategori}`
    } else {
      emptyTitle = `Belum ada Hidden Gem di ${namaKategori}`
    }
    emptyDescription =
      'Tidak ada topik yang cocok dengan filter aktif. Ubah kata kunci atau bersihkan filter untuk melihat seluruh topik.'
  }

  const emptyAction = filterPenyaring ? (
    <button
      type="button"
      className="btn btn-outline"
      onClick={() => onApplyFilter?.(normalisasiFilterThread(DEFAULT_THREAD_FILTERS))}
    >
      <IconClose size={15} /> Bersihkan Filter
    </button>
  ) : activeUser ? (
    <button type="button" className="btn btn-primary" onClick={onCreateReview} disabled={!selectedCategory}>
      <IconEdit size={16} /> Tulis Review Pertama
    </button>
  ) : null

  return (
    <section className="thread-list-panel" aria-label="Daftar review" aria-busy={loading || undefined}>
      {/* --- Header Ruang Ulasan: Judul, Counter Threads, dan Tombol Filter --- */}
      <div className="list-header">
        <div>
          <span className="eyebrow">Ruang Ulasan</span>
          <h2 className="list-title">{judul}</h2>
          <p className="list-sub">{deskripsi}</p>
        </div>
        <div className="list-header-side">
          {!loading && !error ? (
            <span
              className="list-count"
              aria-live="polite"
              aria-label={`${formatThreadCount(totalThreads)} pada kategori dan filter aktif`}
            >
              {formatThreadCount(totalThreads)}
            </span>
          ) : null}
          <FilterPopover filters={filter} onApply={onApplyFilter} />
        </div>
      </div>

      {/* --- Isi Daftar: Skeleton / Error / Kosong / Kartu + Paginasi --- */}
      {loading && reviews.length === 0 ? (
        <ReviewListSkeleton />
      ) : error ? (
        <ErrorState title="Daftar review gagal dimuat" message={error} onRetry={onRetry} />
      ) : reviews.length === 0 ? (
        <EmptyState
          title={emptyTitle}
          description={emptyDescription}
          icon={filterPenyaring ? <IconFilter size={22} /> : null}
          action={emptyAction}
        />
      ) : (
        <>
          {loading ? (
            <div className="list-loading" role="status" aria-live="polite">
              <Spinner size={14} /> Memuat halaman…
            </div>
          ) : null}
          <div className={`thread-cards ${loading ? 'is-loading' : ''}`}>
            {reviews.map((review) => (
              <KartuReview key={review.id} review={review} onOpen={onOpenReview} />
            ))}
          </div>
          <Pagination
            page={page}
            totalPages={totalPages}
            onPageChange={onPageChange}
            loading={loading}
            label="Paginasi daftar topik"
          />
        </>
      )}
    </section>
  )
}

export default ReviewList
