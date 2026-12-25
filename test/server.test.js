// Integration test: real model path against a mock llama-server, plus
// labelled demo fallback. No model weights needed. Run: node --test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { spawn } = require('child_process');
const path = require('path');

let mock, mockPort, lastRequest;
const children = [];

function startApp(env) {
  return new Promise((resolve, reject) => {
    const port = 4300 + Math.floor(Math.random() * 400);
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')],
      { env: { ...process.env, PORT: String(port), ...env }, stdio: 'ignore' });
    children.push(child);
    const deadline = Date.now() + 8000;
    (async () => {
      while (Date.now() < deadline) {
        try {
          const r = await fetch(`http://127.0.0.1:${port}/api/healthz`);
          if (r.ok) return resolve({ port, health: await r.json() });
        } catch { /* not up yet */ }
        await new Promise(r => setTimeout(r, 100));
      }
      reject(new Error('server did not start'));
    })();
  });
}
const post = async (port, p, body) => {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, text: await r.text() };
};
const IMG = 'data:image/png;base64,iVBORw0KGgo=';

before(async () => {
  mock = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    lastRequest = { url: req.url, body: JSON.parse(body) };
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content:
      '```json\n{"merchant":"WARUNG KOPI SENJA","date":"21/12/2026","items":[' +
      '{"name":"Kopi Tubruk","qty":2,"unit_price":"15.000","line_total":"30.000"}],' +
      '"total":"30.000","uncertain_fields":[]}\n```' } }], usage: { total_tokens: 42 } }));
  });
  await new Promise(r => mock.listen(0, '127.0.0.1', r));
  mockPort = mock.address().port;
});
after(() => { children.forEach(c => c.kill()); mock.close(); });

test('model mode: sends image+prompt, thinking off, parses + validates', async () => {
  const { port, health } = await startApp({ VISIONPSY_ENDPOINT: `http://127.0.0.1:${mockPort}` });
  assert.equal(health.mode, 'model');
  const { status, text } = await post(port, '/api/extract', { image: IMG, sampleId: 'blurry' });
  assert.equal(status, 200);
  const d = JSON.parse(text);
  assert.equal(d.mode, 'model');
  assert.equal(d.simulated, false);
  assert.equal(d.receipt.total, 30000);
  assert.equal(d.receipt.date, '2026-12-21');
  assert.equal(d.validation.status, 'ok');
  assert.equal(lastRequest.url, '/v1/chat/completions');
  assert.equal(lastRequest.body.chat_template_kwargs.enable_thinking, false);
  assert.equal(lastRequest.body.temperature, 0);
  const content = lastRequest.body.messages[0].content;
  assert.equal(content[0].type, 'image_url');
  assert.match(content[1].text, /uncertain_fields/);
});

test('model unreachable: honest labelled demo fallback with error', async () => {
  const { port } = await startApp({ VISIONPSY_ENDPOINT: 'http://127.0.0.1:9' });
  const { status, text } = await post(port, '/api/extract', { image: IMG, sampleId: 'blurry' });
  assert.equal(status, 200);
  const d = JSON.parse(text);
  assert.equal(d.mode, 'demo');
  assert.equal(d.simulated, true);
  assert.match(d.warning, /DEMO MODE/);
  assert.match(d.warning, /unavailable/);
  assert.equal(d.validation.status, 'mismatch'); // simulated misread is flagged
});

test('no endpoint: demo mode, samples, validate, CSV endpoints', async () => {
  const { port, health } = await startApp({ VISIONPSY_ENDPOINT: '' });
  assert.equal(health.mode, 'demo');
  const samples = await (await fetch(`http://127.0.0.1:${port}/api/samples`)).json();
  assert.equal(samples.samples.length, 3);
  const png = await fetch(`http://127.0.0.1:${port}/samples/2-blurry-rotated.png`);
  assert.equal(png.status, 200);
  assert.equal(png.headers.get('content-type'), 'image/png');
  const { text } = await post(port, '/api/extract', { sampleId: 'promo' });
  const d = JSON.parse(text);
  assert.equal(d.mode, 'demo');
  assert.equal(d.receipt.total, 102900);
  const v = JSON.parse((await post(port, '/api/validate',
    { receipt: d.receipt, original: d.receipt })).text);
  assert.equal(v.validation.status, 'warning'); // uncertain discount chip
  assert.deepEqual(v.corrections, []);
  const csv = await post(port, '/api/export.csv', { receipt: d.receipt });
  assert.match(csv.text, /,TOTAL,,,102900/);
});
