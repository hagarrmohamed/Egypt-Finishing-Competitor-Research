/* Static reference lists and tagging rules for the Egyptian finishing market. */
window.CRD = window.CRD || {};

CRD.C = {
  SCHEMA_VERSION: 1,
  STORAGE_KEY: 'efr.research.v1',          /* different from the original app (same github.io origin) */

  STATUSES: ['Unverified', 'Partially Verified', 'Verified', 'Rejected'],

  /* What the business does. The first five are integrated-finishing segments. */
  SEGMENTS: [
    'Turnkey finishing company',
    'Design & execution studio',
    'Villa & luxury finishing',
    'Contractor / engineering office',
    'Commercial fit-out',
    'Flooring & surfaces',
    'Kitchens & bathrooms',
    'Walls, ceilings & lighting',
    'Doors & windows',
    'Building materials & tools supplier',
    'Specialist trade / installer',
    'Other'
  ],
  CORE_SEGMENTS: ['Turnkey finishing company', 'Design & execution studio', 'Villa & luxury finishing', 'Contractor / engineering office', 'Commercial fit-out'],

  CLASSIFICATIONS: ['Direct competitor', 'Indirect competitor', 'Adjacent business', 'Not relevant'],
  COMPETITOR_CLASSES: ['Direct competitor', 'Indirect competitor', 'Adjacent business'],

  POSITIONING: ['Price-led', 'Premium / luxury', 'Design-led', 'Trust / process-led', 'Speed / delivery-led', 'Generalist', 'Not yet assessed'],

  BASIS: [
    { id: 'observed', label: 'Observed fact' },
    { id: 'hypothesis', label: 'Analyst hypothesis' }
  ],

  CREATIVE_FORMATS: ['Single image', 'Carousel', 'Video', 'Unknown'],
  AD_STATUSES: ['Active', 'Inactive', 'Unknown'],
  CTAS: ['Send message', 'Send WhatsApp message', 'Learn more', 'Call now', 'Contact us', 'Get quote', 'Book now', 'Sign up', 'Shop now', 'Get offer', 'Apply now', 'Like Page', 'Watch more'],

  /* Keyword research states. Only "Reviewed" counts as completed. */
  KW_STATUSES: ['Not started', 'Opened – pending review', 'Collected – needs review', 'Reviewed', 'Failed'],
  KW_DONE: 'Reviewed',

  KEYWORD_GROUPS: [
    { id: 'A', name: 'Core finishing companies' },
    { id: 'B', name: 'English industry keywords' },
    { id: 'C', name: 'Customer-language & colloquial' },
    { id: 'D', name: 'Pricing & offers' },
    { id: 'E', name: 'Design & execution' },
    { id: 'F', name: 'Trust & execution quality' },
    { id: 'G', name: 'Alternative business positioning' },
    { id: 'H1', name: 'Flooring & surfaces' },
    { id: 'H2', name: 'Kitchens & bathrooms' },
    { id: 'H3', name: 'Walls, ceilings & lighting' },
    { id: 'H4', name: 'Doors & windows' },
    { id: 'V', name: 'Spelling & form variations' },
    { id: 'X', name: 'Custom keywords' }
  ],

  /*
   * Tagging rules. A tag is suggested only when the ad copy (primary text + headline)
   * matches the pattern, so each suggestion is traceable to visible words. The matched
   * words are stored as evidence. Researchers can add or remove tags by hand.
   */
  STRATEGIES: [
    { id: 'before-after', label: 'Before & after transformation', re: /قبل\s*(و|وبعد|و\s*بعد)|before\s*(&|and)\s*after|قبل.{0,12}بعد التشطيب/i },
    { id: 'tour', label: 'Finished apartment tour', re: /جول[ةه]|لف معانا|تعالى? (نلف|نتفرج)|شوف (الشقة|الشقه) بعد|room tour|apartment tour/i },
    { id: 'handover', label: 'Project delivery / handover', re: /تسليم (أحدث|احدث|مشروع|شقة|شقه|فيلا)|سلمنا|تم (التسليم|تسليم)|استلم (العميل|صاحب)|handover|delivered/i },
    { id: 'render', label: '3D renders', re: /3\s?D|ثري\s?دي|ريندر|render|تصميم ثلاثي/i },
    { id: 'engineer', label: 'Engineer-led / expert talking', re: /(م\/|م\.|مهندس[ةه]?|المهندس|بشمهندس|engineer)\s?\S+.{0,40}(بيقول|يشرح|بيشرح|ينصح|نصيحة|نصايح)|نصيحة (من )?مهندس|اسأل المهندس/i },
    { id: 'testimonial', label: 'Customer testimonial', re: /رأي (العميل|عملائنا|عميل)|آراء العملاء|اراء العملاء|تجربة (العميل|عميل|عملائنا)|testimonial|review|كلام عملائنا/i },
    { id: 'progress', label: 'Construction progress', re: /مراحل (التشطيب|التنفيذ|العمل)|أثناء التنفيذ|اثناء التنفيذ|جاري التنفيذ|من (أول|اول) (المحارة|الطوب|التأسيس)|خطوة بخطوة|تأسيس (الكهرباء|السباكة)/i },
    { id: 'materials', label: 'Material & workmanship demonstration', re: /خامات?\s?(أصلي|اصلي|مستورد|عالي|ممتاز|درجة أولى|درجه اولى)|جودة (التنفيذ|الخامات|الشغل)|تفاصيل التنفيذ|workmanship|material quality/i }
  ],

  ANGLES: [
    { id: 'affordable', label: 'Affordable pricing', re: /أرخص|ارخص|اقتصادي|سعر (مناسب|مميز|لقطة|خاص)|أسعار (مناسبة|تنافسية|مميزة)|اسعار (مناسبه|مناسبة|تنافسيه|تنافسية)|بأقل سعر|باقل سعر|حسب ميزانيتك|ميزانية|affordable|budget/i },
    { id: 'luxury', label: 'Luxury & premium finishing', re: /لوكس|فاخر|فخام|راقي|luxury|premium|high[- ]end|الترا|ultra/i },
    { id: 'trust', label: 'Trust & guarantees', re: /ضمان|ثقة|موثوق|عقد (رسمي|موثق|واضح)|سابقة أعمال|سابقة اعمال|سنين خبرة|سنة خبرة|سنوات خبرة|خبرة \d+|guarantee|warranty|trusted/i },
    { id: 'on-time', label: 'On-time delivery', re: /في (المعاد|الميعاد|الموعد)|ف (المعاد|الميعاد)|جدول زمني|مدة (التنفيذ|محددة)|خلال \d+ ?(يوم|شهر|أيام|ايام)|تسليم (سريع|في)|on[- ]time|deadline/i },
    { id: 'hassle-free', label: 'Hassle-free execution', re: /وجع (دماغ|الدماغ)|من غير (تعب|مشاكل|ما تتعب|بهدلة)|بدون (مشاكل|تعب|وجع)|ريح (دماغك|نفسك)|راحة بال|ارتاح|متشيلش هم|ولا تشيل هم|hassle|stress[- ]free/i },
    { id: 'transparent', label: 'Transparent pricing & quotations', re: /مقايس[ةه]|عرض سعر|سعر (المتر|متر)|أسعار واضحة|اسعار واضحه|بدون (مصاريف|تكاليف) (خفية|مخفية)|شفافي|transparent|quotation|BOQ/i },
    { id: 'materials-quality', label: 'Quality of materials', re: /خامات? (أصلي|اصلي|عالي|ممتاز|مستورد|درج[ةه] (أولى|اولى|أولي|اولي))|(أجود|اجود|أفضل|افضل|أعلى|اعلى) (ال)?خامات|جودة (ال)?خامات|high[- ]quality materials|premium materials/i },
    { id: 'project-mgmt', label: 'Project management & supervision', re: /إشراف|اشراف|متابع[ةه]|مدير مشروع|إدارة (المشروع|مشروعات)|ادارة (المشروع|مشروعات)|supervision|project manag/i },
    { id: 'design', label: 'Design & customization', re: /تصميم|ديزاين|design|ذوقك|على ذوقك|حسب (ذوقك|رغبتك)|مود بورد|ستايل|style/i }
  ],

  OFFERS: [
    { id: 'price-sqm', label: 'Price per square meter', re: /(سعر|ب)\s?(ال)?متر|المتر (ب|يبدأ|من)|\d+\s?(جنيه|ج)\s?(لل|ل)?متر|per (sqm|square|m2)|\/\s?م2|للمتر/i },
    { id: 'package', label: 'Complete finishing package', re: /باق[ةه]|باقات|package|تشطيب (كامل|متكامل|شامل)|على المفتاح|تسليم مفتاح|turnkey/i },
    { id: 'installments', label: 'Installments', re: /تقسيط|قسط|أقساط|اقساط|installment|بدون (مقدم|فوائد)|على \d+ (شهر|سنة|سنين)/i },
    { id: 'discount', label: 'Discount / promotion', re: /خصم|خصومات|عرض (خاص|لفترة|محدود)|عروض|تخفيض|discount|% ?off|٪/i },
    { id: 'free-consult', label: 'Free consultation / design', re: /استشار[ةه] (مجاني|مجانا|ببلاش)|(تصميم|استشارة) (مجاني|مجانا|ببلاش|هدية)|free (consult|design)/i },
    { id: 'free-visit', label: 'Free site visit', re: /معاين[ةه] (مجاني|مجانا|ببلاش|مجانية)|زيار[ةه] (مجاني|مجانية)|free (site )?visit|free inspection/i },
    { id: 'guarantee', label: 'Guarantee / warranty', re: /ضمان|guarantee|warranty/i },
    { id: 'materials-incl', label: 'Materials included', re: /شامل (ال)?خامات|بالخامات|مع الخامات|including materials|materials included/i },
    { id: 'materials-excl', label: 'Labour only / materials excluded', re: /(بدون|غير شامل) (ال)?خامات|مصنعي[ةه] فقط|labou?r only/i }
  ],

  PAINS: [
    { id: 'contractor-trouble', label: 'Bad contractors / being cheated', re: /مقاول (نصاب|بيضحك|اختفى)|نصب|اتنصب|اتضحك عليك|مقاولين? (كتير|بيختفوا)|الصنايعي|صنايعية/i },
    { id: 'headache', label: 'Stress & headache of finishing', re: /وجع (دماغ|الدماغ)|تعب|بهدل[ةه]|مشاكل التشطيب|خناق/i },
    { id: 'delay', label: 'Delays', re: /تأخير|تاخير|اتأخر|بيتأخر|delay/i },
    { id: 'cost-overrun', label: 'Hidden costs / price increases', re: /زياد[ةه] (الأسعار|الاسعار|في السعر)|تكاليف (خفية|مخفية)|مفاجآت|مصاريف زيادة|الأسعار بتزيد|الاسعار بتزيد/i },
    { id: 'new-owner', label: 'Just received an unfinished apartment', re: /(لسه|لسة|لسا) (مستلم|استلمت)|استلمت شقتك|مستلم شقتك|شقتك (طوب|محارة|نص تشطيب)|نص تشطيب|طوب أحمر|الطوب الأحمر|الطوب الاحمر/i },
    { id: 'quality-fear', label: 'Fear of poor quality', re: /(خامات|شغل) (مغشوش|وحش|بايظ)|عيوب|تشققات|رطوبة|ريحة|إعادة الشغل|اعادة الشغل/i }
  ],

  /* CTA labels shown by the Ads Library on the ad card. */
  CTA_LABELS: ['Send WhatsApp message', 'Send message', 'Learn more', 'Call now', 'Contact us', 'Get quote', 'Book now', 'Sign up', 'Shop now', 'Get offer', 'Apply now', 'Like Page', 'Watch more', 'Request time', 'Get directions', 'Subscribe', 'Order now', 'Download', 'See menu', 'Send Instagram message'],

  adLibrarySearchUrl(q) {
    return 'https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=EG&is_targeted_country=false&media_type=all&q=' +
      encodeURIComponent(q) + '&search_type=keyword_unordered';
  },
  adLibraryAdUrl(id) { return 'https://www.facebook.com/ads/library/?id=' + encodeURIComponent(id); },
  adLibraryPageUrl(pageId) {
    return 'https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=EG&is_targeted_country=false&media_type=all&search_type=page&view_all_page_id=' + encodeURIComponent(pageId);
  },

  groupName(id) { const g = CRD.C.KEYWORD_GROUPS.find(x => x.id === id); return g ? g.name : (id || 'Custom'); },
  isArabic(s) { return /[؀-ۿ]/.test(String(s || '')); },

  tagLabel(dim, id) {
    const list = CRD.C[dim] || [];
    const t = list.find(x => x.id === id);
    return t ? t.label : id;
  },

  /*
   * Suggests tags from ad copy. Returns { strategies, angles, offers, pains, evidence }
   * where evidence[dim:id] is the matched words.
   */
  suggestTags(text) {
    const s = String(text || '');
    const out = { strategies: [], angles: [], offers: [], pains: [], evidence: {} };
    [['STRATEGIES', 'strategies'], ['ANGLES', 'angles'], ['OFFERS', 'offers'], ['PAINS', 'pains']].forEach(([dim, key]) => {
      CRD.C[dim].forEach(t => {
        const m = s.match(t.re);
        if (m) { out[key].push(t.id); out.evidence[key + ':' + t.id] = m[0].trim().slice(0, 80); }
      });
    });
    return out;
  }
};
