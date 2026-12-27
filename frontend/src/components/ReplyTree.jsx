import { useEffect, useRef, useState } from 'react'
import { IconAlert, IconComment, IconReply, IconSend, IconTrash } from './Icons.jsx'
import PixelAvatar from './PixelAvatar.jsx'
import RatingStars from './RatingStars.jsx'
import { Spinner } from './States.jsx'
import { formatWaktuRelatif, isAdmin, KIND_META, pisahProsCons, roleLabel } from '../utils.js'

/**
 * ===========================================================================
 * Pohon Balasan & Nested Reply (tabel `replies`)
 * Alur data:
 *   array datar `replies` dari server -> `bangunPohonBalasan()` (relasi parent_id)
 *   -> render rekursif `BalasanItem` dengan batas indentasi visual 3 level.
 * Pembeda:
 *   - Balasan akar (`depth === 0`): ulasan berbintang, tanya, atau info.
 *   - Balasan bertingkat (`depth > 0`): balasan atas balasan lain (`kind = 'reply'`).
 * ===========================================================================
 */
const MAKS_LEVEL_INDENTASI = 3

// ===========================================================================
// BAGIAN 1: Perakitan Pohon Balasan dari Daftar Datar Server
// Urutan anak mengikuti urutan asli dari MySQL (`created_at ASC, id ASC`).
// ===========================================================================
export function bangunPohonBalasan(replies) {
  // Tahap 1 (input): salin setiap balasan menjadi node dengan daftar anak kosong.
  const nodes = new Map()
  const roots = []
  for (const balasan of replies || []) {
    nodes.set(balasan.id, { ...balasan, children: [] })
  }
  // Tahap 2 (proses): sambungkan node ke induknya lewat parent_id; tanpa induk -> akar.
  for (const balasan of replies || []) {
    const node = nodes.get(balasan.id)
    const induk = balasan.parent_id != null ? nodes.get(balasan.parent_id) : null
    if (induk && induk.id !== node.id) {
      induk.children.push(node)
    } else {
      roots.push(node)
    }
  }
  // Tahap 3 (output): daftar akar yang masing-masing membawa pohon anaknya.
  return roots
}

