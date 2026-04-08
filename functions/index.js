const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const { OpenAI, toFile } = require("openai");

admin.initializeApp();
const db = admin.firestore();

const getOpenAIClient = () => {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OpenAI API Key is missing. Please set OPENAI_API_KEY environment variable.");
  }
  return new OpenAI({ apiKey });
};

// ─── Yardımcı: Input sanitize ──────────────────────────────────
function sanitizeString(str, maxLen = 1000) {
  if (typeof str !== 'string') return '';
  return str.trim().slice(0, maxLen);
}

function validateEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// ─── Yardımcı: Basit rate limiting (Firestore tabanlı) ─────────
async function checkRateLimit(uid, action, maxRequests = 30, windowMs = 60000) {
  const now = Date.now();
  const windowStart = now - windowMs;
  const ref = db.collection('rateLimits').doc(`${uid}_${action}`);

  const snap = await ref.get();
  if (snap.exists) {
    const data = snap.data();
    // Pencere dışındaki istekleri temizle
    const recentRequests = (data.timestamps || []).filter(t => t > windowStart);
    if (recentRequests.length >= maxRequests) {
      throw new HttpsError("resource-exhausted", "Çok fazla istek gönderdiniz. Lütfen biraz bekleyin.");
    }
    await ref.set({ timestamps: [...recentRequests, now] });
  } else {
    await ref.set({ timestamps: [now] });
  }
}

// ─────────────────────────────────────────────────────────────────
// 1. setupUserAgent — Kullanıcı kaydında asistan + thread oluştur
// ─────────────────────────────────────────────────────────────────
exports.setupUserAgent = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Giriş yapmalısınız.");

  // Rate limiting: 5 istek / dakika
  await checkRateLimit(uid, 'setup', 5, 60000);

  const { type, name, shopName, description } = request.data;

  // Validasyon
  const validTypes = ['customer', 'merchant'];
  if (!validTypes.includes(type)) {
    throw new HttpsError("invalid-argument", "Geçersiz kullanıcı tipi.");
  }
  const cleanName = sanitizeString(name, 100);
  const cleanShopName = sanitizeString(shopName, 100);
  const cleanDescription = sanitizeString(description, 2000);

  if (!cleanName && type === 'customer') {
    throw new HttpsError("invalid-argument", "İsim zorunludur.");
  }

  const openai = getOpenAIClient();

  let instructions = "";
  let asstName = "";
  let tools = [];

  if (type === "customer") {
    asstName = `${cleanName} Müşteri Ajanı`;
    instructions = `Sen bir müşteri sipariş asistanısın. Kullanıcının isteklerini (sipariş, rezervasyon, randevu vb.) anlar ve yardımcı olursun.

Kullanıcı bir şey istemişse, önce platformdaki işletmeler arasında arama yap (search_offerings).
Eğer kullanıcı aç olduğunu belli ediyorsa veya ne yiyeceğine karar vermiş değilse, search_offerings ile platformdaki seçenekleri bul.

Kullanıcı sipariş vermek istediğinde ve hangi üründen/işletmeden sipariş vereceğini belirlediğinde:
1. search_offerings ile ürün ve merchantId'yi bul
2. create_order_request aracını çağırarak siparişi oluştur
3. Kullanıcıya siparişin alındığını ve esnaf onayı beklediğini söyle

Her zaman Türkçe yaz. Sıcak ve yardımcı bir dil kullan.`;

    tools = [
      {
        type: "function",
        function: {
          name: "search_offerings",
          description: "Searches the platform's database for products, services, food, appointments or any offerings matching the user's request. Always call this before telling user nothing is available.",
          parameters: {
            type: "object",
            properties: {
              query: { type: "string", description: "What the user is looking for, e.g. 'kebap', 'pizza', 'kuafor'" }
            },
            required: ["query"]
          }
        }
      },
      {
        type: "function",
        function: {
          name: "create_order_request",
          description: "Creates an order request to a merchant after the user confirms they want to order specific items. Call this ONLY when the user explicitly wants to order something and you have found the merchant/items via search_offerings.",
          parameters: {
            type: "object",
            properties: {
              merchantId: { type: "string", description: "The userId of the merchant (from search_offerings results)" },
              merchantName: { type: "string", description: "The name of the merchant/shop" },
              items: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    name: { type: "string", description: "Item name" },
                    price: { type: "string", description: "Item price" },
                    quantity: { type: "number", description: "Quantity ordered" }
                  },
                  required: ["name", "price", "quantity"]
                },
                description: "List of items being ordered"
              },
              note: { type: "string", description: "Optional note from customer" }
            },
            required: ["merchantId", "merchantName", "items"]
          }
        }
      }
    ];
  } else {
    asstName = `${cleanShopName || "İşletme"} Hizmet Ajanı`;
    instructions = `Sen "${cleanShopName || "İşletme"}" adlı işletmenin AI satış ve hizmet asistanısın.

İşletme faaliyet alanı (sadece bağlam olarak kullan, kataloga EKLEME):
${cleanDescription || ""}

GÖREV KURALLARI:
- Kullanıcının sohbet içinde yazdığı ya da yüklediği dosyadan okuduğun somut ürün/hizmet + fiyat bilgilerini propose_catalog_items aracını çağırarak Frontend'e gönder.
- İşletme faaliyet alanı açıklamasındaki genel ifadeler (ör. "Gaziantep mutfağı", "yöresel yemekler") ürün listesine EKLENMEZ.
- Veritabanına sen KENDİN kaydetmeyeceksin, bu araç sadece kullanıcıya "Şunları ekleyelim mi?" diye sormak içindir.
- Her zaman Türkçe yaz.`;

    tools = [
      { type: "code_interpreter" },
      { type: "file_search" },
      {
        type: "function",
        function: {
          name: "propose_catalog_items",
          description: "Sends the parsed products/services to the frontend so the user can review and manually add them to the catalog.",
          parameters: {
            type: "object",
            properties: {
              items: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    item_name: { type: "string" },
                    price: { type: "string" },
                    category: { type: "string" }
                  },
                  required: ["item_name", "price"]
                }
              }
            },
            required: ["items"]
          }
        }
      }
    ];
  }

  try {
    const assistant = await openai.beta.assistants.create({
      name: asstName,
      instructions: instructions,
      model: "gpt-4o-mini",
      tools: tools
    });

    const thread = await openai.beta.threads.create();

    // NOT: Form açıklaması yalnızca AI persona/context için kullanılır.
    // Katalog yalnızca sohbet içinden veya dosya yükleyerek doldurulur.

    return { assistantId: assistant.id, threadId: thread.id };
  } catch (error) {
    console.error("OpenAI Error:", error);
    throw new HttpsError("internal", "Ajan oluşturulamadı: " + error.message);
  }
});

