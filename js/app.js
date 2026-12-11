/* Router + event wiring. */
(() => {
  const S = CRD.Store;
  const V = CRD.views;
  const F = CRD.forms;
  const C = CRD.C;
  const { toast, confirm, download, openModal, esc } = CRD.ui;
  const view = document.getElementById('view');
  const titleEl = document.getElementById('page-title');
  let previewModal = null;

  const ROUTES = {
    dashboard: ['Dashboard', V.dashboard],
    competitors: ['Competitors', V.competitors],
    ads: ['Ad gallery', V.adsPage],
    insights: ['Ad insights', V.insightsPage],
    compare: ['Compare competitors', V.compare],
    research: ['Research keywords', V.research],
    data: ['Data & backup', V.dataPage]
  };

  function parseHash() {
    const h = location.hash.replace(/^#\/?/, '');
    const [page, id] = h.split('/');
    return { page: page || 'dashboard', id: id ? decodeURIComponent(id) : '' };
  }

  function render(keepScroll) {
    const { page, id } = parseHash();
    const y = window.scrollY;
    let title, html;
    try {
      if (page === 'competitor') { const r = V.profile(id); title = r.title; html = r.html; }
      else { const route = ROUTES[page] || ROUTES.dashboard; title = route[0]; html = route[1](); }
    } catch (e) {
      console.error(e);
      title = 'Something went wrong';
      html = `<div class="notice notice-error"><strong>This page could not be displayed.</strong> ${esc(e.message)}. Your data is unchanged; export a backup from Data &amp; backup and reload.</div>`;
    }
    titleEl.textContent = title;
    document.title = title + ' · Egypt Finishing Competitor Research';
    view.innerHTML = html;
    wireImages();
    const navKey = page === 'competitor' ? 'competitors' : (ROUTES[page] ? page : 'dashboard');
    document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === navKey));
    document.getElementById('compare-count').textContent = V.state.compare.length ? V.state.compare.length : '';
    window.scrollTo(0, keepScroll ? y : 0);
  }
  const rerender = () => render(true);

  /* Broken image files fall back to the unavailable state instead of a broken icon. */
  function wireImages(root) {
    (root || document).querySelectorAll('img[data-fallback]').forEach(img => {
      const fail = () => {
        const div = document.createElement('div');
        div.className = img.className + ' ad-ph';
        div.innerHTML = '<span>Preview unavailable<br><small>open the Ads Library link</small></span>';
        img.replaceWith(div);
      };
      if (img.complete && img.naturalWidth === 0) fail(); else img.addEventListener('error', fail, { once: true });
    });
  }

  function refreshResults() {
    const box = document.getElementById('results');
    if (!box) return;
    const active = V.filtersActive(V.state.filters);
    const onDash = parseHash().page === 'dashboard';
    box.hidden = onDash && !active;
    box.innerHTML = (!onDash || active) ? V.competitorResults() : '';
    const clear = document.querySelector('[data-action="clear-filters"]');
    if (clear) clear.disabled = !active;
  }
  const refreshDebounced = CRD.ui.debounce(refreshResults, 120);

  /* ---------------- mobile nav ---------------- */
  const sidebar = document.getElementById('sidebar');
  const scrim = document.getElementById('scrim');
  const menuBtn = document.getElementById('menu-btn');
  const setNav = open => { sidebar.classList.toggle('open', open); scrim.hidden = !open; menuBtn.setAttribute('aria-expanded', open); };
  menuBtn.addEventListener('click', () => setNav(!sidebar.classList.contains('open')));
  scrim.addEventListener('click', () => setNav(false));
  document.getElementById('nav').addEventListener('click', () => setNav(false));

  /* ---------------- ad preview ---------------- */
  function previewAd(adId) {
    const a = S.getAd(adId);
    if (!a) return;
    const footer = `<button class="btn btn-ghost-danger" data-action="delete-ad" data-ad="${esc(a.id)}">Delete ad</button><span class="spacer"></span>
      <button class="btn btn-primary" data-action="edit-ad" data-ad="${esc(a.id)}">Edit / annotate / link</button>`;
    if (previewModal) previewModal.close();
    previewModal = openModal({ title: 'Ad · ' + (a.advertiserName || a.libraryId || 'details'), size: 'xl', body: V.adPreviewBody(a), footer,
      onClose: () => { previewModal = null; } });
    wireImages(previewModal.el);
    previewModal.el.querySelectorAll('[data-close-modal]').forEach(l => l.addEventListener('click', () => previewModal && previewModal.close()));
  }
  const closePreview = () => { if (previewModal) previewModal.close(); };

  function quickUpload(adId) {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/png,image/jpeg,image/webp,image/gif';
    inp.addEventListener('change', async () => {
      const f = inp.files[0];
      if (!f) return;
      try {
        const imgId = await CRD.Images.fromFile(f, 1600);
        const res = S.saveAd(Object.assign({}, S.getAd(adId), { imageId: imgId }));
        if (!res.ok) { await CRD.Images.remove(imgId); return toast(res.errors.join(' '), 'error'); }
        toast('Screenshot saved.');
        rerender(); previewAd(adId);
      } catch (e) { toast(e.message, 'error'); }
    });
    inp.click();
  }

  /* ---------------- research helpers ---------------- */
  function openKeyword(id, url) {
    const k = S.markOpened(id);
    if (!k) return;
    if (url) window.open(url, '_blank', 'noopener');
    toast(`Opened “${k.keyword}”. Mark it reviewed after reading the results.`);
    rerender();
  }
  function resumeResearch() {
    const order = ['Failed', 'Opened – pending review', 'Collected – needs review', 'Not started'];
    const next = order.map(s => S.keywords().find(k => k.status === s)).find(Boolean);
    if (!next) return toast('Every keyword is reviewed. Add new keywords to continue.');
    location.hash = '#/research';
    V.state.kwFilters = { q: '', group: '', status: '' };
    render();
    openModal({ title: 'Resume research', size: 'sm', body: `<p>Next keyword not yet reviewed (${esc(next.status)}):</p><p class="kw" dir="auto" style="font-size:18px">${esc(next.keyword)}</p>
      <p class="muted small">${esc(C.groupName(next.group))}</p>`,
      footer: `<button class="btn" data-close>Close</button><button class="btn" data-action="review-keyword" data-id="${esc(next.id)}">Mark reviewed…</button>
        <a class="btn btn-primary" href="${esc(next.url)}" target="_blank" rel="noopener noreferrer" data-action="open-keyword" data-id="${esc(next.id)}">Open in Ads Library ↗</a>` });
  }

  /* ---------------- import / export ---------------- */
  const stamp = () => new Date().toISOString().slice(0, 10);
  const csvOut = (name, fn) => () => { download(`${name}-${stamp()}.csv`, fn(), 'text/csv;charset=utf-8'); toast('CSV exported.'); };

  function exportBackup() {
    download(`finishing-research-backup-${stamp()}.json`, JSON.stringify(S.exportObject(true), null, 2), 'application/json');
    S.markBackup();
    toast('Full backup exported.');
    rerender();
  }

  async function handleImport(file) {
    const mode = (document.querySelector('[name="import-mode"]:checked') || {}).value || 'merge';
    const box = () => document.getElementById('import-report');
    if (file.size > 60 * 1024 * 1024) return toast('File is too large (max 60 MB).', 'error');
    if (mode === 'replace' && !(await confirm({ title: 'Replace all research?', danger: true, confirmLabel: 'Replace everything',
      message: 'Every record stored in this browser will be replaced by the file. Export a backup first if you are unsure.' }))) return;
    try {
      let payload;
      try { payload = JSON.parse(await file.text()); } catch (e) { throw new Error('The file is not valid JSON.'); }
      const r = await S.importParsed(payload, mode);
      const msg = `Imported: ${r.added} added, ${r.updated} updated, ${r.duplicates} duplicate(s) merged${r.images ? `, ${r.images} image(s)` : ''}${r.skipped.length ? `, ${r.skipped.length} skipped` : ''}.`;
      rerender();
      if (box()) box().innerHTML = `<div class="notice ${r.skipped.length ? 'notice-warn' : ''}"><strong>${esc(msg)}</strong>
        ${r.skipped.length ? `<ul>${r.skipped.slice(0, 30).map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}</div>`;
      toast(msg, r.added + r.updated ? 'ok' : 'error');
    } catch (e) {
      if (box()) box().innerHTML = `<div class="notice notice-error">${esc(e.message)}</div>`;
      toast(e.message, 'error');
    }
  }
  const importInput = document.getElementById('import-file');
  importInput.addEventListener('change', () => { const f = importInput.files[0]; importInput.value = ''; if (f) handleImport(f); });

  /* ---------------- delegated actions ---------------- */
  const actions = {
    'add-competitor': d => F.competitor(null, c => { location.hash = '#/competitor/' + encodeURIComponent(c.id); }, d.kw ? { keywords: [d.kw] } : null),
    'edit-competitor': d => F.competitor(d.cid, rerender),
    'delete-competitor': async d => {
      const c = S.get(d.cid);
      if (!c) return;
      const n = S.adsOf(c.id).length;
      const ok = await confirm({ title: 'Delete competitor?', danger: true, confirmLabel: 'Delete permanently',
        message: `Delete <strong>${esc(c.name)}</strong>? ${n ? `Its ${n} ad(s) stay in the gallery as “not linked”.` : ''} This cannot be undone.` });
      if (!ok) return;
      await S.deleteCompetitor(c.id, false);
      V.state.compare = V.state.compare.filter(x => x !== c.id);
      toast('Competitor deleted.');
      location.hash = '#/competitors';
    },
    'add-ad': d => F.ad(null, rerender, Object.assign({}, d.cid ? { competitorId: d.cid } : {}, d.kw ? { keywords: [d.kw] } : {})),
    'edit-ad': d => { closePreview(); F.ad(d.ad, rerender); },
    'delete-ad': async d => {
      if (!(await confirm({ title: 'Delete ad?', danger: true, confirmLabel: 'Delete', message: 'The ad and its tags will be removed from this browser.' }))) return;
      closePreview();
      await S.deleteAd(d.ad); toast('Ad deleted.'); rerender();
    },
    'preview-ad': d => previewAd(d.ad),
    'upload-ad-image': d => quickUpload(d.ad),
    'save-notes': d => { if (S.setPrivateNotes(d.cid, document.getElementById('private-notes').value)) toast('Private notes saved.'); },
    'clear-filters': () => { Object.keys(V.state.filters).forEach(k => { V.state.filters[k] = ''; }); rerender(); },
    'clear-ad-filters': () => { Object.keys(V.state.adFilters).forEach(k => { V.state.adFilters[k] = ''; }); V.state.adLimit = 60; rerender(); },
    'show-all-group': d => { const y = window.scrollY; V.state.expanded[d.group] = true; refreshResults(); window.scrollTo(0, y); },
    'more-ads': () => { const y = window.scrollY; V.state.adLimit += 60; rerender(); window.scrollTo(0, y); },
    'clear-compare': () => { V.state.compare = []; rerender(); },
    'open-keyword': d => openKeyword(d.id, d.url),
    'review-keyword': d => { CRD.ui.closeTop(); F.keyword(d.id, rerender, true); },
    'add-keyword': () => F.keyword(null, rerender),
    'resume-research': resumeResearch,
    'add-finding': () => F.finding(null, rerender),
    'edit-finding': d => F.finding(d.id, rerender),
    'delete-finding': async d => {
      if (!(await confirm({ title: 'Delete finding?', danger: true, confirmLabel: 'Delete', message: 'This finding will be removed.' }))) return;
      S.deleteFinding(d.id); rerender();
    },
    'export-backup': exportBackup,
    'export-json': () => { download(`finishing-research-${stamp()}.json`, JSON.stringify(S.exportObject(false), null, 2), 'application/json'); toast('JSON exported.'); },
    'export-csv-competitors': csvOut('competitors', S.csvCompetitors),
    'export-csv-ads': csvOut('ads', S.csvAds),
    'export-csv-keywords': csvOut('keywords', S.csvKeywords),
    'export-csv-findings': csvOut('findings', S.csvFindings),
    'import': () => importInput.click(),
    'restore-published': async () => {
      if (!(await confirm({ title: 'Restore published research?', confirmLabel: 'Restore', message: 'Published records are reset to the version shipped with the site, replacing your local edits to those records. Records you added yourself are kept.' }))) return;
      const n = S.restorePublished();
      toast(n >= 0 ? `${n} published record(s) restored.` : 'The published research file is not available.', n >= 0 ? 'ok' : 'error');
      rerender();
    },
    'reset-all': async () => {
      if (!(await confirm({ title: 'Delete ALL research?', danger: true, confirmLabel: 'Delete everything',
        message: 'Every competitor, ad, keyword status, finding and screenshot in this browser will be deleted. The published file on the site is not affected. Export a backup first.' }))) return;
      await S.resetAll(); V.state.compare = []; toast('All research deleted from this browser.'); rerender();
    }
  };

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-action]');
    if (!el || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && el.type === 'checkbox')) {
      const sc = e.target.closest('a[data-scroll]');
      if (sc) { e.preventDefault(); const t = document.querySelector(sc.getAttribute('href')); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      return;
    }
    const fn = actions[el.dataset.action];
    if (!fn) return;
    /* Links that open the Ads Library keep their default navigation (new tab). */
    if (!(el.tagName === 'A' && el.target === '_blank')) e.preventDefault();
    fn(el.dataset);
  });

  document.addEventListener('change', e => {
    const el = e.target;
    if (el.dataset.action === 'toggle-compare') {
      const id = el.dataset.id;
      V.state.compare = el.checked ? [...new Set(V.state.compare.concat(id))] : V.state.compare.filter(x => x !== id);
      if (parseHash().page === 'compare') rerender();
      else document.getElementById('compare-count').textContent = V.state.compare.length || '';
      return;
    }
    if (el.dataset.action === 'sort') { V.state.sort = el.value; refreshResults(); return; }
    if (el.dataset.filter && el.tagName === 'SELECT') { V.state.filters[el.dataset.filter] = el.value; refreshResults(); return; }
    if (el.dataset.adfilter && el.tagName === 'SELECT') { V.state.adFilters[el.dataset.adfilter] = el.value; V.state.adLimit = 60; rerender(); return; }
    if (el.dataset.kwfilter && el.tagName === 'SELECT') { V.state.kwFilters[el.dataset.kwfilter] = el.value; rerender(); return; }
    if (el.dataset.insfilter) { V.state.insightFilter[el.dataset.insfilter] = el.value; rerender(); }
  });

  /* Text searches re-render after a pause and restore the caret. */
  const liveSearch = (el, stateObj, attr) => {
    stateObj.q = el.value;
    clearTimeout(el._t);
    el._t = setTimeout(() => {
      const pos = el.selectionStart;
      rerender();
      const ni = document.querySelector(`[${attr}="q"]`);
      if (ni) { ni.focus(); ni.setSelectionRange(pos, pos); }
    }, 220);
  };
  document.addEventListener('input', e => {
    const el = e.target;
    if (el.dataset.filter === 'q') { V.state.filters.q = el.value; refreshDebounced(); }
    if (el.dataset.adfilter === 'q') { V.state.adLimit = 60; liveSearch(el, V.state.adFilters, 'data-adfilter'); }
    if (el.dataset.kwfilter === 'q') liveSearch(el, V.state.kwFilters, 'data-kwfilter');
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (CRD.ui.hasModal()) CRD.ui.closeTop(); else setNav(false); }
  });
  window.addEventListener('hashchange', () => { closePreview(); while (CRD.ui.hasModal()) CRD.ui.closeTop(); render(); });
  window.addEventListener('storage', e => { if (e.key === C.STORAGE_KEY) { S.load(); rerender(); } });

  /* ---------------- boot ---------------- */
  (async () => {
    view.innerHTML = '<p class="muted">Loading research…</p>';
    await CRD.Images.init();
    const pub = await S.fetchPublished();
    S.load();
    render();
    if (!pub) toast('The published research file could not be loaded. Showing data saved in this browser only.', 'error');
    if (!CRD.Images.isAvailable()) toast('Image storage (IndexedDB) is unavailable, so uploaded screenshots will not be saved.', 'error');
  })();
})();
