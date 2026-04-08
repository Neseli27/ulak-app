import React, { useState } from 'react'
import { doc, setDoc, serverTimestamp } from 'firebase/firestore'
import { db, auth, functions } from '../../firebase'
import { httpsCallable } from 'firebase/functions'
import { useAuth } from '../../context/AuthContext'
import { useNavigate } from 'react-router-dom'

export default function MerchantSetupPage() {
  const { user, setProfile } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({
    shopName: '',
    description: '', // Serbest metin — AI okuyacak
    address: '',
    phone: '',
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const set = (key, val) => setForm(prev => ({ ...prev, [key]: val }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (form.description.trim().length < 10) {
      setError('Lütfen faaliyetinizi biraz daha açıklayın.')
      return
    }
    setLoading(true)
    setError('')
    try {
      const merchantData = {
        uid: user.uid,
        shopName: form.shopName,
        description: form.description,
        address: form.address,
        phone: form.phone,
        isActive: true,
        createdAt: serverTimestamp(),
      }
      await setDoc(doc(db, 'merchants', user.uid), merchantData)
      // OpenAI Asistanı Kur
      const setupUserAgent = httpsCallable(functions, 'setupUserAgent')
      const agentResult = await setupUserAgent({
        type: 'merchant',
        name: user.displayName || 'İşletme',
        shopName: form.shopName,
        description: form.description
      })

      const updates = {
        shopName: form.shopName,
        description: form.description,
        assistantId: agentResult.data.assistantId,
        threadId: agentResult.data.threadId
      }

      // Ana profili güncelle
      await setDoc(doc(db, 'users', user.uid), updates, { merge: true })

      setProfile(prev => ({ ...prev, ...updates }))
      navigate('/merchant')
    } catch (err) {
      setError('Bir hata oluştu: ' + err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-lg">
        <div className="text-center mb-8">
          <div className="text-5xl mb-3">✨</div>
          <h1 className="text-2xl font-black text-white">İşletmeni Tanıt</h1>
          <p className="text-white/50 text-sm mt-1">
            AI ajanın bu bilgileri okuyarak müşterilerine hizmet verecek
          </p>
        </div>

        <div className="bg-white/5 backdrop-blur border border-white/10 rounded-2xl p-8 shadow-2xl">
          <form onSubmit={handleSubmit} className="space-y-5">

            {/* İşletme Adı */}
            <div>
              <label className="block text-sm font-medium text-blue-200 mb-1.5">
                İşletme / Hesap Adı
              </label>
              <input
                type="text"
                value={form.shopName}
                onChange={e => set('shopName', e.target.value)}
                placeholder="Örn: Ahmet'in Manavcısı, Salon Mira, 2. El Araç Merkezi..."
                required
                className="w-full bg-white/10 border border-white/20 text-white placeholder-white/30 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>

            {/* Faaliyet Alanı — Serbest Metin */}
            <div>
              <label className="block text-sm font-medium text-blue-200 mb-1.5">
                Ne sunuyorsun? <span className="text-white/30 font-normal">(AI ajanın okuyacak)</span>
              </label>
              <textarea
                value={form.description}
                onChange={e => set('description', e.target.value)}
                placeholder={`Örn:\n• Taze sebze ve meyve satıyorum, sipariş al, ayırtma yap\n• Kuaför salonuyum, randevu oluştur\n• 2016 model araç satıyorum, ilgilenen alıcıları yönlendir\n• Lokantayım, rezervasyon al, menü bilgisi ver`}
                required
                rows={5}
                className="w-full bg-white/10 border border-white/20 text-white placeholder-white/30 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 resize-none leading-relaxed"
              />
              <p className="text-white/30 text-xs mt-1.5">
                Ne kadar detaylı yazarsan, ajanın o kadar iyi hizmet verir
              </p>
            </div>

            {/* Adres */}
            <div>
              <label className="block text-sm font-medium text-blue-200 mb-1.5">
                Konum <span className="text-white/30 font-normal">(opsiyonel)</span>
              </label>
              <input
                type="text"
                value={form.address}
                onChange={e => set('address', e.target.value)}
                placeholder="Mahalle, ilçe, şehir — veya 'Online'"
                className="w-full bg-white/10 border border-white/20 text-white placeholder-white/30 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>

            {/* Telefon */}
            <div>
              <label className="block text-sm font-medium text-blue-200 mb-1.5">
                İletişim <span className="text-white/30 font-normal">(opsiyonel)</span>
              </label>
              <input
                type="tel"
                value={form.phone}
                onChange={e => set('phone', e.target.value)}
                placeholder="05XX XXX XX XX"
                className="w-full bg-white/10 border border-white/20 text-white placeholder-white/30 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>

            {error && (
              <div className="bg-red-500/20 border border-red-500/30 text-red-300 text-sm px-4 py-3 rounded-xl">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-blue-500 hover:bg-blue-400 text-white font-bold py-3 rounded-xl transition-all shadow-lg shadow-blue-500/30 disabled:opacity-50"
            >
              {loading ? 'Ajanın hazırlanıyor...' : 'Ajanımı Başlat →'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
