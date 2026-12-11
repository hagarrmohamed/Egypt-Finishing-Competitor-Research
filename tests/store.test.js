/*
 * Data-layer tests. Run from the project root:
 *   deno test --allow-read --location http://localhost/ tests/
 * The browser scripts are loaded into a minimal window shim.
 */
globalThis.window = globalThis;
const load = f => (0, eval)(Deno.readTextFileSync(new URL('../js/' + f, import.meta.url)));
['constants.js', 'ui.js', 'csv.js'].forEach(load);
const toasts = [];
CRD.ui.toast = (m, t) => toasts.push([m, t]);
CRD.Images = { remove: async () => {}, clear: async () => {}, all: () => [], importRecord: async () => false, get: () => '', bytes: () => 0, isAvailable: () => false };
load('store.js');
const S = CRD.Store;
const C = CRD.C;

function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg || 'not equal'}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); }
function ok(v, msg) { if (!v) throw new Error(msg || 'expected truthy'); }

const published = {
  researchVersion: 't1', collectedAt: '2026-12-11',
  competitors: [{ id: 'cmp-a', name: 'Alpha Finishing', pageUrl: 'https://www.facebook.com/alpha.finishing/', classification: 'Direct competitor',
    segment: 'Turnkey finishing company', services: ['Turnkey finishing'] }],
  ads: [{ id: 'ad-111111111', libraryId: '111111111', competitorId: 'cmp-a', advertiserName: 'Alpha Finishing', adText: 'تشطيب شقتك بالتقسيط', status: 'Active',
    offers: ['installments'], creativeFormat: 'Video' }],
  keywords: [{ id: 'kw-1', keyword: 'تشطيب شقق', group: 'A', status: 'Reviewed', lastSearched: '2026-12-11' },
    { id: 'kw-2', keyword: 'Fit Out Company', group: 'G', status: 'Not started' }],
  findings: []
};

function fresh() {
  localStorage.clear();
  S.setPublished(JSON.parse(JSON.stringify(published)));
  S.load();
}

Deno.test('first load seeds the published research', () => {
  fresh();
  eq(S.competitors().length, 1); eq(S.ads().length, 1); eq(S.keywords().length, 2);
  eq(S.competitors()[0].origin, 'research');
});

Deno.test('dashboard stats are computed from the data', () => {
  fresh();
  const st = S.stats();
  eq(st.direct, 1); eq(st.adRecords, 1); eq(st.activeAds, 1); eq(st.kwDone, 1); eq(st.keywords, 2); eq(st.completion, 50);
  eq(st.byOffer, [['Installments', 1]]);
  S.saveAd({ libraryId: '222222222', competitorId: 'cmp-a', adText: 'x', status: 'Inactive' });
  eq(S.stats().adRecords, 2); eq(S.stats().inactiveAds, 1);
});

Deno.test('competitor create / edit / delete', async () => {
  fresh();
  const r = S.saveCompetitor({ name: 'Beta Decor', pageUrl: 'https://www.facebook.com/betadecor', classification: 'Indirect competitor' });
  ok(r.ok, r.errors && r.errors.join());
  const e = S.saveCompetitor({ id: r.value.id, name: 'Beta Decor Co' });
  ok(e.ok); eq(S.get(r.value.id).name, 'Beta Decor Co'); eq(S.get(r.value.id).pageUrl, 'https://www.facebook.com/betadecor');
  await S.deleteCompetitor(r.value.id);
  eq(S.get(r.value.id), null);
});

Deno.test('duplicate competitors are blocked by Facebook Page', () => {
  fresh();
  const r = S.saveCompetitor({ name: 'Another name', pageUrl: 'https://facebook.com/alpha.finishing' });
  ok(!r.ok); eq(r.duplicateOf, 'cmp-a');
  eq(S.meta().duplicatesBlocked, 1);
});

Deno.test('duplicate ads are blocked by Library ID and by fallback fingerprint', () => {
  fresh();
  ok(!S.saveAd({ libraryId: '111111111', adText: 'different text' }).ok, 'same Library ID');
  ok(S.saveAd({ advertiserName: 'Gamma', adText: 'Hello  world!', startDate: '2026-01-01' }).ok);
  ok(!S.saveAd({ advertiserName: 'gamma', adText: 'hello world', startDate: '2026-01-01' }).ok, 'fingerprint duplicate');
});

Deno.test('ads link to competitors; deleting a competitor unlinks its ads', async () => {
  fresh();
  const c = S.saveCompetitor({ name: 'Delta', pageUrl: 'https://www.facebook.com/delta' }).value;
  const a = S.saveAd({ libraryId: '333333333', competitorId: c.id, adText: 'x' }).value;
  eq(S.adsOf(c.id).length, 1); eq(a.adLibraryUrl, C.adLibraryAdUrl('333333333'));
  await S.deleteCompetitor(c.id, false);
  eq(S.getAd(a.id).competitorId, '');
});

Deno.test('verification rules', () => {
  fresh();
  ok(!S.saveCompetitor({ name: 'Eps', verificationStatus: 'Verified' }).ok, 'no page, no ads');
  ok(!S.saveAd({ adText: 'no id', verificationStatus: 'Verified' }).ok, 'verified ad without Library ID');
  ok(!S.saveCompetitor({ name: 'Zeta', serviceArea: 'Cairo' }).ok, 'service area without evidence');
  const v = S.saveCompetitor({ id: 'cmp-a', verificationStatus: 'Verified' });
  ok(v.ok, v.errors && v.errors.join());
});

