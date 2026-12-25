// StrukKu core: parse VisionPsy2 output, normalise Indonesian receipt
// numbers/dates, and validate arithmetic deterministically.
// The model reads; this file checks. No dependencies.

'use strict';

/** Parse an Indonesian-formatted amount into a number, or null.
 *  "Rp 12.500" -> 12500 · "1.250.000" -> 1250000 · "12.500,00" -> 12500
 *  "12,500" -> 12500 (3-digit group = thousands) · "12,50" -> 12.5
 *  "-15.000" -> -15000 · 12500 -> 12500 · "" / "abc" -> null */
function parseAmount(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).trim().replace(/rp\.?/gi, '').replace(/\s+/g, '');
  if (!s || !/\d/.test(s)) return null;
  const neg = /^-/.test(s) || /^\(.*\)$/.test(s);
  s = s.replace(/[^0-9.,]/g, '');
  if (!s) return null;
  if (/^\d{1,3}([.,]\d{3})+([.,]\d{1,2})?$/.test(s)) {
    // thousands groups, optional decimal tail: 1.250.000 / 12.500,00
    const m = s.match(/^([\d.,]+?)(?:[.,](\d{1,2}))?$/);
    let int = s, dec = '';
    // decimal tail only counts if the last group has 1-2 digits
    const parts = s.split(/[.,]/);
    if (parts[parts.length - 1].length <= 2 && parts.length > 1 &&
        parts.slice(1, -1).every(p => p.length === 3)) {
      dec = parts.pop(); int = parts.join('');
    } else int = parts.join('');
    const n = parseFloat(int + (dec ? '.' + dec : ''));
    return neg ? -n : n;
  }
  if (/^\d+[.,]\d{1,2}$/.test(s)) { // decimal comma/dot: 12,50
    const n = parseFloat(s.replace(',', '.'));
    return neg ? -n : n;
  }
  const n = parseFloat(s.replace(/[.,]/g, ''));
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

const ID_MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6,
  jul: 7, agu: 8, ags: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };

/** Normalise a date to YYYY-MM-DD, or null. Accepts ISO, DD/MM/YYYY,
 *  DD-MM-YYYY, DD.MM.YYYY and "12 Des 2026" / "12 Desember 2026". */
function parseDate(v) {
  if (!v) return null;
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})/);
  if (m) { let y = +m[3]; if (y < 100) y += 2000; return iso(y, +m[2], +m[1]); }
  m = s.match(/^(\d{1,2})\s+([A-Za-z]+)\.?\s+(\d{4})/);
  if (m) {
    const mon = ID_MONTHS[m[2].slice(0, 3).toLowerCase()];
    if (mon) return iso(+m[3], mon, +m[1]);
  }
  return null;
}
function iso(y, mo, d) {
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2100)) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Repair the malformed JSON a sub-1B model actually emits (observed
 *  2026-12-25, VisionPsy2-490M on all 3 StrukKu samples): a stray closing
 *  quote after an unquoted number, e.g. {"qty": 1", "total": 72.500"}.
 *  Only value-position numbers (after ':') are touched, so a string that
 *  legitimately ends in a digit ("Item 1") is never altered. Also drops
 *  trailing commas. Applied ONLY after strict parsing has failed. */
function repairJson(s) {
  // String-aware scan: a naive regex would also "repair" the time colon
  // inside "date": "20/12/2026 09:41" and eat that string's closing quote.
  let out = '', inStr = false, esc = false;
  const stack = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      out += c;
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; out += c; continue; }
    if (c === '{' || c === '[') { stack.push(c); out += c; continue; }
    if (c === '}' || c === ']') {
      // Drop a stray extra closer (observed: ..."KEMBALI"]]} ); a closer
      // that matches the innermost opener is kept.
      const open = c === '}' ? '{' : '[';
      if (stack[stack.length - 1] === open) { stack.pop(); out += c; }
      continue;
    }
    if (c === ',') { // trailing comma before } or ]
      let j = i + 1; while (j < s.length && /\s/.test(s[j])) j++;
      if (s[j] === '}' || s[j] === ']') continue;
      out += c; continue;
    }
    if (c === ':') {
      out += c;
      let j = i + 1; while (j < s.length && /\s/.test(s[j])) j++;
      out += s.slice(i + 1, j);
      const rest = s.slice(j);
      // Indonesian thousands amount emitted unquoted: 72.500" — as a JSON
      // number that would parse as 72.5 (÷1000!). Re-quote it so
      // parseAmount reads it as 72500.
      let m = rest.match(/^(-?\d{1,3}(?:\.\d{3})+)"?(?=\s*[,}\]])/);
      if (m) { out += '"' + m[1] + '"'; i = j + m[0].length - 1; continue; }
      // Plain number with a stray closing quote: "qty": 1",
      m = rest.match(/^(-?\d+(?:[.,]\d+)?)"(?=\s*[,}\]])/);
      if (m) { out += m[1]; i = j + m[0].length - 1; continue; }
      i = j - 1; continue;
    }
    out += c;
  }
  // Truncated answer: close an open string and any unclosed brackets so
  // the fields the model did emit can still be validated/corrected.
  if (inStr) out += '"';
  while (stack.length) out += stack.pop() === '{' ? '}' : ']';
  return out;
}

