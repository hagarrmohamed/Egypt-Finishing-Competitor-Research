"""Write evidence-based findings into data/research.json.

Every number is computed from the dataset at run time and every finding links the ads it rests on.
Scope: ads of direct and indirect competitors (adjacent suppliers are counted separately where stated).
Confidence follows the app's rule: distinct advertisers showing the pattern, 1 = Low, 2-4 = Medium, 5+ = High.
Usage: python tools/findings.py [project_dir]
"""
import json, os, re, sys, statistics
from collections import Counter, defaultdict

P = sys.argv[1] if len(sys.argv) > 1 else '.'
path = os.path.join(P, 'data', 'research.json')
d = json.load(open(path, encoding='utf-8'))
comp = {c['id']: c for c in d['competitors']}
CORE = ('Direct competitor', 'Indirect competitor')
core = [a for a in d['ads'] if comp[a['competitorId']]['classification'] in CORE]
direct = [c for c in d['competitors'] if c['classification'] == 'Direct competitor']
n_ads, n_adv = len(core), len({a['competitorId'] for a in core})
when = d.get('collectedAt', '')

def conf(advertisers):
    n = len(set(advertisers))
    return 'High' if n >= 5 else 'Medium' if n >= 2 else 'Low'

def pick(ads, k=12):
    """Evidence sample: at most one ad per advertiser first, then fill."""
    seen, out = set(), []
    for a in ads:
        if a['competitorId'] not in seen:
            out.append(a); seen.add(a['competitorId'])
        if len(out) >= k: break
    for a in ads:
        if len(out) >= k: break
        if a not in out: out.append(a)
    return [a['id'] for a in out]

SRC = open(os.path.join(P, 'js', 'constants.js'), encoding='utf-8').read()
LABEL = dict(re.findall(r"id: '([a-z-]+)', label: '([^']+)'", SRC))
def iso(t): return '⁨' + t + '⁩'  # keep Arabic names from reordering English text
def pct(x, n): return f"{round(100 * x / n)}%" if n else '0%'
def advs(ads): return {a['competitorId'] for a in ads}
def tagged(dim, tag): return [a for a in core if tag in a.get(dim, [])]

F = []
def add(fid, dimension, title, text, basis, ads, confidence=None):
    F.append({'id': 'fnd-' + fid, 'dimension': dimension, 'title': title, 'text': text, 'basis': basis,
              'adIds': pick(ads) if ads else [], 'confidence': confidence or conf(a['competitorId'] for a in ads),
              'origin': 'research', 'createdAt': when + 'T18:00:00Z', 'updatedAt': when + 'T18:00:00Z'})

# 1 fragmentation
per = Counter(a['competitorId'] for a in core if comp[a['competitorId']]['classification'] == 'Direct competitor')
counts = sorted(per.values(), reverse=True)
top = per.most_common(5)
add('fragmented', 'Market structure', 'The finishing market on Meta is fragmented: many small advertisers, no dominant one',
    f"{len(direct)} direct competitors were found running active ads in Egypt. They have {sum(counts)} active ads between them, "
    f"a median of {statistics.median(counts):g} per advertiser. {sum(1 for c in counts if c == 1)} have only one active ad. "
    f"The largest are " + ', '.join(f"{iso(comp[c]['name'])} ({n})" for c, n in top) + '. '
    'This counts ads seen in the search sample only; spend and reach are not published for these ads.',
    'observed', [a for a in core if a['competitorId'] in dict(top)], 'High')

# 2 video
vid = [a for a in core if a['creativeFormat'] == 'Video']
img = [a for a in core if a['creativeFormat'] == 'Single image']
car = [a for a in core if a['creativeFormat'] == 'Carousel']
add('video', 'Creative format', 'Video is the default creative format',
    f"{len(vid)} of {n_ads} competitor ads ({pct(len(vid), n_ads)}) are video. {len(img)} are single images and {len(car)} carousels. "
    f"{len(advs(vid))} of {n_adv} advertisers use at least one video. Common subjects are site walk-throughs, work in progress and 3D renders "
    '(see the Creative strategy table). Format is read from the Ads Library card.', 'observed', vid)

