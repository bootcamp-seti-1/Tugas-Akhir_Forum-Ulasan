import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { deleteCategory, getCategories, getReviews, getUsers } from './api.js'
import CategoryModal from './components/CategoryModal.jsx'
import CategorySidebar from './components/CategorySidebar.jsx'
import ConfirmDialog from './components/ConfirmDialog.jsx'
import HeaderBar from './components/HeaderBar.jsx'
import { IconAlert, IconCheck, IconClose, IconRefresh } from './components/Icons.jsx'
import ReviewDetail from './components/ReviewDetail.jsx'
import ReviewForm from './components/ReviewForm.jsx'
import ReviewList from './components/ReviewList.jsx'
import { ErrorState } from './components/States.jsx'
import { DEFAULT_THREAD_FILTERS, normalisasiFilterThread, roleLabel } from './utils.js'

/**
 * ===========================================================================
 * Akar Aplikasi Fulas – Forum Ulasan
 * Alur state utama:
 *   1. Muat daftar profil pengguna (`anggota`/`admin`) & kategori awal.
 *   2. Otomatis pilih kategori pertama sebagai ruang ulasan default.
 *   3. Muat halaman daftar topik sesuai kategori + filter aktif + `page`
 *      (`getReviews` mengembalikan `items`, `total`, `total_pages`).
 *   4. Perpindahan ke `ReviewDetail`, pembuatan lewat `ReviewForm`, & toast.
 * ===========================================================================
 */
const STORAGE_KEY = 'forum_review_topik_active_user'
const GUEST_VALUE = 'tamu'
const PAGE_SIZE = 10

/** undefined = belum ada preferensi (pakai profil pertama), null = tamu, angka = id pengguna. */
function bacaPreferensiPengguna() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw === null) return undefined
    if (raw === GUEST_VALUE) return null
    const angka = Number(raw)
    return Number.isFinite(angka) && angka > 0 ? angka : undefined
  } catch {
    return undefined
  }
}