function balancedObject(s) {
  const start = s.indexOf('{');
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (esc) { esc = false; continue; }
    if (c === '\\') { esc = true; continue; }
    if (c === '"') inStr = !inStr;
    if (inStr) continue;
    if (c === '{') depth++;
    if (c === '}' && --depth === 0) {
      try { return JSON.parse(s.slice(start, i + 1)); } catch { return null; }
    }
  }
  return null;
}

/** Extract the first balanced JSON object from model text.
 *  Strips <think>…</think> and ``` fences; tolerates prose around JSON.
 *  If strict parsing fails, retries once on repairJson() output — the
 *  values are the model's, only its punctuation is fixed. */
function extractJson(text) {
  if (!text) return null;
  let s = String(text).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  return balancedObject(s) ?? balancedObject(repairJson(s));
}

const pick = (o, keys) => { for (const k of keys) if (o && o[k] !== undefined && o[k] !== null && o[k] !== '') return o[k]; return null; };

/** Coerce whatever the model returned into the canonical receipt schema.
 *  Missing numbers stay null (never invented); line_total is derived only
 *  when qty and unit_price are both present and line_total is absent,
 *  and that derivation is recorded in `derived_fields`. */
function normalizeReceipt(raw) {
  const o = (raw && typeof raw === 'object') ? raw : {};
  const derived = [];
  const itemsIn = Array.isArray(o.items) ? o.items : [];
  const items = itemsIn.map((it, i) => {
    const qty = parseAmount(pick(it, ['qty', 'quantity', 'jumlah', 'count'])) ?? 1;
    const unit = parseAmount(pick(it, ['unit_price', 'unitPrice', 'price', 'harga', 'harga_satuan']));
    let line = parseAmount(pick(it, ['line_total', 'lineTotal', 'total', 'subtotal', 'amount', 'jumlah_harga']));
    if (line === null && unit !== null) { line = qty * unit; derived.push(`items[${i}].line_total`); }
    return {
      name: String(pick(it, ['name', 'item', 'description', 'nama']) ?? `Item ${i + 1}`).trim(),
      qty, unit_price: unit, line_total: line,
      ...(it && it.confidence !== undefined ? { confidence: it.confidence } : {}),
      ...(it && it.note ? { note: String(it.note) } : {}),
    };
  });
  const discountRaw = parseAmount(pick(o, ['discount', 'diskon', 'promo', 'hemat']));
  return {
    merchant: pick(o, ['merchant', 'store', 'shop', 'toko', 'name']) ? String(pick(o, ['merchant', 'store', 'shop', 'toko', 'name'])).trim() : null,
    date: parseDate(pick(o, ['date', 'tanggal', 'transaction_date'])),
    date_raw: pick(o, ['date', 'tanggal', 'transaction_date']) ? String(pick(o, ['date', 'tanggal', 'transaction_date'])) : null,
    currency: String(pick(o, ['currency', 'mata_uang']) || 'IDR').toUpperCase(),
    items,
    subtotal: parseAmount(pick(o, ['subtotal', 'sub_total'])),
    // Model often writes "discount": "0" / "tax": "0" for "none" — that is
    // null, not a real zero amount (observed 2026-12-25 real runs).
    discount: !discountRaw ? null : Math.abs(discountRaw),
    tax: parseAmount(pick(o, ['tax', 'pajak', 'ppn', 'pb1', 'service', 'service_charge'])) || null,
    total: parseAmount(pick(o, ['total', 'grand_total', 'total_bayar', 'amount_due'])),
    cash: parseAmount(pick(o, ['cash', 'tunai', 'paid', 'bayar', 'payment'])),
    change: parseAmount(pick(o, ['change', 'kembalian', 'kembali'])),
    uncertain_fields: Array.isArray(o.uncertain_fields) ? o.uncertain_fields.map(String) : [],
    derived_fields: derived,
  };
}

/** Parse raw model text -> { receipt, parsed } (receipt null if no JSON). */
function parseModelOutput(text) {
  const obj = extractJson(text);
  if (!obj) return { receipt: null, parsed: null };
  return { receipt: normalizeReceipt(obj), parsed: obj };
}

