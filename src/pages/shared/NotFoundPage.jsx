import React from 'react'
import { Link } from 'react-router-dom'

export default function NotFoundPage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 flex items-center justify-center p-4">
      <div className="text-center max-w-md">
        <div className="text-7xl mb-4 font-black text-white/10">404</div>
        <h1 className="text-2xl font-bold text-white mb-2">Sayfa Bulunamadı</h1>
        <p className="text-white/50 mb-8 text-sm">
          Aradığınız sayfa mevcut değil veya taşınmış olabilir.
        </p>
        <Link
          to="/"
          className="inline-block bg-blue-500 hover:bg-blue-400 text-white font-semibold px-6 py-3 rounded-xl transition-all shadow-lg shadow-blue-500/30"
        >
          Ana Sayfaya Dön
        </Link>
      </div>
    </div>
  )
}
