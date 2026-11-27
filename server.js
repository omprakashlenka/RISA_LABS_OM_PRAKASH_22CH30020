/* Local server: GEMINI_API_KEY=your_key node server.js   then open http://localhost:8787
 * The key is optional. Without it, enter a key inside the AI analyst panel. Needs Node 18 or newer. */
const http = require('http'), fs = require('fs'), path = require('path');
const chat = require('./api/chat.js');
const page = [path.join(__dirname, 'index.html'), path.join(__dirname, 'dist', 'index.html')].find(p => fs.existsSync(p));
const port = Number(process.env.PORT) || 8787;
http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/api/chat') return chat(req, res);
  if (url === '/' || url === '/index.html') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); return fs.createReadStream(page).pipe(res); }
  res.statusCode = 404; res.end('Not found');
}).listen(port, '127.0.0.1', () => console.log(`Growth Center on http://localhost:${port}  (model key ${process.env.GEMINI_API_KEY ? 'found' : 'not set'})`));
