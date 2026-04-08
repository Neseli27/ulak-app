import React, { useState } from 'react'
import { doc, updateDoc } from 'firebase/firestore'
import { updatePassword, EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth'
import { auth, db } from '../../firebase'
import { useAuth } from '../../context/AuthContext'
import { Link, useNavigate } from 'react-router-dom'

export default function ProfilePage() {
  const { user, profile, setProfile } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState(profile?.name || '')
  const [phone, setPhone] = useState(profile?.phone || '')
  const [address, setAddress] = useState(profile?.address || '')
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState('')
  const [error, setError] = useState('')

  // Şifre değişikliği
  const [showPasswordForm, setShowPasswordForm] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [passwordLoading, setPasswordLoading] = useState(false)

  const handleSaveProfile = async (e) => {
    e.preventDefault()
    if (!name.trim()) return setError('Ad Soyad boş olamaz.')
    setLoading(true)
    setError('')
    setSuccess('')
    try {
      const updates = { name: name.trim(), phone: phone.trim(), address: address.trim() }
      await updateDoc(doc(db, 'users', user.uid), updates)
      setProfile(prev => ({ ...prev, ...updates }))
      setSuccess('Profil güncellendi.')
    } catch (err) {
      setError('Güncelleme hatası: ' + err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleChangePassword = async (e) => {
    e.preventDefault()
    if (newPassword.length < 6) return setError('Yeni şifre en az 6 karakter olmalı.')
    setPasswordLoading(true)
    setError('')
    setSuccess('')
    try {
      const credential = EmailAuthProvider.credential(user.email, currentPassword)
      await reauthenticateWithCredential(user, credential)
      await updatePassword(user, newPassword)
      setSuccess('Şifre başarıyla değiştirildi.')
      setShowPasswordForm(false)
      setCurrentPassword('')
      setNewPassword('')
    } catch (err) {
      if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
        setError('Mevcut şifre yanlış.')
      } else {
        setError('Şifre değiştirme hatası: ' + err.message)
      }
    } finally {
      setPasswordLoading(false)
    }
  }

  const backPath = profile?.type === 'merchant' ? '/merchant'
                 : profile?.type === 'courier' ? '/courier'
                 : '/customer'

  const ROLE_LABELS = {
    customer: 'Müşteri',
    merchant: 'İşletme',
    courier: 'Kurye'
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900">
      <header className="border-b border-white/10 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link to={backPath} className="text-white/40 hover:text-white/70 transition-colors text-sm">← Geri</Link>
          <span className="text-white/20">|</span>
          <span className="font-bold text-white text-sm">Profil Ayarları</span>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 py-8">
        <div className="bg-white/5 border border-white/10 rounded-2xl p-6 shadow-2xl">
          <div className="text-center mb-6">
            <div className="w-16 h-16 bg-blue-500/20 border border-blue-500/30 rounded-full flex items-center justify-center mx-auto mb-3">
              <span className="text-2xl">{profile?.type === 'merchant' ? '🏪' : profile?.type === 'courier' ? '🚴' : '🛍️'}</span>
            </div>
            <h2 className="text-lg font-bold text-white">{profile?.name}</h2>
            <p className="text-white/40 text-sm">{profile?.email} — {ROLE_LABELS[profile?.type] || profile?.type}</p>
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div>
              <label className="block text-xs text-white/50 mb-1">Ad Soyad</label>
              <input
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                required
                className="w-full bg-white/10 border border-white/20 text-white rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>
            <div>
              <label className="block text-xs text-white/50 mb-1">Telefon</label>
              <input
                type="tel"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                placeholder="05XX XXX XX XX"
                className="w-full bg-white/10 border border-white/20 text-white placeholder-white/30 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>
            <div>
              <label className="block text-xs text-white/50 mb-1">Adres</label>
              <input
                type="text"
                value={address}
                onChange={e => setAddress(e.target.value)}
                placeholder="Mahalle, ilçe, şehir"
                className="w-full bg-white/10 border border-white/20 text-white placeholder-white/30 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>

            {success && (
              <div className="bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-sm px-4 py-3 rounded-xl">
                {success}
              </div>
            )}
            {error && (
              <div className="bg-red-500/20 border border-red-500/30 text-red-300 text-sm px-4 py-3 rounded-xl">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-blue-500 hover:bg-blue-400 text-white font-semibold py-3 rounded-xl transition-all shadow-lg shadow-blue-500/30 disabled:opacity-50"
            >
              {loading ? 'Kaydediliyor...' : 'Profili Güncelle'}
            </button>
          </form>

          {/* Şifre Değişikliği */}
          <div className="mt-6 border-t border-white/10 pt-6">
            {!showPasswordForm ? (
              <button
                onClick={() => setShowPasswordForm(true)}
                className="w-full text-sm text-white/50 hover:text-white/80 border border-white/10 hover:border-white/20 py-2.5 rounded-xl transition-all"
              >
                🔒 Şifre Değiştir
              </button>
            ) : (
              <form onSubmit={handleChangePassword} className="space-y-3">
                <h3 className="text-sm font-semibold text-white mb-2">Şifre Değiştir</h3>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={e => setCurrentPassword(e.target.value)}
                  placeholder="Mevcut şifre"
                  required
                  className="w-full bg-white/10 border border-white/20 text-white placeholder-white/30 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                />
                <input
                  type="password"
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="Yeni şifre (min. 6 karakter)"
                  required
                  minLength={6}
                  className="w-full bg-white/10 border border-white/20 text-white placeholder-white/30 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => { setShowPasswordForm(false); setCurrentPassword(''); setNewPassword('') }}
                    className="flex-1 text-sm text-white/50 hover:text-white/70 py-2.5 rounded-xl border border-white/10 transition-all"
                  >
                    İptal
                  </button>
                  <button
                    type="submit"
                    disabled={passwordLoading}
                    className="flex-1 bg-blue-500 hover:bg-blue-400 text-white text-sm font-semibold py-2.5 rounded-xl transition-all disabled:opacity-50"
                  >
                    {passwordLoading ? 'Değiştiriliyor...' : 'Şifreyi Değiştir'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