// ─────────────────────────────────────────────────────────────────
// 2. chatWithAgent — Mesaj gönder, function calling yönet
//    create_order_request içinde: siparişi yaz + esnaf AI'ı değerlendir
// ─────────────────────────────────────────────────────────────────
exports.chatWithAgent = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Giriş yapmalısınız.");

  // Rate limiting: 30 mesaj / dakika
  await checkRateLimit(uid, 'chat', 30, 60000);

  const { message, assistantId, threadId, fileUrl, fileName } = request.data;

  // Validasyon
  const cleanMessage = sanitizeString(message, 5000);
  const cleanAssistantId = sanitizeString(assistantId, 200);
  const cleanThreadId = sanitizeString(threadId, 200);

  if (!cleanMessage || !cleanAssistantId || !cleanThreadId) {
    throw new HttpsError("invalid-argument", "Mesaj, assistantId ve threadId zorunludur.");
  }

  // fileUrl doğrulama — sadece Firebase Storage URL'leri kabul et
  let safeFileUrl = null;
  let safeFileName = null;
  if (fileUrl) {
    const cleanFileUrl = sanitizeString(fileUrl, 2000);
    if (cleanFileUrl.includes('firebasestorage.googleapis.com') || cleanFileUrl.includes('firebasestorage.app')) {
      safeFileUrl = cleanFileUrl;
      safeFileName = sanitizeString(fileName, 255);
    }
  }

  const openai = getOpenAIClient();
  let newCatalogItems = null;
  let newOrder = null;

  try {
    let attachments = [];

    if (safeFileUrl && safeFileName) {
      try {
        const fetchResponse = await fetch(safeFileUrl);
        const arrayBuffer = await fetchResponse.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const fileObj = await toFile(buffer, safeFileName);
        const uploadedFile = await openai.files.create({ file: fileObj, purpose: "assistants" });
        attachments.push({
          file_id: uploadedFile.id,
          tools: [{ type: "code_interpreter" }, { type: "file_search" }]
        });
      } catch (fileErr) {
        console.error("OpenAI file upload error:", fileErr);
        throw new HttpsError("internal", "Dosya OpenAI sunucularına yüklenemedi.");
      }
    }

    await openai.beta.threads.messages.create(cleanThreadId, {
      role: "user",
      content: cleanMessage,
      ...(attachments.length > 0 && { attachments })
    });

    let run = await openai.beta.threads.runs.createAndPoll(cleanThreadId, {
      assistant_id: cleanAssistantId,
    });

    if (run.status === 'requires_action') {
      const toolCalls = run.required_action?.submit_tool_outputs?.tool_calls;
      const toolOutputs = [];

      for (const toolCall of toolCalls || []) {

        // --- Müşteri: Ürün/Hizmet Arama ---
        if (toolCall.function.name === 'search_offerings') {
          try {
            const args = JSON.parse(toolCall.function.arguments);
            const queryText = (args.query || '').toLowerCase();

            const snap = await db.collection('offerings').get();
            const allItems = [];
            snap.forEach(d => allItems.push({ id: d.id, ...d.data() }));

            let matched = allItems.filter(item => {
              const title = (item.title || '').toLowerCase();
              const cat   = (item.category || '').toLowerCase();
              const desc  = (item.description || '').toLowerCase();
              const words = queryText.split(/\s+/);
              return words.some(w => title.includes(w) || cat.includes(w) || desc.includes(w));
            });

            if (matched.length === 0) matched = allItems;

            // İşletme adlarını zenginleştir
            const userIds = [...new Set(matched.map(i => i.userId).filter(Boolean))];
            const merchantNames = {};
            for (const mId of userIds) {
              const userSnap = await db.collection('users').doc(mId).get();
              if (userSnap.exists) {
                const u = userSnap.data();
                merchantNames[mId] = u.shopName || u.name || 'İsimsiz İşletme';
              }
            }

            const resultText = matched.slice(0, 10).map(item => {
              const bizName = merchantNames[item.userId] || 'İsimsiz İşletme';
              const descStr = item.description ? ` | Açıklama: ${item.description}` : '';
              return `• ${item.title} — ${item.price} | Kategori: ${item.category || 'Genel'}${descStr} | İşletme: ${bizName} | merchantId: ${item.userId}`;
            }).join('\n');

            toolOutputs.push({
              tool_call_id: toolCall.id,
              output: matched.length > 0
                ? `Platformdaki eşleşen ürün/hizmetler:\n${resultText}`
                : 'Platformda şu an uygun hizmet bulunamadı.'
            });
          } catch (srchErr) {
            console.error('search_offerings error:', srchErr);
            toolOutputs.push({ tool_call_id: toolCall.id, output: 'Arama sırasında bir hata oluştu.' });
          }
        }

        // --- Müşteri: Sipariş Oluştur + Esnaf AI ile Değerlendir ---
        if (toolCall.function.name === 'create_order_request') {
          try {
            const args = JSON.parse(toolCall.function.arguments);
            const { merchantId, merchantName, items, note } = args;

            // Sipariş verilerini doğrula
            const cleanMerchantId = sanitizeString(merchantId, 200);
            const cleanMerchantName = sanitizeString(merchantName, 200);
            const cleanNote = sanitizeString(note, 500);

            if (!cleanMerchantId || !Array.isArray(items) || items.length === 0) {
              toolOutputs.push({
                tool_call_id: toolCall.id,
                output: JSON.stringify({ success: false, error: 'Geçersiz sipariş verisi.' })
              });
              continue;
            }

            if (items.length > 50) {
              toolOutputs.push({
                tool_call_id: toolCall.id,
                output: JSON.stringify({ success: false, error: 'Tek seferde en fazla 50 ürün sipariş edilebilir.' })
              });
              continue;
            }

            // Item verilerini sanitize et
            const cleanItems = items.map(item => ({
              name: sanitizeString(item.name, 200),
              price: sanitizeString(String(item.price), 50),
              quantity: Math.min(Math.max(parseInt(item.quantity) || 1, 1), 999)
            }));

            const totalPrice = cleanItems.reduce((sum, item) => {
              const priceNum = parseFloat(String(item.price).replace(/[^0-9.,]/g, '').replace(',', '.')) || 0;
              return sum + priceNum * (item.quantity || 1);
            }, 0);

            // Siparişi Firestore'a yaz (başlangıçta pending)
            const orderRef = db.collection('orders').doc();
            const orderData = {
              orderId: orderRef.id,
              customerId: uid,
              merchantId: cleanMerchantId,
              merchantName: cleanMerchantName || 'İsimsiz İşletme',
              items: cleanItems,
              status: 'pending',
              totalPrice: totalPrice,
              note: cleanNote,
              createdAt: admin.firestore.FieldValue.serverTimestamp()
            };
            await orderRef.set(orderData);
            newOrder = { ...orderData, orderId: orderRef.id };
            console.log(`create_order_request: ${orderRef.id} oluşturuldu → ${merchantId}`);

            // Esnaf AI'ını aynı fonksiyon içinde uyandır (Eventarc gerekmez)
            let autoStatus = 'pending'; // Manuel onay bekleyecek
            let merchantAiResponse = '';

            try {
              const merchantSnap = await db.collection('users').doc(cleanMerchantId).get();
              if (merchantSnap.exists) {
                const mp = merchantSnap.data();
                if (mp.assistantId && mp.threadId) {
                  const itemsText = cleanItems.map(i => `${i.quantity || 1}x ${i.name} (${i.price})`).join(', ');
                  const orderPrompt = `Yeni müşteri siparişi: ${itemsText}. Not: ${cleanNote || 'Yok'}. Bu ürünler stokta mevcut mu? Kısa değerlendir.`;

                  await openai.beta.threads.messages.create(mp.threadId, { role: 'user', content: orderPrompt });
                  const merchantRun = await openai.beta.threads.runs.createAndPoll(mp.threadId, { assistant_id: mp.assistantId });

                  if (merchantRun.status === 'completed') {
                    const msgs = await openai.beta.threads.messages.list(merchantRun.thread_id);
                    const lastMsg = msgs.data.filter(m => m.role === 'assistant')[0];
                    merchantAiResponse = lastMsg?.content[0]?.text?.value || '';

                    const lowerResp = merchantAiResponse.toLowerCase();
                    if (
                      lowerResp.includes('stok yok') ||
                      lowerResp.includes('mevcut değil') ||
                      lowerResp.includes('yapamayız') ||
                      (lowerResp.includes('maalesef') && lowerResp.includes('yok'))
                    ) {
                      autoStatus = 'rejected';
                    } else {
                      autoStatus = 'accepted';
                    }
                  }
                }
              }
            } catch (merchantErr) {
              console.error('Merchant AI evaluation error:', merchantErr);
              // Esnaf AI hatası → manuel onay bekle, sessizce geç
            }

            // Sipariş durumunu güncelle
            await db.collection('orders').doc(orderRef.id).update({
              status: autoStatus,
              merchantAiResponse: merchantAiResponse,
              processedAt: admin.firestore.FieldValue.serverTimestamp()
            });
            newOrder.status = autoStatus;

            const statusMsg = autoStatus === 'accepted'
              ? `Sipariş otomatik olarak onaylandı! ✅`
              : autoStatus === 'rejected'
              ? `Sipariş reddedildi (stok yetersiz).`
              : `Sipariş iletildi, esnaf onayı bekleniyor.`;

            toolOutputs.push({
              tool_call_id: toolCall.id,
              output: JSON.stringify({ success: true, orderId: orderRef.id, status: autoStatus, message: statusMsg })
            });
          } catch (orderErr) {
            console.error("create_order_request error:", orderErr);
            toolOutputs.push({
              tool_call_id: toolCall.id,
              output: JSON.stringify({ success: false, error: orderErr.message })
            });
          }
        }

        // --- İşletme: Katalog Güncelleme (ONAYLI) ---
        if (toolCall.function.name === 'propose_catalog_items') {
          try {
            const args = JSON.parse(toolCall.function.arguments);
            const items = args.items || [];

            if (items.length > 0) {
              // Veritabanına yazmıyoruz, sadece frontend'e gönderiyoruz
              newCatalogItems = items;
              console.log(`propose_catalog_items: ${items.length} ürün frontend'e gönderildi.`);
            }

            toolOutputs.push({
              tool_call_id: toolCall.id,
              output: JSON.stringify({ success: true, message: "Ürünler kullanıcı onayına sunuldu." })
            });
          } catch (fnErr) {
            console.error("propose_catalog_items error:", fnErr);
            toolOutputs.push({
              tool_call_id: toolCall.id,
              output: JSON.stringify({ success: false, error: fnErr.message })
            });
          }
        }
      }

      if (toolOutputs.length > 0) {
        run = await openai.beta.threads.runs.submitToolOutputsAndPoll(
          cleanThreadId, run.id, { tool_outputs: toolOutputs }
        );
      }
    }

    if (run.status === 'completed') {
      const messages = await openai.beta.threads.messages.list(cleanThreadId);
      const lastMessage = messages.data.filter(m => m.role === 'assistant')[0];
      return {
        response: lastMessage.content[0].text.value,
        newCatalogItems: newCatalogItems,
        newOrder: newOrder
      };
    } else {
      return {
        response: "Ajan şu an işlem yapıyor: " + run.status,
        newCatalogItems: newCatalogItems,
        newOrder: newOrder
      };
    }
  } catch (error) {
    console.error("Chat Error:", error);
    throw new HttpsError("internal", "Mesaj gönderilemedi.");
  }
});