# 3 conversation-first CTA
wa = [a for a in core if a['cta'] == 'Send WhatsApp message']
ms = [a for a in core if a['cta'] == 'Send message']
quote = [a for a in core if a['cta'] in ('Get quote', 'Book now', 'Sign up', 'Get offer')]
web = [a for a in core if a['destination'] and not re.search(r'wa\.me|whatsapp|m\.me|messenger|facebook\.com', a['destination'], re.I)]
add('cta', 'CTA & destination', 'Most ads push people into a WhatsApp or Messenger conversation, not a website',
    f"The CTA button is “Send WhatsApp message” on {len(wa)} ads and “Send message” (Messenger) on {len(ms)}: "
    f"{pct(len(wa) + len(ms), n_ads)} of competitor ads. Form-type CTAs (Get quote, Book now, Sign up, Get offer) appear on {len(quote)} ads. "
    f"{len(web)} ads link to an external website. Prices and quotes are usually given privately in chat.", 'observed', wa + ms)

# 4 design-led message
des = tagged('angles', 'design'); rnd = tagged('strategies', 'render')
add('design', 'Messaging angle', 'Design is the shared message: “see your home before it is built”',
    f"{len(advs(des))} of {n_adv} advertisers ({pct(len(advs(des)), n_adv)}) talk about design (تصميم، 3D، 2D، ديكور) in their ads. "
    f"{len(advs(rnd))} show 3D renders or offer them as a hook, for example free 3D design when you sign. "
    'Because nearly everyone says it, design on its own is unlikely to set one company apart (hypothesis).', 'observed', rnd + des)

# 5 packages & price per m2
pk = tagged('offers', 'package'); sqm = tagged('offers', 'price-sqm')
priced = [a for a in core if a['priceText']]
vals = []
for a in priced:
    for m in re.finditer(r'(\d{1,2}[,.]?\d{3})\s*(?:ج|جنيه)\S*\s*(?:/\s*)?(?:لل|ل)?متر', a['priceText']):
        v = int(re.sub(r'\D', '', m.group(1)))
        if 1500 <= v <= 30000: vals.append((v, a))
rng = f" Package prices stated per square metre range from {min(v for v, _ in vals):,} to {max(v for v, _ in vals):,} EGP/m² ({len({x[1]['competitorId'] for x in vals})} advertisers)." if vals else ''
add('packages', 'Offer', 'Finishing is sold as named packages priced per square metre',
    f"{len(advs(pk))} advertisers advertise finishing packages (باقات / باكدج), and {len(advs(sqm))} state a price per m² (سعر المتر).{rng} "
    'Prices are as written in the ad; what each package includes varies and is rarely itemised in the ad.', 'observed',
    [x[1] for x in sorted(vals, key=lambda x: x[0])] + sqm + pk)

# 6 discounts & urgency
disc = tagged('offers', 'discount')
add('discounts', 'Offer', 'Time-limited discounts are common, often tied to seasonal sales',
    f"{len(advs(disc))} advertisers use a discount or limited-time offer (خصم، عرض لفترة محدودة، Black/White Friday). "
    'Typical forms are a lower price per m², a percentage off packages, or free extras such as the 3D design.', 'observed', disc)

# 7 supervision / management model
pm = tagged('angles', 'project-mgmt'); tr = tagged('angles', 'transparent')
add('supervision', 'Messaging angle', 'Engineering supervision and clear quantity estimates are a main reassurance',
    f"{len(advs(pm))} advertisers stress engineering supervision or project management (إشراف هندسي، نسبة إشراف، متابعة). "
    f"{len(advs(tr))} stress transparency: a detailed estimate (مقايسة), clear contract or no hidden costs. "
    'Several offer a “supervision percentage” model as an alternative to fixed packages.', 'observed', pm + tr)

# 8 pains
pains = [a for a in core if a.get('pains')]
pc = Counter(t for a in core for t in set(a.get('pains', [])))
add('pains', 'Customer pain', 'Ads that name a problem focus on bad contractors, cost overruns and the hassle of finishing',
    f"{len(advs(pains))} advertisers name a customer problem. The most frequent: " +
    ', '.join(f"{LABEL.get(t, t).lower()} ({len(advs(tagged('pains', t)))} advertisers)" for t, _ in pc.most_common(5)) +
    f". Most ads ({n_ads - len(pains)} of {n_ads}) lead with the result or the offer rather than a problem.", 'observed', pains)

