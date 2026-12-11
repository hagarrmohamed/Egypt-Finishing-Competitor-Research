"""Build data/research.json from the reviewed Ads Library captures.

Inputs (research directory):
  keywords.json     keyword catalogue (groups A–H, V)
  raw/*.json        one capture per keyword (collect.py)
  agg.json          merged captures (aggregate.py)
  decisions.json    analyst classification per advertiser page key: {c: D|I|A|N, s: segment code}
  profiles.json     analyst-written profile fields for direct/indirect competitors (from their ad copy)
  shots-status.json screenshot capture results (shots.py)
Usage: python build_dataset.py <research_dir> <project_dir>
Tags are added afterwards by tools/tag.js (same rules as the app).
"""
import glob, json, os, re, sys, hashlib
from collections import Counter

R, P = sys.argv[1], sys.argv[2]
J = lambda f: json.load(open(os.path.join(R, f), encoding='utf-8'))
groups = J('keywords.json')
agg = J('agg.json')
dec = J('decisions.json')
profiles = J('profiles.json') if os.path.exists(os.path.join(R, 'profiles.json')) else {}
shots = J('shots-status.json') if os.path.exists(os.path.join(R, 'shots-status.json')) else {}
raws = {}
for f in glob.glob(os.path.join(R, 'raw', '*.json')):
    r = json.load(open(f, encoding='utf-8')); raws[r['keyword']] = r

SEG = {'T': 'Turnkey finishing company', 'DE': 'Design & execution studio', 'V': 'Villa & luxury finishing', 'CE': 'Contractor / engineering office',
       'CF': 'Commercial fit-out', 'FL': 'Flooring & surfaces', 'KB': 'Kitchens & bathrooms', 'WL': 'Walls, ceilings & lighting', 'DW': 'Doors & windows',
       'BM': 'Building materials & tools supplier', 'ST': 'Specialist trade / installer', 'O': 'Other'}
CLS = {'D': 'Direct competitor', 'I': 'Indirect competitor', 'A': 'Adjacent business', 'N': 'Not relevant'}
CTA = ['Send WhatsApp message', 'Send message', 'Learn more', 'Call now', 'Contact us', 'Get quote', 'Book now', 'Sign up', 'Shop now', 'Get offer',
       'Apply now', 'Like Page', 'Watch more', 'Request time', 'Get directions', 'Subscribe', 'Order now', 'Download', 'See menu', 'Send Instagram message', 'Watch video']
CAPTION = re.compile(r'^[A-Z0-9][A-Z0-9.\-]*\.[A-Z]{2,}(/.*)?$')
PRICE = re.compile(r'[^\n.]{0,40}\d[\d,.]*\s?(ألف|الف|جنيه|ج\.?م|EGP|LE)\b[^\n.]{0,40}', re.I)

def slug(k):
    return 'cmp-' + re.sub(r'[^a-z0-9]+', '-', k.split(':', 1)[1].lower()).strip('-')[:40] + '-' + hashlib.md5(k.encode()).hexdigest()[:4]

def split_body(lines):
    lines = [l for l in lines if l not in ('​', '')]
    cta = ''
    if lines and lines[-1] in CTA: cta = lines.pop()
    cap_i = next((i for i in range(len(lines) - 1, max(-1, len(lines) - 5), -1) if CAPTION.match(lines[i])), None)
    caption = headline = ''
    if cap_i is not None:
        caption = lines[cap_i]
        headline = ' · '.join(lines[cap_i + 1:])[:600]
        lines = lines[:cap_i]
    return '\n'.join(lines).strip(), headline, caption, cta

