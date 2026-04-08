import React, { createContext, useContext, useState, useEffect } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import { doc, onSnapshot } from 'firebase/firestore'
import { auth, db } from '../firebase'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)         // Firebase Auth user
  const [profile, setProfile] = useState(null)   // Firestore profil (type, name vb.)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let profileUnsub = null;

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (firebaseUser) {
        setUser(firebaseUser)
        try {
          profileUnsub = onSnapshot(doc(db, 'users', firebaseUser.uid), (snap) => {
            if (snap.exists()) {
              setProfile(snap.data())
            } else {
              setProfile(null)
            }
            setLoading(false)
          }, (err) => {
            console.error("Firestore profil okuma hatası:", err)
            setProfile(null)
            setLoading(false)
          })
        } catch (err) {
          console.error("Firestore profil okuma hatası:", err)
          setProfile(null)
          setLoading(false)
        }
      } else {
        setUser(null)
        setProfile(null)
        setLoading(false)
        if (profileUnsub) {
          profileUnsub();
          profileUnsub = null;
        }
      }
    })
    return () => {
      unsubscribe();
      if (profileUnsub) profileUnsub();
    }
  }, [])

  return (
    <AuthContext.Provider value={{ user, profile, setProfile, loading }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