# 9 recency
recent = [a for a in core if a['startDate'] >= (when[:8] + '01')]
add('recency', 'Activity', 'Most active ads are very recent',
    f"{len(recent)} of {n_ads} competitor ads ({pct(len(recent), n_ads)}) started running in the same month the research was done ({when[:7]}). "
    'This suggests advertisers replace creatives often. The Ads Library default order may also favour recent ads (hypothesis), '
    'so this is not a measure of how long ads usually run.', 'observed', recent)

# 10 geography
place_count = Counter(); place_ads = defaultdict(list)
for c in d['competitors']:
    if c['classification'] not in CORE or not c.get('serviceArea'): continue
    for pl in re.sub(r'^Locations named in ads:\s*', '', c['serviceArea']).split(','):
        pl = pl.strip().rstrip('.')
        if pl:
            place_count[pl] += 1
            place_ads[pl] += [a for a in core if a['competitorId'] == c['id']]
named = sum(1 for c in d['competitors'] if c['classification'] in CORE and c.get('serviceArea'))
add('geography', 'Geography', 'Locations named in ads range from New Cairo and October to Upper Egypt and the Delta',
    f"{named} of {n_adv} competitors name a location in their ads. The most named: " +
    ', '.join(f"{p} ({n})" for p, n in place_count.most_common(6)) +
    '. Many ads name no location at all, so this shows what is advertised, not where companies actually work.',
    'observed', [a for p, _ in place_count.most_common(3) for a in place_ads[p]])

# 11 proof gap (hypothesis)
proof = tagged('strategies', 'testimonial') + tagged('strategies', 'before-after') + tagged('strategies', 'handover')
add('proof-gap', 'Opportunity', 'Customer proof is rare: testimonials and before/after content stand out',
    f"Only {len(advs(tagged('strategies', 'testimonial')))} advertiser(s) use customer testimonials and "
    f"{len(advs(tagged('strategies', 'before-after')))} use before/after comparisons. {len(advs(tagged('strategies', 'handover')))} show a handover or delivered unit. "
    'Hypothesis: proof-led creatives (real clients, delivered units, before/after) could stand out against the dominant render and offer ads. '
    'This should be tested; there is no performance data to show it works better.', 'hypothesis', proof, 'Medium')

# 12 installments / guarantees (hypothesis)
inst = tagged('offers', 'installments'); gua = tagged('offers', 'guarantee')
add('payment-gap', 'Opportunity', 'Installment payment and written guarantees are offered by a minority',
    f"{len(advs(inst))} advertisers offer installment payment for finishing and {len(advs(gua))} mention a guarantee (ضمان). "
    'Hypothesis: clear payment plans and warranties could reduce the cost and quality worries that other ads name. Not validated with performance data.',
    'hypothesis', inst + gua, 'Medium')

# 13 adjacent competition for attention
adj = [c for c in d['competitors'] if c['classification'] == 'Adjacent business']
seg = Counter(c['segment'] for c in adj)
add('adjacent', 'Market structure', 'Suppliers and specialist trades compete for the same finishing searches',
    f"{len(adj)} adjacent businesses (suppliers, showrooms and specialist installers) also appeared in the finishing searches. "
    f"By segment: " + ', '.join(f"{s} {n}" for s, n in seg.most_common(5)) + '. '
    'Many sell single items (doors, kitchens, gypsum board, flooring) directly to people finishing a home, often with “بتشطب شقتك؟” hooks. '
    f"In addition, {d['summary']['irrelevantAdvertisers']} advertisers in the results were not relevant, mainly real-estate sales using finishing words.",
    'observed', [a for a in d['ads'] if comp[a['competitorId']]['classification'] == 'Adjacent business'], 'High')

d['findings'] = [f for f in d.get('findings', []) if f.get('origin') == 'user'] + F
json.dump(d, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
for f in F: print(f['confidence'], f['basis'], '|', f['title'], '|', f['text'][:230])
