import { IconBack, IconChevronRight } from './Icons.jsx'
import { Spinner } from './States.jsx'

/**
 * ===========================================================================
 * Kontrol Paginasi (Sebelumnya · Nomor Halaman · Berikutnya)
 * Alur data: `page` & `totalPages` berasal dari metadata server (total/total_pages)
 * -> tombol halaman memanggil `onPageChange(halamanBaru)` -> induk memuat offset baru.
 * Kontrol hanya dirender bila terdapat lebih dari satu halaman.
 * ===========================================================================
 */

// ===========================================================================
// BAGIAN 1: Daftar Nomor Halaman dengan Elipsis (jendela di sekitar halaman aktif)
// ===========================================================================
function daftarHalaman(page, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1)
  }
  const nomor = [...new Set([1, totalPages, page - 1, page, page + 1])]
    .filter((n) => n >= 1 && n <= totalPages)
    .sort((a, b) => a - b)
  const hasil = []
  let sebelumnya = 0
  for (const n of nomor) {
    if (n - sebelumnya > 1) {
      hasil.push({ elipsis: true, key: `elipsis-${sebelumnya}-${n}` })
    }
    hasil.push(n)
    sebelumnya = n
  }
  return hasil
}

// ===========================================================================
// BAGIAN 2: Komponen Pagination
// ===========================================================================
export function Pagination({
  page,
  totalPages,
  onPageChange,
  loading = false,
  label = 'Paginasi',
  className = '',
}) {
  const total = Math.max(1, Math.trunc(Number(totalPages) || 1))
  const current = Math.min(Math.max(1, Math.trunc(Number(page) || 1)), total)
  if (total <= 1) return null

  const halaman = daftarHalaman(current, total)

  return (
    <nav className={`pagination ${className}`.trim()} aria-label={label} aria-busy={loading || undefined}>
      <button
        type="button"
        className="pagination-btn pagination-nav"
        onClick={() => onPageChange?.(current - 1)}
        disabled={loading || current <= 1}
      >
        <IconBack size={15} />
        <span>Sebelumnya</span>
      </button>

      <ul className="pagination-pages">
        {halaman.map((item) =>
          typeof item === 'number' ? (
            <li key={item}>
              <button
                type="button"
                className={`pagination-btn pagination-num ${item === current ? 'is-current' : ''}`}
                onClick={() => onPageChange?.(item)}
                disabled={loading}
                aria-current={item === current ? 'page' : undefined}
                title={`Halaman ${item}`}
              >
                {item}
              </button>
            </li>
          ) : (
            <li key={item.key} className="pagination-ellipsis" aria-hidden="true">
              …
            </li>
          ),
        )}
      </ul>

      <button
        type="button"
        className="pagination-btn pagination-nav"
        onClick={() => onPageChange?.(current + 1)}
        disabled={loading || current >= total}
      >
        <span>Berikutnya</span>
        <IconChevronRight size={15} />
      </button>

      <span className="pagination-info" role="status" aria-live="polite">
        {loading ? (
          <>
            <Spinner size={13} /> Memuat halaman…
          </>
        ) : (
          `Halaman ${current} dari ${total}`
        )}
      </span>
    </nav>
  )
}

export default Pagination