day = lambda iso: (iso or '')[:10]
comps, ads = {}, []
adv = agg['advertisers']
for key, v in adv.items():
    d = dec.get(key)
    if not d or d['c'] not in ('D', 'I', 'A'):
        continue
    names = Counter(agg['ads'][i]['pageName'] for i in v['ads'])
    name = names.most_common(1)[0][0]
    pf = profiles.get(key, {})
    cid = slug(key)
    page_id = key.split(':', 1)[1] if re.fullmatch(r'page:\d{6,}', key) else ''
    first = min((raws[kw]['checkedAt'] for kw in v['keywords'] if kw in raws), default='')
    comps[cid] = {
        'id': cid, 'name': pf.get('name', name), 'pageUrl': v['pageUrl'], 'pageId': page_id,
        'websiteUrl': pf.get('websiteUrl', ''), 'instagramUrl': '',
        'segment': SEG[d['s']], 'classification': CLS[d['c']],
        'positioning': pf.get('positioning', 'Not yet assessed'), 'positioningBasis': pf.get('positioningBasis', 'hypothesis'),
        'description': pf.get('description', ''), 'services': pf.get('services', []),
        'serviceArea': pf.get('serviceArea', ''), 'serviceAreaEvidence': pf.get('serviceAreaEvidence', ''),
        'targetSegment': pf.get('targetSegment', ''), 'targetSegmentBasis': pf.get('targetSegmentBasis', 'hypothesis'),
        'researchNotes': pf.get('notes', ''),
        'keywords': v['keywords'], 'lastResearched': day(first),
        'sourceUrls': [u for u in [v['pageUrl'], ('https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=EG&is_targeted_country=false&media_type=all&search_type=page&view_all_page_id=' + page_id) if page_id else ''] if u],
        'createdAt': first, 'updatedAt': first,
    }
    for lid in v['ads']:
        a = agg['ads'][lid]
        text, headline, caption, cta = split_body(a['body'])
        checked = min(raws[kw]['checkedAt'] for kw in a['keywords'] if kw in raws)
        price = PRICE.search(text + '\n' + headline)
        img = os.path.join(P, 'data', 'ads', lid + '.jpg')
        ads.append({
            'id': 'ad-' + lid, 'libraryId': lid, 'competitorId': cid, 'advertiserName': a['pageName'],
            'adLibraryUrl': 'https://www.facebook.com/ads/library/?id=' + lid,
            'imageUrl': ('data/ads/' + lid + '.jpg') if os.path.exists(img) else '',
            'adText': text, 'headline': headline, 'linkCaption': caption, 'cta': cta,
            'destination': (a['destinations'] or [''])[0][:1000],
            'startDate': a['startDate'], 'status': a['status'], 'platforms': '',
            'creativeFormat': a['mediaGuess'], 'multipleVersions': a['multipleVersions'], 'sameCreativeCount': a['sameCreativeCount'],
            'priceText': price.group(0).strip() if price else '',
            'keywords': a['keywords'], 'verificationStatus': 'Verified',
            'notes': 'Captured from the Ads Library search results (Egypt, all ads, active).' + ('' if os.path.exists(img) else ' Card screenshot not available.'),
            'dateCollected': day(checked), 'createdAt': checked, 'updatedAt': checked,
        })

for c in comps.values():
    mine = [a for a in ads if a['competitorId'] == c['id']]
    if c['services'] and c['pageUrl'] and mine:
        c['verificationStatus'] = 'Verified'
        c['verificationNotes'] = (f"Page and {len(mine)} ad(s) seen in the official Meta Ads Library (Egypt) on {c['lastResearched']}. "
                                  'Services listed are those stated in the ad copy.')
    else:
        c['verificationStatus'] = 'Partially Verified'
        c['verificationNotes'] = (f"Advertiser and {len(mine)} ad(s) seen in the Meta Ads Library (Egypt) on {c['lastResearched']}. "
                                  'Classified from ad copy; services not itemised yet.')