// ===========================================================================
// BAGIAN 1: Komponen Notifikasi Toast
// ===========================================================================
function ToastStack({ toasts, onDismiss }) {
  if (!toasts.length) return null
  return (
    <div className="toast-stack" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast-${toast.tone}`} role={toast.tone === 'error' ? 'alert' : 'status'}>
          <span className="toast-icon">
            {toast.tone === 'error' ? <IconAlert size={16} /> : <IconCheck size={16} />}
          </span>
          <span className="toast-msg">{toast.message}</span>
          <button type="button" className="toast-close" onClick={() => onDismiss(toast.id)} aria-label="Tutup notifikasi">
            <IconClose size={14} />
          </button>
        </div>
      ))}
    </div>
  )
}

// ===========================================================================
// BAGIAN 2: Komponen Utama App
// ===========================================================================
export default function App() {
  // --- State Profil Pengguna Aktif (Tamu / anggota / admin) ---
  const [users, setUsers] = useState([])
  const [usersLoading, setUsersLoading] = useState(true)
  const [usersError, setUsersError] = useState('')
  const [usersReloadKey, setUsersReloadKey] = useState(0)
  const [activeUserId, setActiveUserId] = useState(() => bacaPreferensiPengguna())

  // --- State Daftar Kategori ---
  const [categories, setCategories] = useState([])
  const [categoriesLoading, setCategoriesLoading] = useState(true)
  const [categoriesError, setCategoriesError] = useState('')
  const [categoriesReloadKey, setCategoriesReloadKey] = useState(0)

  // --- State Navigasi, Filter Topik, Paginasi, & Daftar Review ---
  const [selectedCategoryId, setSelectedCategoryId] = useState(null)
  const [filters, setFilters] = useState(() => normalisasiFilterThread(DEFAULT_THREAD_FILTERS))
  const [page, setPage] = useState(1)
  const [listMeta, setListMeta] = useState({ total: 0, totalPages: 1 })
  const [selectedReviewId, setSelectedReviewId] = useState(null)
  const [reviews, setReviews] = useState([])
  const [reviewsLoading, setReviewsLoading] = useState(true)
  const [reviewsError, setReviewsError] = useState('')
  const [reviewsReloadKey, setReviewsReloadKey] = useState(0)

  // --- State Modal Buat Review, Drawer Kategori, Kelola Kategori (Admin) & Toast ---
  const [formOpen, setFormOpen] = useState(false)
  const [categoryDrawerOpen, setCategoryDrawerOpen] = useState(false)
  const [categoryModal, setCategoryModal] = useState({ open: false, mode: 'create', category: null })
  const [deletingCategory, setDeletingCategory] = useState(null)
  const [catDeleteBusy, setCatDeleteBusy] = useState(false)
  const [catDeleteError, setCatDeleteError] = useState('')
  const catDeleteGuardRef = useRef(false)
  const [toasts, setToasts] = useState([])
  const toastSeq = useRef(0)
  const toastTimers = useRef(new Map())

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
    const timer = toastTimers.current.get(id)
    if (timer) {
      window.clearTimeout(timer)
      toastTimers.current.delete(id)
    }
  }, [])

  const notify = useCallback(
    (message, tone = 'sukses') => {
      toastSeq.current += 1
      const id = toastSeq.current
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }])
      const timer = window.setTimeout(() => dismissToast(id), 4500)
      toastTimers.current.set(id, timer)
    },
    [dismissToast],
  )

  useEffect(() => {
    const timers = toastTimers.current
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer))
      timers.clear()
    }
  }, [])

  // --- Efek 1: Muat Profil Pengguna dari Backend ---
  useEffect(() => {
    let aktif = true
    setUsersLoading(true)
    setUsersError('')
    getUsers()
      .then((data) => {
        if (!aktif) return
        const daftar = Array.isArray(data) ? data : []
        setUsers(daftar)
        setActiveUserId((prev) => {
          if (prev === null) return null // tamu dipilih eksplisit dan dipertahankan
          if (typeof prev === 'number' && daftar.some((u) => u.id === prev)) return prev
          return daftar[0]?.id ?? null
        })
        setUsersLoading(false)
      })
      .catch((err) => {
        if (!aktif) return
        setUsers([])
        setUsersError(err?.message || 'Profil pengguna gagal dimuat.')
        setUsersLoading(false)
      })
    return () => {
      aktif = false
    }
  }, [usersReloadKey])

  // --- Efek 2: Muat Kategori; Pilih Kategori Pertama Sebagai Default ---
  useEffect(() => {
    let aktif = true
    setCategoriesLoading(true)
    setCategoriesError('')
    getCategories()
      .then((data) => {
        if (!aktif) return
        const daftar = Array.isArray(data) ? data : []
        setCategories(daftar)
        setSelectedCategoryId((prev) => {
          if (prev !== null && daftar.some((c) => c.id === prev)) return prev
          return daftar[0]?.id ?? null
        })
        if (!daftar.length) {
          setReviews([])
          setListMeta({ total: 0, totalPages: 1 })
          setReviewsLoading(false)
        }
        setCategoriesLoading(false)
      })
      .catch((err) => {
        if (!aktif) return
        setCategories([])
        setCategoriesError(err?.message || 'Kategori gagal dimuat.')
        setCategoriesLoading(false)
      })
    return () => {
      aktif = false
    }
  }, [categoriesReloadKey])

  // --- Efek 3: Muat Halaman Daftar Topik Sesuai Kategori, Filter Aktif & Halaman ---
  useEffect(() => {
    if (selectedCategoryId === null) return undefined
    let aktif = true
    setReviewsLoading(true)
    setReviewsError('')
    getReviews({
      categoryId: selectedCategoryId,
      kind: filters.kind,
      search: filters.search,
      sort: filters.sort,
      hiddenGem: filters.hiddenGem,
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    })
      .then((data) => {
        if (!aktif) return
        const items = Array.isArray(data?.items) ? data.items : []
        const total = Math.max(0, Number(data?.total) || 0)
        const totalPages = Math.max(1, Number(data?.total_pages) || 1)
        // Halaman di luar jangkauan (mis. data berkurang) dikembalikan ke halaman terakhir.
        if (page > totalPages) {
          setPage(totalPages)
          return
        }
        setReviews(items)
        setListMeta({ total, totalPages })
        setReviewsLoading(false)
      })
      .catch((err) => {
        if (!aktif) return
        setReviews([])
        setListMeta({ total: 0, totalPages: 1 })
        setReviewsError(err?.message || 'Daftar review gagal dimuat.')
        setReviewsLoading(false)
      })
    return () => {
      aktif = false
    }
  }, [selectedCategoryId, filters, page, reviewsReloadKey])

  // Mulai dari bagian atas halaman setiap kali konteks navigasi/halaman berubah & tutup drawer kategori.
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
    setCategoryDrawerOpen(false)
  }, [selectedReviewId, selectedCategoryId, filters, page])

  // Tutup drawer kategori dengan tombol Escape saat sedang membaca detail review.
  useEffect(() => {
    if (!categoryDrawerOpen) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') setCategoryDrawerOpen(false)
    }
    window.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [categoryDrawerOpen])

  const activeUser = useMemo(
    () => users.find((u) => u.id === activeUserId) || null,
    [users, activeUserId],
  )

  // --- Handler Aksi Pengguna ---
  const handleChangeUser = useCallback(
    (id) => {
      const next = id ?? null
      setActiveUserId(next)
      try {
        window.localStorage.setItem(STORAGE_KEY, next === null ? GUEST_VALUE : String(next))
      } catch {
        /* penyimpanan lokal tidak tersedia — pilihan tetap berlaku di memori */
      }
      const user = users.find((u) => u.id === next)
      if (user) {
        notify(`Profil aktif: ${user.display_name} (${roleLabel(user.role_label)}).`, 'info')
      } else if (next === null) {
        notify('Anda beralih ke Tamu — hanya dapat melihat dan membaca.', 'info')
      }
    },
    [users, notify],
  )

  const muatUlangKategori = useCallback(() => {
    setCategoriesReloadKey((k) => k + 1)
  }, [])

  const segarkanKategori = useCallback(async () => {
    try {
      const data = await getCategories()
      setCategories(Array.isArray(data) ? data : [])
    } catch {
      /* biarkan data lama tetap tampil; error utama ditangani saat muat awal */
    }
  }, [])

  const segarkanReviews = useCallback(async () => {
    if (selectedCategoryId === null) return
    try {
      const data = await getReviews({
        categoryId: selectedCategoryId,
        kind: filters.kind,
        search: filters.search,
        sort: filters.sort,
        hiddenGem: filters.hiddenGem,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      })
      const items = Array.isArray(data?.items) ? data.items : []
      const total = Math.max(0, Number(data?.total) || 0)
      const totalPages = Math.max(1, Number(data?.total_pages) || 1)
      setListMeta({ total, totalPages })
      if (page > totalPages) {
        setPage(totalPages)
        return
      }
      setReviews(items)
      setReviewsError('')
    } catch {
      /* data lama dipertahankan; pengguna dapat menekan Coba lagi */
    }
  }, [selectedCategoryId, filters, page])

  const handleSelectCategory = useCallback((categoryId) => {
    setSelectedReviewId(null)
    setSelectedCategoryId(categoryId)
    setPage(1)
  }, [])

  const handleApplyFilter = useCallback((nextFilters) => {
    setFilters(normalisasiFilterThread(nextFilters))
    setPage(1)
  }, [])

  const handlePageChange = useCallback((nextPage) => {
    const halaman = Math.max(1, Math.trunc(Number(nextPage) || 1))
    setPage((prev) => (halaman === prev ? prev : halaman))
  }, [])

  const handleOpenReview = useCallback((reviewId) => {
    setSelectedReviewId(reviewId)
  }, [])

  const handleBack = useCallback(() => {
    setSelectedReviewId(null)
  }, [])

  const handleHome = useCallback(() => {
    setSelectedReviewId(null)
    setFilters(normalisasiFilterThread(DEFAULT_THREAD_FILTERS))
    setPage(1)
    if (categories.length) setSelectedCategoryId(categories[0].id)
  }, [categories])

  const handleOpenForm = useCallback(() => {
    if (!activeUser) {
      notify('Pilih profil pengguna terlebih dahulu untuk membuat review.', 'error')
      return
    }
    setFormOpen(true)
  }, [activeUser, notify])

  const handleCloseForm = useCallback(() => setFormOpen(false), [])

  const handleCreated = useCallback(
    (review) => {
      setFormOpen(false)
      notify(`Review "${review.title}" berhasil diterbitkan.`, 'sukses')
      // Reset filter & kembali ke halaman 1 agar topik baru selalu langsung terlihat.
      setFilters(normalisasiFilterThread(DEFAULT_THREAD_FILTERS))
      setPage(1)
      setSelectedCategoryId(review.category_id)
      setReviewsReloadKey((k) => k + 1)
      segarkanKategori()
      setSelectedReviewId(review.id)
    },
    [notify, segarkanKategori],
  )

  const handleReviewsChanged = useCallback(() => {
    segarkanReviews()
    segarkanKategori()
  }, [segarkanReviews, segarkanKategori])

  const handleReviewDeleted = useCallback(
    (reviewId) => {
      setSelectedReviewId(null)
      setReviews((prev) => prev.filter((item) => item.id !== reviewId))
      segarkanReviews()
      segarkanKategori()
    },
    [segarkanReviews, segarkanKategori],
  )

  // --- Handler Kelola Kategori (Khusus Admin) ---
  const handleAddCategory = useCallback(() => {
    setCategoryModal({ open: true, mode: 'create', category: null })
  }, [])

  const handleEditCategory = useCallback((category) => {
    setCategoryModal({ open: true, mode: 'edit', category })
  }, [])

  const handleCloseCategoryModal = useCallback(() => {
    setCategoryModal((prev) => ({ ...prev, open: false }))
  }, [])

  const handleCategorySaved = useCallback(
    (saved, mode) => {
      setCategoryModal({ open: false, mode: 'create', category: null })
      if (mode === 'edit') {
        setCategories((prev) => prev.map((cat) => (cat.id === saved.id ? saved : cat)))
        notify(`Kategori "${saved.name}" berhasil diperbarui.`, 'sukses')
        // Segarkan daftar review agar label kategori pada kartu ikut terbaru.
        setReviewsReloadKey((k) => k + 1)
      } else {
        setCategories((prev) => [...prev, saved])
        setSelectedReviewId(null)
        setSelectedCategoryId(saved.id)
        notify(`Kategori "${saved.name}" berhasil ditambahkan.`, 'sukses')
      }
      segarkanKategori()
    },
    [notify, segarkanKategori],
  )

  const handleRequestDeleteCategory = useCallback((category) => {
    setCatDeleteError('')
    setDeletingCategory(category)
  }, [])

  const handleConfirmDeleteCategory = useCallback(async () => {
    if (!deletingCategory || catDeleteGuardRef.current) return
    catDeleteGuardRef.current = true
    setCatDeleteBusy(true)
    setCatDeleteError('')
    try {
      await deleteCategory(deletingCategory.id, activeUser?.id)
      const dihapus = deletingCategory
      setDeletingCategory(null)
      notify(`Kategori "${dihapus.name}" berhasil dihapus.`, 'sukses')

      const sisa = categories.filter((c) => c.id !== dihapus.id)
      setCategories(sisa)
      if (selectedCategoryId === dihapus.id) {
        const berikutnya = sisa[0]?.id ?? null
        setSelectedReviewId(null)
        setSelectedCategoryId(berikutnya)
        setPage(1)
        if (berikutnya === null) {
          setReviews([])
          setListMeta({ total: 0, totalPages: 1 })
          setReviewsLoading(false)
        }
      }
      segarkanKategori()
    } catch (err) {
      setCatDeleteError(err?.message || 'Kategori gagal dihapus. Coba lagi.')
    } finally {
      catDeleteGuardRef.current = false
      setCatDeleteBusy(false)
    }
  }, [deletingCategory, activeUser, categories, selectedCategoryId, notify, segarkanKategori])

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === selectedCategoryId) || null,
    [categories, selectedCategoryId],
  )

  const isReadingDetail = Boolean(selectedReviewId)

  const sidebarElement = (isDrawer = false) => (
    <CategorySidebar
      categories={categories}
      loading={categoriesLoading}
      error={categoriesError}
      onRetry={muatUlangKategori}
      selectedCategoryId={selectedCategoryId}
      onSelectCategory={handleSelectCategory}
      activeUser={activeUser}
      onAddCategory={handleAddCategory}
      onEditCategory={handleEditCategory}
      onDeleteCategory={handleRequestDeleteCategory}
      isDrawer={isDrawer}
      onCloseDrawer={() => setCategoryDrawerOpen(false)}
    />
  )

  // --- Render Tata Letak: 2 Panel di Beranda, 1 Kolom Fokus + Drawer saat Detail ---
  return (
    <div className="app-shell">
      <a className="skip-link" href="#konten-utama">
        Lewati ke konten
      </a>

      <HeaderBar
        users={users}
        usersLoading={usersLoading}
        usersError={usersError}
        activeUser={activeUser}
        onChangeUser={handleChangeUser}
        onCreateReview={handleOpenForm}
        onHome={handleHome}
      />

      <div className={`app-body ${isReadingDetail ? 'is-reading' : ''}`}>
        {!isReadingDetail ? sidebarElement(false) : null}

        <main id="konten-utama" className="main-panel" tabIndex={-1}>
          {usersError && !usersLoading ? (
            <div className="inline-banner" role="alert">
              <span>
                <IconAlert size={16} /> {usersError} Tanpa profil pengguna, Anda belum bisa membuat review atau membalas.
              </span>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setUsersReloadKey((k) => k + 1)}>
                <IconRefresh size={14} /> Coba lagi
              </button>
            </div>
          ) : null}

          {selectedReviewId ? (
            <ReviewDetail
              key={selectedReviewId}
              reviewId={selectedReviewId}
              activeUser={activeUser}
              onBack={handleBack}
              onOpenCategoryDrawer={() => setCategoryDrawerOpen(true)}
              onReviewDeleted={handleReviewDeleted}
              onReviewsChanged={handleReviewsChanged}
              notify={notify}
            />
          ) : categoriesError && !categories.length && !categoriesLoading ? (
            <ErrorState title="Kategori gagal dimuat" message={categoriesError} onRetry={muatUlangKategori} />
          ) : (
            <ReviewList
              reviews={reviews}
              loading={reviewsLoading}
              error={reviewsError}
              onRetry={() => setReviewsReloadKey((k) => k + 1)}
              selectedCategory={selectedCategory}
              activeUser={activeUser}
              filters={filters}
              onApplyFilter={handleApplyFilter}
              page={page}
              totalPages={listMeta.totalPages}
              totalThreads={listMeta.total}
              onPageChange={handlePageChange}
              onOpenReview={handleOpenReview}
              onCreateReview={handleOpenForm}
            />
          )}
        </main>
      </div>

      {/* Drawer kategori hanya digunakan saat membaca detail sebuah review. */}
      {isReadingDetail && categoryDrawerOpen ? (
        <div
          className="sidebar-drawer-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setCategoryDrawerOpen(false)
          }}
        >
          <div className="sidebar-drawer" role="dialog" aria-modal="true" aria-label="Menu kategori">
            {sidebarElement(true)}
          </div>
        </div>
      ) : null}

      <footer className="app-footer">
        <div className="app-footer-inner">
          <span>Fulas – Forum Ulasan · Kriteria dulu, ulasan menyusul.</span>
        </div>
      </footer>

      <ReviewForm
        open={formOpen}
        categories={categories}
        defaultCategoryId={selectedCategoryId}
        activeUser={activeUser}
        onClose={handleCloseForm}
        onCreated={handleCreated}
      />

      <CategoryModal
        open={categoryModal.open}
        mode={categoryModal.mode}
        category={categoryModal.category}
        activeUser={activeUser}
        onClose={handleCloseCategoryModal}
        onSaved={handleCategorySaved}
      />

      <ConfirmDialog
        open={Boolean(deletingCategory)}
        title={`Hapus kategori "${deletingCategory?.name || ''}"?`}
        message={
          deletingCategory && Number(deletingCategory.thread_count) > 0
            ? `Kategori ini masih memiliki ${deletingCategory.thread_count} review aktif. Server akan menolak penghapusan sampai seluruh review di dalamnya dihapus terlebih dahulu.`
            : 'Kategori ini belum memiliki review dan akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.'
        }
        confirmLabel="Ya, Hapus Kategori"
        busy={catDeleteBusy}
        error={catDeleteError}
        onConfirm={handleConfirmDeleteCategory}
        onCancel={() => {
          if (!catDeleteBusy) {
            setDeletingCategory(null)
            setCatDeleteError('')
          }
        }}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}
