/*
 * Applies the documented copy-tagging rules (js/constants.js → suggestTags) to every ad in
 * data/research.json. Ads whose tags were set by hand (tagSource "manual" / "rule+manual") are left as they are.
 *   deno run --allow-read --allow-write tools/tag.js
 */
globalThis.window = globalThis;
(0, eval)(Deno.readTextFileSync(new URL('../js/constants.js', import.meta.url)));
const file = new URL('../data/research.json', import.meta.url);
const data = JSON.parse(Deno.readTextFileSync(file));
let n = 0;
for (const a of data.ads) {
  if (a.tagSource && a.tagSource !== 'rule') continue;
  const t = CRD.C.suggestTags(a.adText + '\n' + a.headline);
  Object.assign(a, { strategies: t.strategies, angles: t.angles, offers: t.offers, pains: t.pains, tagEvidence: t.evidence, tagSource: 'rule' });
  n++;
}
Deno.writeTextFileSync(file, JSON.stringify(data));
console.log(`tagged ${n} of ${data.ads.length} ads`);
