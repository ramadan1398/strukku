// StrukKu — Indonesian receipt reader powered by Tether QVAC VisionPsy2.
// Node stdlib only, zero dependencies.
//
// Real path:  VISIONPSY_ENDPOINT=http://127.0.0.1:8080 node server.js
//   -> POST {endpoint}/v1/chat/completions (llama.cpp llama-server,
//      OpenAI-compatible), image + strict-JSON prompt, thinking off.
// Fallback:   no endpoint / model unreachable -> DEMO mode with simulated
//   sample extractions, labelled `mode:"demo"` in every response and in
//   the UI banner. Demo output is never presented as model output.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { parseModelOutput, validateReceipt, receiptToCsv, diffReceipts, normalizeReceipt } =
  require('./lib/validate');

const PORT = process.env.PORT || 4178;
const ENDPOINT = (process.env.VISIONPSY_ENDPOINT || '').replace(/\/+$/, '');
const MODEL = process.env.VISIONPSY_MODEL || 'VisionPsy2-850M';
const TIMEOUT_MS = +(process.env.VISIONPSY_TIMEOUT_MS || 120000);
const MAX_BODY = 12 * 1024 * 1024; // ~9 MB image as base64

const SAMPLES = JSON.parse(fs.readFileSync(path.join(__dirname, 'samples', 'expected.json'), 'utf8')).samples;

const PROMPT = `You are reading a photo of an Indonesian receipt (struk) or price label.
Extract ONLY what is visible in the image. Do not invent items, prices, or dates.
Reply with ONE JSON object and nothing else, in exactly this shape:
{"merchant": string|null, "date": "YYYY-MM-DD"|null, "currency": "IDR",
 "items": [{"name": string, "qty": number, "unit_price": number|null, "line_total": number|null}],
 "subtotal": number|null, "discount": number|null, "tax": number|null,
 "total": number|null, "cash": number|null, "change": number|null,
 "uncertain_fields": [string]}
Rules:
- All amounts are plain numbers in rupiah: "72.500" means 72500. No "Rp", no thousand separators.
- Dates on Indonesian receipts are DD/MM/YYYY; convert to YYYY-MM-DD.
- A crossed-out price is the OLD price: use the promo price actually charged.
- "PROMO"/"DISKON"/"HEMAT" lines are the discount (positive number), not items and not the total.
- If tax (PPN/PB1) is already included in prices, set "tax": null.
- If a field is blurry or you are unsure, still give your best reading AND list the field
  name in "uncertain_fields" (e.g. "items[2].unit_price", "total", "date").
- If something is not visible, use null. Never guess a total from arithmetic; read it.`;

const json = (res, code, obj) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { reject(new Error('body too large (max ~9 MB image)')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function callModel(imageDataUrl) {
  const url = ENDPOINT.endsWith('/v1') ? `${ENDPOINT}/chat/completions`
    : `${ENDPOINT}/v1/chat/completions`;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(url, {
      method: 'POST', signal: ctl.signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL, temperature: 0, max_tokens: 1024,
        // Qwen3.5-family chat template switch: non-thinking mode,
        // matching how VisionPsy2 was evaluated.
        chat_template_kwargs: { enable_thinking: false },
        messages: [{ role: 'user', content: [
          { type: 'image_url', image_url: { url: imageDataUrl } },
          { type: 'text', text: PROMPT },
        ] }],
      }),
    });
    if (!r.ok) throw new Error(`model server HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const data = await r.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) throw new Error('model server returned no message content');
    return { raw: content, usage: data.usage || null };
  } finally { clearTimeout(t); }
}

function demoResult(sampleId, reason) {
  const sample = SAMPLES.find(s => s.id === sampleId) || SAMPLES[0];
  const receipt = normalizeReceipt(sample.demo_extraction);
  return {
    mode: 'demo', simulated: true, sample_id: sample.id,
    warning: `DEMO MODE — ${reason}. This is a simulated extraction for the ` +
      `"${sample.title}" sample, NOT VisionPsy2 output and NOT a reading of your photo. ` +
      sample.demo_note,
    model: null, raw: JSON.stringify(sample.demo_extraction, null, 2),
    receipt, validation: validateReceipt(receipt),
  };
}

async function extract(body) {
  const { image, sampleId } = body || {};
  if (ENDPOINT) {
    if (!image || !/^data:image\/(png|jpe?g|webp);base64,/.test(image))
      return { code: 400, out: { error: 'image must be a data:image/(png|jpeg|webp);base64 URL' } };
    try {
      const started = Date.now();
      const { raw, usage } = await callModel(image);
      const { receipt } = parseModelOutput(raw);
      if (!receipt) return { code: 502, out: { mode: 'model', model: MODEL, raw,
        error: 'VisionPsy2 replied but no JSON object could be parsed from its answer (raw answer included).' } };
      return { code: 200, out: { mode: 'model', simulated: false, model: MODEL,
        endpoint: ENDPOINT, latency_ms: Date.now() - started, usage, raw,
        receipt, validation: validateReceipt(receipt) } };
    } catch (e) {
      // Honest fallback: say the model failed, then show labelled demo data.
      return { code: 200, out: demoResult(sampleId,
        `model server at ${ENDPOINT} unavailable (${e.name === 'AbortError' ? 'timeout' : e.message})`) };
    }
  }
  return { code: 200, out: demoResult(sampleId,
    'VISIONPSY_ENDPOINT is not set, so no model was called') };
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript',
  '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.md': 'text/plain; charset=utf-8' };

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname === '/api/healthz')
      return json(res, 200, { ok: true, service: 'strukku',
        mode: ENDPOINT ? 'model' : 'demo', model: ENDPOINT ? MODEL : null,
        endpoint_configured: !!ENDPOINT });
    if (u.pathname === '/api/samples')
      return json(res, 200, { samples: SAMPLES.map(s => ({ id: s.id, file: s.file,
        title: s.title, difficulty: s.difficulty, url: '/samples/' + s.file })) });
    if (u.pathname === '/api/extract' && req.method === 'POST') {
      const { code, out } = await extract(JSON.parse((await readBody(req)) || '{}'));
      return json(res, code, out);
    }
    if (u.pathname === '/api/validate' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const receipt = normalizeReceipt(body.receipt || body);
      const out = { validation: validateReceipt(receipt), receipt };
      if (body.original) out.corrections = diffReceipts(body.original, receipt);
      return json(res, 200, out);
    }
    if (u.pathname === '/api/export.csv' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}');
      res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8',
        'content-disposition': 'attachment; filename="strukku-receipt.csv"' });
      return res.end(receiptToCsv(body.receipt || body));
    }
    // static: public/ and samples/*.png only, basename-guarded
    const dir = u.pathname.startsWith('/samples/') ? 'samples' : 'public';
    const file = u.pathname === '/' ? 'index.html' : path.basename(u.pathname);
    const fp = path.join(__dirname, dir, file);
    if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
      res.writeHead(200, { 'content-type': MIME[path.extname(fp)] || 'application/octet-stream',
        'cache-control': 'no-cache' });
      return res.end(fs.readFileSync(fp));
    }
    json(res, 404, { error: 'not found' });
  } catch (e) { json(res, 500, { error: e.message }); }
});

if (require.main === module)
  server.listen(PORT, () => console.log(
    `StrukKu http://localhost:${PORT}  mode=${ENDPOINT ? `model (${MODEL} @ ${ENDPOINT})` : 'DEMO (set VISIONPSY_ENDPOINT for real VisionPsy2)'}`));
module.exports = server;