const fmtIDR = n => n === null || n === undefined ? '—'
  : 'Rp' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Validate receipt arithmetic. Tolerance: Rp1 (rounding).
 *  Returns { status: 'ok'|'warning'|'mismatch', score 0-100,
 *            computed: {...}, checks: [{id,label,status,expected,actual,diff,message}],
 *            flags: [string] } — suggestions are reported, never auto-applied. */
function validateReceipt(input) {
  const r = normalizeReceipt(input && input.items ? input : (input || {}));
  // normalizeReceipt re-derives line totals; keep caller's explicit values.
  if (input && Array.isArray(input.items)) input.items.forEach((it, i) => {
    if (r.items[i] && it.line_total !== undefined && it.line_total !== null)
      r.items[i].line_total = parseAmount(it.line_total);
    if (r.items[i] && it.unit_price !== undefined && it.unit_price !== null)
      r.items[i].unit_price = parseAmount(it.unit_price);
  });
  const checks = [], flags = [];
  const TOL = 1;
  const add = (id, label, status, expected, actual, message) => {
    checks.push({ id, label, status, expected, actual,
      diff: (expected !== null && actual !== null) ? actual - expected : null, message });
    if (status !== 'ok') flags.push(message);
  };

  if (!r.merchant) add('merchant', 'Merchant / toko', 'warning', null, null, 'Merchant name missing — check the receipt header.');
  if (!r.date) add('date', 'Date / tanggal', 'warning', null, null,
    r.date_raw ? `Date "${r.date_raw}" could not be parsed — please correct it.` : 'Date missing or unreadable.');
  else {
    const today = new Date(); today.setHours(23, 59, 59, 999);
    if (new Date(r.date + 'T00:00:00') > today)
      add('date', 'Date / tanggal', 'warning', null, r.date, `Date ${r.date} is in the future — likely misread.`);
  }
  if (!r.items.length) add('items', 'Items', 'mismatch', null, 0, 'No items extracted.');

  let itemsSum = 0, itemsKnown = r.items.length > 0;
  r.items.forEach((it, i) => {
    if (!(it.qty > 0)) add(`item-${i}-qty`, it.name, 'mismatch', null, it.qty, `"${it.name}": quantity ${it.qty} is not positive.`);
    if (it.unit_price !== null && it.unit_price < 0) add(`item-${i}-price`, it.name, 'mismatch', null, it.unit_price, `"${it.name}": negative unit price.`);
    if (it.unit_price !== null && it.line_total !== null) {
      const expected = it.qty * it.unit_price;
      if (Math.abs(expected - it.line_total) > TOL)
        add(`item-${i}-line`, it.name, 'mismatch', expected, it.line_total,
          `"${it.name}": ${it.qty} × ${fmtIDR(it.unit_price)} = ${fmtIDR(expected)}, but line total reads ${fmtIDR(it.line_total)} (diff ${fmtIDR(it.line_total - expected)}). One of qty / unit price / line total was misread.`);
      else add(`item-${i}-line`, it.name, 'ok', expected, it.line_total, `"${it.name}" line arithmetic OK.`);
    } else {
      itemsKnown = itemsKnown && it.line_total !== null;
      add(`item-${i}-line`, it.name, 'warning', null, it.line_total,
        `"${it.name}": unit price or line total missing — cannot verify this line.`);
    }
    if (it.line_total !== null) itemsSum += it.line_total; else itemsKnown = false;
  });

  if (r.subtotal !== null && itemsKnown) {
    if (Math.abs(itemsSum - r.subtotal) > TOL)
      add('subtotal', 'Subtotal', 'mismatch', itemsSum, r.subtotal,
        `Items sum to ${fmtIDR(itemsSum)} but subtotal reads ${fmtIDR(r.subtotal)} (diff ${fmtIDR(r.subtotal - itemsSum)}). An item may be missing, duplicated, or mispriced.`);
    else add('subtotal', 'Subtotal', 'ok', itemsSum, r.subtotal, 'Items sum matches subtotal.');
  }

  const base = r.subtotal !== null ? r.subtotal : (itemsKnown ? itemsSum : null);
  const computedTotal = base === null ? null : base - (r.discount || 0) + (r.tax || 0);
  if (r.total === null) add('total', 'Total', 'warning', computedTotal, null, 'Total missing/unreadable.' +
    (computedTotal !== null ? ` Computed from items: ${fmtIDR(computedTotal)} (suggestion only).` : ''));
  else if (computedTotal !== null) {
    if (Math.abs(computedTotal - r.total) > TOL)
      add('total', 'Total', 'mismatch', computedTotal, r.total,
        `${r.subtotal !== null ? 'Subtotal' : 'Items sum'} ${fmtIDR(base)}` +
        (r.discount ? ` − discount ${fmtIDR(r.discount)}` : '') + (r.tax ? ` + tax ${fmtIDR(r.tax)}` : '') +
        ` = ${fmtIDR(computedTotal)}, but total reads ${fmtIDR(r.total)} (diff ${fmtIDR(r.total - computedTotal)}). Check for a missed promo/discount or a misread digit.`);
    else add('total', 'Total', 'ok', computedTotal, r.total,
      'Total matches ' + (r.discount ? 'subtotal − discount' : r.tax ? 'subtotal + tax' : 'items sum') + '.');
  }

  // Observed 2026-12-25: model put the CHANGE amount in "cash" and omitted
  // "change" (clean: cash Rp10.500 < total Rp189.500). Cash below the total
  // is impossible — flag it even when change is missing.
  if (r.cash !== null && r.total !== null && r.cash < r.total - TOL)
    add('cash-below-total', 'Cash / change', 'mismatch', r.total, r.cash,
      `Cash ${fmtIDR(r.cash)} is less than total ${fmtIDR(r.total)} — impossible. ` +
      `The cash field likely holds the change (kembali) amount; check TUNAI vs KEMBALI lines.`);
  else if (r.cash !== null && r.change === null && r.total !== null)
    add('change-missing', 'Cash / change', 'warning', r.cash - r.total, null,
      `Change not extracted. Cash ${fmtIDR(r.cash)} − total ${fmtIDR(r.total)} = ${fmtIDR(r.cash - r.total)} (suggestion only).`);

  if (r.cash !== null && r.change !== null && r.total !== null) {
    const expectedChange = r.cash - r.total;
    if (Math.abs(expectedChange - r.change) > TOL)
      add('change', 'Cash / change', 'mismatch', expectedChange, r.change,
        `Cash ${fmtIDR(r.cash)} − total ${fmtIDR(r.total)} = ${fmtIDR(expectedChange)}, but change reads ${fmtIDR(r.change)}.`);
    else add('change', 'Cash / change', 'ok', expectedChange, r.change, 'Cash − total matches change.');
  }

  (r.uncertain_fields || []).forEach(f =>
    add('uncertain-' + f, 'Uncertain field', 'warning', null, null,
      `Model marked "${f}" as uncertain — please verify it against the photo.`));

  const mismatches = checks.filter(c => c.status === 'mismatch').length;
  const warnings = checks.filter(c => c.status === 'warning').length;
  const status = mismatches ? 'mismatch' : warnings ? 'warning' : 'ok';
  const score = Math.max(0, 100 - mismatches * 25 - warnings * 8);
  return { status, score, checks, flags,
    computed: { items_sum: itemsKnown ? itemsSum : null, total: computedTotal,
      change: (r.cash !== null && r.total !== null) ? r.cash - r.total : null },
    receipt: r };
}

