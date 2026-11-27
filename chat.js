/* Optional server proxy so a deployed copy can use Gemini without exposing the key.
 * Works as a Vercel serverless function and is reused by server.js for local runs.
 * Set GEMINI_API_KEY (and optionally GEMINI_MODEL) in the host's environment. */
const MODEL = () => process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const MAX_BYTES = 400000;
const PER_MINUTE = 30;
const hits = new Map();

function limited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter(t => now - t < 60000);
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > PER_MINUTE;
}
function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}
function readBody(req) {
  if (req.body !== undefined) return Promise.resolve(typeof req.body === 'string' ? req.body : JSON.stringify(req.body));
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > MAX_BYTES) { reject(new Error('too large')); req.destroy(); } });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

module.exports = async function handler(req, res) {
  const key = process.env.GEMINI_API_KEY;
  if (req.method === 'GET') return send(res, 200, { ok: true, configured: !!key, model: MODEL() });
  if (req.method !== 'POST') return send(res, 405, { error: 'Use GET or POST' });
  const origin = req.headers.origin;
  if (origin) { let host = null; try { host = new URL(origin).host; } catch (e) { /* bad origin */ } if (host !== req.headers.host) return send(res, 403, { error: 'Cross site requests are not allowed' }); }
  if (!key) return send(res, 503, { error: 'GEMINI_API_KEY is not set on the server' });
  if (limited(String(req.headers['x-forwarded-for'] || req.socket && req.socket.remoteAddress || 'unknown').split(',')[0])) return send(res, 429, { error: 'Too many requests, wait a minute' });
  let body;
  try { const raw = await readBody(req); if (raw.length > MAX_BYTES) return send(res, 413, { error: 'Request too large' }); body = JSON.parse(raw); }
  catch (e) { return send(res, 400, { error: 'Request body must be JSON under 400 KB' }); }
  if (!body || !Array.isArray(body.contents)) return send(res, 400, { error: 'contents is required' });
  const forward = {};
  for (const k of ['systemInstruction', 'contents', 'tools', 'toolConfig']) if (body[k] !== undefined) forward[k] = body[k];
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL())}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(forward) });
    const text = await r.text();
    res.statusCode = r.status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(text);
  } catch (e) { send(res, 502, { error: 'Could not reach the model service' }); }
};
