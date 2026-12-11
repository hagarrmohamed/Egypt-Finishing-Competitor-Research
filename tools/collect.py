"""Resumable Meta Ads Library collector (logged out, browser-rendered pages only).

For each keyword it opens the official public search page with country=EG,
ad_type=all, active_status=active, scrolls a fixed number of times and records
what is rendered: result count text and every ad card (Library ID, start date,
page name/URL, copy, link destination, CTA, media counts). Nothing is inferred.
Stops (and records the failure) on a login wall or a checkpoint page.
"""
import hashlib, json, os, re, sys, time, urllib.parse
from datetime import datetime, timezone
from playwright.sync_api import sync_playwright

ROOT = sys.argv[1]                       # research dir
ONLY = sys.argv[2:]                      # optional keyword subset
RAW = os.path.join(ROOT, 'raw')
PROG = os.path.join(ROOT, os.environ.get('PROGFILE', 'progress.json'))
SCROLLS = 4

def search_url(q):
    return ('https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=EG'
            '&is_targeted_country=false&media_type=all&q=' + urllib.parse.quote(q) +
            '&search_type=keyword_unordered')

CARDS_JS = r'''() => {
  const ids = [...document.querySelectorAll('span,div')].filter(e => e.childElementCount === 0 && /^Library ID: \d+$/.test(e.textContent.trim()));
  const count = n => (n.innerText.match(/Library ID:/g) || []).length;
  const out = [];
  for (const el of ids) {
    let card = el;
    while (card.parentElement && count(card.parentElement) === 1) card = card.parentElement;
    const links = [...card.querySelectorAll('a[href]')].map(a => ({ href: a.href, text: a.innerText.trim().slice(0, 200) }));
    out.push({
      libraryId: el.textContent.replace(/\D/g, ''),
      text: card.innerText,
      links,
      videos: card.querySelectorAll('video').length,
      imgs: [...card.querySelectorAll('img')].map(i => [i.naturalWidth, i.naturalHeight]),
    });
  }
  return out;
}'''

def parse_card(c):
    lines = [l.strip() for l in c['text'].split('\n') if l.strip() and l.strip() != '​']
    get = lambda pat: next((re.sub(pat, '', l).strip() for l in lines if re.match(pat, l)), '')
    status = 'Active' if 'Active' in lines[:3] else ('Inactive' if 'Inactive' in lines[:3] else 'Unknown')
    started = get(r'^Started running on ')
    try: started_iso = datetime.strptime(started.split(' · ')[0], '%d %b %Y').strftime('%Y-%m-%d')
    except Exception: started_iso = ''
    page = ''; page_url = ''; dest = []
    for l in c['links']:
        h = l['href']
        if 'l.facebook.com/l.php' in h:
            u = urllib.parse.parse_qs(urllib.parse.urlparse(h).query).get('u', [''])[0]
            if u: dest.append(u)
        elif re.match(r'https://www\.facebook\.com/(?!ads/)[^?#]+/?$', h) and l['text'] and not page:
            page, page_url = l['text'], h
    if not page and 'Sponsored' in lines:
        page = lines[lines.index('Sponsored') - 1]
    body = []
    if 'Sponsored' in lines:
        body = lines[lines.index('Sponsored') + 1:]
    versions = 'This ad has multiple versions' in lines
    m = next((re.match(r'^(\d+) ads? use this creative and text', l) for l in lines if re.match(r'^\d+ ads? use this', l)), None)
    big_imgs = [i for i in c['imgs'] if i[0] >= 150 and i[1] >= 150]
    fmt = 'Video' if c['videos'] else ('Carousel' if len(big_imgs) > 1 else ('Single image' if big_imgs else 'Unknown'))
    return {
        'libraryId': c['libraryId'], 'status': status, 'startedText': started, 'startDate': started_iso,
        'pageName': page, 'pageUrl': page_url, 'body': body, 'destinations': sorted(set(dest)),
        'multipleVersions': versions, 'sameCreativeCount': int(m.group(1)) if m else 1,
        'mediaGuess': fmt, 'videos': c['videos'], 'bigImages': len(big_imgs),
    }

def main():
    groups = json.load(open(os.path.join(ROOT, 'keywords.json'), encoding='utf-8'))
    prog = json.load(open(PROG, encoding='utf-8')) if os.path.exists(PROG) else {}
    GROUPS = os.environ.get('KWGROUPS', '').split(',') if os.environ.get('KWGROUPS') else None
    todo = [(g['group'], k) for g in groups for k in g['kws'] if (not ONLY or k in ONLY) and (not GROUPS or g['group'] in GROUPS)]
    if os.environ.get('REVERSE'): todo.reverse()
    with sync_playwright() as p:
        b = p.chromium.launch(channel='chrome', headless=True)
        ctx = b.new_context(locale='en-US', viewport={'width': 1280, 'height': 1800})
        pg = ctx.new_page()
        for group, kw in todo:
            rawf = os.path.join(RAW, hashlib.md5(kw.encode()).hexdigest()[:10] + '.json')
            if os.path.exists(rawf) and json.load(open(rawf, encoding='utf-8')).get('state') == 'collected':
                continue
            url = search_url(kw)
            rec = {'keyword': kw, 'group': group, 'url': url, 'checkedAt': datetime.now(timezone.utc).isoformat(timespec='seconds')}
            try:
                pg.goto(url, wait_until='domcontentloaded', timeout=60000)
                pg.wait_for_timeout(6000)
                body = pg.inner_text('body')
                if '/login' in pg.url or 'checkpoint' in pg.url or ('Log in' in body[:400] and 'Library ID' not in body and 'results' not in body):
                    raise RuntimeError('login wall or checkpoint shown: ' + pg.url)
                m = re.search(r'\n(~?[\d,.]+K?|No) results?\b', body)
                rec['resultsText'] = m.group(1) if m else ('0' if 'No ads match' in body or 'no results' in body.lower() else '')
                for _ in range(SCROLLS):
                    pg.mouse.wheel(0, 9000); pg.wait_for_timeout(2500)
                cards = [parse_card(c) for c in pg.evaluate(CARDS_JS)]
                seen = set(); uniq = []
                for c in cards:
                    if c['libraryId'] not in seen: seen.add(c['libraryId']); uniq.append(c)
                rec['cards'] = uniq
                rec['state'] = 'collected'
            except Exception as e:
                rec['state'] = 'failed'; rec['error'] = str(e)[:400]
            fn = hashlib.md5(kw.encode()).hexdigest()[:10] + '.json'
            json.dump(rec, open(os.path.join(RAW, fn), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
            prog[kw] = {'state': rec['state'], 'file': fn, 'cards': len(rec.get('cards', [])), 'results': rec.get('resultsText', ''),
                        'checkedAt': rec['checkedAt'], 'error': rec.get('error', '')}
            json.dump(prog, open(PROG, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
            print(f"[{group}] {rec['state']} cards={prog[kw]['cards']} results={prog[kw]['results']} {prog[kw]['error'][:80]}", flush=True)
            if rec['state'] == 'failed' and 'login' in rec.get('error', ''):
                print('STOPPING: access wall', flush=True); break
            time.sleep(4)
        b.close()

if __name__ == '__main__':
    main()
