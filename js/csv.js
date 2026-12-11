/* RFC 4180 CSV parse / stringify (handles quotes, commas, newlines, BOM). */
window.CRD = window.CRD || {};

CRD.CSV = (() => {
  function parse(text) {
    text = String(text || '').replace(/^﻿/, '');
    const rows = [];
    let row = [], field = '', i = 0, inQuotes = false;
    while (i < text.length) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
          inQuotes = false; i++; continue;
        }
        field += ch; i++; continue;
      }
      if (ch === '"') { inQuotes = true; i++; continue; }
      if (ch === ',') { row.push(field); field = ''; i++; continue; }
      if (ch === '\r') { i++; continue; }
      if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
      field += ch; i++;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    const nonEmpty = rows.filter(r => r.some(c => c.trim() !== ''));
    if (!nonEmpty.length) return { headers: [], records: [] };
    const headers = nonEmpty[0].map(h => h.trim());
    const records = nonEmpty.slice(1).map(r => {
      const o = {};
      headers.forEach((h, idx) => { o[h] = (r[idx] || '').trim(); });
      return o;
    });
    return { headers, records };
  }

  function cell(v) {
    if (v === null || v === undefined) return '';
    let s = Array.isArray(v) ? v.join('; ') : String(v);
    /* Neutralise spreadsheet formula injection. */
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  /* Adds a BOM so Excel opens Arabic text correctly. */
  function stringify(headers, rows) {
    const lines = [headers.map(cell).join(',')];
    rows.forEach(r => lines.push(headers.map(h => cell(r[h])).join(',')));
    return '﻿' + lines.join('\r\n');
  }

  const splitList = s => String(s || '').split(/[;|\n]/).map(x => x.trim()).filter(Boolean);

  return { parse, stringify, splitList };
})();