const csvCell = v => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

/** Flat CSV: one row per item + summary rows. Opens in Excel/Sheets. */
function receiptToCsv(input) {
  const r = normalizeReceipt(input || {});
  const rows = [['merchant', 'date', 'item', 'qty', 'unit_price_idr', 'line_total_idr']];
  r.items.forEach(it => rows.push([r.merchant, r.date, it.name, it.qty, it.unit_price, it.line_total]));
  const summary = [['SUBTOTAL', r.subtotal], ['DISCOUNT', r.discount ? -r.discount : null],
    ['TAX', r.tax], ['TOTAL', r.total], ['CASH', r.cash], ['CHANGE', r.change]];
  summary.forEach(([k, v]) => { if (v !== null && v !== undefined) rows.push([r.merchant, r.date, k, '', '', v]); });
  return rows.map(row => row.map(csvCell).join(',')).join('\n') + '\n';
}

/** Diff original extraction vs user-corrected receipt, for RESULTS.md.
 *  Returns [{field, from, to}] — corrections are marked, never hidden. */
function diffReceipts(original, final) {
  const a = normalizeReceipt(original || {}), b = normalizeReceipt(final || {});
  const out = [];
  const cmp = (field, x, y) => { if (String(x ?? '') !== String(y ?? '')) out.push({ field, from: x ?? null, to: y ?? null }); };
  ['merchant', 'date', 'subtotal', 'discount', 'tax', 'total', 'cash', 'change']
    .forEach(k => cmp(k, a[k], b[k]));
  const n = Math.max(a.items.length, b.items.length);
  for (let i = 0; i < n; i++) {
    if (!a.items[i]) { out.push({ field: `items[${i}]`, from: null, to: b.items[i].name }); continue; }
    if (!b.items[i]) { out.push({ field: `items[${i}]`, from: a.items[i].name, to: null }); continue; }
    ['name', 'qty', 'unit_price', 'line_total'].forEach(k =>
      cmp(`items[${i}].${k}`, a.items[i][k], b.items[i][k]));
  }
  return out;
}

module.exports = { parseAmount, parseDate, extractJson, normalizeReceipt,
  parseModelOutput, validateReceipt, receiptToCsv, diffReceipts, fmtIDR };
