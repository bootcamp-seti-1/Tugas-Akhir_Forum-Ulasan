// ===========================================================================
// Titik Masuk Frontend React (Vite)
// `<StrictMode>` tetap aktif untuk mendeteksi efek samping & lifecycle ganda.
// Font sans/serif dimuat lokal via @fontsource agar tajam, bersih, dan offline-safe.
// ===========================================================================
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

// --- Konfigurasi Tipografi (Serif judul + Sans isi) ---
import '@fontsource/shippori-mincho/latin-600.css'
import '@fontsource/shippori-mincho/latin-700.css'
import '@fontsource/zen-kaku-gothic-new/latin-400.css'
import '@fontsource/zen-kaku-gothic-new/latin-500.css'
import '@fontsource/zen-kaku-gothic-new/latin-700.css'

import './index.css'
import App from './App.jsx'

// --- Render Akar Aplikasi ---
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

