import React, { useState, useEffect } from 'react'
import { signOut } from 'firebase/auth'
import { auth, db } from '../../firebase'
import { collection, query, where, onSnapshot, doc, updateDoc, serverTimestamp, orderBy } from 'firebase/firestore'
import { useAuth } from '../../context/AuthContext'
import { Link } from 'react-router-dom'

const STATUS_LABELS = {
  accepted:  { label: 'Teslimata Hazır', color: 'text-amber-400 border-amber-400/30 bg-amber-400/10', icon: '📦' },
  in_delivery: { label: 'Yolda',       color: 'text-blue-400 border-blue-400/30 bg-blue-400/10',   icon: '🚴' },
  done:      { label: 'Teslim Edildi',  color: 'text-emerald-400 border-emerald-400/30 bg-emerald-400/10', icon: '✅' },
}

export default function CourierDashboard() {
  const { user, profile } = useAuth()
  const [orders, setOrders] = useState([])
  const [filter, setFilter] = useState('accepted')
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState(null)
  const [showLogout, setShowLogout] = useState(false)

  useEffect(() => {
    if (!user?.uid) return
    // Kurye olarak atanmış veya henüz kurye atanmamış accepted siparişleri dinle
    const q = query(
      collection(db, 'orders'),
      where('status', 'in', ['accepted', 'in_delivery', 'done']),
      orderBy('createdAt', 'desc')
    )
    const unsub = onSnapshot(q, snap => {
      const allOrders = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      // Kuryeye atanmış veya henüz atanmamış siparişleri filtrele
      const myOrders = allOrders.filter(o =>
        o.courierId === user.uid || (!o.courierId && o.status === 'accepted')
      )
      setOrders(myOrders)
      setLoading(false)
    })
    return () => unsub()
  }, [user?.uid])

  const handlePickup = async (orderId) => {
    setActionLoading(orderId + 'pickup')
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        courierId: user.uid,
        courierName: profile?.name || 'Kurye',
        status: 'in_delivery',
        pickedUpAt: serverTimestamp()
      })
    } catch (e) {
      alert('Hata: ' + e.message)
    } finally {
      setActionLoading(null)
    }
  }

  const handleDeliver = async (orderId) => {
    setActionLoading(orderId + 'deliver')
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        status: 'done',
        deliveredAt: serverTimestamp()
      })
    } catch (e) {
      alert('Hata: ' + e.message)
    } finally {
      setActionLoading(null)
    }
  }

  const filtered = filter === 'all' ? orders : orders.filter(o => o.status === filter)

  const formatDate = (ts) => {
    if (!ts?.toDate) return '—'
    return ts.toDate().toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })
  }

  const readyCount = orders.filter(o => o.status === 'accepted').length
  const inDeliveryCount = orders.filter(o => o.status === 'in_delivery' && o.courierId === user?.uid).length

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-orange-950 to-slate-900">
      <header className="border-b border-white/10 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-orange-500 rounded-xl flex items-center justify-center shadow-lg shadow-orange-500/30">
            <span className="text-sm">🚴</span>
          </div>
          <div>
            <div className="font-bold text-white text-sm">{profile?.name || 'Kurye'}</div>
            <div className="text-orange-400 text-xs">Kurye Paneli</div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Link to="/profile" className="text-xs text-white/40 hover:text-white/70 border border-white/10 px-3 py-1.5 rounded-lg transition-all">
            Profil
          </Link>
          <button
            onClick={() => setShowLogout(true)}
            className="text-xs text-white/40 hover:text-white/70 border border-white/10 px-3 py-1.5 rounded-lg transition-all"
          >
            Çıkış
          </button>
        </div>
      </header>

      {/* İstatistik Kartları */}
      <div className="max-w-4xl mx-auto px-4 pt-6">
        <div className="grid grid-cols-3 gap-3 mb-6">
          <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-4 text-center">
            <div className="text-2xl font-black text-amber-400">{readyCount}</div>
            <div className="text-white/40 text-xs mt-1">Teslimata Hazır</div>
          </div>
          <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-4 text-center">
            <div className="text-2xl font-black text-blue-400">{inDeliveryCount}</div>
            <div className="text-white/40 text-xs mt-1">Yolda</div>
          </div>
          <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-4 text-center">
            <div className="text-2xl font-black text-emerald-400">{orders.filter(o => o.status === 'done' && o.courierId === user?.uid).length}</div>
            <div className="text-white/40 text-xs mt-1">Teslim Edildi</div>
          </div>
        </div>
      </div>

      <main className="max-w-4xl mx-auto px-4 pb-8">
        {/* Filtre */}
        <div className="flex gap-2 mb-6 flex-wrap">
          {[
            { key: 'accepted', label: '📦 Hazır' },
            { key: 'in_delivery', label: '🚴 Yolda' },
            { key: 'done', label: '✅ Tamamlanan' },
            { key: 'all', label: '📋 Tümü' },
          ].map(f => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={`px-4 py-2 rounded-xl text-sm font-medium transition-all border ${
                filter === f.key
                  ? 'bg-orange-500/20 border-orange-500/40 text-orange-300'
                  : 'bg-white/5 border-white/10 text-white/50 hover:text-white/80'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Sipariş Listesi */}
        {loading ? (
          <div className="text-center text-white/40 py-20">
            <div className="w-8 h-8 border-2 border-white/20 border-t-orange-400 rounded-full animate-spin mx-auto mb-4" />
            Yükleniyor...
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center text-white/30 py-20">
            <div className="text-5xl mb-4">📭</div>
            <p>Bu kategoride teslimat bulunmuyor.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map(order => {
              const st = STATUS_LABELS[order.status] || STATUS_LABELS.accepted
              return (
                <div key={order.id} className="bg-white/5 border border-white/10 rounded-2xl p-5 hover:border-white/20 transition-all">
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div>
                      <div className="text-xs text-white/30 font-mono mb-1">#{order.id.substring(0, 8)}</div>
                      <div className="text-white font-semibold">
                        {order.items?.map(i => `${i.quantity || 1}x ${i.name}`).join(', ')}
                      </div>
                      <div className="text-white/40 text-xs mt-1">🏪 {order.merchantName || 'İşletme'}</div>
                      {order.note && (
                        <div className="text-white/40 text-xs mt-1">📝 {order.note}</div>
                      )}
                    </div>
                    <span className={`shrink-0 text-xs font-semibold px-3 py-1.5 rounded-full border ${st.color}`}>
                      {st.icon} {st.label}
                    </span>
                  </div>

                  <div className="flex items-center gap-4 text-sm text-white/40 mb-4">
                    <span>💰 {order.totalPrice > 0 ? `${order.totalPrice.toFixed(2)} TL` : '—'}</span>
                    <span>🕐 {formatDate(order.createdAt)}</span>
                  </div>

                  {/* Aksiyon Butonları */}
                  {order.status === 'accepted' && !order.courierId && (
                    <button
                      onClick={() => handlePickup(order.id)}
                      disabled={!!actionLoading}
                      className="w-full bg-orange-500/20 hover:bg-orange-500/30 text-orange-400 border border-orange-500/30 rounded-xl py-3 text-sm font-semibold transition-all disabled:opacity-50"
                    >
                      {actionLoading === order.id + 'pickup' ? '⏳ İşleniyor...' : '🚴 Teslimata Al'}
                    </button>
                  )}
                  {order.status === 'in_delivery' && order.courierId === user?.uid && (
                    <button
                      onClick={() => handleDeliver(order.id)}
                      disabled={!!actionLoading}
                      className="w-full bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-500/30 rounded-xl py-3 text-sm font-semibold transition-all disabled:opacity-50"
                    >
                      {actionLoading === order.id + 'deliver' ? '⏳ İşleniyor...' : '✅ Teslim Edildi'}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </main>

      {/* Çıkış Onay Modalı */}
      {showLogout && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-white/10 rounded-2xl p-6 w-full max-w-sm shadow-2xl text-center">
            <div className="text-4xl mb-3">👋</div>
            <h3 className="text-lg font-bold text-white mb-2">Çıkış yapmak istiyor musun?</h3>
            <p className="text-white/50 text-sm mb-6">Oturumun kapatılacak.</p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowLogout(false)}
                className="flex-1 text-white/50 hover:text-white border border-white/10 py-2.5 rounded-xl text-sm transition-all"
              >
                İptal
              </button>
              <button
                onClick={() => signOut(auth)}
                className="flex-1 bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/30 py-2.5 rounded-xl text-sm font-semibold transition-all"
              >
                Çıkış Yap
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
