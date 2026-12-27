import { IconAlert, IconRefresh } from './Icons.jsx'

/**
 * ===========================================================================
 * Komponen Status Antarmuka (Loading, Kosong, Error)
 * Digunakan seragam oleh daftar review, detail review, dan dialog konfirmasi.
 * ===========================================================================
 */

export function Spinner({ size = 16 }) {
  return <span className="spinner" style={{ width: size, height: size }} aria-hidden="true" />
}

// --- Kerangka Muat (Skeleton) ---
export function SkeletonCard({ lines = 3 }) {
  return (
    <div className="skeleton-card" aria-hidden="true">
      <div className="skeleton skeleton-badge" />
      <div className="skeleton skeleton-title" />
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className="skeleton skeleton-line" style={{ width: `${86 - i * 14}%` }} />
      ))}
      <div className="skeleton skeleton-meta" />
    </div>
  )
}

export function ReviewListSkeleton({ count = 4 }) {
  return (
    <div className="stack-md" role="status" aria-live="polite" aria-label="Memuat daftar review">
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonCard key={i} />
      ))}
    </div>
  )
}

export function DetailSkeleton() {
  return (
    <div className="stack-md" role="status" aria-live="polite" aria-label="Memuat detail review">
      <div className="skeleton-card">
        <div className="skeleton skeleton-badge" />
        <div className="skeleton skeleton-title" style={{ width: '72%' }} />
        <div className="skeleton skeleton-line" />
        <div className="skeleton skeleton-line" style={{ width: '64%' }} />
        <div className="skeleton skeleton-block" />
      </div>
      <div className="skeleton-card">
        <div className="skeleton skeleton-title" style={{ width: '40%' }} />
        <div className="skeleton skeleton-line" />
        <div className="skeleton skeleton-line" style={{ width: '78%' }} />
      </div>
    </div>
  )
}

// --- Status Kosong & Error ---
export function EmptyState({ title, description, action = null, icon = null }) {
  return (
    <div className="state-box state-empty" role="status">
      {icon ? <div className="state-icon">{icon}</div> : null}
      <h3>{title}</h3>
      {description ? <p>{description}</p> : null}
      {action}
    </div>
  )
}

export function ErrorState({ title = 'Terjadi kendala', message, onRetry = null, retryLabel = 'Coba lagi' }) {
  return (
    <div className="state-box state-error" role="alert">
      <div className="state-icon">
        <IconAlert size={22} />
      </div>
      <h3>{title}</h3>
      {message ? <p>{message}</p> : null}
      {onRetry ? (
        <button type="button" className="btn btn-outline btn-sm" onClick={onRetry}>
          <IconRefresh size={15} /> {retryLabel}
        </button>
      ) : null}
    </div>
  )
}