// ===========================================================================
// BAGIAN 2: Penampil Isi Balasan (Ulasan PROS/CONS vs Teks Diskusi Biasa)
// ===========================================================================
function IsiBalasan({ balasan }) {
  if (balasan.kind === 'review') {
    const { pros, cons, lain } = pisahProsCons(balasan.body)
    return (
      <div className="reply-body">
        {lain.length ? <p className="reply-text">{lain.join('\n')}</p> : null}
        {pros.length ? (
          <div className="proscons pros">
            <span className="proscons-tag">PROS</span>
            <ul>
              {pros.map((baris, i) => (
                <li key={i}>{baris}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {cons.length ? (
          <div className="proscons cons">
            <span className="proscons-tag">CONS</span>
            <ul>
              {cons.map((baris, i) => (
                <li key={i}>{baris}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {!pros.length && !cons.length && !lain.length ? <p className="reply-text">{balasan.body}</p> : null}
      </div>
    )
  }
  return (
    <div className="reply-body">
      <p className="reply-text">{balasan.body}</p>
    </div>
  )
}

// ===========================================================================
// BAGIAN 3: Formulir Balasan Bertingkat (dengan Anti-Double Submit)
// ===========================================================================
function FormBalasan({ parentReply, activeUser, onSubmit, onCancel }) {
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const guardRef = useRef(false)
  const textareaRef = useRef(null)

  useEffect(() => {
    textareaRef.current?.focus()
  }, [])

  // Tahapan: input (validasi teks) -> proses (kirim ke induk via onSubmit) -> efek (reset/tutup form).
  async function kirim(event) {
    event.preventDefault()
    // `guardRef` mencegah klik ganda sebelum React selesai memperbarui state `submitting`.
    if (guardRef.current) return
    const bersih = body.trim()
    if (bersih.length < 3) {
      setError('Balasan minimal 3 karakter.')
      return
    }
    if (bersih.length > 2000) {
      setError('Balasan maksimal 2000 karakter.')
      return
    }
    guardRef.current = true
    setSubmitting(true)
    setError('')
    try {
      await onSubmit(parentReply, bersih)
      setBody('')
      onCancel?.()
    } catch (err) {
      setError(err?.message || 'Balasan gagal dikirim. Coba lagi.')
    } finally {
      guardRef.current = false
      setSubmitting(false)
    }
  }

  return (
    <form className="reply-form" onSubmit={kirim}>
      <label className="sr-only" htmlFor={`reply-${parentReply.id}`}>
        Tulis balasan untuk {parentReply.author_name}
      </label>
      <textarea
        id={`reply-${parentReply.id}`}
        ref={textareaRef}
        className="textarea textarea-sm"
        rows={2}
        placeholder={`Balas ${parentReply.author_name} sebagai ${activeUser?.display_name || 'Pengguna'}…`}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        maxLength={2000}
        disabled={submitting}
      />
      {error ? (
        <p className="form-error" role="alert">
          <IconAlert size={14} /> {error}
        </p>
      ) : null}
      <div className="reply-form-actions">
        <span className="hint">{body.trim().length}/2000</span>
        <div className="row-gap">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel} disabled={submitting}>
            Batal
          </button>
          <button type="submit" className="btn btn-indigo btn-sm" disabled={submitting}>
            {submitting ? <Spinner size={14} /> : <IconSend size={14} />}
            {submitting ? 'Mengirim…' : 'Kirim Balasan'}
          </button>
        </div>
      </div>
    </form>
  )
}

// ===========================================================================
// BAGIAN 4: Item Rekursif Balasan & Anak Balasan (Maksimal 3 Level Indentasi)
// ===========================================================================
function BalasanItem({ node, depth, activeUser, onReply, onDeleteReply, replyTargetId, setReplyTargetId, ancestors }) {
  const levelVisual = Math.min(depth, MAKS_LEVEL_INDENTASI)
  const kind = KIND_META[node.kind] || KIND_META.info
  const adalahUlasanUtama = node.kind === 'review'
  const sedangDibalas = replyTargetId === node.id
  const bolehModerasi = isAdmin(activeUser)
  const anak = node.children || []
  // Penjaga terhadap potensi siklus data agar rekursi selalu berhenti aman.
  if (ancestors.has(node.id)) return null
  const ancestorsBerikut = new Set(ancestors)
  ancestorsBerikut.add(node.id)

  return (
    <li className={`reply-node depth-${levelVisual} ${adalahUlasanUtama ? 'reply-review' : 'reply-nonreview'}`}>
      <article className="reply-card">
        <header className="reply-head">
          <PixelAvatar name={node.author_name} avatarKey={node.author_avatar} size={34} />
          <div className="reply-ident">
            <div className="reply-ident-top">
              <span className="reply-author">{node.author_name}</span>
              {node.author_role === 'admin' ? (
                <span className="role-tag">{roleLabel(node.author_role)}</span>
              ) : null}
              {depth === 0 ? (
                <span className={`badge badge-sm ${kind.className}`}>{kind.label}</span>
              ) : (
                <span className="badge badge-sm badge-reply">Balasan</span>
              )}
            </div>
            <span className="reply-time">{formatWaktuRelatif(node.created_at)}</span>
          </div>
          {adalahUlasanUtama && node.rating ? (
            <div className="reply-rating" aria-label={`Rating ${node.rating} dari 5`}>
              <RatingStars value={node.rating} size={15} />
              <span className="reply-rating-num">{node.rating}/5</span>
            </div>
          ) : null}
        </header>

        <IsiBalasan balasan={node} />

        {activeUser || depth > MAKS_LEVEL_INDENTASI ? (
          <footer className="reply-actions">
            {activeUser ? (
              <button
                type="button"
                className="link-btn"
                onClick={() => setReplyTargetId(sedangDibalas ? null : node.id)}
                aria-expanded={sedangDibalas}
              >
                <IconReply size={14} /> {sedangDibalas ? 'Tutup' : 'Balas'}
              </button>
            ) : null}
            {bolehModerasi ? (
              <button type="button" className="link-btn link-danger" onClick={() => onDeleteReply(node)}>
                <IconTrash size={14} /> Hapus
              </button>
            ) : null}
            {depth > MAKS_LEVEL_INDENTASI ? (
              <span className="reply-depth-note">Balasan lanjutan · tampilan menjorok dibatasi 3 level</span>
            ) : null}
          </footer>
        ) : null}

        {sedangDibalas && activeUser ? (
          <FormBalasan
            parentReply={node}
            activeUser={activeUser}
            onSubmit={onReply}
            onCancel={() => setReplyTargetId(null)}
          />
        ) : null}
      </article>

      {anak.length ? (
        <ul className={`reply-children ${levelVisual >= MAKS_LEVEL_INDENTASI ? 'is-capped' : ''}`}>
          {anak.map((child) => (
            <BalasanItem
              key={child.id}
              node={child}
              depth={depth + 1}
              activeUser={activeUser}
              onReply={onReply}
              onDeleteReply={onDeleteReply}
              replyTargetId={replyTargetId}
              setReplyTargetId={setReplyTargetId}
              ancestors={ancestorsBerikut}
            />
          ))}
        </ul>
      ) : null}
    </li>
  )
}

// ===========================================================================
// BAGIAN 5: Komponen Utama ReplyTree
// ===========================================================================
export function ReplyTree({ replies, activeUser, onReply, onDeleteReply }) {
  const [replyTargetId, setReplyTargetId] = useState(null)
  const pohon = bangunPohonBalasan(replies)

  if (!pohon.length) {
    return (
      <div className="state-box state-empty state-compact">
        <div className="state-icon">
          <IconComment size={22} />
        </div>
        <h3>Belum ada balasan untuk review ini</h3>
        <p>
          {activeUser
            ? 'Jadilah yang pertama untuk membagikan pengalaman, pertanyaan, atau informasi yang kamu punya'
            : 'Pilih profil pengguna di kanan atas — jadilah yang pertama untuk membagikan pengalaman, pertanyaan, atau informasi yang kamu punya'}
        </p>
      </div>
    )
  }

  return (
    <ul className="reply-tree">
      {pohon.map((node) => (
        <BalasanItem
          key={node.id}
          node={node}
          depth={0}
          activeUser={activeUser}
          onReply={onReply}
          onDeleteReply={onDeleteReply}
          replyTargetId={replyTargetId}
          setReplyTargetId={setReplyTargetId}
          ancestors={new Set()}
        />
      ))}
    </ul>
  )
}

export default ReplyTree
