import React, { useState } from 'react'
import { createUserWithEmailAndPassword } from 'firebase/auth'
import { doc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore'
import { auth, db, functions } from '../../firebase'
import { httpsCallable } from 'firebase/functions'
import { Link, useNavigate } from 'react-router-dom'

const USER_TYPES = [
  {
    id: 'customer',
    label: 'Müşteri',
    icon: '🛍️',
    desc: 'AI ajanınla sipariş ver, rezervasyon yaptır, randevu oluştur',
  },
  {
    id: 'merchant',
    label: 'İşletme',
    icon: '🏪',
    desc: 'Müşterilerine AI ile hizmet sun, talepleri yönet',
  },
  {
    id: 'courier',
    label: 'Kurye',
    icon: '🚴',
    desc: 'Siparişleri teslim et, teslimat sürecini yönet',
  },
]

const AUTH_ERRORS = {
  'auth/email-already-in-use': 'Bu e-posta zaten kayıtlı.',
  'auth/weak-password': 'Şifre en az 6 karakter olmalı.',
  'auth/invalid-email': 'Geçersiz e-posta adresi.',
}

export default function RegisterPage() {
  const [step, setStep] = useState(1) // 1: tip seç, 2: form doldur
  const [userType, setUserType] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  const handleRegister = async (e) => {
    e.preventDefault()
    if (!userType) return
    setError('')
    setLoading(true)
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password)
      const uid = cred.user.uid

      // Firestore'a kullanıcı profili yaz
      const profileData = {
        uid,
        name,
        email,
        type: userType,
        createdAt: serverTimestamp(),
        assistantId: null,
        threadId: null,
      }
      await setDoc(doc(db, 'users', uid), profileData)

      // Müşteri ise: asistanı hemen oluştur ve Firestore'a kaydet
      if (userType === 'customer') {
        try {
          const setupCall = httpsCallable(functions, 'setupUserAgent')
          const res = await setupCall({ type: 'customer', name })
          await updateDoc(doc(db, 'users', uid), {
            assistantId: res.data.assistantId,
            threadId: res.data.threadId,
          })
        } catch (agentErr) {
          console.warn('Asistan kurulumu ertelendi:', agentErr.message)
          // Asistan kurulumu başarısız olsa bile kaydı tamamla
        }
        navigate('/')
      } else if (userType === 'courier') {
        // Kurye → doğrudan dashboard'a yönlendir
        navigate('/')
      } else {
        // İşletme → mağaza kurulum adımına yönlendir (asistan orada kurulur)
        navigate('/merchant/setup')
      }
    } catch (err) {
      setError(AUTH_ERRORS[err.code] || 'Bir hata oluştu: ' + err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-lg">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 bg-blue-500 rounded-2xl mb-3 shadow-lg shadow-blue-500/30">
            <span className="text-xl font-black text-white">U</span>
          </div>
          <h1 className="text-2xl font-black text-white">ULAK'a Katıl</h1>
        </div>

        <div className="bg-white/5 backdrop-blur border border-white/10 rounded-2xl p-8 shadow-2xl">

          {/* Adım 1: Kullanıcı Tipi */}
          {step === 1 && (
            <div>
              <h2 className="text-lg font-bold text-white mb-1">Seni tanıyalım</h2>
              <p className="text-white/50 text-sm mb-6">Aşağıdakilerden birini seç</p>

              <div className="space-y-3">
                {USER_TYPES.map(t => (
                  <button
                    key={t.id}
                    onClick={() => setUserType(t.id)}
                    className={`w-full flex items-center gap-4 px-5 py-4 rounded-xl border transition-all text-left ${
                      userType === t.id
                        ? 'border-blue-400 bg-blue-500/20 shadow-lg shadow-blue-500/10'
                        : 'border-white/10 bg-white/5 hover:border-white/20 hover:bg-white/10'
                    }`}
                  >
                    <span className="text-2xl">{t.icon}</span>
                    <div>
                      <div className="font-semibold text-white">{t.label}</div>
                      <div className="text-xs text-white/50">{t.desc}</div>
                    </div>
                    {userType === t.id && (
                      <span className="ml-auto text-blue-400 text-lg">✓</span>
                    )}
                  </button>
                ))}
              </div>

              <button
                onClick={() => setStep(2)}
                disabled={!userType}
                className="w-full mt-6 bg-blue-500 hover:bg-blue-400 text-white font-semibold py-3 rounded-xl transition-all disabled:opacity-30 disabled:cursor-not-allowed shadow-lg shadow-blue-500/30"
              >
                Devam Et →
              </button>
            </div>
          )}

          {/* Adım 2: Form */}
          {step === 2 && (
            <form onSubmit={handleRegister}>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="text-white/40 hover:text-white/70 text-sm mb-4 flex items-center gap-1 transition-colors"
              >
                ← Geri
              </button>

              <h2 className="text-lg font-bold text-white mb-1">
                {USER_TYPES.find(t => t.id === userType)?.icon}{' '}
                {USER_TYPES.find(t => t.id === userType)?.label} hesabı
              </h2>
              <p className="text-white/50 text-sm mb-6">Bilgilerini gir</p>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-blue-200 mb-1.5">Ad Soyad</label>
                  <input
                    type="text"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="Ahmet Yılmaz"
                    required
                    className="w-full bg-white/10 border border-white/20 text-white placeholder-white/30 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-blue-200 mb-1.5">E-posta</label>
                  <input
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="ornek@email.com"
                    required
                    className="w-full bg-white/10 border border-white/20 text-white placeholder-white/30 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-blue-200 mb-1.5">Şifre</label>
                  <input
                    type="password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="En az 6 karakter"
                    required
                    minLength={6}
                    className="w-full bg-white/10 border border-white/20 text-white placeholder-white/30 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                  />
                </div>
              </div>

              {error && (
                <div className="mt-4 bg-red-500/20 border border-red-500/30 text-red-300 text-sm px-4 py-3 rounded-xl">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-5 bg-blue-500 hover:bg-blue-400 text-white font-semibold py-3 rounded-xl transition-all disabled:opacity-50 shadow-lg shadow-blue-500/30"
              >
                {loading ? 'Hesap oluşturuluyor...' : 'Kayıt Ol'}
              </button>
            </form>
          )}

          <p className="text-center text-white/40 text-sm mt-6">
            Zaten hesabın var mı?{' '}
            <Link to="/login" className="text-blue-400 hover:text-blue-300 font-medium">
              Giriş Yap
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
