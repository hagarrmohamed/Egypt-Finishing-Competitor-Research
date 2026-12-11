/* Add / edit forms (modals). */
window.CRD = window.CRD || {};

CRD.forms = (() => {
  const C = CRD.C;
  const S = CRD.Store;
  const { esc, options, openModal, toast, today } = CRD.ui;

  const input = (name, label, value, attrs) =>
    `<label class="field"><span>${label}</span><input name="${name}" value="${esc(value)}" dir="auto" ${attrs || ''}></label>`;
  const area = (name, label, value, rows, ph) =>
    `<label class="field"><span>${label}</span><textarea name="${name}" rows="${rows || 3}" dir="auto" placeholder="${esc(ph || '')}">${esc(value)}</textarea></label>`;
  const select = (name, label, list, value, ph) =>
    `<label class="field"><span>${label}</span><select name="${name}">${options(list, value, ph)}</select></label>`;
  const checks = (name, label, list, values) => `
    <fieldset class="field checks"><legend>${label}</legend><div class="check-grid">${list.map(o => {
      const v = typeof o === 'object' ? o.id : o; const l = typeof o === 'object' ? (o.label || o.name) : o;
      return `<label><input type="checkbox" name="${name}" value="${esc(v)}" data-list ${values.includes(v) ? 'checked' : ''}> ${esc(l)}</label>`;
    }).join('')}</div></fieldset>`;
  const datalist = (id, list) => `<datalist id="${id}">${list.map(x => `<option value="${esc(x)}">`).join('')}</datalist>`;
  const lines = s => String(s || '').split(/\n+/).map(x => x.trim()).filter(Boolean);

  function read(form) {
    const out = {};
    form.querySelectorAll('[name]').forEach(el => {
      if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; return; }
      if (el.type === 'checkbox') {
        if (el.dataset.list !== undefined) { out[el.name] = out[el.name] || []; if (el.checked) out[el.name].push(el.value); }
        else out[el.name] = el.checked;
        return;
      }
      out[el.name] = el.value;
    });
    return out;
  }

  function showErrors(m, errors, dupLink) {
    const box = m.el.querySelector('.form-errors');
    box.innerHTML = errors.length ? `<strong>Please fix:</strong><ul>${errors.map(e => `<li>${esc(e)}</li>`).join('')}</ul>${dupLink || ''}` : '';
    box.hidden = !errors.length;
    if (errors.length) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function modalForm(title, body, saveLabel, size) {
    return openModal({ title, size: size || 'lg', body: `<form class="form" novalidate><div class="form-errors" hidden role="alert"></div>${body}</form>`,
      footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-save>${esc(saveLabel)}</button>` });
  }
  const onSave = (m, fn) => {
    m.el.querySelector('[data-save]').addEventListener('click', fn);
    m.el.querySelector('form').addEventListener('submit', e => { e.preventDefault(); fn(); });
  };

  /* ---------------- competitor ---------------- */
  function competitor(id, onSaved, preset) {
    const c = id ? S.get(id) : null;
    const v = c || Object.assign({ name: '', services: [], sourceUrls: [], keywords: [], verificationStatus: 'Unverified', positioning: 'Not yet assessed',
      positioningBasis: 'hypothesis', targetSegmentBasis: 'hypothesis', lastResearched: today() }, preset || {});
    const body = `
      <h3 class="form-sec">Identity</h3>
      <div class="form-grid">
        ${input('name', 'Company / Facebook Page name *', v.name, 'required maxlength="200" placeholder="Exactly as shown in the Ads Library"')}
        ${input('pageUrl', 'Facebook Page URL', v.pageUrl, 'type="url" placeholder="https://www.facebook.com/…"')}
        ${input('pageId', 'Facebook Page ID (optional)', v.pageId, 'inputmode="numeric" placeholder="numeric id, enables “all ads” link"')}
        ${input('websiteUrl', 'Website URL', v.websiteUrl, 'type="url" placeholder="https://…"')}
        ${input('instagramUrl', 'Instagram URL (verified only)', v.instagramUrl, 'type="url" placeholder="https://www.instagram.com/…"')}
      </div>
      <h3 class="form-sec">Classification</h3>
      <div class="form-grid">
        ${select('segment', 'Segment', C.SEGMENTS, v.segment || '', 'Select…')}
        ${select('classification', 'Competitor classification', C.CLASSIFICATIONS, v.classification || '', 'Select…')}
        ${select('positioning', 'Positioning', C.POSITIONING, v.positioning)}
        ${select('positioningBasis', 'Positioning basis', C.BASIS, v.positioningBasis)}
      </div>
      ${area('description', 'Business description (what their ads / Page say)', v.description, 3)}
      ${area('services', 'Services offered: one per line, only if observed', (v.services || []).join('\n'), 3, 'e.g. Turnkey apartment finishing\n3D interior design')}
      <div class="form-grid">
        ${input('serviceArea', 'City / service area (only if stated)', v.serviceArea, 'placeholder="e.g. New Cairo, 6th of October"')}
        ${select('targetSegmentBasis', 'Target-segment basis', C.BASIS, v.targetSegmentBasis)}
      </div>
      ${area('serviceAreaEvidence', 'Service-area evidence (required when an area is entered)', v.serviceAreaEvidence, 2, 'e.g. Ad 1234… says “فرعنا في التجمع الخامس”')}
      ${area('targetSegment', 'Target customer segment', v.targetSegment, 2, 'Only with evidence; otherwise label it as a hypothesis')}
      ${area('researchNotes', 'Research notes', v.researchNotes, 3)}
      <h3 class="form-sec">Sources &amp; verification</h3>
      <div class="form-grid">
        ${select('verificationStatus', 'Verification status', C.STATUSES, v.verificationStatus)}
        ${input('lastResearched', 'Last researched', v.lastResearched, 'type="date"')}
      </div>
      ${area('keywords', 'Discovered by keywords (one per line)', (v.keywords || []).join('\n'), 2)}
      ${area('verificationNotes', 'Verification evidence', v.verificationNotes, 2, 'Which sources confirm name, services and ads?')}
      ${area('sourceUrls', 'Source links (one per line)', (v.sourceUrls || []).join('\n'), 3, 'https://…')}
      <p class="muted small"><strong>Verified</strong> needs the Facebook Page URL, at least one observed service and at least one linked ad with an Ads Library ID.</p>`;
    const m = modalForm(c ? 'Edit competitor' : 'Add competitor', body, 'Save competitor');
    onSave(m, () => {
      const f = read(m.el.querySelector('form'));
      ['services', 'sourceUrls', 'keywords'].forEach(k => { f[k] = lines(f[k]); });
      if (c) f.id = c.id;
      const res = S.saveCompetitor(f);
      if (!res.ok) return showErrors(m, res.errors, res.duplicateOf ? `<p><a href="#/competitor/${esc(res.duplicateOf)}" data-close-modal>Open the existing record</a></p>` : '');
      m.close();
      toast(`Saved “${res.value.name}” in this browser.`);
      onSaved && onSaved(res.value);
    });
    m.el.querySelectorAll('[data-close-modal]').forEach(a => a.addEventListener('click', () => m.close()));
  }

  /* ---------------- ad ---------------- */
  function ad(adId, onSaved, preset) {
    const a = adId ? S.getAd(adId) : null;
    const v = a || Object.assign({ status: 'Active', verificationStatus: 'Unverified', creativeFormat: 'Unknown', dateCollected: today(), keywords: [],
      strategies: [], angles: [], offers: [], pains: [], tagEvidence: {} }, preset || {});
    const compOpts = S.sorted().map(c => ({ id: c.id, label: `${c.name}${c.classification ? ' · ' + c.classification : ''}` }));
    const tagOpts = dim => C[dim].map(t => ({ id: t.id, label: t.label }));
    const body = `
      <p class="muted small">Copy text exactly from the Meta Ads Library. Leave a field empty if it is not visible. Never reconstruct ad copy from memory.</p>
      <div class="form-grid">
        ${input('libraryId', 'Ads Library ID', v.libraryId, 'inputmode="numeric" placeholder="e.g. 1234567890123456"')}
        ${select('competitorId', 'Linked competitor', compOpts, v.competitorId || '', 'Not linked yet')}
        ${input('advertiserName', 'Advertiser name (as shown)', v.advertiserName)}
        ${input('adLibraryUrl', 'Ad Library link (filled from the ID if empty)', v.adLibraryUrl, 'type="url"')}
      </div>
      ${area('adText', 'Ad copy (primary text)', v.adText, 5)}
      <div class="form-grid">
        ${input('headline', 'Headline', v.headline)}
        ${input('linkCaption', 'Link caption / domain', v.linkCaption)}
        ${input('cta', 'CTA button', v.cta, 'list="dl-cta"')}
        ${input('destination', 'Lead destination (link, WhatsApp, Messenger)', v.destination)}
        ${input('priceText', 'Price shown in the ad (exact)', v.priceText)}
        ${select('creativeFormat', 'Creative format', C.CREATIVE_FORMATS, v.creativeFormat)}
        ${select('status', 'Ad status', C.AD_STATUSES, v.status)}
        ${input('startDate', 'Started running (from Ads Library)', v.startDate, 'type="date"')}
        ${input('platforms', 'Platforms (if visible)', v.platforms)}
        ${input('dateCollected', 'Date collected', v.dateCollected, 'type="date"')}
        ${select('verificationStatus', 'Verification status', C.STATUSES, v.verificationStatus)}
      </div>
      ${area('keywords', 'Discovered by keywords (one per line)', (v.keywords || []).join('\n'), 2)}
      <h3 class="form-sec">Tags &amp; annotation</h3>
      <div class="row-gap"><button type="button" class="btn btn-sm" data-suggest>Suggest tags from ad copy</button>
        <span class="muted small" data-suggest-msg>Rules match visible words only; review every suggestion.</span></div>
      ${checks('offers', 'Offers', tagOpts('OFFERS'), v.offers)}
      ${checks('angles', 'Marketing angles', tagOpts('ANGLES'), v.angles)}
      ${checks('strategies', 'Creative strategy', tagOpts('STRATEGIES'), v.strategies)}
      ${checks('pains', 'Customer pain points', tagOpts('PAINS'), v.pains)}
      ${area('notes', 'Research notes / annotation', v.notes, 3)}
      ${datalist('dl-cta', C.CTAS)}`;
    const m = modalForm(a ? 'Edit ad' : 'Add ad', body, 'Save ad');
    let evidence = Object.assign({}, v.tagEvidence || {});
    let usedRules = v.tagSource && v.tagSource.includes('rule');
    m.el.querySelector('[data-suggest]').addEventListener('click', () => {
      const f = read(m.el.querySelector('form'));
      const sug = C.suggestTags(f.adText + '\n' + f.headline);
      let n = 0;
      ['offers', 'angles', 'strategies', 'pains'].forEach(k => sug[k].forEach(id => {
        const box = m.el.querySelector(`[name="${k}"][value="${id}"]`);
        if (box && !box.checked) { box.checked = true; n++; }
      }));
      evidence = Object.assign(evidence, sug.evidence);
      usedRules = true;
      m.el.querySelector('[data-suggest-msg]').textContent = n ? `${n} tag(s) suggested from the copy. Untick any that do not fit.` : 'No additional tags matched the copy.';
    });
    onSave(m, () => {
      const f = read(m.el.querySelector('form'));
      f.keywords = lines(f.keywords);
      if (a) f.id = a.id;
      f.tagEvidence = {};
      ['offers', 'angles', 'strategies', 'pains'].forEach(k => (f[k] || []).forEach(id => { if (evidence[k + ':' + id]) f.tagEvidence[k + ':' + id] = evidence[k + ':' + id]; }));
      const hasManual = ['offers', 'angles', 'strategies', 'pains'].some(k => (f[k] || []).some(id => !f.tagEvidence[k + ':' + id]));
      f.tagSource = usedRules ? (hasManual ? 'rule+manual' : 'rule') : (hasManual ? 'manual' : '');
      if (f.libraryId && !f.adLibraryUrl) f.adLibraryUrl = C.adLibraryAdUrl(f.libraryId.trim());
      const res = S.saveAd(f);
      if (!res.ok) return showErrors(m, res.errors);
      m.close();
      toast('Ad saved in this browser.');
      onSaved && onSaved(res.value);
    });
  }

  /* ---------------- keyword ---------------- */
  function keyword(id, onSaved, review) {
    const k = id ? S.getKw(id) : null;
    const v = k || { keyword: '', group: 'X', status: 'Not started', advertisers: [] };
    const groups = C.KEYWORD_GROUPS.map(g => ({ id: g.id, label: `${g.id} · ${g.name}` }));
    const custom = [...new Set(S.keywords().map(x => x.group))].filter(g => !C.KEYWORD_GROUPS.some(x => x.id === g)).map(g => ({ id: g, label: g }));
    const body = `
      ${review ? `<div class="notice small">Mark a keyword <strong>Reviewed</strong> only after reading its Ads Library results. Record what you found, including “none relevant”.</div>` : ''}
      <div class="form-grid">
        ${input('keyword', 'Keyword *', v.keyword, 'required')}
        <label class="field"><span>Category</span><input name="group" list="dl-groups" value="${esc(v.group)}" placeholder="e.g. A or a new category name"></label>
        ${select('status', 'Status', C.KW_STATUSES, review ? C.KW_DONE : v.status)}
        ${input('lastSearched', 'Last searched', v.lastSearched || today(), 'type="date"')}
        ${input('resultsText', 'Results shown by Ads Library', v.resultsText, 'placeholder="e.g. ~620"')}
        ${input('relevantAds', 'Relevant ads found', v.relevantAds || 0, 'type="number" min="0"')}
      </div>
      ${area('advertisers', 'Relevant advertisers found (one per line)', (v.advertisers || []).join('\n'), 3)}
      ${area('notes', 'Research notes', v.notes, 3)}
      ${area('error', 'Error details (if the search failed)', v.error, 2)}
      <datalist id="dl-groups">${groups.concat(custom).map(g => `<option value="${esc(g.id)}">${esc(g.label)}</option>`).join('')}</datalist>`;
    const m = modalForm(review ? 'Review keyword · ' + v.keyword : k ? 'Edit keyword' : 'Add keyword', body, 'Save keyword', '');
    onSave(m, () => {
      const f = read(m.el.querySelector('form'));
      f.advertisers = lines(f.advertisers);
      if (k) f.id = k.id; else f.url = C.adLibrarySearchUrl(f.keyword);
      if (k && f.keyword !== k.keyword) f.url = C.adLibrarySearchUrl(f.keyword);
      const res = S.saveKeyword(f);
      if (!res.ok) return showErrors(m, res.errors);
      m.close();
      toast(`Keyword “${res.value.keyword}” saved (${res.value.status}).`);
      onSaved && onSaved(res.value);
    });
  }

  /* ---------------- finding ---------------- */
  function finding(id, onSaved) {
    const f0 = id ? S.getFinding(id) : null;
    const v = f0 || { basis: 'observed', confidence: 'Low', adIds: [] };
    const body = `
      <div class="form-grid">
        ${input('title', 'Finding *', v.title, 'required')}
        ${input('dimension', 'Dimension', v.dimension, 'list="dl-dim" placeholder="e.g. Offers"')}
        ${select('basis', 'Type', [{ id: 'observed', label: 'Observed fact' }, { id: 'hypothesis', label: 'Analyst hypothesis' }, { id: 'recommendation', label: 'Gap / recommendation' }], v.basis)}
        ${select('confidence', 'Confidence', ['Low', 'Medium', 'High'], v.confidence)}
      </div>
      ${area('text', 'Evidence & explanation', v.text, 4)}
      ${area('adIds', 'Supporting ads: Library IDs or ad ids, one per line', v.adIds.map(x => (S.getAd(x) || {}).libraryId || x).join('\n'), 3)}
      <p class="muted small">Do not claim profitability, ROAS or conversions: the Ads Library does not show them for these ads.</p>
      ${datalist('dl-dim', ['Creative strategy', 'Marketing angles', 'Offers', 'Hooks & copywriting', 'CTAs & lead generation', 'Market structure', 'Gaps'])}`;
    const m = modalForm(f0 ? 'Edit finding' : 'Add finding', body, 'Save finding', '');
    onSave(m, () => {
      const f = read(m.el.querySelector('form'));
      const wanted = lines(f.adIds);
      f.adIds = wanted.map(x => (S.getAd(x) ? x : (S.ads().find(a => a.libraryId === x) || {}).id)).filter(Boolean);
      if (f0) f.id = f0.id;
      const res = S.saveFinding(f);
      if (!res.ok) return showErrors(m, res.errors);
      m.close();
      if (f.adIds.length < wanted.length) toast(`${wanted.length - f.adIds.length} supporting ad reference(s) were not found and were left out.`, 'error');
      else toast('Finding saved.');
      onSaved && onSaved(res.value);
    });
  }

  return { competitor, ad, keyword, finding };
})();
