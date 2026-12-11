"""Derive profile fields for reviewed competitors from their own ad copy.

Only what the copy states is recorded:
  services     phrases matched by SERVICE rules (evidence kept in researchNotes)
  serviceArea  places named in the copy, with the quoted words as evidence
  description  the advertiser's own opening line, quoted
Positioning is a hypothesis computed from which angles dominate the copy.
Hand-written overrides in profiles_manual.json win over generated values.
Usage: python profile.py <research_dir>
"""
import json, os, re, sys
from collections import Counter

R = sys.argv[1]
agg = json.load(open(os.path.join(R, 'agg.json'), encoding='utf-8'))
dec = json.load(open(os.path.join(R, 'decisions.json'), encoding='utf-8'))
manual_f = os.path.join(R, 'profiles_manual.json')
manual = json.load(open(manual_f, encoding='utf-8')) if os.path.exists(manual_f) else {}

SERVICES = [
    ('Apartment finishing', r'تشطيب (ال)?(شق[ةه]|شقق|شقتك|وحدتك|الوحد[ةه])|تشطيب \S+ (لشقق|للشقق|الشقق)|شطب شقتك|نشطب\S* شقتك|apartment ?finishing'),
    ('Complete finishing (all items)', r'تشطيب (متكامل|كامل|شامل)|تشطيب من (الألف|الالف)|full finishing|complete finishing'),
    ('Villa finishing', r'تشطيب (ال)?(في?لا|ڤيلا|فيل[ةه]|فلل|فيلات|فيلتك|ڤيلتك)|villa'),
    ('Turnkey (key-in-hand) delivery', r'على المفتاح|علي المفتاح|تسليم (ال)?مفتاح|نسلم\S* (لك )?(على|علي) المفتاح|turnkey|key[- ]?in[- ]?hand'),
    ('Finishing from red brick / plaster stage', r'(من|على|علي) (ال)?طوب (ال)?(أحمر|احمر)|(من|على|علي) (ال)?محار[ةه]|red brick'),
    ('Interior design (2D/3D)', r'تصميم (داخلي|3D|٣D|ثري دي|2D)|3D|interior ?design'),
    ('Design & execution', r'تصميم و ?تنفيذ|design (and|&) (build|execution)|from (concept|design) to'),
    ('Engineering supervision (cost plus / supervision fee)', r'إشراف|اشراف|cost ?plus|نسب[ةه] (ال)?(إشراف|اشراف)|supervision'),
    ('General contracting / construction', r'مقاولات|إنشاء|انشاء|construction|contracting'),
    ('Commercial / office / retail fit-out', r'(تشطيب|تجهيز) (ال)?(محلات|مكاتب|مكتب|عيادات|عياد[ةه]|فروع|مطاعم|مطعم|شركات|مصنع)|fit[- ]?out|commercial|retail|office'),
    ('Gypsum board & ceilings', r'جبس|جيبس|جبسوم|gypsum'),
    ('Painting & decorative finishes', r'(نقاش[ةه]|دهانات|دهان|ورق حائط|جرافياتو)'),
    ('Furnishing / furniture', r'(بنفرش|نفرش|تشطيب و ?(ال)?فرش|التشطيب والفرش|فرش (الشق[ةه]|بيتك|شقتك|الوحد[ةه])|furnishing)'),
    ('Kitchens & wardrobes', r'مطابخ|تفصيل (مطبخ|مطابخ|دولاب|دواليب)|kitchens'),
    ('Facades', r'واجه[ةه]|واجهات|وجهات|facade'),
    ('Landscape & outdoor', r'لاندسكيب|landscape|جنين[ةه]|روف|برجول'),
    ('Smart home', r'سمارت|smart home|بيت ذكي'),
    ('Renovation', r'تجديد (شقتك|بيتك|الشق[ةه]|ال?فيلا)|ترميم|renovation'),
    ('Finishing packages', r'باق[ةه]|باقات|package'),
    ('Installment payment', r'تقسيط|بالتقسيط|installment'),
]
PLACES = [('New Cairo / Fifth Settlement', r'التجمع|القاهرة الجديدة|new cairo|fifth settlement'), ('6th of October', r'أكتوبر|اكتوبر|october'),
          ('Sheikh Zayed', r'زايد|zayed'), ('New Administrative Capital', r'العاصم[ةه] (ال)?إداري[ةه]|العاصمه الاداريه|new capital'),
          ('Madinaty / Rehab', r'مدينتي|الرحاب|madinaty|rehab'), ('Nasr City / Heliopolis', r'مدين[ةه] نصر|مصر الجديد[ةه]|heliopolis'),
          ('Maadi', r'المعادي|maadi'), ('Giza / Mohandessin / Haram', r'الجيز[ةه]|المهندسين|الهرم|فيصل'),
          ('Alexandria', r'إسكندري[ةه]|اسكندري[ةه]|الاسكندري[ةه]|سموح[ةه]|alexandria'), ('North Coast', r'الساحل|العلمين|راس الحكم[ةه]|رأس الحكم[ةه]|north coast|marina'),
          ('Mansoura / Delta', r'المنصور[ةه]|طنطا|الزقازيق|كفر الشيخ|دمياط|بنها|المحل[ةه]'), ('Upper Egypt', r'أسيوط|اسيوط|المنيا|سوهاج|بني سويف|الفيوم|قنا|الأقصر|اسوان|أسوان'),
          ('Sadat City', r'مدين[ةه] السادات|السادات'), ('10th of Ramadan / Obour / Shorouk', r'العاشر|العبور|الشروق'),
          ('Hurghada / Red Sea', r'الغردق[ةه]|hurghada|السخن[ةه]|sokhna'), ('Saudi Arabia / Gulf', r'السعودي[ةه]|الرياض|جد[ةه]|الخليج|دبي|الإمارات')]
