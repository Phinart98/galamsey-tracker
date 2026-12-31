// Decides which news stories get a line on /news, and which place they are about. The line is the newsroom's own headline, word for
// word, with the outlet and date: we never say in our own words what happened. A story is left out unless its headline reports harm
// on the ground and one place is clear. Plain JavaScript with no imports, like news-rules.mjs:
// the weekly job (scripts/collect-news.mjs) and the tests both use it.

const any = (list, flags = 'i') => new RegExp(`\\b(?:${list.join('|')})\\b`, flags);

// Not a report of something that happened: opinion, speeches, promises, politics, courts, clean-ups, and officials in trouble
const OUT = any([
  'says?', 'said', 'warns?', 'warned', 'warning', 'must', 'should', 'needs? to', 'could', 'may', 'can', 'will', 'want(?:s|ed)?', 'why', 'how', 'what', 'who', 'when', 'is', 'are', 'if',
  'impost[eo]rs?', 'impersonat\\w*', 'posing', 'fake', 'CEO', 'director', 'delegation', 'visits?', 'tours?', 'mourns?', 'flood(?:s|ed|ing)',
  // what came after: the raid, arrest or damage is only the background
  'block(?:s|ed|ing)?', 'mob', 'besieg\\w*', 'stand.?off', 'agitat\\w*', 'angry', 'anger', 'outrage', 'distribut\\w*', 'auction\\w*', 'hand(?:s|ed)? over', 'missing', 'return(?:s|ed)?', 'releas\\w*', 'repurpos\\w*', 'receiv\\w*', 'gives?', 'given', 'compensat\\w*',
  'toll', 'rescue(?:rs?|d)?', 'burial', 'buried (?:today|on)', 'funeral', 'identified', 'update', 'one year', 'years? (?:after|on)', 'months? (?:after|on)',
  'urg(?:e|es|ed)', 'calls?', 'called', 'appeals?', 'demands?', 'asks?', 'questions?', 'vows?', 'pledges?', 'promis(?:e|es|ed)', 'assures?', 'cautions?', 'fears?', 'feared', 'alarm(?:ed)?', 'concern(?:s|ed)?', 'laments?', 'decr(?:y|ies)', 'bemoans?', 'worr(?:y|ies|ied)',
  'accus(?:e|es|ed)', 'alleg(?:e|es|ed|edly|ations?)', 'claims?', 'den(?:y|ies|ied)', 'rejects?', 'defends?', 'blames?', 'slams?', 'condemns?', 'condemned', 'reacts?', 'responds?', 'explains?', 'reveals?', 'admits?', 'insists?',
  'opinion', 'editorial', 'writes', 'analysis', 'explainer', 'study', 'report', 'survey', 'research(?:ers)?', 'documentary', 'lessons?', 'myths?', 'fact.check', 'throwback',
  'N[PD]C', 'NPP', 'part(?:y|ies)', 'politic\\w*', 'parliament', 'MPs?', 'minister', 'mahama', 'president', 'akufo.addo', 'campaign\\w*', 'elections?', 'protest\\w*', 'demonstrat\\w*', 'strikes?', 'vigil',
  'court', 'jail(?:s|ed)?', 'sentenced?', 'convict\\w*', 'remand\\w*', 'bail', 'charged', 'trial', 'prosecut\\w*', 'lawyers?', 'sue[sd]?', 'fined', 'interdict\\w*', 'sack\\w*', 'dismiss\\w*', 'suspend\\w*', 'probe[sd]?', 'investigat\\w*', 'inquiry', 'petition\\w*',
  'commits?', 'reclaim\\w*', 'reclamation', 'rehabilitat\\w*', 'plants? trees', 'planting', 'restor\\w*', 'recover(?:s|ed|ing|y)?', 'clear(?:er)? of', 'free of', 'improv\\w*', 'reduc\\w*', 'declin\\w*', 'drops?', 'honou?r\\w*', 'awards?', 'launch\\w*', 'donat\\w*', 'commend\\w*', 'prais\\w*', 'train(?:s|ed|ing)', 'recruit\\w*', 'deploy\\w*', 'support(?:s|ed)?', 'plans?', 'to begin', 'to end', 'fight(?:s|ing)?', 'war (?:on|against)', 'ban(?:s|ned)?', 'polic(?:y|ies)', 'laws?', 'bill', 'licen[cs]e[sd]?',
]);
// "... – Person Name" or "Person Name: ..." at either end, a question, or someone's own words in quotes
const SPEECH = /\s[–—-]\s[^–—]{3,60}$|\?|["“”]|^'|\s'[^']{12,}'/;
const OFFICIALS = '(?:soldiers?|police(?:m[ae]n)?|officers?|officials?|assembly(?:m[ae]n)?|MCE|DCE|chiefs?|pastors?|journalists?|reporters?)';
// "Soldiers arrested over ..." and "arrests two officers", but not "Police arrested 12 miners" or "arrested by soldiers"
const GAP = '(?:(?!(?:by|after|as|when|while|during|with|for|near|from|miners?|suspects?|galamseyers?|\\d+)\\b)[\\w-]+ ){0,3}';
const OFFICIAL_ARRESTED = new RegExp(`\\barrest(?:s|ed)? (?:\\d+ )?${GAP}${OFFICIALS}\\b|\\b${OFFICIALS}\\b ${GAP}(?:arrested|nabbed|picked up)(?= (?:over|for|in|at|on|near|after|with|by|as|during|following|while)\\b|\\W*$)`, 'i');

// "Seized excavators ...": the seizing was before
const EARLIER = /(?:^|[:,;] |\b(?:the|of|over|some|\d+) )(?:seized|confiscated|impounded) (?:\w+ ){0,3}(?:excavators?|machines?|machinery|equipment|pumps?)\b/i;

const MINING = /galamsey|\bmin(?:e[sd]?|ing|ers?)\b|\bpits?\b|NAIMOS/i;
const DEATH = any(['dead', 'deaths?', 'die[sd]?', 'kill(?:s|ed)', 'drown(?:s|ed)?', 'bod(?:y|ies)', 'claims? (?:\\w+ )?lives', 'perish(?:es|ed)?', 'loses? (?:their|his|her) li(?:fe|ves)', 'crushed', 'buried alive']);
const CAVE_IN = any(['collaps\\w*', 'cav(?:e|es|ed|ing).in', 'trapped', 'buried']);
const FORCE = any(['shoot(?:s|ing)?', 'shot', 'gunmen', 'gunfire', 'gunpoint', 'attack(?:s|ed)?', 'ambush(?:es|ed)?', 'assault(?:s|ed)?', 'clash(?:es|ed)?', 'beaten', 'abduct\\w*', 'open fire', 'opened fire', 'murder(?:s|ed)?', 'lynch(?:ed)?']);
const RAIDERS = 'NAIMOS|police|task ?force|military|soldiers?|army|marine police|immigration|GNPC|Blue Water Guards?|Forestry(?: Commission)?|Minerals Commission|EPA|anti-galamsey|security';
const RAID = any(['raid(?:s|ed)?', 'seiz(?:e|es|ed)', 'impound(?:s|ed)?', 'confiscat(?:e|es|ed)', 'dismantl(?:e|es|ed)', 'flush(?:es|ed)? out', 'storm(?:s|ed)?', 'bust(?:s|ed)?', 'smash(?:es|ed)?', 'demolish(?:es|ed)?']);
const BURNT = any(['destroy(?:s|ed)?', 'burn(?:s|t|ed)?', 'torch(?:es|ed)?', 'immobili[sz]e[sd]?', 'disabl(?:e|es|ed)']);
const MACHINES = any(['excavators?', 'chang?fan(?:gs?|s)?(?: machines?)?', 'dredg\\w+', 'pump(?:s|ing machines?)', 'water pumps?', 'machines?', 'machinery', 'equipment', 'bulldozers?', 'rafts?', 'generators?', 'structures', 'camps?', 'sites?']);
const ARREST = any(['arrest(?:s|ed)', 'nabbed', 'nabs?', 'rounded up', 'apprehend(?:s|ed)?', 'grabbed', '(?<!land )grabs?', 'picked up']);
const WATER = /\b(?:rivers?|streams?|water(?: bod(?:y|ies)| treatment| supply| plants?)?|Pra|Offin|Birim|Ankobra|Densu|Ayensu|Tano|taps?)\b/i;
const FOULED = any(['pollut(?:e|es|ed|ing|ion)', 'contaminat(?:e|es|ed|ing|ion)', 'poison(?:s|ed|ing)?', 'turbid(?:ity)?', 'mudd(?:y|ied)', 'destroy(?:s|ed|ing)?', 'destruction', 'shut(?:s|ting)? ?down', 'shuts?', 'chok(?:e|es|ed|ing)', 'brown', 'mercury', 'cut(?:s|ting)?', 'cripples?', 'devastat(?:e|es|ed|ing)']);
const FARM = any(['farms?', 'farmlands?', 'cocoa', 'crops?', 'plantations?']);
const FOREST = any(['forests?', 'forest reserves?', 'trees']);
const LAND = any(['lands?', 'homes?', 'houses?', 'schools?', 'roads?', 'cemeter(?:y|ies)', 'bridges?', 'communit(?:y|ies)']);
const RUINED = any(['destroy(?:s|ed|ing)?', 'destruction', 'devastat\\w*', 'ravag(?:e|es|ed|ing)', 'invad(?:e|es|ed)', 'encroach\\w*', 'wip(?:e|es|ed) out', 'los(?:e|es|t)', 'damag(?:e|es|ed|ing)', 'depleted?', 'degraded?', 'take over', 'taken over', 'swallow(?:s|ed)?']);

// Two of the word lists within six words of each other: "destroy cocoa farms", "river turns muddy"
const near = (a, b, text) => new RegExp(`${a.source}(?:\\W+\\w+){0,5}?\\W+${b.source}|${b.source}(?:\\W+\\w+){0,5}?\\W+${a.source}`, 'i').test(text);

/** Does the headline report harm from illegal mining, or a raid on it, as something that happened? */
export function isReport(title) {
  if (OUT.test(title) || SPEECH.test(title) || OFFICIAL_ARRESTED.test(title) || EARLIER.test(title)) return false;
  // A death or an attack counts only when the headline ties it to mining: one near a mine can be about anything
  if ([CAVE_IN, FORCE, DEATH].some((re) => re.test(title))) return MINING.test(title);
  // A raid or an arrest can also be about drugs or robbery, so the headline must show it is about mining
  if (RAID.test(title) || ARREST.test(title)) return [MINING, MACHINES, WATER, FOREST].some((re) => re.test(title));
  const by = new RegExp(`\\b(?:${RAIDERS})\\b`, 'i').test(title);
  if (by) return MACHINES.test(title) && BURNT.test(title); // otherwise officials did something else
  if (/\bwater (?:treatment |supply|plants?|bodies)|\bdrinking water|\btaps?\b/i.test(title) && /\b(?:threat\w*|endanger\w*|risks?)\b/i.test(title)) return true;
  return near(RUINED, FARM, title) || near(FOULED, WATER, title) || near(RUINED, FOREST, title) || near(RUINED, LAND, title);
}

const RIVERS = ['Offin', 'Pra', 'Birim', 'Ankobra', 'Densu', 'Ayensu', 'Tano', 'Bia', 'Anum', 'Oda', 'Mansi', 'Jimi', 'Bonsa', 'Fena', 'Black Volta', 'White Volta', 'Oti'];
const REGIONS = ['Ahafo', 'Ashanti', 'Bono East', 'Bono', 'Central', 'Eastern', 'Greater Accra', 'North East', 'Northern', 'Oti', 'Savannah', 'Upper East', 'Upper West', 'Volta', 'Western North', 'Western'];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Forest reserves by name (OpenStreetMap, and the reserves of the mining areas it lacks). Only these are named: in a headline with
// capitals everywhere ("Miners Destroy Forest") the word before "Forest" can be anything
const FORESTS = ['Aboben Hill', 'Aboma', 'Aboniyere', 'Abrimasu', 'Afao Hills', 'Afia', 'Afram Headwaters', 'Aiyaola', 'Angoben', 'Anhwiaso East', 'Anhwiaso North', 'Ankasa', 'Apamprama', 'Aparabi',
  'Asenanyo River', 'Asenanyo', 'Asukese', 'Atewa', 'Atiwa', 'Auro River', 'Awura', 'Ayum', 'Bediako', 'Bia Tano', 'Bia', 'Bobiri', 'Boin River', 'Boin Tano', 'Boin', 'Bonkoni', 'Bonsa River', 'Bonsam Bepo', 'Bosambepo', 'Bosomkese', 'Bosumkese', 'Bosumtwi',
  'Bowiye', 'Bura River', 'Cape Three Points', 'Chiremoasi', 'Dadieso', 'Dampia', 'Denyau', 'Desiri', 'Disue River', 'Draw River', 'Ebi River', 'Esen Epam', 'Essen Apam', 'Esukawkaw', 'Fum Headwaters', 'Fure Headwaters', 'Fure River', 'Fure', 'Gianima', 'Goa',
  'Jeni River', 'Jimira', 'Kajeasi', 'Kakum', 'Kokotintin', 'Krokosua Hills', 'Krokosua', 'Kumawu', 'Kwamisa', 'Kwekaru', 'Mamang River', 'Mamiri', 'Mankrang', 'Manzan', 'Minta', 'Mirasa Hills', 'Mpameso', 'Muro', 'Ndumfri', 'Neung North', 'Neung South', 'Neung',
  'Nini Suhien', 'Nkrabia', 'Nsemre', 'Nsuensa', 'Numia', 'Nyamibe Bepo', 'Oboyow', 'Oda River', 'Offin', 'Onuem Bepo', 'Onuem Nyamibe', 'Onyimsu', 'Opimbo', 'Opro River', 'Otumfuor', 'Pamu Berekum', 'Pra Anum', 'Pra Birim', 'Pra Suhien', 'Prakaw',
  'Subim', 'Subin', 'Subri River', 'Subri', 'Suhuma', 'Sui River', 'Sui', 'Supuma', 'Tain', 'Tano Anwia', 'Tano Ehuro', 'Tano Nimiri', 'Tano Offin', 'Tano Suhien', 'Tano Suhyien', 'Tano Suraw', 'Tinte Bepo', 'Tonton', 'Totua', 'Upper Wassaw', 'Upper Wassa', 'Yoyo River', 'Yoyo'];
const FOREST_NAME = new RegExp(`(?<![\\w-])(${[...FORESTS].sort((a, b) => b.length - a.length).map((f) => f.replace(/ /g, '[ -]')).join('|')})(?: Range| Shelterbelt| Extension| North| South| East| West)*(?: Forest(?:s|(?: Reserves?)?)| (?:Shelterbelt|Reserve))(?![\\w])`, 'gi');
const oneSpelling = (name) => { const n = name.toLowerCase().replace(/-/g, ' '); return n === 'atiwa' ? 'Atewa' : FORESTS.find((f) => f.toLowerCase() === n); };
// Words with a capital beside "River" that are not a river's name
const NOT_RIVER = new Set('The On In At Along Near Of Off Into Around Over Across To From And Blue Water Major Polluted Illegal Galamsey Ghana Muddy Same This Another Reserve Forest Region District Bank Banks Bed Body Bodies Basin Course Guards Valley Raid Raids Site Sites Operation Crackdown Pollution'.split(' '));

/** A district's name without "Municipal", "District" and the like. */
export const districtCore = (d) => d.replace(/ (?:Municipal|Metropolitan|Metropolis|District|Metro)$/i, '');
const regionsIn = (text) => {
  let rest = text;
  const regions = [];
  for (const r of [...REGIONS].sort((a, b) => b.length - a.length)) {
    const re = new RegExp(`(?<![\\w-])${r} Region\\b`, 'g');
    if (re.test(rest)) { regions.push(r); rest = rest.replace(re, '_'); }
  }
  return { regions, rest };
};
/** The regions a text names ("Western North Region" is not also the Western Region). */
export const regionsNamed = (text) => regionsIn(text).regions;
/** Is it a soldier, police officer or other official who was arrested? */
export const officialArrested = (title) => OFFICIAL_ARRESTED.test(title);

// Each district of Ghana with the pattern that finds it in a text, longest name first
const patterns = (districts) => Object.entries(districts).map(([district, region]) => {
  const core = districtCore(district);
  const name = esc(core).replace(/[ \-/]+/g, '[ \\-/]+').replace(/(North|South)\[ \\-\/\]\+(East|West)/, '$1[ \\-/]*$2');
  // "Amenfi West" is Wassa Amenfi West, but "East" is not Wassa East
  const loose = /^(?:Wassa|Sefwi) \S+ \S/.test(core) ? name.replace(/^(\w+)(\[.*?\]\+)/, '(?:$1$2)?') : name;
  // A one-word name (Tarkwa, Bekwai) is also a town's, so it must be called a district. "Bono", "Western" never are
  return { district, region, core, re: new RegExp(/[ -]/.test(core) ? `(?<![\\w-])${loose}(?![\\w-])` : `(?<![\\w-])${name} (?:Municipal(?:ity)?|District|Metropol\\w+)\\b`, 'i') };
}).sort((a, b) => b.core.length - a.core.length);
const districtsIn = (text, list) => {
  const found = [];
  for (const d of list) if (d.re.test(text)) { found.push(d); text = text.replace(new RegExp(d.re, 'gi'), '_'); }
  return found;
};
/** Finds the one district a story names, whatever river or forest it names as well. */
export function districtFinder(districts) {
  const list = patterns(districts);
  return (text) => {
    const { regions, rest } = regionsIn(text), found = districtsIn(rest, list);
    return found.length === 1 && regions.every((r) => r === found[0].region) ? found[0].district : null;
  };
}

/** Finds the place a story is about. `districts` maps each district of Ghana to its region. */
export function whereFinder(districts) {
  const list = patterns(districts);
  const find = (text) => {
    const { regions, rest } = regionsIn(text);
    if (regions.length > 1 || /\bRegions\b/.test(text)) return null; // more than one place, or a round-up
    const region = regions[0] ?? null;

    // A forest reserve. "Subri and Neung Forest Reserves" are two, even when we know only one of them
    const forests = new Set([...text.matchAll(FOREST_NAME)].map(([, name]) => oneSpelling(name)));
    // "a tributary of the Tano River" is somewhere else, and "Oda River Forest Reserve" is a forest
    const onWater = text.replace(FOREST_NAME, '_').replace(/\btributar(?:y|ies) of (?:the )?(?:River )?[A-Z]\w+(?: River)?/g, '_');
    const rivers = new Set(RIVERS.filter((r) => new RegExp(`\\bRivers? (?:[A-Z]\\w+(?:,? and |, | & ))*${r}\\b(?! Region)|\\b${r}(?:(?:,? and |, | & )[A-Z]\\w+)* [Rr]ivers?\\b`).test(onWater)));
    if (forests.size || rivers.size) {
      // Rivers we have no list entry for count too, so "the Subin and Offin rivers" is never told as the Offin alone
      for (const [, before, after] of onWater.replace(/\b(?:Black|White) Volta\b/g, '_').matchAll(/([A-Z][\w'’-]+) [Rr]iver\b|\bRiver ([A-Z][\w'’-]+)/g)) {
        const name = (before ?? after).replace(/['’]s$/, '');
        if (!NOT_RIVER.has(name) && !/(?:s|ed|ing)$/.test(name)) rivers.add(name);
      }
      const several = /[A-Z]\w+(?:,? and |, | & )[A-Z][\w -]*?(?:Forest Reserves|[Ff]orests|[Rr]ivers)\b|\bRivers [A-Z]\w+(?:,| and| &)/.test(text);
      if (several || forests.size + rivers.size > 1) return null;
      return forests.size ? { kind: 'forest', name: [...forests][0], region } : { kind: 'river', name: [...rivers][0], region };
    }

    const inText = districtsIn(rest, list);
    if (inText.length > 1) return null;
    if (inText.length) return region && region !== inText[0].region ? null : { kind: 'district', name: inText[0].district, region: inText[0].region };
    return region ? { kind: 'region', name: region, region } : null;
  };
  // The headline's own place comes first, and the summary then only adds its region
  return (title, summary) => {
    const text = `${title}. ${summary}`, own = find(title);
    if (!own || own.kind === 'region') return find(text);
    const { regions } = regionsIn(text);
    return { ...own, region: own.region ?? (regions.length === 1 ? regions[0] : null) };
  };
}

/** Is the story about illegal mining at all? Search results and tags are looser than that. */
export const isGalamsey = (text) => /galamsey|illegal (?:small-scale )?(?:gold )?min(?:ing|ers?)|NAIMOS/i.test(text);

// Under this share of a district, what we count is a sliver along its edge, so we cannot say we measure the district
const MEASURED = 0.01;
// Both run far north of all the land we count, which ends at 7.45 N
const OUTSIDE = new Set(['Black Volta', 'White Volta']);
/** Is the story from a place we cannot measure yet? `shares` is how much of each district we count, `regionOf` maps a district
 * to its region. A river or forest can run through land we count and land we do not, so it is marked only when the story's region is
 * all outside it, or the river is. `ha` is all we counted in the place, and a place with hectares is never marked. */
export function notMeasured({ kind, name, region }, shares, regionOf, ha = 0) {
  if (ha > 0) return false;
  if (kind === 'river' && OUTSIDE.has(name)) return Object.keys(shares).length > 0;
  const within = kind === 'region' ? name : region;
  const measured = kind === 'district' ? [shares[name]] : Object.keys(shares).filter((d) => regionOf[d] === within).map((d) => shares[d]);
  return measured.length > 0 && measured.every((s) => s < MEASURED); // unknown is not under
}

const DAY = 864e5;
/** The counts in a headline ("destroys 86 machines"), kept so two reports of one raid can be told to be the same. */
export const countsIn = (title) => [...title.matchAll(/\b\d[\d,]*\b(?![- ]?(?:years?|months?|day)\b)/g)].map(([n]) => +n.replace(/,/g, '')).filter((n) => n > 9 && (n < 1990 || n > 2100));
// Words most headlines about a raid have, so sharing them says nothing
const USUAL = /^(?:naimos|galamsey\w*|anti|illegal|suspected|alleged|min(?:e|es|ers?|ing)|arrest\w*|raid\w*|operations?|sites?|police|soldiers?|military|task|force|taskforce|destroy\w*|machines?|equipment|chang?fangs?|people|persons?|river|forest|reserve|region|district|municipal|the|and|for|over|near|along|after|during|with|from|into)$/;
// The same for a death, except in one named town, where two such headlines are about one death
const HARM = /^(?:man|men|woman|women|boys?|girls?|bod(?:y|ies)|dead|deaths?|die[sd]?|kill(?:s|ed)?|pits?|collaps\w*|trapped|drown\w*)$/;
const NOT_TOWN = /\bghana\b|^(?:abandoned|disused|night|dawn|early|joint|major)\b|^(?:\w+day|january|february|march|april|may|june|july|august|september|october|november|december)$/;
const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const wordsOf = (title) => title.toLowerCase().split(/[^\p{L}\d]+/u);
const numbersIn = (title) => wordsOf(title).map((w) => (NUMBERS.includes(w) ? NUMBERS.indexOf(w) + 1 : /^\d+$/.test(w) ? +w : 0)).filter(Boolean);
/** The towns a headline puts its story in: "at Manso", "near New Edubiase", "At Manso Mining Site". Rivers, forests and regions are told apart elsewhere. */
export const townsIn = (title) => [...title.matchAll(/\b(?:[Aa]t|[Ii]n|[Nn]ear|[Oo]n|[Aa]round) ((?:(?!(?:In|At|On|As|By|Near|Around|Over|Along|During|With|From|Into|After|And|For|The)\b)[A-Z][\w'’-]+ ?)+)/g)].map(([, words]) => {
  const w = words.trim().toLowerCase().replace(/['’]s\b/g, '').split(' '), cut = w.findIndex((x) => USUAL.test(x) || HARM.test(x));
  const name = w.slice(0, cut < 0 ? w.length : cut).join(' ');
  return /^(?:region|river|forest|reserve)$/.test(w[cut] ?? '') || NOT_TOWN.test(name) || REGIONS.some((r) => r.toLowerCase() === name) ? '' : name;
}).filter(Boolean);
const sameTown = (a, b) => `${a} `.startsWith(`${b} `) || `${b} `.startsWith(`${a} `);
const tellingWords = (title, town) => new Set(wordsOf(title).filter((w) => w.length > 2 && !USUAL.test(w) && (town || !HARM.test(w))).map((w) => w.replace(/(?:es|ed|s|e)$/, '')));
// Two newsrooms that tell one raid from the same statement, each with another of its places first. Not when each headline names its
// own place or gives other numbers. When neither the town nor the region is known to be the same, more words must be shared: a
// line said twice is better than one lost
const sameWords = (a, b) => {
  if (!a.title || !b.title || a.outlet === b.outlet || (saysPlace(a.title, a.where) && saysPlace(b.title, b.where))) return false;
  const here = townsIn(a.title), there = townsIn(b.title);
  // Every town of the one must be in the other, so a word wrongly read as a town never hides that the towns differ
  const within = (x, y) => x.length > 0 && x.every((t) => y.some((u) => sameTown(t, u)));
  const town = within(here, there) || within(there, here);
  if (here.length && there.length && !town) return false;
  const n = numbersIn(a.title), m = numbersIn(b.title);
  if (n.length && m.length && !n.some((x) => m.includes(x))) return false;
  const one = tellingWords(a.title, town), two = tellingWords(b.title, town), shared = [...one].filter((w) => two.has(w)).length;
  return shared >= (town || (a.where.region && a.where.region === b.where.region) ? 3 : 5) && shared >= 0.6 * Math.min(one.size, two.size);
};
/** Would the two make one line said twice? The same place within 10 days, or, within 3 days, one naming only the region
 * of the other, the same count (one report names the river, the other the district), or nearly the same headline. */
export const sameEvent = (a, b) => {
  const days = Math.abs(Date.parse(a.date) - Date.parse(b.date)) / DAY;
  if (a.where.kind === b.where.kind && a.where.name === b.where.name) return days <= 10;
  if (days > 3) return false;
  if (a.where.region && a.where.region === b.where.region && [a, b].some((r) => r.where.kind === 'region')) return true;
  if (a.where.region && b.where.region && a.where.region !== b.where.region) return false; // two raids can burn as many machines
  return (a.counts ?? []).some((n) => (b.counts ?? []).includes(n)) || sameWords(a, b);
};

// The site never names a company or a person as a miner. Such a headline is not shown, the place stands in for it. A name with no
// title or company word beside it cannot be told from a town's, so take that story out by hand (`removed` in data/news.json)
const NAME = /\b(?:Ltd|Limited|PLC|Company|Enterprises?|Ventures|Resources|Gold ?[Ff]ields|AngloGold|Newmont|Perseus|Adamus|Zijin|Wontumi|Chairman|Chief|Hon(?:ou?rable)?|M(?:r|rs|s)|Dr|Prof|Nana|Alhaji|Hajia|Sheikh|Pastor|Rev|Prophet|alias|aka|[Cc]oncessions?)\b|& Sons\b|\b[A-Z][\w-]+ Group\b|a\.k\.a|\b(?!(?:Illegal|Scale|Gold|Galamsey|Surface|Small|Legal|The|Stop|Anti|Over|For|In|Of|On|At|And|From|Against|After|Abandoned|Alluvial|Chinese|Foreign|Unlicen[cs]ed|Seiz\w+|Destroy\w*|Burn\w*|Raid\w*|Torch\w*|Halt\w*|Dismantl\w+|Impound\w*|Confiscat\w+|Demolish\w*|Storm\w*|Smash\w*|Immobili[sz]\w+)\b)[A-Z][\w-]+ (?:Mining|Mines|Minerals)\b/;
/** Does the headline name a company or a person? */
export const namesSomeone = (title) => NAME.test(title);

const plain = (s) => s.toLowerCase().replace(/[-/]/g, ' ').replace(/atiwa/g, 'atewa');
/** Does the headline already say the place, so the line need not repeat it? */
export const saysPlace = (title, { name }) => ` ${plain(title).replace(/[^\p{L}\d]+/gu, ' ')} `.includes(` ${plain(districtCore(name)).replace(/[^\p{L}\d]+/gu, ' ').trim()} `);

const cap = (s) => s.replace(/([-/])(\w)/g, (_, a, c) => a + c.toUpperCase());
/** The place as the page prints it: "River Offin", "Atewa Forest", "Bole district", "Ashanti Region". */
export const placeText = ({ kind, name }) =>
  ({ river: / Volta$/.test(name) ? `${name} River` : `River ${name}`, forest: `${name} Forest`, district: `${cap(districtCore(name))} district`, region: `${name} Region` })[kind];
