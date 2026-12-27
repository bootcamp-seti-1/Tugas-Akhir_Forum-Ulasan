import { IconStar } from './Icons.jsx'

/**
 * Bintang tampilan. `value` berasal dari agregasi server (avg_rating) atau
 * rating satu ulasan — komponen ini tidak pernah menghitung rata-rata sendiri.
 */
export function RatingStars({ value = 0, size = 15, showValue = false, label = '' }) {
  const angka = Number(value) || 0
  const penuh = Math.round(angka)
  return (
    <span className="rating-stars" role="img" aria-label={label || `Rating ${angka.toFixed(1)} dari 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <IconStar key={i} size={size} filled={i <= penuh} className={i <= penuh ? 'star-on' : 'star-off'} />
      ))}
      {showValue ? <span className="rating-value">{angka.toFixed(1)}</span> : null}
    </span>
  )
}

export default RatingStars
