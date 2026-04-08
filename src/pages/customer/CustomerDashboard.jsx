import React, { useState, useRef, useEffect } from 'react'
import { signOut } from 'firebase/auth'
import { auth, functions, db } from '../../firebase'
import { httpsCallable } from 'firebase/functions'
import { collection, query, where, onSnapshot, orderBy, doc, updateDoc, serverTimestamp } from 'firebase/firestore'
import { useAuth } from '../../context/AuthContext'
import { Link } from 'react-router-dom'

const ORDER_STATUS = {
  pending:    { label: 'Sipariş bekleniyor…', icon: '⏳', color: 'text-amber-400'  },
  accepted:   { label: 'Sipariş onaylandı!',  icon: '✅', color: 'text-emerald-400' },
  rejected:   { label: 'Sipariş reddedildi',  icon: '❌', color: 'text-red-400'    },
  in_delivery:{ label: 'Yolda',               icon: '🚴', color: 'text-blue-400'   },
  done:       { label: 'Teslim edildi',        icon: '🎉', color: 'text-blue-400'   },
  cancelled:  { label: 'İptal edildi',         icon: '🚫', color: 'text-white/40'   },
}

export default function CustomerDashboard() {
  const { user, profile } = useAuth()

  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      content: `Hoş geldin ${profile?.name?.split(' ')[0] || ''}! Ben senin kişisel sipariş asistanınım. Ne yemek/satın almak istersin?`
    }
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [orders, setOrders] = useState([])
  const [showOrders, setShowOrders] = useState(false)
  const [showLogout, setShowLogout] = useState(false)
  const [cancelLoading, setCancelLoading] = useState(null)
  const messagesEndRef = useRef(null)

  // Siparişleri gerçek zamanlı dinle
  useEffect(() => {
    if (!user?.uid) return
    const q = query(
      collection(db, 'orders'),
      where('customerId', '==', user.uid),
      orderBy('createdAt', 'desc')
    )
    const unsub = onSnapshot(q, snap => {
      const newOrders = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      setOrders(newOrders)

      // Durum değişen siparişler için chat mesajı ekle
      snap.docChanges().forEach(change => {
        if (change.type === 'modified') {
          const o = change.doc.data()
          const st = ORDER_STATUS[o.status]
          if (st && o.status !== 'pending') {
            setMessages(prev => {
              const alreadyNotified = prev.some(m => m.id === 'order-notify-' + change.doc.id + '-' + o.status)
              if (alreadyNotified) return prev
              return [...prev, {
                id: 'order-notify-' + change.doc.id + '-' + o.status,
                role: 'system-info',
                content: `${st.icon} ${st.label} — ${o.merchantName || 'İşletme'}`,
                status: o.status
              }]
            })
          }
        }
      })
    })
    return () => unsub()
  }, [user?.uid])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSend = async (e) => {
    e.preventDefault()
    if (!input.trim() || loading) return

    const userMsg = input.trim()
    setInput('')
    setMessages(prev => [...prev, { id: Date.now().toString(), role: 'user', content: userMsg }])

    setLoading(true)
    try {
      const chatCall = httpsCallable(functions, 'chatWithAgent')
      const result = await chatCall({
        message: userMsg,
        assistantId: profile?.assistantId,
        threadId: profile?.threadId
      })

      setMessages(prev => [
        ...prev,
        { id: Date.now().toString() + 'a', role: 'assistant', content: result.data.response }
      ])

      // Yeni sipariş oluşturulduysa sipariş panelini hatırlat
      if (result.data?.newOrder) {
        setShowOrders(true)
      }
    } catch (err) {
      console.error(err)
      setMessages(prev => [
        ...prev,
        { id: Date.now().toString() + 'e', role: 'system', content: `Bağlantı hatası: ${err.message}` }
      ])
    } finally {
      setLoading(false)
    }
  }

  const formatDate = (ts) => {
    if (!ts?.toDate) return ''
    return ts.toDate().toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })
  }

  const handleCancelOrder = async (orderId) => {
    setCancelLoading(orderId)
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        status: 'cancelled',
        cancelledAt: serverTimestamp()
      })
    } catch (e) {
      alert('İptal hatası: ' + e.message)
    } finally {
      setCancelLoading(null)
    }
  }

  const pendingCount = orders.filter(o => o.status === 'pending').length

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 flex flex-col">
      {/* Header */}
      <header className="bg-white/5 border-b border-white/10 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-blue-500 rounded-xl flex items-center justify-center shadow-lg shadow-blue-500/30">
            <span className="text-sm font-black text-white">U</span>
          </div>
          <span className="font-bold text-white text-lg">ULAK</span>
        </div>
        <div className="flex items-center gap-3">
          {/* Sipariş Takip Butonu */}
          <button
            onClick={() => setShowOrders(v => !v)}
            className={`relative text-xs px-3 py-1.5 rounded-lg border transition-all ${
              showOrders
                ? 'bg-blue-500/20 border-blue-500/40 text-blue-300'
                : 'bg-white/5 border-white/10 text-white/50 hover:text-white/80'
            }`}
          >
            📦 Siparişlerim
            {pendingCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 bg-amber-400 text-slate-900 text-[10px] font-black w-4 h-4 rounded-full flex items-center justify-center">
                {pendingCount}
              </span>
            )}
          </button>

          {/* Asistanı Senkronize Et */}
          <button
            onClick={async () => {
              if (!confirm("Asistanı senkronize etmek istiyor musunuz?")) return
              setLoading(true)
              try {
                const setupCall = httpsCallable(functions, 'setupUserAgent')
                const res = await setupCall({ type: 'customer', name: profile?.name || 'Kullanıcı', description: '' })
                await updateDoc(doc(db, 'users', profile.uid), {
                  assistantId: res.data.assistantId,
                  threadId: res.data.threadId
                })
                alert('Asistan güncellendi!')
                setMessages([{ id: Date.now().toString(), role: 'assistant', content: 'Asistan güncellendi! Yeniden başlayabiliriz.' }])
              } catch (e) {
                alert('Hata: ' + e.message)
              } finally {
                setLoading(false)
              }
            }}
            disabled={loading}
            className="text-xs bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 px-3 py-1.5 rounded-lg border border-blue-500/20 transition-all hidden sm:block"
          >
            Asistanı Senkronize Et 🗘
          </button>

          <Link to="/profile" className="text-xs text-white/40 hover:text-white/70 border border-white/10 hover:border-white/20 px-3 py-1.5 rounded-lg transition-all hidden sm:flex items-center gap-1">
            {profile?.name || user?.email}
          </Link>
          <button
            onClick={() => setShowLogout(true)}
            className="text-xs text-white/40 hover:text-white/70 border border-white/10 hover:border-white/20 px-3 py-1.5 rounded-lg transition-all"
          >
            Çıkış
          </button>
        </div>
      </header>

      {/* Sipariş Takip Paneli */}
      {showOrders && (
        <div className="border-b border-white/10 bg-white/3 px-6 py-4">
          <h3 className="text-white/60 text-xs font-semibold uppercase tracking-wider mb-3">📦 Siparişlerim</h3>
          {orders.length === 0 ? (
            <p className="text-white/30 text-sm">Henüz sipariş bulunmuyor.</p>
          ) : (
            <div className="flex gap-3 overflow-x-auto pb-1">
              {orders.slice(0, 8).map(o => {
                const st = ORDER_STATUS[o.status] || ORDER_STATUS.pending
                return (
                  <div key={o.id} className="shrink-0 bg-white/5 border border-white/10 rounded-xl px-4 py-3 min-w-[200px]">
                    <div className={`text-xs font-semibold mb-1 ${st.color}`}>{st.icon} {st.label}</div>
                    <div className="text-white text-sm font-medium truncate">
                      {o.items?.map(i => `${i.quantity || 1}x ${i.name}`).join(', ')}
                    </div>
                    <div className="text-white/30 text-xs mt-1">{o.merchantName} • {formatDate(o.createdAt)}</div>
                    {o.status === 'pending' && (
                      <button
                        onClick={() => handleCancelOrder(o.id)}
                        disabled={cancelLoading === o.id}
                        className="mt-2 text-xs text-red-400/70 hover:text-red-400 transition-colors disabled:opacity-50"
                      >
                        {cancelLoading === o.id ? '⏳' : '🚫'} İptal Et
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Main Chat Layout */}
      <main className="flex-1 max-w-4xl w-full mx-auto p-4 md:p-6 flex flex-col">
        <div className="flex flex-col bg-white/5 border border-white/10 rounded-2xl overflow-hidden shadow-2xl h-[calc(100vh-160px)]">
          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {messages.map(m => (
              <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-5 py-3.5 text-sm leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/20'
                    : m.role === 'system'
                    ? 'bg-red-500/20 border border-red-500/30 text-red-200'
                    : m.role === 'system-info'
                    ? m.status === 'accepted'
                      ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-medium'
                      : m.status === 'rejected'
                      ? 'bg-red-500/15 border border-red-500/30 text-red-300 font-medium'
                      : 'bg-blue-500/15 border border-blue-500/30 text-blue-300 font-medium'
                    : 'bg-white/10 border border-white/10 text-white'
                }`}>
                  {m.content}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex justify-start">
                <div className="bg-white/5 border border-white/10 text-white/50 rounded-2xl px-5 py-3.5 text-sm flex gap-2 items-center">
                  <div className="w-1.5 h-1.5 bg-white/40 rounded-full animate-bounce" />
                  <div className="w-1.5 h-1.5 bg-white/40 rounded-full animate-bounce delay-75" />
                  <div className="w-1.5 h-1.5 bg-white/40 rounded-full animate-bounce delay-150" />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Area */}
          <form onSubmit={handleSend} className="p-4 bg-black/20 border-t border-white/10">
            <div className="relative flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={e => setInput(e.target.value)}
                placeholder="Örn: 2 porsiyon kebap sipariş etmek istiyorum..."
                disabled={loading}
                className="w-full bg-white/5 border border-white/20 text-white placeholder-white/30 rounded-xl pl-4 pr-14 py-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 transition-all"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="absolute right-2 text-white bg-blue-600 hover:bg-blue-500 p-2.5 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              >
                ➔
              </button>
            </div>
            <p className="text-center mt-3 text-[11px] text-white/30">
              Ulak AI, sizin için en uygun işletmeleri bulur ve sipariş sürecini yönetir.
            </p>
          </form>
        </div>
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
