const fs = require('fs');
const content = fs.readFileSync('firebase-debug.log', 'utf8');
const lines = content.split('\n');
console.log(lines.slice(-300).join('\n'));
