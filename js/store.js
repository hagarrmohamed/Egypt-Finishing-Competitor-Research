/*
 * Data layer. Every read and write goes through this module, so a backend
 * (REST API, Supabase, Firebase...) can later replace load() / persist()
 * without touching the UI.
 *
 * Shape (schemaVersion 1):
 * { schemaVersion, meta, competitors[], ads[], keywords[], findings[], activity[] }
 *
 * Competitor { id, name, pageUrl, pageId, websiteUrl, instagramUrl, serviceArea, serviceAreaEvidence,
 *   description, services[], segment, classification, positioning, positioningBasis, targetSegment,
 *   targetSegmentBasis, researchNotes, privateNotes, verificationStatus, verificationNotes,
 *   lastResearched, sourceUrls[], keywords[], logoImageId, origin, createdAt, updatedAt }
 * Ad { id, libraryId, competitorId, advertiserName, adLibraryUrl, imageUrl, imageId, adText, headline,
 *   linkCaption, cta, destination, startDate, status, platforms, creativeFormat, multipleVersions,
 *   sameCreativeCount, strategies[], angles[], offers[], pains[], tagEvidence{}, tagSource, priceText,
 *   keywords[], verificationStatus, notes, dateCollected, origin, createdAt, updatedAt }
 * Keyword { id, keyword, lang, group, status, resultsText, cardsCaptured, relevantAds, advertisers[],
 *   lastSearched, url, notes, error, origin, createdAt, updatedAt }
 * Finding { id, dimension, title, text, basis (observed|hypothesis|recommendation), adIds[], confidence,
 *   origin, createdAt, updatedAt }
 * Activity { at, text }
 */
window.CRD = window.CRD || {};

