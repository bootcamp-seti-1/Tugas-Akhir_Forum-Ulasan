import { IconChevronDown, IconEdit, IconUser } from './Icons.jsx'
import { roleLabel } from '../utils.js'

/**
 * ===========================================================================
 * Header Utama Aplikasi
 * - Kiri : Identitas merek & pintasan kembali ke beranda kategori awal.
 * - Kanan: Pemilih profil pengguna ringkas (ikon user standar, proporsional)
 *          untuk 2 level akun (`anggota`/`admin`) atau mode Tamu.
 * - Aksi : Tombol ikonik "Review" HANYA dirender bila pengguna aktif
 *          (bukan tamu). Otorisasi penuh tetap divalidasi di backend FastAPI.
 * ===========================================================================
 */
export function HeaderBar({
  users,
  usersLoading,
  usersError,
  activeUser,
  onChangeUser,
  onCreateReview,
  onHome,
}) {
  return (
    <header className="app-header">
      <div className="app-header-inner">
        {/* --- Bagian 1: Identitas Merek Fulas – Forum Ulasan --- */}
        <button type="button" className="brand" onClick={onHome} aria-label="Fulas – Forum Ulasan, kembali ke daftar topik">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 8 8" width="32" height="32" shapeRendering="crispEdges">
              <rect width="8" height="8" fill="#1B2A4A" />
              <rect x="1" y="1" width="6" height="1" fill="#FBF8F3" />
              <rect x="1" y="6" width="6" height="1" fill="#FBF8F3" />
              <rect x="1" y="2" width="1" height="4" fill="#FBF8F3" />
              <rect x="6" y="2" width="1" height="4" fill="#FBF8F3" />
              <rect x="2" y="2" width="2" height="1" fill="#D0352A" />
              <rect x="4" y="3" width="2" height="1" fill="#D0352A" />
              <rect x="2" y="4" width="2" height="1" fill="#D0352A" />
              <rect x="4" y="5" width="1" height="1" fill="#2E5A44" />
            </svg>
          </span>
          <span className="brand-text">
            <span className="brand-title">Fulas</span>
            <span className="brand-sub">Forum Ulasan</span>
          </span>
        </button>

        {/* --- Bagian 2: Kontrol Profil Ringkas & Tombol Aksi "Review" --- */}
        <div className="header-actions">
          <div className="profile-switch">
            <span className="profile-icon" aria-hidden="true">
              <IconUser size={16} />
            </span>
            {usersLoading ? (
              <span className="profile-loading">Memuat profil…</span>
            ) : usersError ? (
              <span className="profile-loading">Profil tidak tersedia</span>
            ) : (
              <div className="profile-select-wrap">
                <select
                  className="profile-select"
                  value={activeUser?.id ?? ''}
                  onChange={(event) => {
                    const value = event.target.value
                    onChangeUser(value === '' ? null : Number(value))
                  }}
                  aria-label="Pilih pengguna aktif"
                  disabled={!users.length}
                >
                  <option value="">Tamu</option>
                  {users.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.display_name} · {roleLabel(user.role_label)}
                    </option>
                  ))}
                </select>
                <IconChevronDown size={15} />
              </div>
            )}
          </div>

          {/* Tombol pembuatan ulasan hanya tampil untuk pengguna masuk (anggota/admin). */}
          {activeUser ? (
            <button type="button" className="btn btn-primary header-review" onClick={onCreateReview}>
              <IconEdit size={16} /> <span>Review</span>
            </button>
          ) : null}
        </div>
      </div>
      <div className="header-stripe" aria-hidden="true" />
    </header>
  )
}

export default HeaderBar

