"""Merge raw keyword captures: dedupe ads by Library ID, advertisers by Facebook Page.
Writes research/agg.json and a review sheet research/review.txt (one advertiser per line)."""
import glob, json, os, re, sys
from collections import OrderedDict

ROOT = sys.argv[1]
raws = [json.load(open(f, encoding='utf-8')) for f in sorted(glob.glob(os.path.join(ROOT, 'raw', '*.json')))]
ads = OrderedDict(); cards_total = 0
FIN = re.compile(r'تشطيب|تشطيبات|ديكور|مقاول|fit.?out|finishing|interior|تصميم داخلي|تصميم وتنفيذ|محار[ةه]|turnkey|على المفتاح|سوبر لوكس|نص تشطيب', re.I)

def page_key(c):
    u = c.get('pageUrl') or ''
    m = re.match(r'https://www\.facebook\.com/([^/?#]+)', u)
    return ('page:' + m.group(1).lower()) if m else ('name:' + c['pageName'].strip().lower())

for r in raws:
    for c in r.get('cards', []):
        cards_total += 1
        lid = c['libraryId']
        if lid in ads:
            if r['keyword'] not in ads[lid]['keywords']: ads[lid]['keywords'].append(r['keyword'])
            continue
        c = dict(c); c['keywords'] = [r['keyword']]; c['pageKey'] = page_key(c)
        ads[lid] = c

advs = OrderedDict()
for a in ads.values():
    k = a['pageKey']
    v = advs.setdefault(k, {'key': k, 'names': [], 'pageUrl': a['pageUrl'], 'ads': [], 'keywords': []})
    if a['pageName'] not in v['names']: v['names'].append(a['pageName'])
    v['ads'].append(a['libraryId'])
    for kw in a['keywords']:
        if kw not in v['keywords']: v['keywords'].append(kw)

for v in advs.values():
    text = ' '.join(' '.join(ads[i]['body']) for i in v['ads'])
    v['finScore'] = len(FIN.findall(text))

json.dump({'cardsTotal': cards_total, 'ads': ads, 'advertisers': advs}, open(os.path.join(ROOT, 'agg.json'), 'w', encoding='utf-8'), ensure_ascii=False)
order = sorted(advs.values(), key=lambda v: (-v['finScore'], -len(v['ads'])))
with open(os.path.join(ROOT, 'review.txt'), 'w', encoding='utf-8') as f:
    for n, v in enumerate(order):
        sample = ' / '.join(' '.join(ads[i]['body'])[:150].replace('\n', ' ') for i in v['ads'][:2])
        f.write(f"{n}\t{v['key']}\t{v['names'][0][:50]}\tads={len(v['ads'])}\tfin={v['finScore']}\t{sample}\n")
print('keywords', len(raws), 'cards', cards_total, 'unique ads', len(ads), 'advertisers', len(advs),
      'with finishing words', sum(1 for v in advs.values() if v['finScore']))