CRD.Store = (() => {
  const C = CRD.C;
  const KEY = C.STORAGE_KEY;
  const { uid } = CRD.ui;
  const COLLECTIONS = ['competitors', 'ads', 'keywords', 'findings'];
  let data = null;

  /* ---------------- sanitising helpers ---------------- */
  const str = (v, max) => (v === null || v === undefined ? '' : String(v)).replace(/\u0000/g, '').trim().slice(0, max || 500);
  const long = v => str(v, 20000);
  const bool = v => v === true || v === 'true' || v === '1' || v === 1 || v === 'yes' || v === 'Yes';
  const int = v => { const n = parseInt(v, 10); return isNaN(n) || n < 0 ? 0 : Math.min(n, 1e7); };
  const date = v => {
    const s = str(v, 40);
    if (!s) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T00:00:00'))) return s;
    const d = new Date(s);
    return isNaN(d) ? null : d.toISOString().slice(0, 10);
  };
  const isoTs = v => { const d = new Date(v); return v && !isNaN(d) ? d.toISOString() : new Date().toISOString(); };
  const list = v => (Array.isArray(v) ? v : CRD.CSV.splitList(v)).map(x => str(x, 300)).filter(Boolean);
  const ids = (v, allowed) => [...new Set(list(v).filter(x => allowed.includes(x)))];
  const oneOf = (v, allowed, fallback) => { const s = str(v); return allowed.includes(s) ? s : fallback; };
  const assetPath = v => { const s = str(v, 500); return /^(data\/[\w./-]+\.(jpe?g|png|webp)|https:\/\/[^\s]+)$/i.test(s) && !s.includes('..') ? s : ''; };
  const tagIds = dim => C[dim].map(t => t.id);

  function url(v, field, errors) {
    const s = str(v, 2000);
    if (!s) return '';
    if (/^https?:\/\/[^\s]+$/i.test(s)) return s;
    if (/^(www\.|facebook\.com|fb\.com|instagram\.com)/i.test(s)) return 'https://' + s;
    errors.push(`${field}: "${s.slice(0, 60)}" is not a valid http(s) link`);
    return '';
  }

  /* ---------------- dedup keys (documented in README) ---------------- */
  const norm = s => String(s || '').toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  function pageKey(u) {
    if (!u) return '';
    try {
      const x = new URL(u);
      const id = x.searchParams.get('id') || x.searchParams.get('view_all_page_id');
      if (id) return 'page:' + id;
      const p = x.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
      if (p[0] === 'profile.php') return '';
      return p.length ? 'page:' + p[p.length - 1].toLowerCase() : '';
    } catch (e) { return ''; }
  }
  /* Ad: Library ID when present, otherwise advertiser + first 160 normalised characters of copy + start date. */
  const adKey = a => (a.libraryId ? 'lib:' + a.libraryId : 'fp:' + norm(a.advertiserName) + '|' + norm(a.adText + ' ' + a.headline).slice(0, 160) + '|' + (a.startDate || ''));
  /* Competitor: Facebook Page id / username when present, otherwise normalised name. */
  const competitorKey = c => pageKey(c.pageUrl) || (c.pageId ? 'page:' + c.pageId : '') || 'name:' + norm(c.name);
  const keywordKey = k => 'kw:' + norm(k.keyword);

  /* ---------------- normalisers ---------------- */
  function normCompetitor(raw) {
    const r = raw || {};
    const errors = [];
    const d = k => { const v = date(r[k]); if (v === null) { errors.push(`${k}: invalid date`); return ''; } return v; };
    const status = str(r.verificationStatus);
    if (status && !C.STATUSES.includes(status)) errors.push(`Verification status must be one of: ${C.STATUSES.join(', ')}`);
    const value = {
      id: str(r.id, 80) || uid('cmp'),
      name: str(r.name || r.brandName, 200),
      pageUrl: url(r.pageUrl || r.facebookUrl, 'Facebook Page URL', errors),
      pageId: str(r.pageId, 40).replace(/\D/g, ''),
      websiteUrl: url(r.websiteUrl, 'Website URL', errors),
      instagramUrl: url(r.instagramUrl, 'Instagram URL', errors),
      serviceArea: str(r.serviceArea, 300),
      serviceAreaEvidence: long(r.serviceAreaEvidence),
      description: long(r.description),
      services: list(r.services),
      segment: oneOf(r.segment, C.SEGMENTS, ''),
      classification: oneOf(r.classification, C.CLASSIFICATIONS, ''),
      positioning: oneOf(r.positioning, C.POSITIONING, 'Not yet assessed'),
      positioningBasis: oneOf(r.positioningBasis, ['observed', 'hypothesis'], 'hypothesis'),
      targetSegment: long(r.targetSegment),
      targetSegmentBasis: oneOf(r.targetSegmentBasis, ['observed', 'hypothesis'], 'hypothesis'),
      researchNotes: long(r.researchNotes),
      privateNotes: long(r.privateNotes),
      verificationStatus: C.STATUSES.includes(status) ? status : 'Unverified',
      verificationNotes: long(r.verificationNotes),
      lastResearched: d('lastResearched'),
      sourceUrls: list(r.sourceUrls).map(u => url(u, 'Source URL', errors)).filter(Boolean),
      keywords: list(r.keywords),
      logoImageId: str(r.logoImageId, 80),
      origin: oneOf(r.origin, ['research', 'user'], 'user'),
      createdAt: isoTs(r.createdAt),
      updatedAt: isoTs(r.updatedAt)
    };
    if (!value.name) errors.push('Company / Page name is required');
    if (value.serviceArea && !value.serviceAreaEvidence) errors.push('A service area needs evidence (where was it stated?). Leave the area empty if it is not verified.');
    return { value, errors };
  }

  function normAd(raw) {
    const a = raw || {};
    const errors = [];
    const d = k => { const v = date(a[k]); if (v === null) { errors.push(`Ad ${k}: invalid date`); return ''; } return v; };
    const libraryId = str(a.libraryId, 40);
    if (libraryId && !/^\d{6,25}$/.test(libraryId)) errors.push('Library ID must be the numeric ID shown in the Ads Library.');
    const ev = a.tagEvidence && typeof a.tagEvidence === 'object' ? a.tagEvidence : {};
    const value = {
      id: str(a.id, 80) || (libraryId ? 'ad-' + libraryId : uid('ad')),
      libraryId,
      competitorId: str(a.competitorId, 80),
      advertiserName: str(a.advertiserName, 200),
      adLibraryUrl: url(a.adLibraryUrl, 'Ad Library link', errors) || (libraryId ? C.adLibraryAdUrl(libraryId) : ''),
      imageUrl: assetPath(a.imageUrl),
      imageId: str(a.imageId, 80),
      adText: long(a.adText),
      headline: str(a.headline, 1000),
      linkCaption: str(a.linkCaption, 300),
      cta: str(a.cta, 100),
      destination: str(a.destination, 1000),
      startDate: d('startDate'),
      status: oneOf(a.status, C.AD_STATUSES, 'Unknown'),
      platforms: str(a.platforms, 200),
      creativeFormat: oneOf(a.creativeFormat, C.CREATIVE_FORMATS, 'Unknown'),
      multipleVersions: bool(a.multipleVersions),
      sameCreativeCount: int(a.sameCreativeCount),
      strategies: ids(a.strategies, tagIds('STRATEGIES')),
      angles: ids(a.angles, tagIds('ANGLES')),
      offers: ids(a.offers, tagIds('OFFERS')),
      pains: ids(a.pains, tagIds('PAINS')),
      tagEvidence: Object.fromEntries(Object.entries(ev).slice(0, 60).map(([k, v]) => [str(k, 60), str(v, 200)])),
      tagSource: oneOf(a.tagSource, ['rule', 'manual', 'rule+manual', ''], ''),
      priceText: str(a.priceText, 300),
      keywords: list(a.keywords),
      verificationStatus: oneOf(a.verificationStatus, C.STATUSES, 'Unverified'),
      notes: long(a.notes),
      dateCollected: d('dateCollected'),
      origin: oneOf(a.origin, ['research', 'user'], 'user'),
      createdAt: isoTs(a.createdAt),
      updatedAt: isoTs(a.updatedAt)
    };
    if (!value.libraryId && !value.adText && !value.headline) errors.push('An ad needs a Library ID or its ad copy.');
    if (value.verificationStatus === 'Verified' && !value.libraryId) errors.push('An ad marked Verified needs its Ads Library ID.');
    return { value, errors };
  }

  function normKeyword(raw) {
    const k = raw || {};
    const errors = [];
    const d = date(k.lastSearched);
    const value = {
      id: str(k.id, 80) || uid('kw'),
      keyword: str(k.keyword, 200),
      lang: oneOf(k.lang, ['Arabic', 'English', 'Mixed'], C.isArabic(k.keyword) ? (/[A-Za-z]/.test(k.keyword) ? 'Mixed' : 'Arabic') : 'English'),
      group: str(k.group, 20) || 'X',
      status: oneOf(k.status, C.KW_STATUSES, 'Not started'),
      resultsText: str(k.resultsText, 40),
      cardsCaptured: int(k.cardsCaptured),
      relevantAds: int(k.relevantAds),
      advertisers: list(k.advertisers),
      lastSearched: d === null ? '' : d,
      url: str(k.url, 2000) || C.adLibrarySearchUrl(str(k.keyword, 200)),
      notes: long(k.notes),
      error: str(k.error, 1000),
      origin: oneOf(k.origin, ['research', 'user'], 'user'),
      createdAt: isoTs(k.createdAt),
      updatedAt: isoTs(k.updatedAt)
    };
    if (!/^https:\/\/www\.facebook\.com\/ads\/library\//.test(value.url)) value.url = C.adLibrarySearchUrl(value.keyword);
    if (!value.keyword) errors.push('Keyword is required');
    return { value, errors };
  }

  function normFinding(raw) {
    const f = raw || {};
    const errors = [];
    const value = {
      id: str(f.id, 80) || uid('fnd'),
      dimension: str(f.dimension, 80),
      title: str(f.title, 300),
      text: long(f.text),
      basis: oneOf(f.basis, ['observed', 'hypothesis', 'recommendation'], 'observed'),
      adIds: list(f.adIds),
      confidence: oneOf(f.confidence, ['Low', 'Medium', 'High'], 'Low'),
      origin: oneOf(f.origin, ['research', 'user'], 'user'),
      createdAt: isoTs(f.createdAt),
      updatedAt: isoTs(f.updatedAt)
    };
    if (!value.title) errors.push('Finding title is required');
    return { value, errors };
  }

  const NORM = { competitors: normCompetitor, ads: normAd, keywords: normKeyword, findings: normFinding };

  /* Rules that keep the research honest. */
  function competitorProblems(c) {
    const out = [];
    if (c.verificationStatus === 'Verified') {
      if (!c.pageUrl) out.push('A Verified competitor needs its Facebook Page URL.');
      if (!c.services.length) out.push('A Verified competitor needs at least one observed service.');
      if (!adsOf(c.id).some(a => a.libraryId)) out.push('A Verified competitor needs at least one linked ad with an Ads Library ID.');
    }
    return out;
  }

  /* ---------------- persistence ---------------- */
  const blank = () => ({
    schemaVersion: C.SCHEMA_VERSION,
    meta: { lastBackupAt: '', lastSavedAt: '', researchVersion: '', researchSyncedAt: '', deletedResearchIds: [], duplicatesBlocked: 0 },
    competitors: [], ads: [], keywords: [], findings: [], activity: []
  });

  let published = null;
  async function fetchPublished() {
    try {
      const res = await fetch('data/research.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const json = await res.json();
      published = { version: str(json.researchVersion, 40), meta: json };
      COLLECTIONS.forEach(col => {
        published[col] = (json[col] || []).map(r => NORM[col](Object.assign({}, r, { origin: 'research' })).value);
      });
      published.activity = (json.activity || []).slice(0, 200).map(x => ({ at: isoTs(x.at), text: str(x.text, 400) }));
    } catch (e) {
      published = null;
      console.warn('Published research could not be loaded:', e.message);
    }
    return published;
  }
  function setPublished(json) { /* used by tests */
    published = { version: str(json.researchVersion, 40), meta: json };
    COLLECTIONS.forEach(col => { published[col] = (json[col] || []).map(r => NORM[col](Object.assign({}, r, { origin: 'research' })).value); });
    published.activity = (json.activity || []).map(x => ({ at: isoTs(x.at), text: str(x.text, 400) }));
  }

  /*
   * Merge published research into local data:
   * new published records are added; published records not edited locally since the
   * last sync are refreshed; locally edited and locally deleted records are kept as they are.
   */
  function syncPublished() {
    if (!published || data.meta.researchVersion === published.version) return 0;
    const removed = new Set(data.meta.deletedResearchIds || []);
    let changed = 0;
    COLLECTIONS.forEach(col => {
      published[col].forEach(p => {
        if (removed.has(p.id)) return;
        const i = data[col].findIndex(x => x.id === p.id);
        if (i === -1) { data[col].push(JSON.parse(JSON.stringify(p))); changed++; return; }
        const edited = data.meta.researchSyncedAt && data[col][i].updatedAt >= data.meta.researchSyncedAt;
        if (!edited) { data[col][i] = JSON.parse(JSON.stringify(p)); changed++; }
      });
    });
    const seen = new Set(data.activity.map(a => a.at + a.text));
    published.activity.forEach(a => { if (!seen.has(a.at + a.text)) data.activity.push(a); });
    data.activity.sort((a, b) => b.at.localeCompare(a.at));
    data.meta.researchVersion = published.version;
    data.meta.researchSyncedAt = new Date().toISOString();
    persist();
    return changed;
  }

  function hydrate(parsed) {
    const d = blank();
    Object.assign(d.meta, parsed.meta || {});
    COLLECTIONS.forEach(col => { d[col] = (parsed[col] || []).map(r => NORM[col](r).value); });
    d.activity = (parsed.activity || []).slice(0, 500).map(x => ({ at: isoTs(x.at), text: str(x.text, 400) }));
    return d;
  }

  /*
   * Storage is compact: records identical to the published research are not written to
   * localStorage (only their ids, under "omitted"); they are restored from data/research.json
   * on load. Only local additions and edits take space in the browser.
   */
  let carriedOmitted = null; // omitted ids kept while the published file is unavailable
  function restoreOmitted(parsed) {
    carriedOmitted = null;
    const om = parsed && parsed.omitted;
    if (!om) return;
    if (!published) { carriedOmitted = om; return; }
    COLLECTIONS.forEach(col => {
      const have = new Set(data[col].map(r => r.id));
      const byId = new Map(published[col].map(r => [r.id, r]));
      (om[col] || []).forEach(id => {
        const p = byId.get(id);
        if (p && !have.has(id)) data[col].push(JSON.parse(JSON.stringify(p)));
      });
    });
  }

  function load() {
    let raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { /* storage blocked */ }
    if (!raw) { data = blank(); carriedOmitted = null; syncPublished(); persist(); return; }
    try {
      const parsed = JSON.parse(raw);
      data = hydrate(parsed);
      restoreOmitted(parsed);
      syncPublished();
    } catch (e) {
      try { localStorage.setItem(KEY + '.corrupt.' + Date.now(), raw); } catch (_) { /* ignore */ }
      data = blank();
      CRD.ui.toast('Saved data could not be read. A copy was kept; please import your latest backup.', 'error');
    }
  }

  function compactForStorage() {
    const out = { schemaVersion: data.schemaVersion, meta: data.meta, activity: data.activity, omitted: {} };
    COLLECTIONS.forEach(col => {
      const pub = published ? new Map(published[col].map(r => [r.id, JSON.stringify(r)])) : null;
      const keep = [], omit = [];
      data[col].forEach(r => { if (pub && pub.get(r.id) === JSON.stringify(r)) omit.push(r.id); else keep.push(r); });
      out[col] = keep;
      out.omitted[col] = pub ? omit : ((carriedOmitted && carriedOmitted[col]) || []);
    });
    return out;
  }

  function persist() {
    data.meta.lastSavedAt = new Date().toISOString();
    try { localStorage.setItem(KEY, JSON.stringify(compactForStorage())); return true; }
    catch (e) { CRD.ui.toast('Could not save: browser storage is full or blocked. Export a backup now.', 'error'); return false; }
  }

  function log(text) {
    data.activity.unshift({ at: new Date().toISOString(), text: str(text, 400) });
    if (data.activity.length > 500) data.activity.length = 500;
  }
  const commit = msg => { if (msg) { log(msg); data.meta.lastUserEditAt = new Date().toISOString(); } return persist(); };

  /* ---------------- queries ---------------- */
  const competitors = () => data.competitors;
  const ads = () => data.ads;
  const keywords = () => data.keywords;
  const findings = () => data.findings;
  const get = id => data.competitors.find(c => c.id === id) || null;
  const getAd = id => data.ads.find(a => a.id === id) || null;
  const getKw = id => data.keywords.find(k => k.id === id) || null;
  const getFinding = id => data.findings.find(f => f.id === id) || null;
  const adsOf = cid => data.ads.filter(a => a.competitorId === cid);
  const isCompetitor = c => C.COMPETITOR_CLASSES.includes(c.classification);
  const rankOf = c => [C.CLASSIFICATIONS.indexOf(c.classification) === -1 ? 9 : C.CLASSIFICATIONS.indexOf(c.classification),
    ['Verified', 'Partially Verified', 'Unverified', 'Rejected'].indexOf(c.verificationStatus)];
  const sorted = () => data.competitors.slice().sort((a, b) => {
    const x = rankOf(a), y = rankOf(b);
    return x[0] - y[0] || x[1] - y[1] || adsOf(b.id).length - adsOf(a.id).length || a.name.localeCompare(b.name);
  });

  /* ---------------- competitor mutations ---------------- */
  function findDuplicateCompetitor(v) {
    const k = competitorKey(v);
    return data.competitors.find(c => c.id !== v.id && competitorKey(c) === k) || null;
  }

  function saveCompetitor(input) {
    const existing = input.id ? get(input.id) : null;
    const merged = Object.assign({}, existing || {}, input);
    merged.createdAt = existing ? existing.createdAt : new Date().toISOString();
    merged.origin = existing ? existing.origin : 'user';
    merged.updatedAt = new Date().toISOString();
    const { value, errors } = normCompetitor(merged);
    const dup = findDuplicateCompetitor(value) || (!existing && get(value.id)) || null;
    if (dup) errors.push(`Duplicate: “${dup.name}” already uses this Facebook Page or name.`);
    const problems = errors.concat(competitorProblems(value));
    if (problems.length) { if (dup) { data.meta.duplicatesBlocked++; persist(); } return { ok: false, errors: problems, duplicateOf: dup && dup.id }; }
    if (existing) data.competitors[data.competitors.indexOf(existing)] = value;
    else data.competitors.unshift(value);
    if (existing && existing.logoImageId && existing.logoImageId !== value.logoImageId) CRD.Images.remove(existing.logoImageId);
    return { ok: commit(`${existing ? 'Updated' : 'Added'} competitor “${value.name}”`), value, errors: [] };
  }

  function markDeleted(rec) {
    if (rec.origin === 'research') data.meta.deletedResearchIds = (data.meta.deletedResearchIds || []).concat(rec.id);
  }

  /* Deleting a competitor keeps its ads but unlinks them, unless removeAds is true. */
  async function deleteCompetitor(id, removeAds) {
    const c = get(id);
    if (!c) return;
    markDeleted(c);
    data.competitors = data.competitors.filter(x => x.id !== id);
    const linked = adsOf(id);
    if (removeAds) {
      linked.forEach(markDeleted);
      data.ads = data.ads.filter(a => a.competitorId !== id);
      for (const a of linked) await CRD.Images.remove(a.imageId);
    } else linked.forEach(a => { a.competitorId = ''; a.updatedAt = new Date().toISOString(); });
    commit(`Deleted competitor “${c.name}”${removeAds ? ` and ${linked.length} ad(s)` : ''}`);
    await CRD.Images.remove(c.logoImageId);
  }

  function setPrivateNotes(cid, text) {
    const c = get(cid);
    if (!c) return false;
    c.privateNotes = long(text);
    c.updatedAt = new Date().toISOString();
    return commit();
  }

  /* ---------------- ad mutations ---------------- */
  function findDuplicateAd(v) {
    const k = adKey(v);
    return data.ads.find(a => a.id !== v.id && adKey(a) === k) || null;
  }

  function saveAd(input) {
    const existing = input.id ? getAd(input.id) : null;
    const merged = Object.assign({}, existing || {}, input);
    merged.createdAt = existing ? existing.createdAt : new Date().toISOString();
    merged.origin = existing ? existing.origin : 'user';
    merged.updatedAt = new Date().toISOString();
    const { value, errors } = normAd(merged);
    if (value.competitorId && !get(value.competitorId)) errors.push('The linked competitor no longer exists.');
    const dup = findDuplicateAd(value) || (!existing && getAd(value.id)) || null;
    if (dup) errors.push(`Duplicate: this ad is already recorded${dup.libraryId ? ' (Library ID ' + dup.libraryId + ')' : ''} for “${dup.advertiserName || 'unknown advertiser'}”.`);
    if (errors.length) { if (dup) { data.meta.duplicatesBlocked++; persist(); } return { ok: false, errors, duplicateOf: dup && dup.id }; }
    if (!value.advertiserName && value.competitorId) value.advertiserName = get(value.competitorId).name;
    if (existing) data.ads[data.ads.indexOf(existing)] = value; else data.ads.unshift(value);
    if (existing && existing.imageId && existing.imageId !== value.imageId) CRD.Images.remove(existing.imageId);
    const c = get(value.competitorId);
    if (c) c.updatedAt = new Date().toISOString();
    return { ok: commit(`${existing ? 'Updated' : 'Added'} ad ${value.libraryId || ''} ${value.advertiserName ? '(' + value.advertiserName + ')' : ''}`), value, errors: [] };
  }

  async function deleteAd(id) {
    const a = getAd(id);
    if (!a) return;
    markDeleted(a);
    data.ads = data.ads.filter(x => x.id !== id);
    data.findings.forEach(f => { f.adIds = f.adIds.filter(x => x !== id); });
    commit(`Deleted ad ${a.libraryId || a.id}`);
    await CRD.Images.remove(a.imageId);
  }

  /* ---------------- keyword mutations ---------------- */
  function saveKeyword(input) {
    const existing = input.id ? getKw(input.id) : null;
    const merged = Object.assign({}, existing || {}, input);
    merged.createdAt = existing ? existing.createdAt : new Date().toISOString();
    merged.origin = existing ? existing.origin : 'user';
    merged.updatedAt = new Date().toISOString();
    const { value, errors } = normKeyword(merged);
    const dup = data.keywords.find(k => k.id !== value.id && keywordKey(k) === keywordKey(value));
    if (dup) errors.push(`Duplicate: “${dup.keyword}” is already in the keyword list.`);
    if (value.status === C.KW_DONE && !value.lastSearched) errors.push('A reviewed keyword needs the date it was searched.');
    if (errors.length) return { ok: false, errors };
    if (existing) data.keywords[data.keywords.indexOf(existing)] = value; else data.keywords.push(value);
    return { ok: commit(`${existing ? 'Updated' : 'Added'} keyword “${value.keyword}” (${value.status})`), value, errors: [] };
  }

  /* Opening a search never completes it: it only moves "Not started"/"Failed" to "Opened – pending review". */
  function markOpened(id) {
    const k = getKw(id);
    if (!k) return null;
    if (k.status === 'Not started' || k.status === 'Failed') {
      k.status = 'Opened – pending review';
      k.error = '';
    }
    k.lastSearched = new Date().toISOString().slice(0, 10);
    k.updatedAt = new Date().toISOString();
    commit(`Opened Ads Library search “${k.keyword}”`);
    return k;
  }

  function deleteKeyword(id) {
    const k = getKw(id);
    if (!k) return;
    markDeleted(k);
    data.keywords = data.keywords.filter(x => x.id !== id);
    commit(`Deleted keyword “${k.keyword}”`);
  }

  /* ---------------- findings ---------------- */
  function saveFinding(input) {
    const existing = input.id ? getFinding(input.id) : null;
    const merged = Object.assign({}, existing || {}, input);
    merged.createdAt = existing ? existing.createdAt : new Date().toISOString();
    merged.origin = existing ? existing.origin : 'user';
    merged.updatedAt = new Date().toISOString();
    const { value, errors } = normFinding(merged);
    value.adIds = value.adIds.filter(getAd);
    if (errors.length) return { ok: false, errors };
    if (existing) data.findings[data.findings.indexOf(existing)] = value; else data.findings.push(value);
    return { ok: commit(`${existing ? 'Updated' : 'Added'} finding “${value.title}”`), value, errors: [] };
  }
  function deleteFinding(id) {
    const f = getFinding(id);
    if (!f) return;
    markDeleted(f);
    data.findings = data.findings.filter(x => x.id !== id);
    commit(`Deleted finding “${f.title}”`);
  }

  /* ---------------- restore / reset ---------------- */
  function restorePublished() {
    if (!published) return -1;
    let n = 0;
    COLLECTIONS.forEach(col => {
      const pubIds = new Set(published[col].map(r => r.id));
      data[col] = data[col].filter(r => !pubIds.has(r.id)).concat(JSON.parse(JSON.stringify(published[col])));
      n += published[col].length;
    });
    data.meta.deletedResearchIds = [];
    data.meta.researchVersion = published.version;
    data.meta.researchSyncedAt = new Date().toISOString();
    commit('Restored published research records');
    return n;
  }

  async function resetAll() {
    data = blank();
    data.meta.researchVersion = published ? published.version : '';
    data.meta.researchSyncedAt = new Date().toISOString();
    data.meta.deletedResearchIds = published ? COLLECTIONS.flatMap(col => published[col].map(r => r.id)) : [];
    await CRD.Images.clear();
    commit('Deleted all research in this browser');
  }

  /* ---------------- import / export ---------------- */
  function exportObject(includeImages) {
    const out = {
      app: 'egypt-finishing-competitor-research',
      schemaVersion: C.SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      researchVersion: data.meta.researchVersion
    };
    COLLECTIONS.forEach(col => { out[col] = JSON.parse(JSON.stringify(data[col])); });
    out.activity = data.activity.slice(0, 200);
    if (includeImages) {
      const used = new Set();
      data.competitors.forEach(c => c.logoImageId && used.add(c.logoImageId));
      data.ads.forEach(a => a.imageId && used.add(a.imageId));
      out.images = CRD.Images.all().filter(r => used.has(r.id));
    }
    return out;
  }
  function markBackup() { log('Exported a full backup'); data.meta.lastBackupAt = new Date().toISOString(); persist(); }

  const COMP_COLS = ['id', 'name', 'pageUrl', 'pageId', 'websiteUrl', 'instagramUrl', 'segment', 'classification', 'positioning', 'positioningBasis',
    'services', 'description', 'serviceArea', 'serviceAreaEvidence', 'targetSegment', 'targetSegmentBasis', 'adsCollected', 'activeAds',
    'verificationStatus', 'verificationNotes', 'lastResearched', 'keywords', 'sourceUrls', 'researchNotes'];
  const AD_COLS = ['id', 'libraryId', 'adLibraryUrl', 'competitorId', 'competitorName', 'advertiserName', 'status', 'startDate', 'creativeFormat',
    'multipleVersions', 'sameCreativeCount', 'headline', 'adText', 'linkCaption', 'cta', 'destination', 'priceText', 'strategies', 'angles', 'offers',
    'pains', 'tagSource', 'keywords', 'verificationStatus', 'notes', 'dateCollected', 'hasPreview'];
  const KW_COLS = ['id', 'keyword', 'lang', 'group', 'groupName', 'status', 'resultsText', 'cardsCaptured', 'relevantAds', 'advertisers', 'lastSearched', 'url', 'notes', 'error'];
  const FIND_COLS = ['id', 'dimension', 'title', 'text', 'basis', 'confidence', 'adIds'];

  const csvCompetitors = () => CRD.CSV.stringify(COMP_COLS, data.competitors.map(c => Object.assign({}, c,
    { adsCollected: adsOf(c.id).length, activeAds: adsOf(c.id).filter(a => a.status === 'Active').length })));
  const csvAds = () => CRD.CSV.stringify(AD_COLS, data.ads.map(a => Object.assign({}, a, {
    competitorName: (get(a.competitorId) || {}).name || '', hasPreview: a.imageId || a.imageUrl ? 'yes' : 'no',
    strategies: a.strategies.map(x => C.tagLabel('STRATEGIES', x)), angles: a.angles.map(x => C.tagLabel('ANGLES', x)),
    offers: a.offers.map(x => C.tagLabel('OFFERS', x)), pains: a.pains.map(x => C.tagLabel('PAINS', x)) })));
  const csvKeywords = () => CRD.CSV.stringify(KW_COLS, data.keywords.map(k => Object.assign({}, k, { groupName: C.groupName(k.group) })));
  const csvFindings = () => CRD.CSV.stringify(FIND_COLS, data.findings);

  /*
   * Import a JSON export/backup. mode = 'merge' or 'replace'.
   * Merge matches by id first, then by the dedup key (Library ID / Page / keyword text),
   * so the same ad or advertiser is never stored twice.
   */
  async function importParsed(payload, mode) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('JSON must be an export or backup file from this app.');
    if (!COLLECTIONS.some(col => Array.isArray(payload[col]))) throw new Error('The file has no competitors, ads, keywords or findings arrays.');
    if (payload.schemaVersion && payload.schemaVersion > C.SCHEMA_VERSION) throw new Error('This file comes from a newer version of the app.');
    const report = { added: 0, updated: 0, duplicates: 0, skipped: [], images: 0 };
    const keyFn = { competitors: competitorKey, ads: adKey, keywords: keywordKey, findings: f => 'id:' + f.id };
    const incoming = {};
    COLLECTIONS.forEach(col => {
      incoming[col] = [];
      (Array.isArray(payload[col]) ? payload[col] : []).forEach((raw, i) => {
        const { value, errors } = NORM[col](raw);
        if (errors.length) report.skipped.push(`${col} row ${i + 1}: ${errors.join('; ')}`);
        else incoming[col].push(value);
      });
    });
    if (mode === 'replace') {
      const fresh = blank();
      fresh.meta = Object.assign(fresh.meta, { researchVersion: data.meta.researchVersion, researchSyncedAt: new Date().toISOString(),
        deletedResearchIds: published ? COLLECTIONS.flatMap(col => published[col].map(r => r.id)) : [] });
      COLLECTIONS.forEach(col => {
        const seen = new Set();
        incoming[col].forEach(v => { const k = keyFn[col](v); if (seen.has(k)) { report.duplicates++; return; } seen.add(k); fresh[col].push(v); report.added++; });
      });
      fresh.meta.deletedResearchIds = fresh.meta.deletedResearchIds.filter(id => !COLLECTIONS.some(col => fresh[col].some(r => r.id === id)));
      fresh.activity = data.activity;
      data = fresh;
    } else {
      COLLECTIONS.forEach(col => {
        incoming[col].forEach(v => {
          const match = data[col].find(x => x.id === v.id) || data[col].find(x => keyFn[col](x) === keyFn[col](v));
          if (match) {
            if (match.id !== v.id) report.duplicates++;
            v.id = match.id;
            v.updatedAt = new Date().toISOString();
            data[col][data[col].indexOf(match)] = v;
            report.updated++;
          } else { data[col].push(v); report.added++; }
        });
      });
    }
    data.ads.forEach(a => { if (a.competitorId && !get(a.competitorId)) a.competitorId = ''; });
    if (Array.isArray(payload.images)) for (const rec of payload.images) if (await CRD.Images.importRecord(rec)) report.images++;
    commit(`Imported file (${mode}): ${report.added} added, ${report.updated} updated, ${report.duplicates} duplicate(s) merged`);
    return report;
  }

  /* ---------------- statistics (always computed from data) ---------------- */
  function tally(items, fn) {
    const m = new Map();
    items.forEach(x => [].concat(fn(x) || []).forEach(k => { if (k) m.set(k, (m.get(k) || 0) + 1); }));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }

  function stats() {
    const comps = data.competitors.filter(isCompetitor);
    const compIds = new Set(comps.map(c => c.id));
    const relAds = data.ads.filter(a => compIds.has(a.competitorId));
    const kws = data.keywords;
    const done = kws.filter(k => k.status === C.KW_DONE).length;
    const uniqueAdvertisers = new Set(data.ads.map(a => norm(a.advertiserName)).filter(Boolean)).size;
    return {
      competitors: comps.length,
      direct: comps.filter(c => c.classification === 'Direct competitor').length,
      indirect: comps.filter(c => c.classification === 'Indirect competitor').length,
      adjacent: comps.filter(c => c.classification === 'Adjacent business').length,
      notRelevant: data.competitors.filter(c => c.classification === 'Not relevant').length,
      verifiedCompetitors: comps.filter(c => c.verificationStatus === 'Verified').length,
      adRecords: data.ads.length,
      relAds: relAds.length,
      verifiedAds: data.ads.filter(a => a.verificationStatus === 'Verified').length,
      activeAds: data.ads.filter(a => a.status === 'Active').length,
      inactiveAds: data.ads.filter(a => a.status === 'Inactive').length,
      unknownStatusAds: data.ads.filter(a => a.status === 'Unknown').length,
      uniqueAdvertisers,
      unlinkedAds: data.ads.filter(a => !a.competitorId).length,
      adsWithPreview: data.ads.filter(a => a.imageId || a.imageUrl).length,
      adsTagged: data.ads.filter(a => a.strategies.length + a.angles.length + a.offers.length > 0).length,
      keywords: kws.length,
      kwDone: done,
      kwPending: kws.length - done,
      kwFailed: kws.filter(k => k.status === 'Failed').length,
      kwNeedsReview: kws.filter(k => k.status === 'Collected – needs review' || k.status === 'Opened – pending review').length,
      kwNotStarted: kws.filter(k => k.status === 'Not started').length,
      completion: kws.length ? Math.round((done / kws.length) * 100) : 0,
      bySegment: tally(comps, c => c.segment || 'Not set'),
      byClassification: C.CLASSIFICATIONS.map(x => [x, data.competitors.filter(c => c.classification === x).length]),
      byPositioning: tally(comps, c => c.positioning),
      byStatus: C.STATUSES.map(s => [s, comps.filter(c => c.verificationStatus === s).length]),
      byFormat: tally(relAds, a => a.creativeFormat),
      byStrategy: tally(relAds, a => a.strategies.map(x => C.tagLabel('STRATEGIES', x))),
      byAngle: tally(relAds, a => a.angles.map(x => C.tagLabel('ANGLES', x))),
      byOffer: tally(relAds, a => a.offers.map(x => C.tagLabel('OFFERS', x))),
      byCta: tally(relAds, a => a.cta),
      byKwStatus: C.KW_STATUSES.map(s => [s, kws.filter(k => k.status === s).length]),
      recentCompetitors: data.competitors.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6),
      recentAds: data.ads.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6),
      activity: data.activity.slice(0, 10)
    };
  }

  return {
    load, persist, hydrate, fetchPublished, setPublished, publishedInfo: () => published && published.meta,
    competitors, ads, keywords, findings, get, getAd, getKw, getFinding, adsOf, isCompetitor, sorted, stats, tally,
    saveCompetitor, deleteCompetitor, setPrivateNotes, saveAd, deleteAd, saveKeyword, markOpened, deleteKeyword,
    saveFinding, deleteFinding, restorePublished, resetAll, exportObject, markBackup,
    csvCompetitors, csvAds, csvKeywords, csvFindings, importParsed,
    adKey, competitorKey, norm, pageKey, normAd, normCompetitor, normKeyword,
    meta: () => data.meta, activity: () => data.activity,
    storageBytes: () => { try { return (localStorage.getItem(KEY) || '').length * 2; } catch (e) { return 0; } }
  };
})();