# keywords
relevant_keys = {k for k, d in dec.items() if d['c'] in ('D', 'I', 'A')}
key_of = {lid: a['pageKey'] for lid, a in agg['ads'].items()}
kw_out = []
for g in groups:
    for kw in g['kws']:
        r = raws.get(kw)
        rec = {'id': 'kw-' + hashlib.md5(kw.encode()).hexdigest()[:10], 'keyword': kw, 'group': g['group'],
               'url': 'https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=EG&is_targeted_country=false&media_type=all&q=' +
                      __import__('urllib.parse').parse.quote(kw) + '&search_type=keyword_unordered'}
        if kw == 'تشطيب فيلات':
            rec['notes'] = 'Listed in groups A and G; searched once. '
        if not r:
            rec.update(status='Not started'); kw_out.append(rec); continue
        if r['state'] != 'collected':
            rec.update(status='Failed', error=r.get('error', ''), lastSearched=day(r['checkedAt'])); kw_out.append(rec); continue
        cards = r['cards']
        undecided = [c for c in cards if key_of.get(c['libraryId']) not in dec]
        rel = [c for c in cards if key_of.get(c['libraryId']) in relevant_keys]
        dcount = Counter(dec[key_of[c['libraryId']]]['c'] for c in rel)
        advs = []
        for c in rel:
            nm = c['pageName']
            if nm not in advs: advs.append(nm)
        rec.update(
            status='Reviewed' if not undecided else 'Collected – needs review',
            resultsText=r.get('resultsText', ''), cardsCaptured=len(cards), relevantAds=len(rel), advertisers=advs,
            lastSearched=day(r['checkedAt']),
            notes=rec.get('notes', '') + (f"{len(cards)} ad cards captured (results page scrolled 4 times). "
                   f"{dcount.get('D', 0)} from direct, {dcount.get('I', 0)} from indirect competitors, {dcount.get('A', 0)} from adjacent businesses; "
                   f"{len(cards) - len(rel)} not relevant." + (f" {len(undecided)} card(s) from advertisers not yet reviewed." if undecided else '')))
        if not cards:
            rec['notes'] = rec.get('notes', '') + ' The search returned no ad cards.'
        kw_out.append(rec)

n_adv = len(adv); n_rel = len(relevant_keys & set(adv)); reviewed = len(set(dec) & set(adv))
summary = {
    'keywordsTotal': len(kw_out), 'keywordsSearched': sum(1 for k in kw_out if k['status'] != 'Not started'),
    'keywordsCompleted': sum(1 for k in kw_out if k['status'] == 'Reviewed'),
    'keywordsFailed': sum(1 for k in kw_out if k['status'] == 'Failed'),
    'cardsCaptured': agg['cardsTotal'], 'uniqueAdsCaptured': len(agg['ads']), 'duplicateCardsRemoved': agg['cardsTotal'] - len(agg['ads']),
    'uniqueAdvertisersReviewed': reviewed, 'uniqueAdvertisersCaptured': n_adv,
    'relevantAdvertisers': n_rel, 'irrelevantAdvertisers': reviewed - n_rel,
    'directCompetitors': sum(1 for c in comps.values() if c['classification'] == 'Direct competitor'),
    'indirectCompetitors': sum(1 for c in comps.values() if c['classification'] == 'Indirect competitor'),
    'adjacentBusinesses': sum(1 for c in comps.values() if c['classification'] == 'Adjacent business'),
    'adsRecorded': len(ads)
}
out = J('meta.json')
out.update({'app': 'egypt-finishing-competitor-research', 'schemaVersion': 1, 'summary': summary,
            'competitors': list(comps.values()), 'ads': ads, 'keywords': kw_out})
out.setdefault('findings', [])
prev = os.path.join(P, 'data', 'research.json')
if os.path.exists(prev):
    out['findings'] = json.load(open(prev, encoding='utf-8')).get('findings', out['findings'])
json.dump(out, open(prev, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
cls_rows = []
for key, v in adv.items():
    d = dec.get(key, {})
    cls_rows.append({'pageKey': key, 'name': v['names'][0], 'pageUrl': v['pageUrl'], 'ads': len(v['ads']),
                     'classification': CLS.get(d.get('c'), 'Not reviewed'), 'segment': SEG.get(d.get('s'), ''),
                     'keywords': v['keywords']})
cls_rows.sort(key=lambda r: ('DIAN'.find(next((k for k, n in CLS.items() if n == r['classification']), 'N')), -r['ads']))
json.dump({'note': 'Manual classification of every advertiser captured in the Ads Library searches. Not relevant = excluded from the dashboard.',
           'generatedAt': out.get('collectedAt', ''), 'advertisers': cls_rows},
          open(os.path.join(P, 'data', 'classification.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print(json.dumps(summary, indent=1))
