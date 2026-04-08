import React from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'

import LoginPage from './pages/auth/LoginPage'
import RegisterPage from './pages/auth/RegisterPage'
import MerchantSetupPage from './pages/merchant/MerchantSetupPage'
import CustomerDashboard from './pages/customer/CustomerDashboard'
import MerchantDashboard from './pages/merchant/MerchantDashboard'
import MerchantProductsPage from './pages/merchant/MerchantProductsPage'
import MerchantOrdersPage from './pages/merchant/MerchantOrdersPage'
import CourierDashboard from './pages/courier/CourierDashboard'
import ProfilePage from './pages/shared/ProfilePage'
import NotFoundPage from './pages/shared/NotFoundPage'
import ErrorBoundary from './components/ErrorBoundary'


// Yükleniyor ekranı
function LoadingScreen({ message }) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 flex items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <div className="w-12 h-12 bg-blue-500 rounded-2xl flex items-center justify-center animate-pulse">
          <span className="text-xl font-black text-white">U</span>
        </div>
        <p className="text-white/50 text-sm animate-pulse">{message || 'Yükleniyor...'}</p>
      </div>
    </div>
  )
}

// Kullanıcı tipine göre doğru dashboard'a yönlendir
function RootRedirect() {
  const { user, profile, loading } = useAuth()

  if (loading) return <LoadingScreen />
  if (!user) return <Navigate to="/login" replace />

  // Profil oluşturma anında veri beklenir
  if (profile === null) return <LoadingScreen />

  // Esnaf henüz mağaza kurmamışsa kurulum sayfasına gönder
  if (profile.type === 'merchant' && !profile.shopName) {
    return <Navigate to="/merchant/setup" replace />
  }

  // Müşteri — asistanı kurulana kadar kısa yükeleniyor göster
  if (profile.type === 'customer' && !profile.assistantId) {
    return <LoadingScreen message="Kişisel asistanın hazırlanıyor..." />
  }

  switch (profile.type) {
    case 'customer': return <Navigate to="/customer" replace />
    case 'merchant': return <Navigate to="/merchant" replace />
    case 'courier':  return <Navigate to="/courier" replace />
    default:         return <Navigate to="/login" replace />
  }
}

// Giriş yapmamış kullanıcıyı engelle
function PrivateRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) return <LoadingScreen />
  return user ? children : <Navigate to="/login" replace />
}

// Rol bazlı rota koruması
function RoleRoute({ children, allowedRoles }) {
  const { user, profile, loading } = useAuth()
  if (loading) return <LoadingScreen />
  if (!user) return <Navigate to="/login" replace />
  if (!profile) return <LoadingScreen />
  if (!allowedRoles.includes(profile.type)) {
    return <Navigate to="/" replace />
  }
  return children
}

// Giriş yapmış kullanıcıyı auth sayfalarından uzaklaştır
function PublicOnlyRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) return <LoadingScreen />
  return user ? <Navigate to="/" replace /> : children
}

function AppRoutes() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/login"    element={<PublicOnlyRoute><LoginPage /></PublicOnlyRoute>} />
      <Route path="/register" element={<PublicOnlyRoute><RegisterPage /></PublicOnlyRoute>} />

      {/* Protected */}
      <Route path="/" element={<PrivateRoute><RootRedirect /></PrivateRoute>} />

      <Route path="/merchant/setup"
        element={<RoleRoute allowedRoles={['merchant']}><MerchantSetupPage /></RoleRoute>} />

      <Route path="/customer"
        element={<RoleRoute allowedRoles={['customer']}><CustomerDashboard /></RoleRoute>} />

      <Route path="/merchant"
        element={<RoleRoute allowedRoles={['merchant']}><MerchantDashboard /></RoleRoute>} />

      <Route path="/merchant/products"
        element={<RoleRoute allowedRoles={['merchant']}><MerchantProductsPage /></RoleRoute>} />

      <Route path="/merchant/orders"
        element={<RoleRoute allowedRoles={['merchant']}><MerchantOrdersPage /></RoleRoute>} />

      <Route path="/courier"
        element={<RoleRoute allowedRoles={['courier']}><CourierDashboard /></RoleRoute>} />

      {/* Profil — herkes erişebilir */}
      <Route path="/profile"
        element={<PrivateRoute><ProfilePage /></PrivateRoute>} />

      {/* 404 */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ErrorBoundary>
          <AppRoutes />
        </ErrorBoundary>
      </AuthProvider>
    </BrowserRouter>
  )
}
