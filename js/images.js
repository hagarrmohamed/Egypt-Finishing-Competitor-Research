/*
 * Image storage. Screenshots and logos are kept in IndexedDB, which holds far
 * more than localStorage. Images are downscaled before saving to keep the
 * browser storage and the backups small.
 */
window.CRD = window.CRD || {};

CRD.Images = (() => {
  const cache = new Map();
  let db = null;
  let available = true;
  const MAX_BYTES = 20 * 1024 * 1024;
  const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

  function open() {
    return new Promise(resolve => {
      if (!('indexedDB' in window)) { available = false; return resolve(); }
      let req;
      try { req = indexedDB.open('efr-images', 1); } catch (e) { available = false; return resolve(); }
      req.onupgradeneeded = () => req.result.createObjectStore('images', { keyPath: 'id' });
      req.onsuccess = () => { db = req.result; resolve(); };
      req.onerror = () => { available = false; resolve(); };
    });
  }

  async function init() {
    await open();
    if (!db) return;
    await new Promise(resolve => {
      const req = db.transaction('images', 'readonly').objectStore('images').getAll();
      req.onsuccess = () => { (req.result || []).forEach(r => cache.set(r.id, r)); resolve(); };
      req.onerror = () => resolve();
    });
  }

  function tx(fn) {
    return new Promise((resolve, reject) => {
      if (!db) return resolve();
      const t = db.transaction('images', 'readwrite');
      fn(t.objectStore('images'));
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('Image storage aborted (storage may be full).'));
    });
  }

  async function put(rec) { cache.set(rec.id, rec); await tx(s => s.put(rec)); return rec.id; }
  async function remove(id) { if (!id || !cache.has(id)) return; cache.delete(id); await tx(s => s.delete(id)); }
  async function clear() { cache.clear(); await tx(s => s.clear()); }
  const get = id => (id && cache.has(id) ? cache.get(id).dataUrl : '');
  const has = id => !!id && cache.has(id);
  const all = () => [...cache.values()];
  const bytes = () => all().reduce((n, r) => n + (r.dataUrl ? r.dataUrl.length : 0), 0);

  function loadImg(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('This file could not be read as an image.'));
      img.src = src;
    });
  }

  /* Validates and downsizes an uploaded file. Returns a stored record id. */
  async function fromFile(file, maxDim) {
    if (!file) throw new Error('No file selected.');
    if (!TYPES.includes(file.type)) throw new Error('Please upload a PNG, JPG, WEBP or GIF image.');
    if (file.size > MAX_BYTES) throw new Error('Image is larger than 20 MB.');
    const objUrl = URL.createObjectURL(file);
    try {
      const img = await loadImg(objUrl);
      const limit = maxDim || 1600;
      const scale = Math.min(1, limit / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
      const rec = { id: CRD.ui.uid('img'), dataUrl, name: file.name, width: w, height: h, createdAt: new Date().toISOString() };
      await put(rec);
      return rec.id;
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  }

  /* Used by backup import. Accepts only data:image URLs. */
  async function importRecord(rec) {
    if (!rec || typeof rec.id !== 'string' || typeof rec.dataUrl !== 'string') return false;
    if (!/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(rec.dataUrl)) return false;
    await put({ id: rec.id.slice(0, 80), dataUrl: rec.dataUrl, name: String(rec.name || '').slice(0, 200),
      width: rec.width || 0, height: rec.height || 0, createdAt: rec.createdAt || new Date().toISOString() });
    return true;
  }

  return { init, put, get, has, all, remove, clear, bytes, fromFile, importRecord, isAvailable: () => available && !!db };
})();