Deno.test('keyword status: opening never completes a keyword', () => {
  fresh();
  const k = S.markOpened('kw-2');
  eq(k.status, 'Opened – pending review');
  eq(S.stats().kwDone, 1);
  const r = S.saveKeyword({ id: 'kw-2', status: 'Reviewed', relevantAds: 3, advertisers: ['X'] });
  ok(r.ok); eq(S.stats().kwDone, 2); eq(S.stats().completion, 100);
  ok(!S.saveKeyword({ keyword: 'تشطيب  شقق' }).ok, 'duplicate keyword');
  const n = S.saveKeyword({ keyword: 'New one', group: 'My category' });
  ok(n.ok); eq(n.value.status, 'Not started'); ok(n.value.url.includes('country=EG'));
});

Deno.test('local edits survive reload and a new published version', () => {
  fresh();
  S.saveCompetitor({ id: 'cmp-a', researchNotes: 'my note' });
  S.load();
  eq(S.get('cmp-a').researchNotes, 'my note');
  S.setPublished(Object.assign(JSON.parse(JSON.stringify(published)), { researchVersion: 't2' }));
  S.load();
  eq(S.get('cmp-a').researchNotes, 'my note');
});

Deno.test('deleted published records stay deleted after reload', async () => {
  fresh();
  await S.deleteAd('ad-111111111');
  S.setPublished(Object.assign(JSON.parse(JSON.stringify(published)), { researchVersion: 't3' }));
  S.load();
  eq(S.getAd('ad-111111111'), null);
  ok(S.restorePublished() > 0); ok(S.getAd('ad-111111111'));
});

Deno.test('JSON export → import round trip, duplicates merged, invalid rows skipped', async () => {
  fresh();
  S.saveCompetitor({ name: 'Eta', pageUrl: 'https://www.facebook.com/eta' });
  const exp = JSON.parse(JSON.stringify(S.exportObject(false)));
  await S.resetAll();
  eq(S.competitors().length, 0);
  const r = await S.importParsed(exp, 'merge');
  eq(r.added, exp.competitors.length + exp.ads.length + exp.keywords.length);
  eq(S.competitors().length, 2);
  const again = await S.importParsed({ ads: [{ id: 'other-id', libraryId: '111111111', adText: 'x' }, { libraryId: 'abc' }] }, 'merge');
  eq(again.duplicates, 1); eq(again.skipped.length, 1); eq(S.ads().length, 1);
  let threw = false; try { await S.importParsed([1, 2], 'merge'); } catch (e) { threw = true; } ok(threw, 'array rejected');
  threw = false; try { await S.importParsed({ foo: 1 }, 'merge'); } catch (e) { threw = true; } ok(threw, 'no collections rejected');
});

Deno.test('replace import removes duplicates inside the file', async () => {
  fresh();
  const r = await S.importParsed({ ads: [{ libraryId: '444444444', adText: 'a' }, { id: 'x2', libraryId: '444444444', adText: 'b' }] }, 'replace');
  eq(r.added, 1); eq(r.duplicates, 1); eq(S.ads().length, 1); eq(S.competitors().length, 0);
});

Deno.test('CSV exports contain the expected columns and escape Arabic text safely', () => {
  fresh();
  const parsed = CRD.CSV.parse(S.csvAds());
  ok(parsed.headers.includes('libraryId') && parsed.headers.includes('offers') && parsed.headers.includes('competitorName'));
  eq(parsed.records[0].libraryId, '111111111'); eq(parsed.records[0].adText, 'تشطيب شقتك بالتقسيط'); eq(parsed.records[0].offers, 'Installments');
  const kw = CRD.CSV.parse(S.csvKeywords());
  ok(kw.headers.includes('status') && kw.headers.includes('url')); eq(kw.records.length, 2);
  const comp = CRD.CSV.parse(S.csvCompetitors());
  eq(comp.records[0].adsCollected, '1');
  ok(CRD.CSV.stringify(['a'], [{ a: '=HYPERLINK()' }]).includes("'=HYPERLINK"), 'formula injection neutralised');
});

Deno.test('tag suggestions are driven by visible words', () => {
  const t = C.suggestTags('لسه مستلم شقتك؟ تشطيب على المفتاح بالتقسيط ومعاينة مجانية وضمان 5 سنين. قبل وبعد');
  ok(t.offers.includes('installments') && t.offers.includes('free-visit') && t.offers.includes('guarantee') && t.offers.includes('package'));
  ok(t.pains.includes('new-owner')); ok(t.strategies.includes('before-after'));
  eq(C.suggestTags('شقة للبيع في التجمع').offers, []);
});

Deno.test('corrupt saved data is kept aside, not lost', () => {
  localStorage.clear();
  localStorage.setItem(C.STORAGE_KEY, '{not json');
  S.load();
  ok(Object.keys(localStorage).some(k => k.startsWith(C.STORAGE_KEY + '.corrupt.')));
});

Deno.test('storage keeps only local changes; unchanged published records are restored on load', () => {
  fresh();
  const stored = JSON.parse(localStorage.getItem(C.STORAGE_KEY));
  eq(stored.ads.length, 0, 'unchanged published ad not stored'); eq(stored.omitted.ads, ['ad-111111111']);
  S.saveAd({ libraryId: '333333333', competitorId: 'cmp-a', adText: 'local ad' });
  S.saveCompetitor({ id: 'cmp-a', researchNotes: 'edited' });
  const s2 = JSON.parse(localStorage.getItem(C.STORAGE_KEY));
  eq(s2.ads.map(a => a.libraryId), ['333333333']); eq(s2.competitors.length, 1);
  S.load();
  eq(S.ads().length, 2); eq(S.get('cmp-a').researchNotes, 'edited'); eq(S.keywords().length, 2);
});
