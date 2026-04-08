import React, { useState, useEffect } from 'react'
import { signOut } from 'firebase/auth'
import { auth, db } from '../../firebase'
import { collection, query, where, onSnapshot } from 'firebase/firestore'
import { useAuth } from '../../context/AuthContext'
import { Link } from 'react-router-dom'

export default function MerchantDashboard() {
  const { user, profile } = useAuth()
  const [offeringCount, setOfferingCount] = useState(0)
  const [pendingOrderCount, setPendingOrderCount] = useState(0)

  useEffect(() => {
    if (!user?.uid) return
    const qOff = query(collection(db, 'offerings'), where('userId', '==', user.uid))
    const unsubOff = onSnapshot(qOff, snap => setOfferingCount(snap.size))

    const qOrd = query(
      collection(db, 'orders'),
      where('merchantId', '==', user.uid),
      where('status', '==', 'pending')
    )
    const unsubOrd = onSnapshot(qOrd, snap => setPendingOrderCount(snap.size))

    return () => { unsubOff(); unsubOrd() }
  }, [user?.uid])

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900">
      {/* Header */}
      <header className="border-b border-white/10 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-emerald-500 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-500/30">
            <span className="text-sm">🏪</span>
          </div>
          <div>
            <div className="font-bold text-white text-sm leading-tight">{profile?.shopName || 'Mağazam'}</div>
            <div className="text-emerald-400 text-xs">İşletme Paneli</div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Link to="/profile" className="text-xs text-white/40 hover:text-white/70 border border-white/10 hover:border-white/20 px-3 py-1.5 rounded-lg transition-all">
            Profil
          </Link>
          <button
            onClick={() => signOut(auth)}
            className="text-xs text-white/40 hover:text-white/70 border border-white/10 hover:border-white/20 px-3 py-1.5 rounded-lg transition-all"
          >
            Çıkış
          </button>
        </div>
      </header>

      {/* Stat Cards */}
      <main className="max-w-4xl mx-auto px-4 py-8">
        <div className="grid grid-cols-3 gap-4 mb-8">
          {[
            {
              label: 'Bekleyen Talep',
              value: String(pendingOrderCount),
              icon: '📋',
              color: pendingOrderCount > 0
                ? 'bg-amber-500/30 border-amber-400/50 ring-2 ring-amber-400/20'
                : 'bg-amber-500/20 border-amber-500/30'
            },
            { label: 'Hizmet/Ürün',   value: String(offeringCount), icon: '✨', color: 'bg-emerald-500/20 border-emerald-500/30' },
            { label: 'Bugünkü İşlem', value: '0',  icon: '💰', color: 'bg-blue-500/20 border-blue-500/30' },
          ].map(s => (
            <div key={s.label} className={`${s.color} border rounded-2xl p-5 relative`}>
              <div className="text-2xl mb-2">{s.icon}</div>
              <div className="text-2xl font-black text-white">{s.value}</div>
              <div className="text-white/50 text-xs mt-1">{s.label}</div>
              {s.label === 'Bekleyen Talep' && pendingOrderCount > 0 && (
                <div className="absolute top-3 right-3 w-2.5 h-2.5 bg-amber-400 rounded-full animate-pulse" />
              )}
            </div>
          ))}
        </div>

        {/* Hızlı Erişim */}
        <div className="grid grid-cols-2 gap-4">
          <Link to="/merchant/products" className="bg-white/5 hover:bg-white/10 border border-white/10 hover:border-emerald-500/30 rounded-2xl p-6 transition-all group">
            <div className="text-3xl mb-3">✨</div>
            <h3 className="font-bold text-white">Hizmet & Ürün Yönetimi</h3>
            <p className="text-white/40 text-sm mt-1">AI ile ekle, düzenle, fiyatlandır</p>
          </Link>

          <Link to="/merchant/orders" className="relative bg-white/5 hover:bg-white/10 border border-white/10 hover:border-amber-500/30 rounded-2xl p-6 transition-all group">
            {pendingOrderCount > 0 && (
              <span className="absolute top-4 right-4 bg-amber-400 text-slate-900 text-xs font-black px-2 py-0.5 rounded-full">
                {pendingOrderCount} yeni
              </span>
            )}
            <div className="text-3xl mb-3">🔔</div>
            <h3 className="font-bold text-white">Talepler & Siparişler</h3>
            <p className="text-white/40 text-sm mt-1">
              {pendingOrderCount > 0 ? `${pendingOrderCount} bekleyen sipariş var` : 'Bekleyen talep yok'}
            </p>
          </Link>
        </div>
      </main>
    </div>
  )
}
