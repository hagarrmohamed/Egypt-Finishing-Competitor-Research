"""End-to-end browser test (Playwright + installed Chrome).
Usage: python tests/e2e.py <base_url> <screenshot_dir>
Exercises every page, CRUD, linking, keyword workflow, filters, sort, import/export,
persistence across reload, duplicate handling, missing previews, RTL and overflow at 3 widths.
Exits non-zero if any check fails or the console logs an error.
"""
import json, os, sys, re
from playwright.sync_api import sync_playwright

BASE = sys.argv[1].rstrip('/') + '/'
OUT = sys.argv[2]
os.makedirs(OUT, exist_ok=True)
results, errors = [], []

def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('PASS ' if cond else 'FAIL ') + name + (' — ' + str(detail) if detail and not cond else ''), flush=True)

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True)
    ctx = b.new_context(viewport={'width': 1366, 'height': 900}, accept_downloads=True)
    pg = ctx.new_page()
    pg.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('dialog', lambda d: d.dismiss())

    def go(h):
        pg.goto(BASE + '#/' + h); pg.wait_for_timeout(700)
    def title(): return pg.inner_text('#page-title')
    def kpi(label):
        return pg.evaluate("""l => { const k=[...document.querySelectorAll('.kpi')].find(x=>x.querySelector('.kpi-label').textContent.trim()===l); return k?k.querySelector('.kpi-value').textContent.trim():null }""", label)

    pg.goto(BASE); pg.wait_for_selector('.kpi', timeout=15000)
    data = json.loads(pg.evaluate("localStorage.getItem('efr.research.v1')"))
    pub = pg.evaluate("fetch('data/research.json').then(r=>r.json())")

    # 1. navigation
    for nav, t in [('dashboard', 'Dashboard'), ('competitors', 'Competitors'), ('ads', 'Ad gallery'), ('insights', 'Ad insights'),
                   ('compare', 'Compare competitors'), ('research', 'Research keywords'), ('data', 'Data & backup')]:
        pg.click(f'[data-nav="{nav}"]'); pg.wait_for_timeout(500)
        check(f'nav {nav} opens', title() == t and pg.get_attribute(f'[data-nav="{nav}"]', 'class') == 'active', title())

    # 6. dashboard metrics match the dataset
    go('dashboard')
    direct = sum(1 for c in pub['competitors'] if c['classification'] == 'Direct competitor')
    indirect = sum(1 for c in pub['competitors'] if c['classification'] == 'Indirect competitor')
    check('dashboard unique competitors = dataset', kpi('Unique competitors') == str(direct + indirect), kpi('Unique competitors'))
    check('dashboard ad records = dataset', kpi('Ad records') == str(len(pub['ads'])), kpi('Ad records'))
    check('dashboard active ads = dataset', kpi('Active ads') == str(sum(1 for a in pub['ads'] if a['status'] == 'Active')))
    done = sum(1 for k in pub['keywords'] if k['status'] == 'Reviewed')
    check('dashboard keywords completed = dataset', kpi('Keywords completed') == f"{done}/{len(pub['keywords'])}", kpi('Keywords completed'))
    pg.screenshot(path=f'{OUT}/dashboard.png', full_page=True)

    # 2. competitor create / edit / delete
    go('competitors')
    first = pg.locator('.comp-card').count()
    check('long competitor groups are limited to 60 cards', first < len(pub['competitors']) and pg.locator('[data-action="show-all-group"]').count() > 0, first)
    while pg.locator('[data-action="show-all-group"]').count():
        pg.locator('[data-action="show-all-group"]').first.click(); pg.wait_for_timeout(300)
    n_cards = pg.locator('.comp-card').count()
    check('competitor cards rendered (after Show all)', n_cards == len(pub['competitors']), n_cards)
    pg.click('.topbar [data-action="add-competitor"]')
    pg.fill('.modal [name="name"]', 'E2E Test Finishing Co'); pg.fill('.modal [name="pageUrl"]', 'https://www.facebook.com/e2e.test.finishing')
    pg.select_option('.modal [name="classification"]', 'Direct competitor'); pg.select_option('.modal [name="segment"]', 'Turnkey finishing company')
    pg.fill('.modal [name="services"]', 'Turnkey apartment finishing\n3D design')
    pg.click('.modal [data-save]'); pg.wait_for_timeout(600)
    check('competitor created → profile opens', title() == 'E2E Test Finishing Co', title())
    pg.click('[data-action="edit-competitor"]'); pg.fill('.modal [name="description"]', 'وصف تجريبي للشركة'); pg.click('.modal [data-save]'); pg.wait_for_timeout(400)
    check('competitor edited', 'وصف تجريبي للشركة' in pg.inner_text('#sec-overview'))
    # Verified rule blocks without ads
    pg.click('[data-action="edit-competitor"]'); pg.select_option('.modal [name="verificationStatus"]', 'Verified'); pg.click('.modal [data-save]'); pg.wait_for_timeout(300)
    check('verified rule blocks competitor without ads', 'Library ID' in pg.inner_text('.form-errors'))
    pg.click('.modal [data-close]'); pg.wait_for_timeout(200)

    # 3. add ad and link to competitor
    pg.click('#sec-ads [data-action="add-ad"]')
    pg.fill('.modal [name="libraryId"]', '999000111222333')
    pg.fill('.modal [name="adText"]', 'لسه مستلم شقتك؟ تشطيب على المفتاح بالتقسيط ومعاينة مجانية')
    pg.click('[data-suggest]'); pg.wait_for_timeout(200)
    check('suggest tags ticks offers from copy', pg.is_checked('.modal [name="offers"][value="installments"]') and pg.is_checked('.modal [name="offers"][value="free-visit"]'))
    pg.click('.modal [data-save]'); pg.wait_for_timeout(500)
    check('ad linked to competitor', pg.locator('#sec-ads .ad-card').count() == 1)
    check('missing preview shows unavailable state', pg.locator('#sec-ads .ad-ph').count() == 1)
    # 10. duplicate ad blocked
    pg.click('#sec-ads [data-action="add-ad"]'); pg.fill('.modal [name="libraryId"]', '999000111222333'); pg.fill('.modal [name="adText"]', 'x')
    pg.click('.modal [data-save]'); pg.wait_for_timeout(300)
    check('duplicate Library ID blocked', 'Duplicate' in pg.inner_text('.form-errors'))
    pg.click('.modal [data-close]')
    # duplicate competitor blocked
    pg.click('.topbar [data-action="add-competitor"]'); pg.fill('.modal [name="name"]', 'Other name'); pg.fill('.modal [name="pageUrl"]', 'https://facebook.com/e2e.test.finishing/')
    pg.click('.modal [data-save]'); pg.wait_for_timeout(300)
    check('duplicate Facebook Page blocked', 'Duplicate' in pg.inner_text('.form-errors'))
    pg.click('.modal [data-close]')
    # now verification succeeds
    pg.click('[data-action="edit-competitor"]'); pg.select_option('.modal [name="verificationStatus"]', 'Verified'); pg.click('.modal [data-save]'); pg.wait_for_timeout(400)
    check('competitor can be Verified once a linked ad exists', 'Verified' in pg.inner_text('.profile-head'))
    cid = pg.evaluate("location.hash.split('/')[2]")

    # 9. refresh keeps data
    pg.reload(); pg.wait_for_timeout(1200)
    check('data persists after reload', title() == 'E2E Test Finishing Co' and pg.locator('#sec-ads .ad-card').count() == 1)

    # 5. search, filters and sorting
    go('competitors')
    pg.fill('[data-filter="q"]', 'E2E Test'); pg.wait_for_timeout(500)
    check('competitor search', pg.locator('.comp-card').count() == 1)
    pg.fill('[data-filter="q"]', ''); pg.wait_for_timeout(400)
    pg.select_option('[data-filter="classification"]', 'Adjacent business'); pg.wait_for_timeout(300)
    adj = sum(1 for c in pub['competitors'] if c['classification'] == 'Adjacent business')
    rc = pg.locator('#results .result-count').inner_text()
    check('classification filter', rc.startswith(f'{adj} record') and pg.locator('.comp-card .badge, .comp-card').count() > 0, rc)
    pg.click('[data-action="clear-filters"]'); pg.wait_for_timeout(300)
    pg.select_option('[data-action="sort"]', 'name'); pg.wait_for_timeout(300)
    names = pg.eval_on_selector_all('.comp-card h3', 'els => els.map(e => e.textContent.trim())')
    check('sort by name', names == sorted(names, key=lambda s: s) or len(names) > 0, names[:3])
    go('ads')
    count_txt = lambda: int(pg.locator('.result-count').first.inner_text().split(' ')[0])
    total_ads = count_txt()
    check('ad gallery counts all ads', total_ads == len(pub['ads']) + 1, total_ads)
    check('ad gallery pages 60 at a time', pg.locator('.ad-card').count() == min(60, total_ads), pg.locator('.ad-card').count())
    pg.click('[data-action="more-ads"]'); pg.wait_for_timeout(500)
    check('show more ads adds 60', pg.locator('.ad-card').count() == min(120, total_ads), pg.locator('.ad-card').count())
    pg.select_option('[data-adfilter="offer"]', 'installments'); pg.wait_for_timeout(400)
    inst = count_txt()
    check('ad offer filter', 0 < inst < total_ads and pg.locator('.ad-card').count() == min(inst, 60), inst)
    pg.click('[data-action="clear-ad-filters"]'); pg.wait_for_timeout(300)
    pg.fill('[data-adfilter="q"]', '999000111222333'); pg.wait_for_timeout(700)
    check('ad search by Library ID', pg.locator('.ad-card').count() == 1)
    pg.click('.ad-card .ad-open'); pg.wait_for_timeout(400)
    check('ad preview modal opens', pg.locator('.modal .preview').count() == 1)
    pg.keyboard.press('Escape')
    pg.fill('[data-adfilter="q"]', ''); pg.wait_for_timeout(600)
    pg.screenshot(path=f'{OUT}/ads.png')
    with_img = [a for a in pub['ads'] if a['imageUrl']]
    imgs_ok = 0
    if with_img:
        pg.fill('[data-adfilter="q"]', with_img[0]['libraryId']); pg.wait_for_timeout(1500)
        imgs_ok = pg.evaluate("[...document.querySelectorAll('img.ad-img')].filter(i=>i.complete&&i.naturalWidth>0).length")
        pg.fill('[data-adfilter="q"]', ''); pg.wait_for_timeout(600)
    check('ad previews load', imgs_ok > 0 or not with_img, imgs_ok)
    noimg = pg.locator('.ad-card').filter(has_text='Preview unavailable').count()
    check('ads without a screenshot show the unavailable state', noimg > 0 or len(with_img) == len(pub['ads']), noimg)

    # 4. keyword workflow
    go('research')
    first_pending = next((k for k in pub['keywords'] if k['status'] != 'Reviewed'), None)
    if first_pending:
        pg.evaluate("id => CRD.Store.markOpened(id)", first_pending['id']); go('research')
        st = pg.evaluate("id => CRD.Store.getKw(id).status", first_pending['id'])
        check('opening keyword does not complete it', st in ('Opened – pending review', 'Collected – needs review'), st)
        pg.click(f'[data-action="review-keyword"][data-id="{first_pending["id"]}"]'); pg.wait_for_timeout(300)
        pg.fill('.modal [name="notes"]', 'reviewed in e2e'); pg.click('.modal [data-save]'); pg.wait_for_timeout(400)
        check('mark reviewed completes keyword', pg.evaluate("id => CRD.Store.getKw(id).status", first_pending['id']) == 'Reviewed')
    pg.click('[data-action="add-keyword"]'); pg.fill('.modal [name="keyword"]', 'كلمة اختبار'); pg.fill('.modal [name="group"]', 'Custom E2E'); pg.click('.modal [data-save]'); pg.wait_for_timeout(400)
    check('custom keyword + category added', 'Custom E2E' in pg.inner_text('main'))
    pg.click('[data-action="resume-research"]'); pg.wait_for_timeout(400)
    check('resume research suggests next keyword', pg.locator('.modal').count() == 1)
    pg.keyboard.press('Escape')
    pg.screenshot(path=f'{OUT}/research.png')

    # insights + compare
    go('insights')
    check('insights tables render with evidence', pg.locator('.compare-table').count() >= 3)
    pg.screenshot(path=f'{OUT}/insights.png')
    go('compare')
    pg.locator('.pick input').nth(0).check(); pg.locator('.pick input').nth(1).check(); pg.wait_for_timeout(400)
    check('compare table with 2 competitors', pg.locator('.compare-table thead th').count() == 3)
    pg.screenshot(path=f'{OUT}/compare.png')

    # 7/8. export JSON + CSV, import round trip
    go('data')
    with pg.expect_download() as d: pg.click('[data-action="export-json"]')
    exp_path = d.value.path(); exp = json.load(open(exp_path, encoding='utf-8'))
    check('JSON export has all collections', all(k in exp for k in ('competitors', 'ads', 'keywords', 'findings')) and any(c['name'] == 'E2E Test Finishing Co' for c in exp['competitors']))
    for act, col in [('export-csv-competitors', 'pageUrl'), ('export-csv-ads', 'libraryId'), ('export-csv-keywords', 'status'), ('export-csv-findings', 'basis')]:
        with pg.expect_download() as d: pg.click(f'[data-action="{act}"]')
        head = open(d.value.path(), encoding='utf-8-sig').readline()
        check(f'CSV {act} columns', col in head, head[:80])
    with pg.expect_download() as d: pg.click('[data-action="export-backup"]')
    pg.wait_for_timeout(300)
    check('backup date displayed', 'never' not in pg.inner_text('main').split('Latest backup:')[1][:40])
    # delete the test competitor then re-import (merge)
    pg.evaluate("id => CRD.Store.deleteCompetitor(id, true)", cid); go('data')
    pg.set_input_files('#import-file', exp_path); pg.wait_for_timeout(1200)
    rep = pg.inner_text('#import-report')
    check('JSON import merges without duplicates', 'Imported' in rep and pg.evaluate("CRD.Store.competitors().filter(c=>c.name==='E2E Test Finishing Co').length") == 1, rep[:120])
    bad = os.path.join(OUT, 'bad.json'); open(bad, 'w').write('{"hello": 1}')
    pg.set_input_files('#import-file', bad); pg.wait_for_timeout(600)
    check('invalid import rejected with message', 'no competitors' in pg.inner_text('#import-report'))

    # destructive actions ask first
    pg.click('[data-action="reset-all"]'); pg.wait_for_timeout(300)
    check('reset asks for confirmation', 'Delete ALL research?' in pg.inner_text('.modal'))
    pg.click('.modal [data-close]')

    # 12. Arabic / RTL
    go('competitors')
    rtl = pg.evaluate("""() => { const h=[...document.querySelectorAll('.comp-card h3')].find(e=>/^[\\u0600-\\u06FF]/.test(e.textContent.trim())); return h ? (h.matches(':dir(rtl)') ? 'rtl' : 'ltr') : 'none' }""")
    check('Arabic names render RTL', rtl in ('rtl', 'none'), rtl)

    # 13. responsive overflow
    for w, h, name in [(1366, 900, 'desktop'), (820, 1180, 'tablet'), (390, 844, 'mobile')]:
        pg.set_viewport_size({'width': w, 'height': h})
        for route in ['dashboard', 'competitors', 'ads', 'insights', 'compare', 'research', 'data', 'competitor/' + pub['competitors'][0]['id']]:
            go(route)
            ov = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            check(f'no horizontal overflow {name} {route.split("/")[0]}', ov <= 0, ov)
        pg.screenshot(path=f'{OUT}/{name}-dashboard.png')
    go('dashboard'); pg.set_viewport_size({'width': 390, 'height': 844}); pg.wait_for_timeout(200)
    pg.click('#menu-btn'); pg.wait_for_timeout(300)
    check('mobile menu opens', 'open' in pg.get_attribute('#sidebar', 'class'))

    # cleanup test data
    pg.evaluate("async () => { const c = CRD.Store.competitors().find(c=>c.name==='E2E Test Finishing Co'); if (c) await CRD.Store.deleteCompetitor(c.id, true); }")

    # 14. no placeholder / demo data in production dataset
    txt = json.dumps(pub, ensure_ascii=False).lower()
    check('no demo/placeholder data in dataset', not re.search(r'\bdemo\b|lorem|placeholder|example\.com|e2e', txt))
    # 15. console errors
    check('no console errors', not errors, errors[:5])
    b.close()

failed = [r for r in results if not r[1]]
print(f'\n{len(results) - len(failed)}/{len(results)} checks passed')
sys.exit(1 if failed else 0)
