// Run: node --test   (zero dependencies)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { parseAmount, parseDate, extractJson, parseModelOutput, normalizeReceipt,
  validateReceipt, receiptToCsv, diffReceipts } = require('../lib/validate');

const samples = JSON.parse(fs.readFileSync(
  path.join(__dirname, '..', 'samples', 'expected.json'), 'utf8')).samples;
const byId = id => samples.find(s => s.id === id);

test('parseAmount: Indonesian formats', () => {
  assert.equal(parseAmount('Rp 72.500'), 72500);
  assert.equal(parseAmount('1.250.000'), 1250000);
  assert.equal(parseAmount('12.500,00'), 12500);
  assert.equal(parseAmount('12,500'), 12500);
  assert.equal(parseAmount('-15.000'), -15000);
  assert.equal(parseAmount('(15.000)'), -15000);
  assert.equal(parseAmount(189500), 189500);
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount('abc'), null);
  assert.equal(parseAmount(null), null);
});

test('parseDate: DD/MM/YYYY and Indonesian month names', () => {
  assert.equal(parseDate('20/12/2026'), '2026-12-20');
  assert.equal(parseDate('2026-12-20'), '2026-12-20');
  assert.equal(parseDate('12 Des 2026'), '2026-12-12');
  assert.equal(parseDate('3 Januari 2027'), '2027-01-03');
  assert.equal(parseDate('31/02/2026'), null); // impossible date
  assert.equal(parseDate('kemarin'), null);
});

test('extractJson: fences, think tags, surrounding prose', () => {
  assert.deepEqual(extractJson('```json\n{"total": 72000}\n```'), { total: 72000 });
  assert.deepEqual(extractJson('<think>hmm {x}</think>Answer: {"a":{"b":1}} done'), { a: { b: 1 } });
  assert.deepEqual(extractJson('{"name":"a } brace in string"}'), { name: 'a } brace in string' });
  assert.equal(extractJson('no json here'), null);
});

test('parseModelOutput: string amounts normalised, missing stays null', () => {
  const { receipt } = parseModelOutput(
    '{"merchant":"TOKO X","date":"20/12/2026","items":[{"name":"Kopi","qty":2,"unit_price":"15.000","line_total":"30.000"}],"total":"30.000"}');
  assert.equal(receipt.date, '2026-12-20');
  assert.equal(receipt.items[0].unit_price, 15000);
  assert.equal(receipt.discount, null); // never invented
  assert.equal(parseModelOutput('sorry, unreadable').receipt, null);
});

test('normalizeReceipt: discount sign, derived line total recorded', () => {
  const r = normalizeReceipt({ items: [{ name: 'A', qty: 3, price: 6500 }], discount: -15000 });
  assert.equal(r.items[0].line_total, 19500);
  assert.deepEqual(r.derived_fields, ['items[0].line_total']);
  assert.equal(r.discount, 15000);
});

test('validate: all 3 sample ground truths pass clean', () => {
  for (const s of samples) {
    const v = validateReceipt(s.ground_truth);
    assert.equal(v.status, 'ok', `${s.id}: ${v.flags.join(' | ')}`);
    assert.equal(v.computed.total, s.ground_truth.total, s.id);
  }
});

test('validate: blurry demo misread is flagged as mismatch', () => {
  const v = validateReceipt(byId('blurry').demo_extraction);
  assert.equal(v.status, 'mismatch');
  assert.ok(v.flags.some(f => f.includes('Air Mineral')), v.flags.join(' | '));
  assert.ok(v.flags.some(f => f.includes('uncertain')), 'uncertain field surfaced');
});

test('validate: promo discount arithmetic (subtotal - discount = total)', () => {
  const v = validateReceipt(byId('promo').ground_truth);
  assert.ok(v.checks.some(c => c.id === 'total' && c.status === 'ok'));
  const wrong = validateReceipt({ ...byId('promo').ground_truth, discount: null });
  assert.equal(wrong.status, 'mismatch'); // forgetting the promo must not pass
});

test('validate: missing total warns and suggests computed value only', () => {
  const v = validateReceipt({ ...byId('clean').ground_truth, total: null, cash: null, change: null });
  assert.equal(v.status, 'warning');
  assert.equal(v.computed.total, 189500);
});

