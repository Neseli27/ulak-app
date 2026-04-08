import React, { useState, useRef, useEffect } from 'react'
import { functions, storage, db } from '../../firebase'
import { httpsCallable } from 'firebase/functions'
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage'
import { collection, query, where, orderBy, onSnapshot, writeBatch, doc, serverTimestamp, deleteDoc, updateDoc, addDoc } from 'firebase/firestore'
import { useAuth } from '../../context/AuthContext'
import { Link } from 'react-router-dom'

export default function MerchantProductsPage() {
  const { profile } = useAuth()
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      content: `Merhaba! Ben senin AI asistanınım. Sunmak istediğin ürünleri, hizmetleri veya randevu saatlerini bana yazabilirsin. Senin için kataloğunu düzenleyeceğim.`
    }
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [file, setFile] = useState(null)
  const [offerings, setOfferings] = useState([])
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingItem, setEditingItem] = useState(null)
  const [formData, setFormData] = useState({ title: '', price: '', category: '', description: '' })
  
  const messagesEndRef = useRef(null)
  const fileInputRef = useRef(null)

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [messages])

  const handleClearCatalog = async () => {
    if (!confirm('Kataloğunuzdaki TÜM ürünler silinecek. Onaylıyor musunuz?')) return;
    setLoading(true);
    try {
      const batch = writeBatch(db);
      offerings.forEach(item => {
        batch.delete(doc(db, 'offerings', item.id));
      });
      await batch.commit();
      alert('Katalog başarıyla temizlendi.');
    } catch (err) {
      console.error('Katalog temizleme hatası:', err);
      alert('Temizleme sırasında bir hata oluştu: ' + err.message);
    } finally {
      setLoading(false);
    }
  }

  const handleOpenModal = (item = null) => {
    if (item) {
      setEditingItem(item)
      setFormData({
        title: item.title || '',
        price: item.price || '',
        category: item.category || 'Genel',
        description: item.description || ''
      })
    } else {
      setEditingItem(null)
      setFormData({ title: '', price: '', category: 'Genel', description: '' })
    }
    setIsModalOpen(true)
  }

  const handleCloseModal = () => {
    setIsModalOpen(false)
    setEditingItem(null)
  }

  const handleSaveItem = async (e) => {
    e.preventDefault()
    if (!formData.title.trim() || !formData.price.trim()) return
    
    setLoading(true)
    try {
      if (editingItem) {
        await updateDoc(doc(db, 'offerings', editingItem.id), {
          ...formData,
          updatedAt: serverTimestamp()
        })
      } else {
        await addDoc(collection(db, 'offerings'), {
          userId: profile.uid,
          ...formData,
          updatedAt: serverTimestamp()
        })
      }
      handleCloseModal()
    } catch (err) {
      console.error('Kaydetme hatası:', err)
      alert('Ürün kaydedilirken hata oluştu.')
    } finally {
      setLoading(false)
    }
  }

  const handleDeleteItem = async (id) => {
    if (!confirm('Bu ürünü silmek istediğinize emin misiniz?')) return
    setLoading(true)
    try {
      await deleteDoc(doc(db, 'offerings', id))
    } catch (err) {
      console.error('Silme hatası:', err)
      alert('Ürün silinirken hata oluştu.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!profile?.uid) return
    
    const q = query(
      collection(db, 'offerings'),
      where('userId', '==', profile.uid),
      orderBy('updatedAt', 'desc')
    )
    
    const unsub = onSnapshot(q, (snapshot) => {
      const items = []
      snapshot.forEach(doc => {
        items.push({ id: doc.id, ...doc.data() })
      })
      setOfferings(items)
    })
    
    return () => unsub()
  }, [profile?.uid])

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0]
      const MAX_SIZE = 10 * 1024 * 1024 // 10 MB
      if (selectedFile.size > MAX_SIZE) {
        alert('Dosya boyutu 10 MB\'dan büyük olamaz.')
        e.target.value = ''
        return
      }
      setFile(selectedFile)
    }
  }

  const handleSend = async (e) => {
    e.preventDefault()
    if ((!input.trim() && !file) || loading) return

    const userMsg = input.trim() || 'Ekteki dosyayı incele.'
    setInput('')
    setMessages(prev => [...prev, { id: Date.now().toString(), role: 'user', content: userMsg, fileName: file?.name }])
    
    setLoading(true)
    try {
      let fileUrl = null
      let fileName = null

      if (file) {
        const storageRef = ref(storage, `chat_files/${profile.uid}/${Date.now()}_${file.name}`)
        const snapshot = await uploadBytes(storageRef, file)
        fileUrl = await getDownloadURL(snapshot.ref)
        fileName = file.name
        setFile(null) // Dosyayı temizle
      }

      const chatCall = httpsCallable(functions, 'chatWithAgent')
      const result = await chatCall({ 
        message: userMsg,
        assistantId: profile?.assistantId,
        threadId: profile?.threadId,
        fileUrl,
        fileName
      })
      
      // Frontend veritabanına doğrudan yazmayı bıraktık (otomatik ekleme kapalı)
      // Bunun yerine özel bir UI mesajı (yeni ürün onay durumu) oluşturuyoruz
      if (result.data.newCatalogItems && result.data.newCatalogItems.length > 0) {
        setMessages(prev => [
          ...prev, 
          { 
            id: Date.now().toString() + 'proposal', 
            role: 'system-action', 
            content: 'Önerilen ürünleri kataloğa eklemek onayınızı bekliyor.',
            proposedItems: result.data.newCatalogItems
          }
        ])
      }
      
      setMessages(prev => [
        ...prev, 
        { id: Date.now().toString() + 'a', role: 'assistant', content: result.data.response }
      ])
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

  const handleApproveItems = async (items, msgId) => {
    setLoading(true)
    try {
      const batch = writeBatch(db);
      items.forEach(item => {
        const docRef = doc(collection(db, 'offerings'));
        batch.set(docRef, {
          userId: profile.uid,
          title: item.item_name,
          price: String(item.price),
          category: item.category || 'Genel',
          description: item.description || '',
          updatedAt: serverTimestamp()
        });
      });
      await batch.commit();
      
      // Mesajın durumunu güncelleyelim (eklendi olarak)
      setMessages(prev => prev.map(m => 
        m.id === msgId ? { ...m, content: 'Ürünler başarıyla kataloğa eklendi. ✅', proposedItems: null } : m
      ))
    } catch (dbErr) {
      console.error("Katalog güncellenemedi:", dbErr);
      alert('Kataloga eklerken sorun oluştu: ' + dbErr.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 flex flex-col">
      {/* Header */}
      <header className="bg-white/5 border-b border-white/10 px-6 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link to="/merchant" className="text-white/40 hover:text-white/70 transition-colors">
            ← Geri
          </Link>
          <div>
            <div className="font-bold text-white text-sm">Hizmet & Ürün Yönetimi</div>
            <div className="text-emerald-400 text-xs">AI Asistan Devrede</div>
          </div>
        </div>
        <button 
          onClick={async () => {
            if(!confirm("Bu işlem mevcut AI asistanınızı yeni yeteneklerle (Dosya Yükleme & Katalog) güncelleyecektir. Devam edilsin mi?")) return;
            setLoading(true);
            try {
              const setupCall = httpsCallable(functions, 'setupUserAgent');
              const res = await setupCall({
                type: 'merchant',
                name: profile?.name || 'Kullanıcı',
                shopName: profile?.shopName || 'İşletme',
                description: profile?.description || ''
              });
              // Firestore güncellemeyi App.jsx yakalayacak
              updateDoc(doc(db, 'users', profile.uid), {
                  assistantId: res.data.assistantId,
                  threadId: res.data.threadId
                });
              
              alert('Asistan başarıyla güncellendi!');
              setMessages([{ id: Date.now().toString(), role: 'assistant', content: 'Asistan güncellendi! Yeniden başlayabiliriz.' }]);
            } catch(e) {
              alert('Hata: ' + e.message);
            } finally {
              setLoading(false);
            }
          }}
          disabled={loading}
          className="text-xs bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 px-3 py-1.5 rounded-lg border border-emerald-500/20 transition-all"
        >
          Asistanı Senkronize Et 🗘
        </button>
      </header>

      {/* Main Layout: Sol Chat, Sağ Katalog Özeti */}
      <main className="flex-1 max-w-6xl w-full mx-auto p-4 md:p-6 grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* Chat Alanı */}
        <div className="md:col-span-2 flex flex-col bg-white/5 border border-white/10 rounded-2xl overflow-hidden h-[calc(100vh-120px)] shadow-2xl">
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {messages.map(m => (
              <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[80%] rounded-2xl px-5 py-3.5 text-sm leading-relaxed ${
                  m.role === 'user' 
                    ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20' 
                    : m.role === 'system'
                    ? 'bg-red-500/20 border border-red-500/30 text-red-200'
                    : m.role === 'system-action'
                    ? 'bg-amber-500/10 border border-amber-500/30 text-amber-200 w-full mb-2'
                    : 'bg-white/10 border border-white/10 text-white'
                }`}>
                  {m.fileName && (
                    <div className="mb-2 p-2 bg-black/20 rounded-lg text-xs flex items-center gap-2">
                      <span>📄</span>
                      <span className="truncate">{m.fileName}</span>
                    </div>
                  )}
                  {m.content}
                  
                  {/* Önerilen Ürünler Onay Arayüzü */}
                  {m.proposedItems && (
                    <div className="mt-4 border-t border-white/10 pt-4">
                      <div className="text-xs font-semibold mb-2 text-white/70">Eklenecek Ürünler:</div>
                      <div className="space-y-2 mb-4 max-h-[150px] overflow-y-auto pr-2">
                        {m.proposedItems.map((pi, idx) => (
                          <div key={idx} className="bg-black/20 rounded md:px-3 px-2 py-2 text-xs flex justify-between items-center text-white">
                            <span>{pi.item_name} <span className="opacity-50 mx-1">({pi.category})</span></span>
                            <span className="font-bold text-emerald-400 shrink-0 ml-2">{pi.price}</span>
                          </div>
                        ))}
                      </div>
                      <button
                        onClick={() => handleApproveItems(m.proposedItems, m.id)}
                        disabled={loading}
                        className="w-full bg-emerald-500/20 hover:bg-emerald-500/40 text-emerald-400 border border-emerald-500/30 font-bold py-2 rounded-lg text-sm transition-all"
                      >
                        ✅ Kataloğa Ekle ({m.proposedItems.length} ürün)
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="bg-white/5 border border-white/10 text-white/50 rounded-2xl px-5 py-3.5 text-sm flex gap-2 items-center">
                  <div className="w-1.5 h-1.5 bg-white/40 rounded-full animate-bounce"></div>
                  <div className="w-1.5 h-1.5 bg-white/40 rounded-full animate-bounce delay-75"></div>
                  <div className="w-1.5 h-1.5 bg-white/40 rounded-full animate-bounce delay-150"></div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <form onSubmit={handleSend} className="p-4 bg-black/20 border-t border-white/10">
            {file && (
              <div className="mb-3 flex items-center gap-2 bg-white/5 border border-white/10 rounded-xl px-4 py-2 text-sm text-white/80 w-fit">
                <span>📄</span>
                <span className="truncate max-w-[200px]">{file.name}</span>
                <button type="button" onClick={() => setFile(null)} className="ml-2 text-red-400 hover:text-red-300">
                  ✕
                </button>
              </div>
            )}
            <div className="relative flex items-center gap-2">
              <input 
                type="file" 
                ref={fileInputRef} 
                onChange={handleFileChange} 
                className="hidden" 
                accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={loading}
                className="text-white/50 hover:text-white bg-white/5 hover:bg-white/10 p-3.5 rounded-xl disabled:opacity-50 transition-all border border-white/10"
                title="Dosya Ekle"
              >
                📎
              </button>
              <input
                type="text"
                value={input}
                onChange={e => setInput(e.target.value)}
                placeholder="Örn: 5 porsiyon Adana kebap ekle, fiyatı 200 TL / Bugün saat 15:00 randevusu boş..."
                disabled={loading}
                className="w-full bg-white/5 border border-white/20 text-white placeholder-white/30 rounded-xl pl-4 pr-14 py-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:opacity-50 transition-all"
              />
              <button
                type="submit"
                disabled={loading || (!input.trim() && !file)}
                className="absolute right-2 text-white bg-emerald-500 hover:bg-emerald-400 p-2.5 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              >
                ➔
              </button>
            </div>
          </form>
        </div>

        {/* Katalog Önizleme / Placeholder */}
        <div className="hidden md:block">
          <div className="bg-white/5 border border-white/10 rounded-2xl p-6 h-full shadow-2xl flex flex-col">
            <div className="flex justify-between items-start mb-4">
              <div>
                <div className="flex items-center gap-3 mb-4">
                  <div className="text-3xl">📚</div>
                  <button
                    onClick={() => handleOpenModal()}
                    className="bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold px-3 py-1.5 rounded-lg transition-all"
                  >
                    + Yeni Ekle
                  </button>
                </div>
                <h3 className="font-bold text-white mb-1">Kataloğunuz</h3>
                <p className="text-white/40 text-sm">Müşterilerin gördüğü güncel liste</p>
              </div>
              {offerings.length > 0 && (
                <button
                  onClick={handleClearCatalog}
                  disabled={loading}
                  className="text-xs text-red-400 bg-red-500/10 hover:bg-red-500/20 px-3 py-1.5 rounded-lg border border-red-500/20 transition-all mt-6"
                >
                  Tümünü Sil
                </button>
              )}
            </div>
            
            <div className="flex-1 overflow-y-auto pr-2 space-y-3">
              {offerings.length === 0 ? (
                <div className="border border-white/5 bg-black/20 rounded-xl p-4 text-center">
                  <p className="text-white/30 text-xs">
                    Kataloğunuz boş. AI asistanınıza ürünlerinizi eklemesini söyleyin.
                  </p>
                </div>
              ) : (
                offerings.map(item => (
                  <div key={item.id} className="bg-white/5 border border-white/10 rounded-xl p-3 group relative">
                    <div className="flex justify-between items-start mb-1 gap-2">
                      <div className="font-medium text-sm text-emerald-100 break-words">{item.title}</div>
                      <div className="text-xs font-bold text-emerald-400 bg-emerald-500/20 px-2 py-1 rounded shrink-0">{item.price}</div>
                    </div>
                    {item.description && (
                      <p className="text-[11px] text-white/50 mb-2 leading-relaxed">
                        {item.description}
                      </p>
                    )}
                    <div className="flex justify-between items-center text-[10px] text-white/40 mt-2">
                      <span className="bg-white/10 px-2 py-0.5 rounded-full">{item.category}</span>
                      <span>{item.updatedAt?.toDate ? item.updatedAt.toDate().toLocaleTimeString('tr-TR', {hour: '2-digit', minute:'2-digit'}) : 'Az önce'}</span>
                    </div>
                    
                    {/* Hover Aksiyonları */}
                    <div className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity flex gap-1 bg-slate-900 border border-white/10 rounded-lg p-1 shadow-lg">
                      <button 
                        onClick={() => handleOpenModal(item)}
                        className="p-1 text-blue-400 hover:bg-blue-500/20 rounded"
                        title="Düzenle"
                      >
                        ✏️
                      </button>
                      <button 
                        onClick={() => handleDeleteItem(item.id)}
                        className="p-1 text-red-400 hover:bg-red-500/20 rounded"
                        title="Sil"
                      >
                        🗑️
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

      </main>

      {/* Ürün Ekle/Düzenle Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 transition-opacity">
          <div className="bg-slate-900 border border-white/10 rounded-2xl p-6 w-full max-w-md shadow-2xl scale-100 transition-transform">
            <h2 className="text-xl font-bold text-white mb-6">
              {editingItem ? 'Ürünü Düzenle' : 'Yeni Ürün Ekle'}
            </h2>
            <form onSubmit={handleSaveItem} className="space-y-4">
              <div>
                <label className="block text-xs text-white/50 mb-1">Ürün / Hizmet Adı *</label>
                <input 
                  type="text" 
                  required
                  value={formData.title}
                  onChange={e => setFormData({...formData, title: e.target.value})}
                  className="w-full bg-black/20 border border-white/10 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                  placeholder="Örn: Adana Kebap"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-white/50 mb-1">Fiyat *</label>
                  <input 
                    type="text" 
                    required
                    value={formData.price}
                    onChange={e => setFormData({...formData, price: e.target.value})}
                    className="w-full bg-black/20 border border-white/10 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                    placeholder="Örn: 250 TL"
                  />
                </div>
                <div>
                  <label className="block text-xs text-white/50 mb-1">Kategori</label>
                  <input 
                    type="text" 
                    value={formData.category}
                    onChange={e => setFormData({...formData, category: e.target.value})}
                    className="w-full bg-black/20 border border-white/10 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                    placeholder="Örn: Yemekler"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-white/50 mb-1">Açıklama (İsteğe bağlı)</label>
                <textarea 
                  rows="3"
                  value={formData.description}
                  onChange={e => setFormData({...formData, description: e.target.value})}
                  className="w-full bg-black/20 border border-white/10 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 resize-none"
                  placeholder="Ürün içerik veya detaylarını yazın... Asistan bu alanı okuyup müşteriye önerebilir."
                ></textarea>
              </div>
              <div className="pt-4 flex justify-end gap-3">
                <button 
                  type="button" 
                  onClick={handleCloseModal}
                  disabled={loading}
                  className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white/50 hover:text-white transition-colors disabled:opacity-50"
                >
                  İptal
                </button>
                <button 
                  type="submit" 
                  disabled={loading}
                  className="bg-emerald-500 hover:bg-emerald-400 text-white px-6 py-2.5 rounded-xl text-sm font-bold shadow-lg shadow-emerald-500/20 transition-all disabled:opacity-50"
                >
                  {loading ? 'Kaydediliyor...' : 'Kaydet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
