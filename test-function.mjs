const res = await fetch('http://localhost:5001/egitim-yonetim-platformu/us-central1/setupUserAgent', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    data: {
      type: 'merchant',
      name: 'Test',
      shopName: 'Test Shop',
      description: 'Test desc'
    }
  })
});

console.log('Status:', res.status);
const text = await res.text();
console.log('Body:', text);
