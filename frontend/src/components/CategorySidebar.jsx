import { useEffect, useState } from 'react'
import {
  IconAlert,
  IconChevronDown,
  IconClose,
  IconEdit,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconTrash,
} from './Icons.jsx'
import { isAdmin } from '../utils.js'

const MAKS_KATEGORI_AWAL = 5

/** Kerangka sementara saat daftar kategori masih dimuat dari server. */
function CategorySkeleton() {
  return (
    <div className="cat-skeleton" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="skeleton skeleton-cat" />
      ))}
    </div>
  )
}

/**
 * ===========================================================================
 * Sidebar Kategori (Panel Kiri / Drawer saat Membaca Detail Review)
 * Alur data: `categories` dari server -> disaring real-time oleh input search
 *            -> dibatasi `MAKS_KATEGORI_AWAL` item awal saat tanpa pencarian (bisa diperluas)
 *            -> klik item mengirim `onSelectCategory(id)` ke App.
 * Hak akses:
 * - Tamu & anggota: hanya mencari dan memilih kategori.
 * - Admin         : ditambah tombol Tambah Kategori, Edit, dan Hapus per baris.
 * ===========================================================================
 */
export function CategorySidebar({
  categories,
  loading,
  error,
  onRetry,
  selectedCategoryId,
  onSelectCategory,
  activeUser,
  onAddCategory,
  onEditCategory,
  onDeleteCategory,
  isDrawer = false,
  onCloseDrawer,
}) {
  // --- State Pencarian Real-Time & Toggle Tampilkan Semua (> 4 Kategori) ---
  const [query, setQuery] = useState('')
  const [showAll, setShowAll] = useState(false)
  const kataKunci = query.trim().toLowerCase()
  const bolehKelola = isAdmin(activeUser)
  const indeksAktif = categories.findIndex((item) => item.id === selectedCategoryId)
  const aktifDiLainnya = indeksAktif >= MAKS_KATEGORI_AWAL

  // Buka grup Lainnya agar kategori aktif tidak tersembunyi saat pengguna menavigasi.
  useEffect(() => {
    if (aktifDiLainnya) {
      setShowAll(true)
    }
  }, [aktifDiLainnya])

  const hasilPencarian = kataKunci
    ? categories.filter((cat) => `${cat.name} ${cat.slug || ''}`.toLowerCase().includes(kataKunci))
    : categories

  const bisaPerluas = !kataKunci && categories.length > MAKS_KATEGORI_AWAL
  const kategoriRingkas = aktifDiLainnya
    ? [...categories.slice(0, MAKS_KATEGORI_AWAL - 1), categories[indeksAktif]]
    : hasilPencarian.slice(0, MAKS_KATEGORI_AWAL)
  const kategoriTampil = kataKunci
    ? hasilPencarian
    : bisaPerluas && showAll
      ? hasilPencarian
      : kategoriRingkas

  function pilihKategori(categoryId) {
    onSelectCategory(categoryId)
    if (isDrawer) onCloseDrawer?.()
  }

  return (
    <aside
      className={`sidebar ${isDrawer ? 'sidebar-in-drawer' : ''}`}
      aria-label="Navigasi kategori"
    >
      {/* --- Search Bar, Daftar Kategori Dinamis (Maks 4 Awal) & Aksi Admin --- */}
      <div className="sidebar-card">
        <div className="sidebar-heading">
          <div className="sidebar-heading-row">
            <div>
              <span className="eyebrow">Kategori</span>
              <span className="sidebar-heading-sub">Telusuri ruang ulasan</span>
            </div>
            {isDrawer ? (
              <button
                type="button"
                className="icon-btn"
                onClick={onCloseDrawer}
                aria-label="Tutup menu kategori"
              >
                <IconClose size={18} />
              </button>
            ) : null}
          </div>
        </div>

        {loading ? (
          <CategorySkeleton />
        ) : error ? (
          <div className="sidebar-error" role="alert">
            <p>
              <IconAlert size={15} /> {error}
            </p>
            <button type="button" className="btn btn-outline btn-sm" onClick={onRetry}>
              <IconRefresh size={14} /> Coba lagi
            </button>
          </div>
        ) : (
          <>
            <div className="cat-search" role="search">
              <IconSearch size={15} />
              <input
                id={isDrawer ? 'category-search-drawer' : 'category-search'}
                type="text"
                className="cat-search-input"
                placeholder="Cari kategori…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Cari kategori"
                autoComplete="off"
              />
              {query ? (
                <button
                  type="button"
                  className="cat-search-clear"
                  onClick={() => setQuery('')}
                  aria-label="Hapus pencarian kategori"
                >
                  <IconClose size={13} />
                </button>
              ) : null}
            </div>

            <nav className="cat-nav" aria-label="Pilih kategori review">
              {kategoriTampil.length ? (
                kategoriTampil.flatMap((cat, visibleIndex) => {
                  const index = categories.findIndex((item) => item.id === cat.id)
                  const aktif = selectedCategoryId === cat.id
                  const row = (
                    <div key={cat.id} className={`cat-row ${bolehKelola ? 'has-actions' : ''}`}>
                      <button
                        type="button"
                        className={`cat-item ${aktif ? 'is-active' : ''}`}
                        onClick={() => pilihKategori(cat.id)}
                        aria-current={aktif ? 'page' : undefined}
                      >
                        <span className="cat-item-label">
                          <span className={`cat-dot cat-dot-${(index % 3) + 1}`} aria-hidden="true" />
                          {cat.name}
                        </span>
                        <span className="cat-count">{cat.thread_count}</span>
                      </button>

                      {/* Aksi kelola kategori hanya muncul untuk peran admin. */}
                      {bolehKelola ? (
                        <div className="cat-row-actions">
                          <button
                            type="button"
                            className="cat-action-btn"
                            onClick={() => onEditCategory?.(cat)}
                            aria-label={`Edit kategori ${cat.name}`}
                            title={`Edit ${cat.name}`}
                          >
                            <IconEdit size={14} />
                          </button>
                          <button
                            type="button"
                            className="cat-action-btn is-danger"
                            onClick={() => onDeleteCategory?.(cat)}
                            aria-label={`Hapus kategori ${cat.name}`}
                            title={`Hapus ${cat.name}`}
                          >
                            <IconTrash size={14} />
                          </button>
                        </div>
                      ) : null}
                    </div>
                  )
                  if (!kataKunci && showAll && visibleIndex === MAKS_KATEGORI_AWAL) {
                    return [
                      row,
                    ]
                  }
                  return [row]
                })
              ) : (
                <p className="cat-empty" role="status">
                  {kataKunci ? `Kategori “${query.trim()}” tidak ditemukan.` : 'Belum ada kategori tersedia.'}
                </p>
              )}
            </nav>

            {bisaPerluas ? (
              <button
                type="button"
                className="cat-toggle-btn"
                onClick={() => setShowAll((prev) => !prev)}
                aria-expanded={showAll}
              >
                <span>
                  {showAll ? 'Tampilkan lebih sedikit' : 'Lainnya'}
                </span>
                <IconChevronDown
                  size={15}
                  className={showAll ? 'cat-toggle-icon is-open' : 'cat-toggle-icon'}
                />
              </button>
            ) : null}

            {bolehKelola ? (
              <button
                type="button"
                className="cat-add-btn"
                onClick={() => onAddCategory?.()}
              >
                <IconPlus size={15} />
                <span>Tambah Kategori</span>
              </button>
            ) : null}
          </>
        )}
      </div>
    </aside>
  )
}

export default CategorySidebar
