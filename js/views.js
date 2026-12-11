/* Page renderers. Each returns an HTML string; app.js wires the events. */
window.CRD = window.CRD || {};

CRD.views = (() => {
  const C = CRD.C;
  const S = CRD.Store;
  const { esc, link, statusBadge, chip, chips, txt, multiline, fmtDate, initials, options } = CRD.ui;

  /* ---------------- shared state ---------------- */
  const state = {
    filters: { q: '', segment: '', classification: '', positioning: '', status: '', ads: '' },
    sort: 'priority',
    adLimit: 60,
    expanded: {},
    adFilters: { q: '', competitor: '', keyword: '', segment: '', format: '', offer: '', angle: '', strategy: '', status: '', verification: '' },
    kwFilters: { q: '', group: '', status: '' },
    insightFilter: { classification: 'competitors' },
    compare: []
  };

  const NR = '<span class="muted">Not recorded</span>';
  const basisBadge = b => b === 'observed' ? '<span class="basis basis-observed">Observed fact</span>'
    : b === 'recommendation' ? '<span class="basis basis-interpretation">Recommendation</span>'
    : '<span class="basis basis-hypothesis">Analyst hypothesis</span>';
  const classBadge = c => {
    const cls = { 'Direct competitor': 'st-verified', 'Indirect competitor': 'st-partial', 'Adjacent business': 'st-intl', 'Not relevant': 'st-rejected' }[c] || 'st-unverified';
    return `<span class="badge ${cls}">${esc(c || 'Not classified')}</span>`;
  };
  const kwStatusBadge = s => {
    const cls = { 'Reviewed': 'st-verified', 'Collected – needs review': 'st-partial', 'Opened – pending review': 'st-partial', 'Failed': 'st-rejected' }[s] || 'st-unverified';
    return `<span class="badge ${cls}">${esc(s)}</span>`;
  };
  const logo = (c, size) => {
    const src = CRD.Images.get(c.logoImageId);
    return src ? `<img class="avatar ${size || ''}" src="${src}" alt="${esc(c.name)} logo">`
      : `<span class="avatar ${size || ''} avatar-ph" aria-hidden="true">${esc(initials(c.name))}</span>`;
  };
  const emptyState = (title, body, actions) =>
    `<div class="empty"><h3>${title}</h3><p>${body}</p><div class="row-gap">${actions || ''}</div></div>`;
  const kpi = (label, value, sub) => `<div class="kpi"><span class="kpi-label">${label}</span><span class="kpi-value">${value}</span>${sub ? `<span class="kpi-sub">${sub}</span>` : ''}</div>`;

  function bars(rows, emptyMsg, total) {
    rows = rows.filter(r => r[1]);
    if (!rows.length) return `<p class="muted">${emptyMsg}</p>`;
    const max = Math.max(...rows.map(r => r[1]), 1);
    return `<ul class="bars">${rows.map(([k, v]) => `
      <li><span class="bar-label" dir="auto" title="${esc(k)}">${esc(k)}</span>
        <span class="bar-track"><span class="bar-fill" style="width:${(v / max) * 100}%"></span></span>
        <span class="bar-val">${v}</span></li>`).join('')}</ul>${total ? `<p class="muted small">Base: ${total}. One ad can carry several tags.</p>` : ''}`;
  }

  /* ---------------- competitor filtering ---------------- */
  function haystack(c) {
    const parts = [c.name, c.description, c.services.join(' '), c.segment, c.classification, c.positioning, c.serviceArea, c.targetSegment,
      c.researchNotes, c.keywords.join(' ')];
    S.adsOf(c.id).forEach(a => parts.push(a.adText, a.headline, a.cta));
    return parts.join(' \u0001 ').toLowerCase();
  }
  function filterCompetitors(list, f) {
    const q = (f.q || '').trim().toLowerCase();
    return list.filter(c =>
      (!q || haystack(c).includes(q)) &&
      (!f.segment || c.segment === f.segment) &&
      (!f.classification || c.classification === f.classification) &&
      (!f.positioning || c.positioning === f.positioning) &&
      (!f.status || c.verificationStatus === f.status) &&
      (!f.ads || (f.ads === 'with' ? S.adsOf(c.id).length > 0 : S.adsOf(c.id).length === 0)));
  }
  const filtersActive = f => Object.values(f).some(Boolean);

  function filterBar(prominent) {
    const f = state.filters;
    return `
      <section class="filter-bar ${prominent ? 'prominent' : ''}" aria-label="Search and filters">
        <div class="search-wrap"><span aria-hidden="true">⌕</span>
          <input type="search" data-filter="q" value="${esc(f.q)}" dir="auto"
            placeholder="Search companies, services, ad copy, keywords, notes… (Arabic or English)" aria-label="Search competitors"></div>
        <div class="filters">
          <select data-filter="segment" aria-label="Segment">${options(C.SEGMENTS, f.segment, 'All segments')}</select>
          <select data-filter="classification" aria-label="Classification">${options(C.CLASSIFICATIONS, f.classification, 'All classifications')}</select>
          <select data-filter="positioning" aria-label="Positioning">${options(C.POSITIONING, f.positioning, 'Any positioning')}</select>
          <select data-filter="status" aria-label="Verification status">${options(C.STATUSES, f.status, 'All verification statuses')}</select>
          <select data-filter="ads" aria-label="Ads">${options([{ id: 'with', label: 'With collected ads' }, { id: 'without', label: 'Without ads' }], f.ads, 'Any ads')}</select>
          <button class="btn btn-ghost btn-sm" data-action="clear-filters" ${filtersActive(f) ? '' : 'disabled'}>Clear filters</button>
        </div>
      </section>`;
  }

  function banners() {
    const m = S.meta();
    const last = m.lastBackupAt ? new Date(m.lastBackupAt) : null;
    const days = last ? Math.floor((Date.now() - last) / 86400000) : null;
    const edited = m.lastUserEditAt && (!m.lastBackupAt || m.lastUserEditAt > m.lastBackupAt);
    if (edited && (!last || days >= 7))
      return `<div class="notice notice-warn"><strong>${last ? `Last backup was ${days} days ago.` : 'You have local changes that are not backed up.'}</strong>
        Your edits are stored only in this browser. <button class="link-btn" data-action="export-backup">Export a full backup now</button></div>`;
    return '';
  }

  /* ---------------- competitor cards ---------------- */
  function competitorCard(c) {
    const ads = S.adsOf(c.id);
    const active = ads.filter(a => a.status === 'Active').length;
    const inCompare = state.compare.includes(c.id);
    return `
      <article class="card comp-card">
        <header class="comp-head">
          ${logo(c)}
          <div class="comp-title">
            <h3 dir="auto"><a href="#/competitor/${esc(c.id)}">${esc(c.name)}</a></h3>
            <div class="badges">${classBadge(c.classification)}${statusBadge(c.verificationStatus)}</div>
          </div>
        </header>
        <div class="badges">${c.segment ? chip(c.segment, 'chip-outline') : ''}${c.positioning && c.positioning !== 'Not yet assessed' ? chip(c.positioning + (c.positioningBasis === 'hypothesis' ? ' (hypothesis)' : ''), 'chip-soft') : ''}</div>
        <dl class="facts">
          <div><dt>Facebook Page</dt><dd>${link(c.pageUrl, 'Open Page') || NR}</dd></div>
          <div><dt>Observed services</dt><dd dir="auto">${c.services.length ? esc(c.services.slice(0, 4).join(' · ')) + (c.services.length > 4 ? ` <span class="muted">+${c.services.length - 4}</span>` : '') : NR}</dd></div>
          <div><dt>Service area</dt><dd>${c.serviceArea ? `<span dir="auto">${esc(c.serviceArea)}</span>` : '<span class="muted">Not verified</span>'}</dd></div>
          <div><dt>Found via</dt><dd class="chips">${chips(c.keywords.slice(0, 3), 'chip-soft')}${c.keywords.length > 3 ? `<span class="muted small">+${c.keywords.length - 3}</span>` : ''}</dd></div>
        </dl>
        <footer class="comp-foot">
          <span class="counts"><strong>${ads.length}</strong> ad${ads.length === 1 ? '' : 's'} collected · <strong>${active}</strong> active</span>
          <label class="compare-toggle"><input type="checkbox" data-action="toggle-compare" data-id="${esc(c.id)}" ${inCompare ? 'checked' : ''}> Compare</label>
          <a class="btn btn-sm btn-primary" href="#/competitor/${esc(c.id)}">Open profile</a>
        </footer>
      </article>`;
  }

  function sortList(list) {
    const by = {
      name: (a, b) => a.name.localeCompare(b.name),
      ads: (a, b) => S.adsOf(b.id).length - S.adsOf(a.id).length,
      updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
      added: (a, b) => b.createdAt.localeCompare(a.createdAt)
    }[state.sort];
    return by ? list.slice().sort(by) : list;
  }

  /* Long lists render 60 cards until the user asks for all of them. */
  function limited(items, key) {
    const n = state.expanded[key] ? items.length : 60;
    return `<div class="grid cards">${items.slice(0, n).map(competitorCard).join('')}</div>` +
      (items.length > n ? `<div class="row-gap" style="justify-content:center;margin:1rem 0"><button class="btn" data-action="show-all-group" data-group="${esc(key)}">Show all ${items.length}</button></div>` : '');
  }

  function competitorResults() {
    const all = S.sorted();
    const list = sortList(filterCompetitors(all, state.filters));
    if (!list.length) {
      return all.length
        ? emptyState('No competitors match these filters', 'Try clearing a filter or searching another word.', '<button class="btn" data-action="clear-filters">Clear filters</button>')
        : emptyState('No competitors yet', 'Add a competitor, import a JSON file, or start from the research keywords.',
          '<button class="btn btn-primary" data-action="add-competitor">+ Add competitor</button><a class="btn" href="#/research">Research keywords</a><a class="btn" href="#/data">Import data</a>');
    }
    const groups = state.sort === 'priority' ? C.CLASSIFICATIONS.concat(['']) : null;
    const hint = {
      'Direct competitor': 'integrated / turnkey finishing, design & execution, finishing contractors',
      'Indirect competitor': 'offer finishing as part of a wider business, or a single finishing trade at scale',
      'Adjacent business': 'suppliers, showrooms, manufacturers and specialist trades: separate market segment',
      'Not relevant': 'reviewed and excluded (kept to avoid re-reviewing)', '': 'not yet classified'
    };
    return `<p class="result-count">${list.length} record${list.length === 1 ? '' : 's'} · ${list.filter(S.isCompetitor).length} classified as competitors or adjacent businesses</p>` +
      (groups ? groups.map(g => {
        const items = list.filter(c => c.classification === g);
        return items.length ? `<h2 class="section-title">${esc(g || 'Not classified')} <span class="muted small">${items.length} · ${hint[g]}</span></h2>
          ${limited(items, g || '__none')}` : '';
      }).join('') : limited(list, '__all'));
  }

  /* ---------------- dashboard ---------------- */
  function miniComp(list) {
    if (!list.length) return '<p class="muted">Nothing yet.</p>';
    return `<ul class="mini-list">${list.map(c => `<li><a href="#/competitor/${esc(c.id)}" dir="auto">${esc(c.name)}</a>${classBadge(c.classification)}<span class="muted small">${fmtDate(c.createdAt)}</span></li>`).join('')}</ul>`;
  }
  function miniAds(list) {
    if (!list.length) return '<p class="muted">Nothing yet.</p>';
    return `<ul class="mini-list">${list.map(a => `<li><button class="link-btn" data-action="preview-ad" data-ad="${esc(a.id)}" dir="auto">${esc(a.advertiserName || 'Ad')}</button>
      <span class="muted small">${esc(a.libraryId || 'no Library ID')}</span><span class="muted small">${fmtDate(a.createdAt)}</span></li>`).join('')}</ul>`;
  }

  function researchSummary() {
    const info = S.publishedInfo();
    const st = S.stats();
    const s = (info && info.summary) || {};
    return `
      <section class="card" id="research-summary">
        <h2 class="card-title">Research summary ${info ? `<span class="muted small">published research ${esc(info.researchVersion)} · searched ${fmtDate(info.collectedAt)}</span>` : ''}</h2>
        <dl class="facts facts-grid">
          <div><dt>Keywords in workspace</dt><dd>${st.keywords}</dd></div>
          <div><dt>Keywords searched</dt><dd>${st.keywords - st.kwNotStarted}</dd></div>
          <div><dt>Keywords completed (reviewed)</dt><dd>${st.kwDone}</dd></div>
          <div><dt>Keywords needing review / failed</dt><dd>${st.kwNeedsReview} / ${st.kwFailed}</dd></div>
          <div><dt>Unique competitors (direct + indirect)</dt><dd>${st.direct + st.indirect}</dd></div>
          <div><dt>Adjacent businesses</dt><dd>${st.adjacent}</dd></div>
          <div><dt>Ads collected / verified</dt><dd>${st.adRecords} / ${st.verifiedAds}</dd></div>
          ${s.cardsCaptured ? `<div><dt>Ad cards captured (all keywords)</dt><dd>${s.cardsCaptured}</dd></div>
          <div><dt>Unique ads after dedup</dt><dd>${s.uniqueAdsCaptured} (${s.duplicateCardsRemoved} duplicate cards removed)</dd></div>
          <div><dt>Unique advertisers reviewed</dt><dd>${s.uniqueAdvertisersReviewed}</dd></div>
          <div><dt>Relevant vs. irrelevant advertisers</dt><dd>${s.relevantAdvertisers} relevant · ${s.irrelevantAdvertisers} irrelevant</dd></div>` : ''}
          <div><dt>Duplicates blocked in this browser</dt><dd>${S.meta().duplicatesBlocked || 0}</dd></div>
        </dl>
        ${info && info.limitations ? `<details><summary class="small"><strong>Data limitations</strong></summary><ul class="small">${info.limitations.map(l => `<li>${esc(l)}</li>`).join('')}</ul></details>` : ''}
        <p class="small"><a href="#/insights">See observed patterns, offers, angles and gaps → Ad insights</a></p>
      </section>`;
  }

  function dashboard() {
    const st = S.stats();
    const fActive = filtersActive(state.filters);
    return `
      ${banners()}
      ${filterBar(true)}
      <div id="results" ${fActive ? '' : 'hidden'}>${fActive ? competitorResults() : ''}</div>
      <section class="kpis" aria-label="Key numbers">
        ${kpi('Unique competitors', st.direct + st.indirect, `${st.direct} direct · ${st.indirect} indirect · ${st.adjacent} adjacent`)}
        ${kpi('Verified competitors', st.verifiedCompetitors, `of ${st.competitors} classified records`)}
        ${kpi('Ad records', st.adRecords, `${st.uniqueAdvertisers} unique advertisers · ${st.verifiedAds} verified`)}
        ${kpi('Active ads', st.activeAds, `${st.inactiveAds} inactive · ${st.unknownStatusAds} unknown`)}
        ${kpi('Keywords completed', `${st.kwDone}/${st.keywords}`, `${st.kwPending} pending · ${st.kwFailed} failed`)}
        ${kpi('Research completion', st.completion + '%', 'Reviewed keywords ÷ all keywords')}
      </section>
      ${!st.competitors && !st.adRecords ? emptyState('No research stored yet', 'All numbers come from saved records, so they stay at zero until real competitors and ads are added.',
        '<button class="btn btn-primary" data-action="add-competitor">+ Add competitor</button><a class="btn" href="#/research">Open research keywords</a><a class="btn" href="#/data">Import JSON</a>') : ''}
      <div class="grid two">
        <section class="card"><h2 class="card-title">Competitor categories <span class="muted small">direct, indirect & adjacent</span></h2>${bars(st.bySegment, 'No competitors recorded yet.')}</section>
        <section class="card"><h2 class="card-title">Classification of reviewed advertisers</h2>${bars(st.byClassification, 'No advertisers classified yet.')}</section>
        <section class="card"><h2 class="card-title">Creative formats <span class="muted small">ads linked to competitors</span></h2>${bars(st.byFormat, 'No ads yet.', st.relAds)}</section>
        <section class="card"><h2 class="card-title">Creative strategy</h2>${bars(st.byStrategy, 'No strategy tags yet.', st.relAds)}</section>
        <section class="card"><h2 class="card-title">Marketing angles</h2>${bars(st.byAngle, 'No angle tags yet.', st.relAds)}</section>
        <section class="card"><h2 class="card-title">Offers</h2>${bars(st.byOffer, 'No offer tags yet.', st.relAds)}</section>
        <section class="card"><h2 class="card-title">Keyword research status</h2>${bars(st.byKwStatus, 'No keywords yet.')}
          <div class="row-gap"><a class="btn btn-sm" href="#/research">Open research keywords</a><button class="btn btn-sm" data-action="resume-research">Resume research</button></div></section>
        <section class="card"><h2 class="card-title">Data quality</h2>
          <dl class="facts">
            <div><dt>Verified competitors</dt><dd>${st.verifiedCompetitors} of ${st.competitors}</dd></div>
            <div><dt>Ads with Library ID</dt><dd>${S.ads().filter(a => a.libraryId).length} of ${st.adRecords}</dd></div>
            <div><dt>Ads with preview</dt><dd>${st.adsWithPreview} of ${st.adRecords}</dd></div>
            <div><dt>Ads with tags</dt><dd>${st.adsTagged} of ${st.adRecords}</dd></div>
            <div><dt>Ads not linked to a competitor</dt><dd>${st.unlinkedAds}</dd></div>
            <div><dt>Competitors with verified service area</dt><dd>${S.competitors().filter(c => S.isCompetitor(c) && c.serviceArea).length} of ${st.competitors}</dd></div>
          </dl></section>
        <section class="card"><h2 class="card-title">Recently added competitors</h2>${miniComp(st.recentCompetitors)}</section>
        <section class="card"><h2 class="card-title">Recently added ads</h2>${miniAds(st.recentAds)}</section>
      </div>
      ${researchSummary()}
      <section class="card"><h2 class="card-title">Recent research activity</h2>
        ${st.activity.length ? `<ul class="mini-list">${st.activity.map(a => `<li><span dir="auto" style="flex:1;min-width:0">${esc(a.text)}</span><span class="muted small">${new Date(a.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</span></li>`).join('')}</ul>` : '<p class="muted">No activity yet.</p>'}
      </section>`;
  }

  /* ---------------- competitors ---------------- */
  function competitors() {
    return `
      ${banners()}
      ${filterBar(false)}
      <div class="toolbar">
        <label class="inline">Sort
          <select data-action="sort">${options([
            { id: 'priority', label: 'Grouped by classification' }, { id: 'ads', label: 'Most ads collected' },
            { id: 'updated', label: 'Recently updated' }, { id: 'added', label: 'Recently added' }, { id: 'name', label: 'Name A–Z' }], state.sort)}</select></label>
        <span class="muted small">Ad counts show what was collected, not performance or market share.</span>
        <span class="spacer"></span>
        <button class="btn btn-sm" data-action="export-csv-competitors">Export CSV</button>
      </div>
      <div id="results">${competitorResults()}</div>`;
  }

  /* ---------------- ads ---------------- */
  const adSrc = a => CRD.Images.get(a.imageId) || a.imageUrl || '';
  function adThumb(a, big) {
    const src = adSrc(a);
    return src
      ? `<img class="${big ? 'preview-img' : 'ad-img'}" src="${esc(src)}" alt="Ads Library card for ${esc(a.advertiserName)}" loading="lazy" data-fallback>`
      : `<div class="${big ? 'preview-img' : 'ad-img'} ad-ph"><span>Preview unavailable${a.adLibraryUrl ? '<br><small>open the Ads Library link</small>' : ''}</span></div>`;
  }
  const statusText = a => a.status === 'Active' ? '● Active' : a.status === 'Inactive' ? '○ Inactive' : 'Status unknown';
  const tagChips = a => [...a.offers.map(x => chip(C.tagLabel('OFFERS', x), 'chip-ok')), ...a.angles.slice(0, 3).map(x => chip(C.tagLabel('ANGLES', x), 'chip-soft'))].join('');

  function adCard(a) {
    const c = S.get(a.competitorId);
    return `
      <article class="card ad-card">
        <button class="ad-open" data-action="preview-ad" data-ad="${esc(a.id)}" aria-label="Open ad details">${adThumb(a)}</button>
        <div class="ad-body">
          <div class="badges">${statusBadge(a.verificationStatus)}${chip(a.creativeFormat, 'chip-outline')}</div>
          ${c ? `<a class="ad-comp" href="#/competitor/${esc(c.id)}" dir="auto">${esc(c.name)}</a>` : `<span class="ad-comp" dir="auto">${esc(a.advertiserName || 'Unknown advertiser')} <span class="muted small">(not linked)</span></span>`}
          <p class="ad-hook" dir="auto">${esc(a.adText || a.headline || 'No copy recorded')}</p>
          <div class="chips">${tagChips(a)}</div>
          <div class="ad-meta">
            <span>${statusText(a)}</span>
            ${a.startDate ? `<span>Since ${fmtDate(a.startDate)}</span>` : ''}
            ${a.libraryId ? `<span>ID ${esc(a.libraryId)}</span>` : ''}
          </div>
          ${link(a.adLibraryUrl, 'View in Meta Ads Library', 'ext small')}
        </div>
      </article>`;
  }

  function tagList(a, dim, key) {
    const arr = a[key];
    if (!arr.length) return '<span class="muted">None tagged</span>';
    return arr.map(id => `<span class="cmp-item" title="${esc(a.tagEvidence[key + ':' + id] ? 'Matched words: ' + a.tagEvidence[key + ':' + id] : 'Tagged by hand')}">${esc(C.tagLabel(dim, id))}${a.tagEvidence[key + ':' + id] ? ` <span class="muted small" dir="auto">“${esc(a.tagEvidence[key + ':' + id])}”</span>` : ''}</span>`).join('');
  }

  function adDetails(a) {
    const c = S.get(a.competitorId);
    const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    return `<dl class="facts facts-wide">
      ${row('Advertiser', c ? `<a href="#/competitor/${esc(c.id)}" data-close-modal dir="auto">${esc(c.name)}</a>` : `<span dir="auto">${esc(a.advertiserName || '—')}</span> <span class="badge st-unverified">not linked</span>`)}
      ${row('Ad Library ID', a.libraryId ? esc(a.libraryId) : NR)}
      ${row('Ad Library link', link(a.adLibraryUrl) || NR)}
      ${row('Ad copy', multiline(a.adText))}
      ${row('Headline', txt(a.headline))}
      ${row('Link caption', txt(a.linkCaption))}
      ${row('CTA', txt(a.cta))}
      ${row('Lead destination', a.destination ? (link(a.destination) || esc(a.destination)) : NR)}
      ${row('Started running', a.startDate ? fmtDate(a.startDate) + ' <span class="muted small">(as shown in the Ads Library)</span>' : NR)}
      ${row('Status', esc(a.status) + (a.dateCollected ? ` <span class="muted small">checked ${fmtDate(a.dateCollected)}</span>` : ''))}
      ${row('Platforms', a.platforms ? esc(a.platforms) : '<span class="muted">Not available logged out</span>')}
      ${row('Creative format', esc(a.creativeFormat) + (a.multipleVersions ? ' · multiple versions' : '') + (a.sameCreativeCount > 1 ? ` · ${a.sameCreativeCount} ads use this creative` : ''))}
      ${row('Offers', tagList(a, 'OFFERS', 'offers'))}
      ${row('Marketing angles', tagList(a, 'ANGLES', 'angles'))}
      ${row('Creative strategy', tagList(a, 'STRATEGIES', 'strategies'))}
      ${row('Pain points addressed', tagList(a, 'PAINS', 'pains'))}
      ${row('Price shown', txt(a.priceText))}
      ${row('Tag source', a.tagSource === 'rule' ? 'Suggested from copy by documented keyword rules' : a.tagSource ? esc(a.tagSource) : NR)}
      ${row('Discovered by keyword', a.keywords.length ? `<span class="chips">${chips(a.keywords, 'chip-soft')}</span>` : NR)}
      ${row('Verification', statusBadge(a.verificationStatus))}
      ${row('Research notes', multiline(a.notes))}
    </dl>`;
  }

  function adPreviewBody(a) {
    return `
      <div class="preview">
        <div class="preview-media">
          ${adSrc(a) ? `<a href="${esc(adSrc(a))}" target="_blank" rel="noopener" title="Open full size">${adThumb(a, true)}</a>` : adThumb(a, true)}
          <p class="muted small">Preview = screenshot of the ad card as rendered by the Meta Ads Library. Use the Ad Library link for the live creative.</p>
          <div class="row-gap"><button class="btn btn-sm" data-action="upload-ad-image" data-ad="${esc(a.id)}">${adSrc(a) ? 'Replace preview' : 'Upload screenshot'}</button></div>
        </div>
        <div class="preview-info">${adDetails(a)}</div>
      </div>`;
  }

  function adMatches(a, f, cmap) {
    const c = cmap ? cmap.get(a.competitorId) || null : S.get(a.competitorId);
    if (f.competitor && (f.competitor === '__none' ? a.competitorId : a.competitorId !== f.competitor)) return false;
    if (f.keyword && !a.keywords.includes(f.keyword)) return false;
    if (f.segment && (!c || c.segment !== f.segment)) return false;
    if (f.format && a.creativeFormat !== f.format) return false;
    if (f.offer && !a.offers.includes(f.offer)) return false;
    if (f.angle && !a.angles.includes(f.angle)) return false;
    if (f.strategy && !a.strategies.includes(f.strategy)) return false;
    if (f.status && a.status !== f.status) return false;
    if (f.verification && a.verificationStatus !== f.verification) return false;
    const q = f.q.trim().toLowerCase();
    if (q && ![a.adText, a.headline, a.cta, a.libraryId, a.advertiserName, a.notes, c ? c.name : ''].join(' ').toLowerCase().includes(q)) return false;
    return true;
  }

  function adsPage() {
    const f = state.adFilters;
    const comps = S.sorted().filter(c => S.adsOf(c.id).length);
    const kws = [...new Set(S.ads().flatMap(a => a.keywords))].sort();
    const cmap = new Map(S.competitors().map(c => [c.id, c]));
    const rank = id => { const c = cmap.get(id); return c ? C.CLASSIFICATIONS.indexOf(c.classification) : 9; };
    const items = S.ads().filter(a => adMatches(a, f, cmap)).sort((x, y) =>
      rank(x.competitorId) - rank(y.competitorId) || (y.startDate || '').localeCompare(x.startDate || ''));
    const shown = items.slice(0, state.adLimit);
    const tagOpts = dim => C[dim].map(t => ({ id: t.id, label: t.label }));
    return `
      ${banners()}
      <section class="filter-bar" aria-label="Ad filters">
        <div class="search-wrap"><span aria-hidden="true">⌕</span>
          <input type="search" data-adfilter="q" value="${esc(f.q)}" dir="auto" placeholder="Search ad copy, headlines, CTAs, Library IDs…" aria-label="Search ads"></div>
        <div class="filters">
          <select data-adfilter="competitor" aria-label="Competitor">${options(comps.map(c => ({ id: c.id, label: c.name })), f.competitor, 'All competitors')}<option value="__none"${f.competitor === '__none' ? ' selected' : ''}>Not linked</option></select>
          <select data-adfilter="keyword" aria-label="Keyword">${options(kws, f.keyword, 'All keywords')}</select>
          <select data-adfilter="segment" aria-label="Category">${options(C.SEGMENTS, f.segment, 'All categories')}</select>
          <select data-adfilter="format" aria-label="Creative format">${options(C.CREATIVE_FORMATS, f.format, 'All formats')}</select>
          <select data-adfilter="offer" aria-label="Offer">${options(tagOpts('OFFERS'), f.offer, 'Any offer')}</select>
          <select data-adfilter="angle" aria-label="Marketing angle">${options(tagOpts('ANGLES'), f.angle, 'Any marketing angle')}</select>
          <select data-adfilter="strategy" aria-label="Creative strategy">${options(tagOpts('STRATEGIES'), f.strategy, 'Any creative strategy')}</select>
          <select data-adfilter="status" aria-label="Ad status">${options(C.AD_STATUSES, f.status, 'Any status')}</select>
          <select data-adfilter="verification" aria-label="Verification">${options(C.STATUSES, f.verification, 'Any verification')}</select>
          <button class="btn btn-ghost btn-sm" data-action="clear-ad-filters" ${filtersActive(f) ? '' : 'disabled'}>Clear filters</button>
        </div>
      </section>
      <div class="toolbar"><p class="result-count" style="margin:0">${items.length} of ${S.ads().length} ad${items.length === 1 ? '' : 's'}${shown.length < items.length ? ` (showing the first ${shown.length})` : ''}. Direct competitors first, newest first. Click an ad for details, tags and editing.</p>
        <span class="spacer"></span><button class="btn btn-sm btn-primary" data-action="add-ad">+ Add ad</button><button class="btn btn-sm" data-action="export-csv-ads">Export CSV</button></div>
      ${items.length ? `<div class="grid ads">${shown.map(adCard).join('')}</div>${shown.length < items.length ? `<div class="row-gap" style="justify-content:center;margin:1.2rem 0"><button class="btn" data-action="more-ads">Show more ads (${items.length - shown.length} more)</button></div>` : ''}` :
        emptyState('No ads match', S.ads().length ? 'Clear a filter to see more ads.' : 'Add ads from the Meta Ads Library (country: Egypt). Paste the Library ID and copy the text exactly.', S.ads().length ? '<button class="btn" data-action="clear-ad-filters">Clear filters</button>' : '<button class="btn btn-primary" data-action="add-ad">+ Add ad</button>')}`;
  }

  /* ---------------- insights ---------------- */
  /* Confidence = how widespread a pattern is in the collected sample (distinct advertisers). */
  const confidenceOf = n => (n >= 5 ? 'High' : n >= 2 ? 'Medium' : 'Low');

  function dimensionTable(title, dim, key, ads, note) {
    const rows = C[dim].map(t => {
      const hits = ads.filter(a => a[key].includes(t.id));
      const advertisers = [...new Set(hits.map(a => a.competitorId || a.advertiserName))];
      return { t, hits, advertisers };
    }).filter(r => r.hits.length).sort((x, y) => y.advertisers.length - x.advertisers.length || y.hits.length - x.hits.length);
    const missing = C[dim].filter(t => !rows.some(r => r.t.id === t.id));
    return `<section class="card">
      <h2 class="card-title">${title} <span class="muted small">${note || ''}</span></h2>
      ${rows.length ? `<div class="table-scroll"><table class="compare-table">
        <thead><tr><th>Pattern</th><th>Ads</th><th>Advertisers</th><th>Confidence</th><th>Evidence (matched words → linked ads)</th></tr></thead>
        <tbody>${rows.map(r => `<tr><th scope="row">${esc(r.t.label)}</th><td>${r.hits.length}</td><td>${r.advertisers.length}</td>
          <td>${confidenceOf(r.advertisers.length)}</td>
          <td>${r.hits.slice(0, 6).map(a => `<button class="cmp-item link-btn" data-action="preview-ad" data-ad="${esc(a.id)}" dir="auto">${esc((S.get(a.competitorId) || {}).name || a.advertiserName)}: “${esc(a.tagEvidence[key + ':' + r.t.id] || 'tagged by hand')}”</button>`).join('')}
            ${r.hits.length > 6 ? `<span class="muted small">+${r.hits.length - 6} more</span>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No ads tagged yet.</p>'}
      ${missing.length && ads.length ? `<p class="small muted">Not observed in this sample: ${missing.map(t => esc(t.label)).join(', ')}.</p>` : ''}
    </section>`;
  }

  function findingsBlock() {
    const fs = S.findings();
    const order = ['observed', 'hypothesis', 'recommendation'];
    const titles = { observed: 'Observed facts', hypothesis: 'Analyst hypotheses', recommendation: 'Gaps & recommendations worth investigating' };
    return `<section class="card" id="findings">
      <div class="card-title-row"><h2 class="card-title">Research findings</h2><button class="btn btn-sm btn-primary" data-action="add-finding">+ Add finding</button></div>
      <p class="muted small">Observed facts are counted from the collected ads. Hypotheses and recommendations are interpretations and need testing. No finding claims performance: the Ads Library shows no spend, reach or results for these ads.</p>
      ${fs.length ? order.map(b => {
        const items = fs.filter(f => f.basis === b);
        return items.length ? `<h3 class="section-sub">${titles[b]}</h3>${items.map(f => `
          <article class="offer">
            <header class="offer-head"><div><h4 dir="auto">${esc(f.title)}</h4><div class="badges">${basisBadge(f.basis)}${f.dimension ? chip(f.dimension, 'chip-soft') : ''}<span class="basis">Confidence: ${esc(f.confidence)}</span><span class="basis">${f.adIds.length} linked example ad${f.adIds.length === 1 ? '' : 's'}</span></div></div>
              <div class="row-gap"><button class="btn btn-sm" data-action="edit-finding" data-id="${esc(f.id)}">Edit</button><button class="btn btn-sm btn-ghost-danger" data-action="delete-finding" data-id="${esc(f.id)}">Delete</button></div></header>
            ${f.text ? `<p class="pre" dir="auto">${esc(f.text)}</p>` : ''}
            ${f.adIds.length ? `<div class="chips">${f.adIds.map(S.getAd).filter(Boolean).slice(0, 12).map(a => `<button class="cmp-item link-btn" data-action="preview-ad" data-ad="${esc(a.id)}" dir="auto">${esc((S.get(a.competitorId) || {}).name || a.advertiserName)} · ${esc(a.libraryId)}</button>`).join('')}</div>` : ''}
          </article>`).join('')}` : '';
      }).join('') : '<p class="muted">No findings recorded yet.</p>'}
    </section>`;
  }

  function hooksBlock(ads) {
    const opening = a => (a.adText || '').split(/\n|(?<=[.!؟?])\s/)[0].trim().slice(0, 160);
    const questions = ads.filter(a => /[؟?]/.test(opening(a)));
    const ctas = S.tally(ads, a => a.cta || 'No CTA button');
    const dest = S.tally(ads, a => {
      const d = a.destination || '';
      if (/wa\.me|whatsapp/i.test(d) || /whatsapp/i.test(a.cta)) return 'WhatsApp';
      if (/m\.me|messenger/i.test(d) || a.cta === 'Send message') return 'Messenger';
      if (/call/i.test(a.cta)) return 'Phone call';
      if (d) return 'Website / landing page';
      return 'Not visible';
    });
    return `<section class="card"><h2 class="card-title">Hooks & copywriting <span class="muted small">opening lines are quoted exactly as captured</span></h2>
      <div class="grid two" style="margin-top:0">
        <div><h3 class="section-sub">Question hooks addressing owners (${questions.length})</h3>
          ${questions.length ? `<ul class="plain">${questions.slice(0, 14).map(a => `<li><button class="link-btn" data-action="preview-ad" data-ad="${esc(a.id)}" dir="auto" style="text-align:start;font-weight:400">“${esc(opening(a))}”</button> <span class="muted small" dir="auto">— ${esc((S.get(a.competitorId) || {}).name || a.advertiserName)}</span></li>`).join('')}</ul>` : '<p class="muted">None captured.</p>'}</div>
        <div><h3 class="section-sub">Customer pain points named in copy</h3>${bars(S.tally(ads, a => a.pains.map(x => C.tagLabel('PAINS', x))), 'No pain points tagged.')}
          <h3 class="section-sub">CTA buttons</h3>${bars(ctas, 'No CTAs recorded.')}
          <h3 class="section-sub">Lead-generation destination</h3>${bars(dest, 'No destinations recorded.')}
          <p class="muted small">Destination comes from the CTA type and the link shown on the card. Messenger/WhatsApp are inferred from the CTA label.</p></div>
      </div></section>`;
  }

  function insightsPage() {
    const f = state.insightFilter;
    const pool = S.ads().filter(a => {
      const c = S.get(a.competitorId);
      if (f.classification === 'direct') return c && c.classification === 'Direct competitor';
      if (f.classification === 'competitors') return c && ['Direct competitor', 'Indirect competitor'].includes(c.classification);
      if (f.classification === 'adjacent') return c && c.classification === 'Adjacent business';
      return true;
    });
    return `
      ${banners()}
      <div class="notice"><strong>How to read this page.</strong> Pattern counts come from the ad copy collected in the Meta Ads Library (Egypt). Tags are suggested by documented keyword rules and can be corrected on each ad;
        the matched words are shown as evidence. <em>Confidence</em> reflects how many different advertisers show the pattern (1 = Low, 2–4 = Medium, 5+ = High), not whether it works.
        Ad duration and number of versions are observations only, never proof of profitability.</div>
      <section class="filter-bar compact-bar"><div class="filters">
        <label class="inline">Ads included
          <select data-insfilter="classification">${options([{ id: 'competitors', label: 'Direct + indirect competitors' }, { id: 'direct', label: 'Direct competitors only' },
            { id: 'adjacent', label: 'Adjacent businesses only' }, { id: 'all', label: 'All collected ads' }], f.classification)}</select></label>
        <span class="muted small">${pool.length} ads from ${new Set(pool.map(a => a.competitorId || a.advertiserName)).size} advertisers</span></div></section>
      ${findingsBlock()}
      <div class="stack" style="margin-top:16px">
        ${dimensionTable('Creative strategy', 'STRATEGIES', 'strategies', pool)}
        <section class="card"><h2 class="card-title">Creative formats</h2>${bars(S.tally(pool, a => a.creativeFormat), 'No ads.', pool.length)}
          <p class="muted small">Format is detected from the rendered card: a video element = Video; several large images = Carousel; one = Single image.</p></section>
        ${dimensionTable('Marketing angles', 'ANGLES', 'angles', pool)}
        ${dimensionTable('Offers', 'OFFERS', 'offers', pool, 'price shown only when the ad states it')}
        ${hooksBlock(pool)}
      </div>`;
  }

  /* ---------------- profile ---------------- */
  function profile(id) {
    const c = S.get(id);
    if (!c) return { title: 'Not found', html: emptyState('Competitor not found', 'It may have been deleted.', '<a class="btn" href="#/competitors">Back to competitors</a>') };
    const ads = S.adsOf(c.id);
    const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    const t = (dim, key) => S.tally(ads, a => a[key].map(x => C.tagLabel(dim, x)));
    const html = `
      <header class="profile-head card">
        ${logo(c, 'lg')}
        <div class="profile-title">
          <h2 dir="auto">${esc(c.name)}</h2>
          <div class="badges">${classBadge(c.classification)}${statusBadge(c.verificationStatus)}${c.segment ? chip(c.segment, 'chip-outline') : ''}</div>
          <div class="row-gap links">${link(c.pageUrl, 'Facebook Page')}${link(c.instagramUrl, 'Instagram')}${link(c.websiteUrl, 'Website')}
            ${c.pageId ? link(C.adLibraryPageUrl(c.pageId), 'All ads in Ads Library') : link(C.adLibrarySearchUrl(c.name), 'Search Ads Library')}</div>
        </div>
        <div class="profile-actions">
          <button class="btn btn-primary" data-action="edit-competitor" data-cid="${esc(c.id)}">Edit profile</button>
          <label class="compare-toggle btn"><input type="checkbox" data-action="toggle-compare" data-id="${esc(c.id)}" ${state.compare.includes(c.id) ? 'checked' : ''}> Compare</label>
          <button class="btn btn-ghost-danger" data-action="delete-competitor" data-cid="${esc(c.id)}">Delete</button>
        </div>
      </header>
      <nav class="subnav" aria-label="Profile sections">
        <a href="#sec-overview" data-scroll>A. Overview</a><a href="#sec-ads" data-scroll>B. Ads (${ads.length})</a>
        <a href="#sec-patterns" data-scroll>C. Ad patterns</a><a href="#sec-sources" data-scroll>D. Sources &amp; verification</a><a href="#sec-notes" data-scroll>E. Notes</a>
      </nav>
      <section class="card" id="sec-overview">
        <h2 class="card-title">A. Business overview <span class="muted small">facts observed in ads or on the Page; hypotheses are labelled</span></h2>
        <dl class="facts facts-grid">
          ${row('Company / Page name', `<span dir="auto">${esc(c.name)}</span>`)}
          ${row('Facebook Page', link(c.pageUrl) || NR)}
          ${row('Website', link(c.websiteUrl) || NR)}
          ${row('Instagram', link(c.instagramUrl) || '<span class="muted">Not verified</span>')}
          ${row('Segment', c.segment ? esc(c.segment) : NR)}
          ${row('Classification', classBadge(c.classification))}
          ${row('Positioning', `${esc(c.positioning)} ${c.positioning !== 'Not yet assessed' ? basisBadge(c.positioningBasis) : ''}`)}
          ${row('Service area', c.serviceArea ? `<span dir="auto">${esc(c.serviceArea)}</span><div class="pre small muted" dir="auto">Evidence: ${esc(c.serviceAreaEvidence)}</div>` : '<span class="muted">Not verified</span>')}
          ${row('Active ads collected', `${ads.filter(a => a.status === 'Active').length} of ${ads.length}`)}
          ${row('Last researched', c.lastResearched ? fmtDate(c.lastResearched) : NR)}
        </dl>
        <dl class="facts facts-wide">
          ${row('Business description', multiline(c.description))}
          ${row('Services offered (observed)', c.services.length ? `<span class="chips">${chips(c.services)}</span>` : NR)}
          ${row('Target customer segment', c.targetSegment ? `${basisBadge(c.targetSegmentBasis)}<div class="pre" dir="auto">${esc(c.targetSegment)}</div>` : '<span class="muted">Not assessed (needs evidence)</span>')}
          ${row('Research notes', multiline(c.researchNotes))}
        </dl>
      </section>
      <section class="card" id="sec-ads">
        <div class="card-title-row"><h2 class="card-title">B. Linked advertisements</h2>
          <button class="btn btn-sm btn-primary" data-action="add-ad" data-cid="${esc(c.id)}">+ Add ad</button></div>
        ${ads.length ? `<div class="grid ads">${ads.map(a => `
          <div class="ad-wrap">${adCard(a)}
            <div class="row-gap ad-actions">
              <button class="btn btn-sm" data-action="edit-ad" data-ad="${esc(a.id)}">Edit / annotate</button>
              <button class="btn btn-sm btn-ghost-danger" data-action="delete-ad" data-ad="${esc(a.id)}">Delete</button>
            </div></div>`).join('')}</div>`
          : `<p class="muted">No ads linked. Search the <a class="ext" href="${esc(C.adLibrarySearchUrl(c.name))}" target="_blank" rel="noopener noreferrer">Meta Ads Library (Egypt)</a> for this advertiser.</p>`}
      </section>
      <section class="card" id="sec-patterns">
        <h2 class="card-title">C. Observed ad patterns <span class="muted small">from ${ads.length} collected ad(s)</span></h2>
        ${ads.length ? `<div class="grid three">
          <div><h3 class="section-sub">Offers</h3>${bars(t('OFFERS', 'offers'), 'No offers tagged.')}</div>
          <div><h3 class="section-sub">Marketing angles</h3>${bars(t('ANGLES', 'angles'), 'No angles tagged.')}</div>
          <div><h3 class="section-sub">Creative strategy & format</h3>${bars(t('STRATEGIES', 'strategies').concat(S.tally(ads, a => 'Format: ' + a.creativeFormat)), 'No strategy tagged.')}</div>
        </div>` : '<p class="muted">Patterns appear once ads are linked.</p>'}
      </section>
      <section class="card" id="sec-sources">
        <h2 class="card-title">D. Sources &amp; verification</h2>
        <dl class="facts facts-grid">
          ${row('Verification status', statusBadge(c.verificationStatus))}
          ${row('Found via keywords', c.keywords.length ? `<span class="chips">${chips(c.keywords, 'chip-soft')}</span>` : NR)}
        </dl>
        <dl class="facts facts-wide">
          ${row('Verification evidence', multiline(c.verificationNotes))}
          ${row('Source links', c.sourceUrls.length ? `<ul class="plain">${c.sourceUrls.map(u => `<li>${link(u)}</li>`).join('')}</ul>` : '<span class="muted">No source links recorded</span>')}
        </dl>
      </section>
      <section class="card" id="sec-notes">
        <h2 class="card-title">E. Private research notes</h2>
        <textarea id="private-notes" rows="5" dir="auto" placeholder="Your own notes about this competitor…">${esc(c.privateNotes)}</textarea>
        <div class="row-gap"><button class="btn btn-primary btn-sm" data-action="save-notes" data-cid="${esc(c.id)}">Save notes</button>
          <span class="muted small">Last updated ${fmtDate(c.updatedAt)}</span></div>
      </section>`;
    return { title: c.name, html };
  }

  /* ---------------- compare ---------------- */
  function compare() {
    const comps = S.sorted().filter(S.isCompetitor);
    const sel = state.compare.map(S.get).filter(Boolean);
    const picker = `
      <section class="card">
        <h2 class="card-title">Select competitors to compare <span class="muted small">${sel.length} selected · verified records first</span></h2>
        <div class="pick-list">${comps.map(c => `
          <label class="pick ${state.compare.includes(c.id) ? 'on' : ''}"><input type="checkbox" data-action="toggle-compare" data-id="${esc(c.id)}" ${state.compare.includes(c.id) ? 'checked' : ''}>
            <span dir="auto">${esc(c.name)}</span>${c.verificationStatus === 'Verified' ? '<span class="badge st-verified">✓</span>' : ''}</label>`).join('') || '<p class="muted">No competitors yet.</p>'}</div>
        ${sel.length ? '<button class="btn btn-sm btn-ghost" data-action="clear-compare">Clear selection</button>' : ''}
      </section>`;
    if (sel.length < 2) return picker + emptyState('Pick at least two competitors', 'Items only one competitor has are highlighted; items every selected competitor shares are dimmed.', '');
    const uniq = arr => [...new Set(arr.map(x => String(x).trim()).filter(Boolean))];
    const A = c => S.adsOf(c.id);
    const opening = a => (a.adText || '').split(/\n/)[0].trim().slice(0, 90);
    const dims = [
      ['Segment', c => [c.segment]],
      ['Positioning', c => [c.positioning !== 'Not yet assessed' ? `${c.positioning} (${c.positioningBasis === 'observed' ? 'observed' : 'hypothesis'})` : '']],
      ['Services (observed)', c => c.services],
      ['Offers', c => A(c).flatMap(a => a.offers.map(x => C.tagLabel('OFFERS', x)))],
      ['Price transparency', c => { const p = A(c).filter(a => a.priceText); return [p.length ? `Prices shown: ${uniq(p.map(a => a.priceText)).slice(0, 3).join(' · ')}` : (A(c).length ? 'No price shown in collected ads' : '')]; }],
      ['Creative formats', c => A(c).map(a => a.creativeFormat)],
      ['Creative strategy', c => A(c).flatMap(a => a.strategies.map(x => C.tagLabel('STRATEGIES', x)))],
      ['Marketing angles', c => A(c).flatMap(a => a.angles.map(x => C.tagLabel('ANGLES', x)))],
      ['Messaging hooks (opening lines)', c => A(c).map(opening).slice(0, 3)],
      ['CTAs', c => A(c).map(a => a.cta)],
      ['Lead destinations', c => A(c).map(a => /wa\.me|whatsapp/i.test(a.destination + a.cta) ? 'WhatsApp' : a.cta === 'Send message' ? 'Messenger' : a.destination ? 'Website / landing page' : '')],
      ['Collected ads (not a performance signal)', c => [`${A(c).length} collected · ${A(c).filter(a => a.status === 'Active').length} active`]],
      ['Observed themes (pain points)', c => A(c).flatMap(a => a.pains.map(x => C.tagLabel('PAINS', x)))],
      ['Missing or unverified', c => [!c.serviceArea && 'Service area', !c.websiteUrl && 'Website', !c.instagramUrl && 'Instagram', c.positioningBasis !== 'observed' && 'Positioning evidence',
        !c.targetSegment && 'Target segment', c.verificationStatus !== 'Verified' && 'Verification'].filter(Boolean)]
    ];
    const head = `<tr><th scope="col">Dimension</th>${sel.map(c => `<th scope="col"><a href="#/competitor/${esc(c.id)}" dir="auto">${esc(c.name)}</a></th>`).join('')}</tr>`;
    const body = dims.map(([label, fn]) => {
      const vals = sel.map(c => uniq(fn(c)));
      const freq = new Map();
      vals.forEach(v => v.forEach(x => freq.set(x.toLowerCase(), (freq.get(x.toLowerCase()) || 0) + 1)));
      const neutral = /^(Collected|Missing|Messaging|Price)/.test(label);
      return `<tr><th scope="row">${label}</th>${vals.map(v => `<td>${v.length ? v.map(x => {
        const n = freq.get(x.toLowerCase());
        const cls = neutral ? '' : n === sel.length ? 'cmp-common' : n === 1 ? 'cmp-unique' : '';
        return `<span class="cmp-item ${cls}" dir="auto">${esc(x)}</span>`;
      }).join('') : '<span class="muted">—</span>'}</td>`).join('')}</tr>`;
    }).join('');
    const summary = sel.map(c => {
      const ads = A(c);
      const top = (dim, key) => S.tally(ads, a => a[key].map(x => C.tagLabel(dim, x))).slice(0, 2).map(r => r[0]);
      const o = top('OFFERS', 'offers'), an = top('ANGLES', 'angles');
      return `<li dir="auto"><strong>${esc(c.name)}</strong>: ${ads.length} ad(s) collected${ads.length ? `; ${an.length ? 'most frequent angles: ' + esc(an.join(', ')) : 'no angle tagged'}; ${o.length ? 'offers seen: ' + esc(o.join(', ')) : 'no explicit offer seen'}; formats: ${esc(uniq(ads.map(a => a.creativeFormat)).join(', '))}` : ''}.</li>`;
    }).join('');
    return picker + `
      <section class="card"><h2 class="card-title">Evidence-based summary</h2><ul>${summary}</ul>
        <p class="muted small">Built only from collected ads and profile fields. No market share, spend, conversion or revenue figures are estimated.</p></section>
      <section class="card">
        <div class="legend"><span class="cmp-item cmp-unique">Only one competitor</span><span class="cmp-item cmp-common">Shared by all selected</span></div>
        <div class="table-scroll"><table class="compare-table"><thead>${head}</thead><tbody>${body}</tbody></table></div>
      </section>`;
  }

  /* ---------------- research keywords ---------------- */
  function research() {
    const st = S.stats();
    const info = S.publishedInfo();
    const f = state.kwFilters;
    const q = f.q.trim().toLowerCase();
    const kws = S.keywords().filter(k => (!f.group || k.group === f.group) && (!f.status || k.status === f.status) &&
      (!q || (k.keyword + ' ' + k.notes + ' ' + k.advertisers.join(' ')).toLowerCase().includes(q)));
    const groups = [...new Set(S.keywords().map(k => k.group))];
    const groupList = C.KEYWORD_GROUPS.filter(g => groups.includes(g.id)).concat(groups.filter(g => !C.KEYWORD_GROUPS.some(x => x.id === g)).map(g => ({ id: g, name: g })));
    const rowHtml = k => `
      <tr>
        <td><a class="kw ext" href="${esc(k.url)}" target="_blank" rel="noopener noreferrer" data-action="open-keyword" data-id="${esc(k.id)}" dir="auto">${esc(k.keyword)}</a>
          <div class="muted small">${esc(k.lang)}</div></td>
        <td>${kwStatusBadge(k.status)}${k.error ? `<div class="small" style="color:var(--bad)">${esc(k.error)}</div>` : ''}</td>
        <td>${esc(k.resultsText || '—')}${k.cardsCaptured ? `<div class="muted small">${k.cardsCaptured} cards reviewed</div>` : ''}</td>
        <td>${k.relevantAds}</td>
        <td dir="auto">${k.advertisers.length ? `<strong>${k.advertisers.length}</strong> <span class="small">${esc(k.advertisers.slice(0, 4).join(', '))}${k.advertisers.length > 4 ? '…' : ''}</span>` : '<span class="muted">None</span>'}</td>
        <td>${k.lastSearched ? fmtDate(k.lastSearched) : '—'}</td>
        <td class="small" dir="auto">${esc(k.notes.slice(0, 160))}${k.notes.length > 160 ? '…' : ''}</td>
        <td><div class="row-gap" style="margin:0">
          <button class="btn btn-sm" data-action="review-keyword" data-id="${esc(k.id)}">${k.status === C.KW_DONE ? 'Edit review' : 'Mark reviewed'}</button>
          <button class="btn btn-sm" data-action="add-competitor" data-kw="${esc(k.keyword)}">+ Competitor</button>
          <button class="btn btn-sm" data-action="add-ad" data-kw="${esc(k.keyword)}">+ Ad</button>
          ${k.status === 'Failed' ? `<button class="btn btn-sm" data-action="open-keyword" data-id="${esc(k.id)}" data-url="${esc(k.url)}">Retry</button>` : ''}
        </div></td>
      </tr>`;
    return `
      ${info ? `<div class="notice"><strong>Research method (${fmtDate(info.collectedAt)}).</strong> ${esc(info.method || '')}</div>` : ''}
      <section class="kpis" aria-label="Keyword progress">
        ${kpi('Keywords', st.keywords, `${groupList.length} categories`)}
        ${kpi('Completed (reviewed)', st.kwDone, `${st.completion}% complete`)}
        ${kpi('Need review', st.kwNeedsReview, 'collected or opened, not yet reviewed')}
        ${kpi('Not started / failed', `${st.kwNotStarted} / ${st.kwFailed}`, '')}
      </section>
      <section class="card" style="margin-top:16px">
        <h2 class="card-title">Research workflow</h2>
        <ol class="steps small">
          <li><strong>Open</strong> a keyword: it opens the official Meta Ads Library with <em>country = Egypt</em>, <em>All ads</em>, <em>Active ads</em>. Opening only moves the keyword to <em>Opened – pending review</em>.</li>
          <li>Review each advertiser's services before classifying: integrated finishing → <em>Direct</em>; finishing within a wider offer → <em>Indirect</em>; suppliers, showrooms, single trades → <em>Adjacent</em>; real estate developers, tools, training, agencies → <em>Not relevant</em>.</li>
          <li><strong>+ Competitor</strong> and <strong>+ Ad</strong> prefill the keyword. Paste the Library ID; duplicates (same Library ID or same Page) are blocked automatically.</li>
          <li><strong>Mark reviewed</strong> only after the results were read: record relevant results, advertisers found and notes. Only <em>Reviewed</em> counts as completed.</li>
          <li><strong>Resume research</strong> opens the next keyword that is not reviewed. Export a backup after each session.</li>
        </ol>
      </section>
      <section class="filter-bar" style="margin-top:16px">
        <div class="search-wrap"><span aria-hidden="true">⌕</span><input type="search" data-kwfilter="q" value="${esc(f.q)}" dir="auto" placeholder="Search keywords, advertisers, notes…" aria-label="Search keywords"></div>
        <div class="filters">
          <select data-kwfilter="group" aria-label="Category">${options(groupList.map(g => ({ id: g.id, label: `${g.id} · ${g.name}` })), f.group, 'All categories')}</select>
          <select data-kwfilter="status" aria-label="Status">${options(C.KW_STATUSES, f.status, 'Any status')}</select>
          <span class="spacer"></span>
          <button class="btn btn-sm btn-primary" data-action="resume-research">Resume research ▸</button>
          <button class="btn btn-sm" data-action="add-keyword">+ Add keyword</button>
          <button class="btn btn-sm" data-action="export-csv-keywords">Export keyword list (CSV)</button>
        </div>
      </section>
      <p class="result-count">${kws.length} of ${st.keywords} keywords</p>
      ${groupList.map(g => {
        const items = kws.filter(k => k.group === g.id);
        if (!items.length) return '';
        const done = items.filter(k => k.status === C.KW_DONE).length;
        return `<section class="card"><h2 class="card-title">${esc(g.id)} · ${esc(g.name)} <span class="muted small">${done}/${items.length} reviewed</span></h2>
          <div class="table-scroll"><table class="compare-table kw-table">
            <thead><tr><th>Keyword</th><th>Status</th><th>Results shown</th><th>Relevant ads</th><th>Advertisers found</th><th>Last searched</th><th>Notes</th><th>Actions</th></tr></thead>
            <tbody>${items.map(rowHtml).join('')}</tbody></table></div></section>`;
      }).join('') || emptyState('No keywords match', 'Clear the filters or add a keyword.', '<button class="btn" data-action="add-keyword">+ Add keyword</button>')}`;
  }

  /* ---------------- data ---------------- */
  function dataPage() {
    const m = S.meta();
    const st = S.stats();
    const info = S.publishedInfo();
    const kb = n => (n / 1024 < 1024 ? (n / 1024).toFixed(0) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
    return `
      <div class="notice notice-warn"><strong>About browser storage:</strong> your edits are saved in this browser's <code>localStorage</code> (uploaded screenshots in IndexedDB).
        They stay <strong>on this browser and device only</strong>: nothing syncs between devices or people, and clearing site data deletes them.
        The published research ships with the site in <a href="data/research.json" target="_blank" rel="noopener">data/research.json</a>, so it is never trapped in one browser.</div>
      <div class="grid two">
        <section class="card">
          <h2 class="card-title">Export</h2>
          <div class="stack-sm">
            <button class="btn btn-primary" data-action="export-backup">Full backup (JSON + uploaded screenshots)</button>
            <button class="btn" data-action="export-json">All research data (JSON)</button>
            <button class="btn" data-action="export-csv-competitors">Competitors (CSV)</button>
            <button class="btn" data-action="export-csv-ads">Ads with tags (CSV)</button>
            <button class="btn" data-action="export-csv-keywords">Keywords & research status (CSV)</button>
            <button class="btn" data-action="export-csv-findings">Findings (CSV)</button>
          </div>
          <p class="muted small">Latest backup: <strong>${m.lastBackupAt ? new Date(m.lastBackupAt).toLocaleString('en-GB') : 'never'}</strong> · Last saved: ${m.lastSavedAt ? new Date(m.lastSavedAt).toLocaleString('en-GB') : '—'}</p>
        </section>
        <section class="card">
          <h2 class="card-title">Import / restore</h2>
          <p>Import a JSON export or full backup from this app. Every record is validated; invalid rows are skipped and listed. Ads are matched by Library ID and competitors by Facebook Page, so duplicates are merged, not added.</p>
          <div class="field"><span>When a record already exists</span>
            <label class="radio"><input type="radio" name="import-mode" value="merge" checked> Merge: update matching records and add new ones</label>
            <label class="radio"><input type="radio" name="import-mode" value="replace"> Replace everything with the file (restore a backup)</label></div>
          <div class="row-gap"><button class="btn btn-primary" data-action="import">Choose JSON file…</button></div>
          <div id="import-report"></div>
        </section>
        <section class="card">
          <h2 class="card-title">Storage</h2>
          <dl class="facts">
            <div><dt>Records</dt><dd>${S.competitors().length} advertisers · ${st.adRecords} ads · ${st.keywords} keywords · ${S.findings().length} findings</dd></div>
            <div><dt>Text data</dt><dd>${kb(S.storageBytes())} of roughly 5 MB</dd></div>
            <div><dt>Uploaded screenshots</dt><dd>${CRD.Images.all().length} image(s), ${kb(CRD.Images.bytes())}${CRD.Images.isAvailable() ? '' : ' <span class="badge st-rejected">IndexedDB unavailable</span>'}</dd></div>
          </dl>
        </section>
        <section class="card">
          <h2 class="card-title">Published research</h2>
          ${info ? `<p>Version <strong>${esc(info.researchVersion)}</strong>, collected ${fmtDate(info.collectedAt)}. It loads automatically; records you edit locally are kept when a new version is published.</p>`
            : '<p class="muted">The published research file could not be loaded.</p>'}
          <div class="row-gap"><button class="btn" data-action="restore-published">Restore published research records</button></div>
          <h3 class="section-sub">Danger zone</h3>
          <button class="btn btn-danger" data-action="reset-all">Delete all research in this browser…</button>
        </section>
      </div>`;
  }

  return { state, dashboard, competitors, competitorResults, profile, adsPage, insightsPage, compare, research, dataPage,
    adPreviewBody, filtersActive };
})();
