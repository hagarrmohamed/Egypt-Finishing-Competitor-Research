"""Capture a screenshot of each ad card from its public Ads Library page (?id=<Library ID>).
Usage: shots.py <out_dir> <id> [<id> ...]   Skips ids that already have a file. Writes shots.json status."""
import json, os, sys, time
from playwright.sync_api import sync_playwright

OUT = sys.argv[1]; IDS = sys.argv[2:]
os.makedirs(OUT, exist_ok=True)
status_file = os.path.join(OUT, '..', os.environ.get('SHOTSTATUS', 'shots-status.json'))
status = json.load(open(status_file, encoding='utf-8')) if os.path.exists(status_file) else {}

JS = r'''([id, inDialog]) => {
  document.querySelectorAll('[data-shot]').forEach(e => e.removeAttribute('data-shot'));
  const el = [...document.querySelectorAll('span,div')].find(e => e.childElementCount === 0 && e.textContent.trim() === 'Library ID: ' + id
    && !!e.closest('[role="dialog"]') === inDialog);
  if (!el) return null;
  const count = n => (n.innerText.match(/Library ID:/g) || []).length;
  const stop = n => /Link to ad|This ad is from/.test(n.innerText);
  let card = el; while (card.parentElement && count(card.parentElement) === 1 && !stop(card.parentElement) && card.parentElement !== document.body) card = card.parentElement;
  card.setAttribute('data-shot', '1');
  const vids = [...card.querySelectorAll('video')];
  return { text: card.innerText.slice(0, 4000), videos: vids.length, poster: vids.map(v => v.poster).filter(Boolean).length,
    h: card.getBoundingClientRect().height };
}'''

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True)
    pg = b.new_context(locale='en-US', viewport={'width': 1100, 'height': 1600}, device_scale_factor=1).new_page()
    for i in IDS:
        fn = os.path.join(OUT, i + '.jpg')
        if os.path.exists(fn):
            continue
        try:
            pg.goto('https://www.facebook.com/ads/library/?id=' + i, wait_until='domcontentloaded', timeout=60000)
            pg.wait_for_timeout(5500)
            if 'login' in pg.url or 'checkpoint' in pg.url:
                print('STOP: login wall or checkpoint at', pg.url, flush=True); break
            # The ?id= page shows the ad in a "Link to ad" dialog; capture the card there.
            info = pg.evaluate(JS, [i, True]) if pg.locator('[role="dialog"]').count() else None
            if not info:
                if pg.locator('[role="dialog"]').count():
                    pg.keyboard.press('Escape'); pg.wait_for_timeout(1200)
                info = pg.evaluate(JS, [i, False])
            if not info:
                status[i] = {'ok': False, 'error': 'card not rendered (ad may be removed or page blocked)'}
            else:
                loc = pg.locator('[data-shot="1"]').first
                loc.scroll_into_view_if_needed()
                pg.wait_for_timeout(1500)
                loc.screenshot(path=fn, type='jpeg', quality=72)
                status[i] = {'ok': True, 'videos': info['videos'], 'text': info['text'][:1500]}
        except Exception as e:
            status[i] = {'ok': False, 'error': str(e)[:300]}
        json.dump(status, open(status_file, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print(i, status[i].get('ok'), status[i].get('error', ''), flush=True)
        time.sleep(2.5)
    b.close()
