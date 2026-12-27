/**
 * Avatar pixel deterministik dari `avatar_key`/nama pengguna.
 * Pola 5x5 simetris kiri-kanan dengan palet washi-indigo-vermilion-matcha.
 */

const PALET = ['#1B2A4A', '#D0352A', '#2E5A44', '#C98A2B', '#5B4B8A', '#2F6F7E']
const LATAR = ['#F4EEE3', '#F6E7D8', '#E7EFE9', '#F1E4E4', '#E8EAF1', '#F3ECDD']

function hashString(text) {
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function PixelAvatar({ name = '?', avatarKey = '', size = 40, title = '' }) {
  const seed = hashString(`${avatarKey}|${name}`)
  const warna = PALET[seed % PALET.length]
  const latar = LATAR[(seed >>> 4) % LATAR.length]
  const cells = []
  // Grid 5 kolom x 5 baris, simetris terhadap sumbu tengah.
  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      const bit = (seed >>> ((row * 3 + col + 5) % 29)) & 1
      // Baris tengah atas selalu terisi agar wajah tidak kosong.
      const aktif = bit === 1 || (row === 1 && col === 1) || (row === 3 && col === 0)
      if (aktif) {
        cells.push(<rect key={`${row}-${col}-kiri`} x={col} y={row} width="1" height="1" />)
        // Kolom tengah (col === 2) adalah cermin dirinya sendiri — cukup satu blok.
        if (4 - col !== col) {
          cells.push(<rect key={`${row}-${4 - col}-kanan`} x={4 - col} y={row} width="1" height="1" />)
        }
      }
    }
  }
  return (
    <svg
      className="pixel-avatar"
      width={size}
      height={size}
      viewBox="0 0 5 5"
      role="img"
      aria-label={title || `Avatar ${name}`}
      shapeRendering="crispEdges"
    >
      <rect width="5" height="5" fill={latar} />
      <g fill={warna}>{cells}</g>
    </svg>
  )
}

export default PixelAvatar