test('validate: wrong change flagged', () => {
  const v = validateReceipt({ ...byId('clean').ground_truth, change: 9999 });
  assert.equal(v.status, 'mismatch');
  assert.ok(v.checks.some(c => c.id === 'change' && c.status === 'mismatch'));
});

test('receiptToCsv: header, items, summary, quoting', () => {
  const csv = receiptToCsv({ ...byId('promo').ground_truth,
    items: [{ name: 'Susu, coklat', qty: 2, unit_price: 21500, line_total: 43000 }] });
  const lines = csv.trim().split('\n');
  assert.equal(lines[0], 'merchant,date,item,qty,unit_price_idr,line_total_idr');
  assert.ok(csv.includes('"Susu, coklat"'));
  assert.ok(csv.includes(',TOTAL,,,102900'));
  assert.ok(csv.includes(',DISCOUNT,,,-15000'));
});

test('diffReceipts: corrections marked, identical = empty', () => {
  const demo = byId('blurry').demo_extraction, truth = byId('blurry').ground_truth;
  const diff = diffReceipts(demo, truth);
  assert.deepEqual(diff, [{ field: 'items[2].unit_price', from: 8000, to: 6000 }]);
  assert.deepEqual(diffReceipts(truth, truth), []);
});

// Regression tests from real VisionPsy2-490M runs, 2026-12-25 (RESULTS.md).
test('extractJson: repairs stray quote after unquoted number (real model output)', () => {
  const raw = '{"merchant": "TOKO BERKAH JAYA", "items": [{"name": "Telur Ayam 1kg", "qty": 2", "unit_price": 28.500", "line_total": 57.000"}], "total": 189.500", "cash": 10.500"}';
  const obj = extractJson(raw);
  assert.equal(obj.items[0].qty, 2);
  assert.equal(obj.total, '189.500'); // re-quoted: as JSON number it would be 189.5
  assert.equal(parseModelOutput(raw).receipt.total, 189500);
  assert.equal(parseModelOutput(raw).receipt.items[0].unit_price, 28500);
  // a string legitimately ending in a digit is never altered
  assert.deepEqual(extractJson('{"name": "Item 1", "qty": 1}'), { name: 'Item 1', qty: 1 });
});

test('normalizeReceipt: "0" discount/tax means none', () => {
  const r = normalizeReceipt({ items: [], discount: '0', tax: '0' });
  assert.equal(r.discount, null);
  assert.equal(r.tax, null);
});

test('validate: cash below total flagged even when change missing (real model error)', () => {
  const v = validateReceipt({ ...byId('clean').ground_truth, cash: 10500, change: null });
  assert.equal(v.status, 'mismatch');
  assert.ok(v.checks.some(c => c.id === 'cash-below-total' && c.status === 'mismatch'));
});

test('parseModelOutput: verbatim real VisionPsy2-490M clean-sample answer', () => {
  // Exact raw answer, 2026-12-25 run 1 — note the time inside the date
  // string, which a regex-only repair corrupts.
  const raw = '{"merchant": "TOKO BERKAH JAYA", "date": "20/12/2026 09:41", "currency": "IDR", "items": [{"name": "Beras Premium 5kg", "qty": 1", "unit_price": 72.500", "line_total": 72.500"}, {"name": "Minyak Goreng 2L", "qty": 1", "unit_price": 42.500", "line_total": 42.500"}, {"name": "Telur Ayam 1kg", "qty": 2", "unit_price": 28.500", "line_total": 57.000"}, {"name": "Gula Pasir 1kg", "qty": 1", "unit_price": 17.500", "line_total": 17.500"}], "subtotal": 189.500", "discount": 0", "total": 189.500", "cash": 10.500", "uncertain_fields": ["TUNAI", "KEMBALI"]]}';
  const { receipt } = parseModelOutput(raw);
  assert.equal(receipt.date, '2026-12-20');
  assert.equal(receipt.items.length, 4);
  assert.equal(receipt.total, 189500);
  assert.equal(receipt.cash, 10500); // model's cash/change swap, kept as read
  assert.equal(validateReceipt(receipt).status, 'mismatch'); // cash < total
});
