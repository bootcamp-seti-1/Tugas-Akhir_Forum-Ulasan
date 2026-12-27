import { useEffect, useRef } from 'react'
import { IconAlert, IconClose } from './Icons.jsx'
import { Spinner } from './States.jsx'

/**
 * Dialog konfirmasi aksi moderasi destruktif (hapus review / balasan).
 * Mengunci penutupan via Escape/klik latar saat `busy` untuk mencegah double submit.
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Hapus',
  cancelLabel = 'Batal',
  busy = false,
  error = '',
  onConfirm,
  onCancel,
}) {
  const cancelRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape' && !busy) onCancel?.()
    }
    window.addEventListener('keydown', onKey)
    cancelRef.current?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [open, busy, onCancel])

  if (!open) return null

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel?.()}>
      <div className="modal modal-sm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-desc">
        <div className="confirm-head">
          <span className="confirm-icon">
            <IconAlert size={20} />
          </span>
          <h2 id="confirm-title">{title}</h2>
          <button type="button" className="icon-btn" onClick={onCancel} disabled={busy} aria-label="Tutup dialog">
            <IconClose size={18} />
          </button>
        </div>
        <p id="confirm-desc" className="confirm-msg">
          {message}
        </p>
        {error ? (
          <p className="form-error" role="alert">
            <IconAlert size={15} /> {error}
          </p>
        ) : null}
        <div className="modal-actions">
          <button ref={cancelRef} type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button type="button" className="btn btn-danger" onClick={onConfirm} disabled={busy}>
            {busy ? <Spinner size={15} /> : null}
            {busy ? 'Menghapus…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export default ConfirmDialog
