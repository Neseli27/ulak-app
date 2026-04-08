const http = require('http');

const data = JSON.stringify({
  data: {
    type: 'merchant',
    name: 'Test',
    shopName: 'Test Shop',
    description: 'Test desc'
  }
});

const req = http.request({
  hostname: 'localhost',
  port: 5001,
  path: '/egitim-yonetim-platformu/us-central1/setupUserAgent',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': data.length
  }
}, (res) => {
  console.log(`STATUS: ${res.statusCode}`);
  console.log(`HEADERS: ${JSON.stringify(res.headers)}`);
  res.setEncoding('utf8');
  res.on('data', (chunk) => {
    console.log(`BODY: ${chunk}`);
  });
});

req.on('error', (e) => {
  console.error(`problem with request: ${e.message}`);
});

req.write(data);
req.end();
