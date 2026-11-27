/* Builds the single self contained page: node build/build.js */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const ORDER = ['engine', 'model', 'rules', 'store', 'ai', 'charts', 'ui', 'views_ops', 'views_plan', 'chat', 'app'];
const js = ORDER.map(n => `/* ===== ${n}.js ===== */\n` + read(`src/${n}.js`)).join('\n').replace(/<\/(script)/gi, '<\\/$1');
const data = p => JSON.stringify(JSON.parse(read(p))).replace(/</g, '\\u003c');
const parts = { '/*__CSS__*/': read('src/styles.css'), '/*__DATA2025__*/': data('data/attendee2025.json'), '/*__DATA2027__*/': data('data/pilot2027.json'), '/*__JS__*/': js };
let html = read('src/index.template.html');
for (const [k, v] of Object.entries(parts)) { if (!html.includes(k)) throw new Error('Missing placeholder ' + k); html = html.replace(k, () => v); }
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/index.html'), html);
console.log('dist/index.html', (Buffer.byteLength(html) / 1048576).toFixed(2), 'MB');
