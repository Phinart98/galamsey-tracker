// Finds the town a news story is about, for the studio's "In the news" posts. Many towns in Ghana share a name ("Praso",
// "Akyem", "Nsuta"), so a name alone is never enough: the story must also name the town's own district, or its region when no
// other place in Ghana has the name. When unsure it finds nothing. Plain JavaScript with no imports from the pages, so tests can use it.
import { districtCore, regionsNamed } from './reports.mjs';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const words = (list) => new Set(list.split(' '));
// Words that may touch a town's name without being part of a longer one ("Twifo Praso" is not Praso)
const BEFORE = words('In At Near On From The Of And To For Around Inside Galamsey NAIMOS Sefwi Manso Residents Community');
const AFTER = words('In At On And Of For District Municipal Municipality Metropolitan Forest River Township Community Galamsey Residents Chief Police Farmers Assembly NAIMOS Enclave Site Road Bridge Mine Mining Water Treatment');

/** Where a name stands on its own in the text, or -1. */
export function standsAlone(text, name) {
  for (const m of text.matchAll(new RegExp(`(?<![\\w-])${esc(name)}(?![\\w-])`, 'g'))) {
    const before = text.slice(0, m.index).match(/([\w'’-]+) $/)?.[1], after = text.slice(m.index + name.length).match(/^ ([\w'’-]+)/)?.[1];
    if ((!before || !/^[A-Z]/.test(before) || BEFORE.has(before)) && (!after || !/^[A-Z]/.test(after) || AFTER.has(after))) return m.index;
  }
  return -1;
}

/** `towns` have a name and a district, `districts` maps each district to its region, `repeated` lists the names more than one
 * place has, `skip` the names that are everyday words. Returns (lead, body) => town | null, the lead being headline and summary. */
export function townFinder(towns, { districts, repeated }, skip = new Set()) {
  const cores = new Set(Object.keys(districts).map(districtCore)), many = new Set(repeated);
  const list = towns.filter((t) => t.district && t.name.length >= 4 && !skip.has(t.name) && !cores.has(t.name));
  return (lead, body = '') => {
    const full = `${lead} ${body}`, regions = regionsNamed(full);
    const hits = [];
    for (const t of list) {
      const at = standsAlone(lead, t.name);
      if (at < 0) continue;
      const name = esc(districtCore(t.district)).replace(/[ \-/]+/g, '[ \\-/]+');
      if (new RegExp(`(?<![\\w-])${name}(?![\\w-])`, 'i').test(full) || (!many.has(t.name) && regions.includes(districts[t.district]))) hits.push({ t, at });
    }
    // Two towns of one name that both fit: no way to tell which
    const sure = hits.filter((h) => hits.filter((o) => o.t.name === h.t.name).length === 1);
    return sure.sort((a, b) => a.at - b.at)[0]?.t ?? null;
  };
}
