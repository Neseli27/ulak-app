import React, { useState, useEffect } from 'react'
import { signOut } from 'firebase/auth'
import { auth, db } from '../../firebase'
import {
  collection, query, where, onSnapshot,
  doc, updateDoc, serverTimestamp, orderBy
} from 'firebase/firestore'
import { useAuth } from '../../context/AuthContext'
import { Link } from 'react-router-dom'

const STATUS_LABELS = {
  pending:  { label: 'Bekliyor',   color: 'text-amber-400  border-amber-400/30  bg-amber-400/10'  },
  accepted: { label: 'Onaylandı', color: 'text-emerald-400 border-emerald-400/30 bg-emerald-400/10' },
  rejected: { label: 'Reddedildi', color: 'text-red-400    border-red-400/30    bg-red-400/10'    },
  done:     { label: 'Tamamlandı', color: 'text-blue-400   border-blue-400/30   bg-blue-400/10'   },
}

export default function MerchantOrdersPage() {
  const { user } = useAuth()
  const [orders, setOrders] = useState([])
  const [filter, setFilter] = useState('pending')
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState(null)

  useEffect(() => {
    if (!user?.uid) return
    const q = query(
      collection(db, 'orders'),
      where('merchantId', '==', user.uid),
      orderBy('createdAt', 'desc')
    )
    const unsub = onSnapshot(q, snap => {
      setOrders(snap.docs.map(d => ({ id: d.id, ...d.data() })))
      setLoading(false)
    })
    return () => unsub()
  }, [user?.uid])

  const updateStatus = async (orderId, newStatus) => {
    setActionLoading(orderId + newStatus)
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        status: newStatus,
        processedAt: serverTimestamp()
      })
    } catch (e) {
      alert('Güncelleme hatası: ' + e.message)
    } finally {
      setActionLoading(null)
    }
  }

  const filtered = filter === 'all' ? orders : orders.filter(o => o.status === filter)

  const formatDate = (ts) => {
    if (!ts?.toDate) return '—'
    return ts.toDate().toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900">
      {/* Header */}
      <header className="border-b border-white/10 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link to="/merchant" className="text-white/40 hover:text-white/70 transition-colors text-sm">← Dashboard</Link>
          <span className="text-white/20">|</span>
          <div className="flex items-center gap-2">
            <span className="text-xl">🔔</span>
            <span className="font-bold text-white">Sipariş & Talepler</span>
          </div>
        </div>
        <button
          onClick={() => signOut(auth)}
          className="text-xs text-white/40 hover:text-white/70 border border-white/10 px-3 py-1.5 rounded-lg transition-all"
        >
          Çıkış
        </button>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-8">
        {/* Filtre Sekmeleri */}
        <div className="flex gap-2 mb-6 flex-wrap">
          {[
            { key: 'pending',  label: '⏳ Bekleyen' },
            { key: 'accepted', label: '✅ Onaylanan' },
            { key: 'rejected', label: '❌ Reddedilen' },
            { key: 'done',     label: '✔ Tamamlanan' },
            { key: 'all',      label: '📋 Tümü' },
          ].map(f => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={`px-4 py-2 rounded-xl text-sm font-medium transition-all border ${
                filter === f.key
                  ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                  : 'bg-white/5 border-white/10 text-white/50 hover:text-white/80'
              }`}
            >
              {f.label}
              {f.key !== 'all' && (
                <span className="ml-1.5 text-xs opacity-60">
                  {orders.filter(o => o.status === f.key).length}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Sipariş Listesi */}
        {loading ? (
          <div className="text-center text-white/40 py-20">
            <div className="w-8 h-8 border-2 border-white/20 border-t-emerald-400 rounded-full animate-spin mx-auto mb-4" />
            Yükleniyor...
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center text-white/30 py-20">
            <div className="text-5xl mb-4">📭</div>
            <p>Bu kategoride sipariş bulunmuyor.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map(order => {
              const st = STATUS_LABELS[order.status] || STATUS_LABELS.pending
              return (
                <div
                  key={order.id}
                  className="bg-white/5 border border-white/10 rounded-2xl p-5 hover:border-white/20 transition-all"
                >
                  {/* Üst Satır */}
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div>
                      <div className="text-xs text-white/30 font-mono mb-1">#{order.id.substring(0, 8)}</div>
                      <div className="text-white font-semibold">
                        {order.items?.map(i => `${i.quantity || 1}x ${i.name}`).join(', ')}
                      </div>
                      {order.note && (
                        <div className="text-white/40 text-xs mt-1">📝 {order.note}</div>
                      )}
                    </div>
                    <span className={`shrink-0 text-xs font-semibold px-3 py-1.5 rounded-full border ${st.color}`}>
                      {st.label}
                    </span>
                  </div>

                  {/* Fiyat & Tarih */}
                  <div className="flex items-center gap-4 text-sm text-white/40 mb-4">
                    <span>💰 {order.totalPrice > 0 ? `${order.totalPrice.toFixed(2)} TL` : '—'}</span>
                    <span>🕐 {formatDate(order.createdAt)}</span>
                  </div>

                  {/* AI Yanıtı */}
                  {order.merchantAiResponse && (
                    <div className="mb-4 bg-emerald-500/5 border border-emerald-500/20 rounded-xl px-4 py-3 text-xs text-white/60">
                      <span className="text-emerald-400 font-semibold mr-2">🤖 AI Değerlendirme:</span>
                      {order.merchantAiResponse.substring(0, 200)}{order.merchantAiResponse.length > 200 ? '...' : ''}
                    </div>
                  )}

                  {/* Aksiyon Butonları — sadece bekleyen siparişlerde */}
                  {order.status === 'pending' && (
                    <div className="flex gap-3">
                      <button
                        onClick={() => updateStatus(order.id, 'accepted')}
                        disabled={!!actionLoading}
                        className="flex-1 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-500/30 rounded-xl py-2.5 text-sm font-semibold transition-all disabled:opacity-50"
                      >
                        {actionLoading === order.id + 'accepted' ? '⏳' : '✅'} Onayla
                      </button>
                      <button
                        onClick={() => updateStatus(order.id, 'rejected')}
                        disabled={!!actionLoading}
                        className="flex-1 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 rounded-xl py-2.5 text-sm font-semibold transition-all disabled:opacity-50"
                      >
                        {actionLoading === order.id + 'rejected' ? '⏳' : '❌'} Reddet
                      </button>
                      <button
                        onClick={() => updateStatus(order.id, 'done')}
                        disabled={!!actionLoading}
                        className="bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 border border-blue-500/20 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all disabled:opacity-50"
                      >
                        {actionLoading === order.id + 'done' ? '⏳' : '✔'} Tamamla
                      </button>
                    </div>
                  )}
                  {order.status === 'accepted' && (
                    <button
                      onClick={() => updateStatus(order.id, 'done')}
                      disabled={!!actionLoading}
                      className="w-full bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 border border-blue-500/20 rounded-xl py-2.5 text-sm font-semibold transition-all disabled:opacity-50"
                    >
                      {actionLoading === order.id + 'done' ? '⏳ İşleniyor...' : '✔ Teslim Edildi — Tamamla'}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </main>
    </div>
  )
}
