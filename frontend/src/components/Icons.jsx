/** Kumpulan ikon SVG inline ringan (tanpa dependensi eksternal). */

function Svg({ children, size = 18, strokeWidth = 1.8, className = '', ...rest }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={`icon ${className}`.trim()}
      {...rest}
    >
      {children}
    </svg>
  )
}

export function IconPlus(props) {
  return (
    <Svg {...props}>
      <path d="M12 5v14M5 12h14" />
    </Svg>
  )
}

export function IconStar({ filled = false, ...props }) {
  return (
    <Svg {...props} fill={filled ? 'currentColor' : 'none'}>
      <path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8L12 3.6z" />
    </Svg>
  )
}

export function IconComment(props) {
  return (
    <Svg {...props}>
      <path d="M20 11.5a7.5 7.5 0 01-10.9 6.7L4 19.5l1.4-4.6A7.5 7.5 0 1120 11.5z" />
    </Svg>
  )
}

export function IconReply(props) {
  return (
    <Svg {...props}>
      <path d="M9 7L4 12l5 5" />
      <path d="M4 12h10a6 6 0 016 6v1" />
    </Svg>
  )
}

/** Bubble percakapan dengan tiga titik — ikon utama counter `N Bubbles` / `N Judges`. */
export function IconBubble(props) {
  return (
    <Svg {...props}>
      <path d="M20.5 11.5a8 8 0 01-11.6 7.1L4 20l1.4-4.2A8 8 0 1120.5 11.5z" />
      <path d="M8.4 11.5h.01M12.25 11.5h.01M16.1 11.5h.01" strokeWidth={2.8} />
    </Svg>
  )
}

export function IconChevronRight(props) {
  return (
    <Svg {...props}>
      <path d="M9 6l6 6-6 6" />
    </Svg>
  )
}

export function IconTrash(props) {
  return (
    <Svg {...props}>
      <path d="M4 7h16M9 7V4.8h6V7M6.5 7l.9 12.2h9.2L17.5 7" />
      <path d="M10 11v5M14 11v5" />
    </Svg>
  )
}

export function IconClose(props) {
  return (
    <Svg {...props}>
      <path d="M6 6l12 12M18 6L6 18" />
    </Svg>
  )
}

export function IconBack(props) {
  return (
    <Svg {...props}>
      <path d="M15 5l-7 7 7 7" />
    </Svg>
  )
}

export function IconCube(props) {
  return (
    <Svg {...props}>
      <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
      <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" />
    </Svg>
  )
}

export function IconImage(props) {
  return (
    <Svg {...props}>
      <rect x="3.5" y="5" width="17" height="14" rx="2" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="M4.5 17l4.8-4.6 3.7 3.5 2.6-2.4 3.9 3.5" />
    </Svg>
  )
}

export function IconAlert(props) {
  return (
    <Svg {...props}>
      <path d="M12 4l9 15.5H3L12 4z" />
      <path d="M12 10v4.2M12 17.1v.2" />
    </Svg>
  )
}

export function IconCheck(props) {
  return (
    <Svg {...props}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </Svg>
  )
}

export function IconRefresh(props) {
  return (
    <Svg {...props}>
      <path d="M19.5 12a7.5 7.5 0 11-2.2-5.3" />
      <path d="M19.5 4.5v4h-4" />
    </Svg>
  )
}

export function IconChevronDown(props) {
  return (
    <Svg {...props}>
      <path d="M6 9.5l6 6 6-6" />
    </Svg>
  )
}

export function IconSparkle(props) {
  return (
    <Svg {...props}>
      <path d="M12 3.5l1.7 4.8 4.8 1.7-4.8 1.7L12 16.5l-1.7-4.8L5.5 10l4.8-1.7L12 3.5z" />
      <path d="M18.5 15.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2z" />
    </Svg>
  )
}

export function IconShield(props) {
  return (
    <Svg {...props}>
      <path d="M12 3.5l7 2.8v5.2c0 4.3-2.9 7.6-7 9-4.1-1.4-7-4.7-7-9V6.3l7-2.8z" />
      <path d="M9 12l2.2 2.2L15.2 10" />
    </Svg>
  )
}

export function IconSend(props) {
  return (
    <Svg {...props}>
      <path d="M4 11.5L20 4l-4.2 16-4.1-6.4L4 11.5z" />
      <path d="M11.7 13.6L20 4" />
    </Svg>
  )
}

export function IconExternal(props) {
  return (
    <Svg {...props}>
      <path d="M13 5h6v6M19 5l-8.5 8.5" />
      <path d="M18 14v4.5H5.5V6H10" />
    </Svg>
  )
}

export function IconUser(props) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M5 20c.8-3.6 3.5-5.6 7-5.6s6.2 2 7 5.6" />
    </Svg>
  )
}

export function IconEdit(props) {
  return (
    <Svg {...props}>
      <path d="M4 20h4l10.5-10.5a2.1 2.1 0 00-3-3L5 17v3z" />
      <path d="M13.5 6.5l4 4" />
    </Svg>
  )
}

export function IconSearch(props) {
  return (
    <Svg {...props}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.2 4.2" />
    </Svg>
  )
}

export function IconFilter(props) {
  return (
    <Svg {...props}>
      <path d="M4 5h16l-6.2 7.2v5.6L10.2 20v-7.8L4 5z" />
    </Svg>
  )
}

export function IconMenu(props) {
  return (
    <Svg {...props}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </Svg>
  )
}

export function IconGem(props) {
  return (
    <Svg {...props}>
      <path d="M6.5 4h11L21 9.5 12 20.5 3 9.5 6.5 4z" />
      <path d="M3 9.5h18M9 4l3 5.5L15 4M12 9.5v11" />
    </Svg>
  )
}
