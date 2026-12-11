/* Small, dependency-free UI helpers. */
window.CRD = window.CRD || {};

CRD.ui = (() => {
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = v => (v === null || v === undefined ? '' : String(v)).replace(/[&<>"']/g, ch => ESC[ch]);

  /* Only http(s) links are ever rendered as hrefs. */
  const safeUrl = u => (typeof u === 'string' && /^https?:\/\/[^\s]+$/i.test(u.trim()) ? u.trim() : '');

  const uid = prefix => prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);

  const today = () => {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };

  const fmtDate = s => {
    if (!s) return '';
    const d = new Date(s.length === 10 ? s + 'T00:00:00' : s);
    if (isNaN(d)) return esc(s);
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  const link = (url, label, cls) => {
    const u = safeUrl(url);
    if (!u) return '';
    return `<a class="${cls || 'ext'}" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(label || shortUrl(u))}</a>`;
  };

  const shortUrl = u => {
    try { const x = new URL(u); return (x.hostname.replace(/^www\./, '') + x.pathname).replace(/\/$/, '').slice(0, 48); }
    catch (e) { return u.slice(0, 48); }
  };

  const statusClass = s => ({
    'Verified': 'st-verified', 'Partially Verified': 'st-partial', 'Rejected': 'st-rejected'
  }[s] || 'st-unverified');

  const statusBadge = s => `<span class="badge ${statusClass(s)}">${esc(s || 'Unverified')}</span>`;
  const demoBadge = c => (c && c.isDemo ? '<span class="badge badge-demo" title="Invented example. Not real research.">DEMO EXAMPLE</span>' : '');
  const chip = (t, cls) => `<span class="chip ${cls || ''}">${esc(t)}</span>`;
  const chips = (arr, cls) => (arr && arr.length ? arr.map(t => chip(t, cls)).join('') : '<span class="muted">—</span>');
  const txt = v => (v ? `<span dir="auto">${esc(v)}</span>` : '<span class="muted">Not recorded</span>');
  const multiline = v => (v ? `<div class="pre" dir="auto">${esc(v)}</div>` : '<span class="muted">Not recorded</span>');

  const initials = name => {
    const clean = String(name || '?').replace(/\[DEMO\]\s*/i, '').trim();
    const parts = clean.split(/\s+/).filter(Boolean);
    return ((parts[0] || '?')[0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
  };

  /* ---------- Toasts ---------- */
  function toast(msg, type) {
    const root = document.getElementById('toast-root');
    const el = document.createElement('div');
    el.className = 'toast ' + (type || 'ok');
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, type === 'error' ? 6000 : 3200);
  }

  /* ---------- Modals ---------- */
  const stack = [];
  function openModal({ title, body, footer, size, onClose }) {
    const root = document.getElementById('modal-root');
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `
      <div class="modal ${size || ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <header class="modal-head"><h2>${esc(title)}</h2>
          <button class="icon-btn" data-close aria-label="Close">✕</button></header>
        <div class="modal-body">${body}</div>
        ${footer ? `<footer class="modal-foot">${footer}</footer>` : ''}
      </div>`;
    const prevFocus = document.activeElement;
    const entry = { el: wrap, onClose, prevFocus };
    wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(entry); });
    wrap.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => close(entry)));
    root.appendChild(wrap);
    stack.push(entry);
    document.body.classList.add('modal-open');
    const first = wrap.querySelector('input:not([type=hidden]):not([type=file]), select, textarea, button:not([data-close])');
    (first || wrap.querySelector('.modal')).focus({ preventScroll: true });
    entry.close = () => close(entry);
    return entry;
  }
  function close(entry, silent) {
    const i = stack.indexOf(entry);
    if (i === -1) return;
    stack.splice(i, 1);
    entry.el.remove();
    if (!stack.length) document.body.classList.remove('modal-open');
    if (!silent && entry.onClose) entry.onClose();
    if (entry.prevFocus && entry.prevFocus.focus) entry.prevFocus.focus({ preventScroll: true });
  }
  const closeTop = () => { if (stack.length) close(stack[stack.length - 1]); };
  const hasModal = () => stack.length > 0;

  function confirm({ title, message, confirmLabel, danger }) {
    return new Promise(resolve => {
      let done = false;
      const m = openModal({
        title: title || 'Please confirm',
        size: 'sm',
        body: `<p>${message}</p>`,
        footer: `<button class="btn" data-close>Cancel</button>
                 <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(confirmLabel || 'Confirm')}</button>`,
        onClose: () => { if (!done) resolve(false); }
      });
      m.el.querySelector('[data-ok]').addEventListener('click', () => { done = true; close(m, true); resolve(true); });
      m.el.querySelector('[data-ok]').focus();
    });
  }

  function download(filename, content, mime) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'application/octet-stream' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  const options = (list, selected, placeholder) =>
    (placeholder !== undefined ? `<option value="">${esc(placeholder)}</option>` : '') +
    list.map(o => {
      const v = typeof o === 'object' ? o.id : o;
      const l = typeof o === 'object' ? (o.label || o.name) : o;
      return `<option value="${esc(v)}"${v === selected ? ' selected' : ''}>${esc(l)}</option>`;
    }).join('');

  return { esc, safeUrl, uid, today, fmtDate, debounce, link, shortUrl, statusBadge, statusClass, demoBadge,
    chip, chips, txt, multiline, initials, toast, openModal, close, closeTop, hasModal, confirm, download, options };
})();