ANGLE = {'Price-led': r'أرخص|ارخص|اقتصادي|أقل سعر|اقل سعر|سعر (مناسب|لقطة)|ميزاني|خصم|عرض|تقسيط',
         'Premium / luxury': r'لوكس|فاخر|فخام|راقي|luxury|premium|الترا|ultra',
         'Design-led': r'3D|ثري دي|تصميم داخلي|interior design|مهندس[ةه]? (ال)?ديكور|ذوقك|ستايل|مودرن',
         'Trust / process-led': r'ضمان|عقد|ثق[ةه]|إشراف|اشراف|متابع[ةه]|مقايس[ةه]|خبر[ةه]|التزام',
         'Speed / delivery-led': r'(في|ف) (المعاد|الميعاد)|مد[ةه] (التنفيذ|التسليم)|خلال \d+|أسرع|اسرع|سريع'}

out = {}
for key, d in dec.items():
    if d['c'] not in ('D', 'I') or key not in agg['advertisers']:
        continue
    v = agg['advertisers'][key]
    texts = ['\n'.join(agg['ads'][i]['body']) for i in v['ads']]
    full = '\n'.join(texts)
    services, notes = [], []
    for label, pat in SERVICES:
        m = re.search(pat, full, re.I)
        if m:
            services.append(label); notes.append(f'{label}: “{m.group(0)}”')
    places, ev = [], []
    for label, pat in PLACES:
        m = re.search(r'[^\n.!؟?]{0,30}(' + pat + r')[^\n.!؟?]{0,30}', full, re.I)
        if m:
            places.append(label); ev.append('“' + m.group(0).strip() + '”')
    scores = Counter({k: len(re.findall(p, full, re.I)) for k, p in ANGLE.items()})
    top = scores.most_common(1)[0] if scores else ('', 0)
    first = re.split(r'(?<=[.!؟?])\s|\n', texts[0].strip())[0][:220] if texts else ''
    p = {
        'description': f'Opening line of their ad: “{first}”' if first else '',
        'services': services,
        'serviceArea': ('Locations named in ads: ' + ', '.join(places)) if places else '',
        'serviceAreaEvidence': ('Quoted from ad copy (a location may be a project site rather than a full service area): ' + ' · '.join(ev[:4])) if places else '',
        'positioning': top[0] if top[1] >= 2 else 'Not yet assessed',
        'positioningBasis': 'hypothesis',
        'notes': ('Profile fields extracted from the ad copy by documented rules (tools/profile.py); review before relying on them. Services matched → ' + '; '.join(notes)) if notes else 'No service phrase matched the documented rules; services need manual review.',
    }
    p.update(manual.get(key, {}))
    out[key] = p
json.dump(out, open(os.path.join(R, 'profiles.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('profiles', len(out), 'with services', sum(1 for p in out.values() if p['services']),
      'with locations', sum(1 for p in out.values() if p['serviceArea']), Counter(p['positioning'] for p in out.values()))
