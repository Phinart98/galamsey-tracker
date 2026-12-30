// The words of every post, in one place, in the voice Philip uses when he edits them. Numbers and names arrive as
// ready text from posts/*.ts, and compose.ts adds the link and the hashtag and picks a wording that fits.
//
// - Plain English for someone who has never heard of the tracker. No em dashes, no semicolons, no questions.
// - Lists stay in the picture. The post says what the picture is.
// - Say "no mining licence" or "no licence to mine", never only "no licence": some of the land has a licence to
//   explore, which does not allow mining.
import type { Words } from './compose';

const DOWNSTREAM = 'What runs into the river here runs downstream.';
const MUD = 'More mud in the river makes the water harder to treat.';

// ---- One place ----
export const town = (v: { town: string; where: string; ha: string; pitches: string; largest: boolean; top: boolean; before: string; after: string }): Words => ({
  full: [
    `This is land near ${v.where}, as seen by satellites on ${v.before} and again on ${v.after}.\n\nWithin 1 km of ${v.town}, ${v.ha} of land was cleared with no mining licence in 12 months.`,
    `Within 1 km of ${v.where}, ${v.ha} of land (about ${v.pitches} football pitches) was cleared with no mining licence in the last 12 months.\n\nThis is ${v.largest ? 'the largest patch' : 'one of the largest patches'} with signs of mining, before and after.`,
    `${v.top ? 'No town' : 'Few towns'} this tracker checks ${v.top ? 'has' : 'have'} more land cleared with no mining licence around ${v.top ? 'it' : 'them'} than ${v.town}.\n\n${v.ha} within 1 km, in the last 12 months. That is about ${v.pitches} football pitches.`,
  ],
  short: `${v.ha} of land cleared with no mining licence within 1 km of ${v.town}, in 12 months.`,
});

export const onePlace = (v: { where: string; ha: string; seen: string; before: string; after: string }): Words => ({
  full: [
    `This is land ${v.where}, as seen by satellites on ${v.before} and again on ${v.after}.\n\n${v.ha} cleared, with signs of mining and no licence to mine.`,
    `${v.ha} of land cleared ${v.where}, with signs of mining and no licence to mine.\n\nSatellites first saw it on ${v.seen}.`,
  ],
  short: `${v.ha} of land cleared ${v.where}, with no licence to mine.`,
});

// `subject` is the town or district the story names, `name` the town the picture is near
export const inTheNews = (v: { outlet: string; subject: string; name: string; where: string; ha: string; seen: string }): Words => ({
  full: [
    `${v.outlet} reports on ${v.subject}. This is what satellites saw near ${v.where}: ${v.ha} of land cleared with no licence to mine, first seen on ${v.seen}.`,
  ],
  short: `${v.outlet} reports on ${v.subject}. Satellites saw ${v.ha} of land cleared near ${v.name}, with no licence to mine.`,
});

export const newClearing = (v: { where: string; ha: string; seen: string; rank: string; months: string; before: string; after: string }): Words => ({
  full: [
    `This is newly cleared land ${v.where}, as seen by satellites on ${v.before} and again on ${v.after}.\n\n${v.ha}, with signs of mining and no licence to mine.`,
    `${v.ha} of land newly cleared ${v.where}. Satellites first saw it on ${v.seen}.\n\nIt is ${v.rank} with signs of mining and no licence to mine first seen in the last ${v.months} months.`,
  ],
  short: `${v.ha} of land newly cleared ${v.where}, with no licence to mine.`,
});

export const shape = (v: { where: string; ha: string; pitches: string }): Words => ({
  full: [
    `This is the real shape of one patch of cleared land ${v.where}: ${v.ha}, with signs of mining and no licence to mine.\n\nThe small rectangle is a football pitch at the same scale.`,
    `One patch of land ${v.where}. ${v.ha}, about ${v.pitches} football pitches, cleared in one piece with no licence to mine.`,
  ],
  short: `One patch ${v.where}: ${v.ha} cleared, with no licence to mine.`,
});

export const find = (v: { coords: string; where: string; ha: string; after: string }): Words => ({
  full: [
    `${v.coords}\n\nPaste that into Google Maps. It is ${v.ha} of cleared land ${v.where}, with no licence to mine.\n\nThis tracker's picture is from ${v.after}. Google's may be older.`,
    `Don't take our word for it. Search ${v.coords} in Google Maps.\n\n${v.ha} of land cleared ${v.where}, with signs of mining and no licence to mine.`,
  ],
  short: `${v.coords}\n\nPaste that into Google Maps: ${v.ha} of cleared land, with no licence to mine.`,
});

export const explore = (v: { where: string; ha: string }): Words => ({
  full: [
    `A prospecting licence lets its holder search for minerals. It does not allow mining.\n\nThis is ${v.ha} of land cleared ${v.where}, where the register shows only a prospecting licence.`,
    `The register says: a licence to explore, not to mine.\n\nThe satellite says: ${v.ha} of land cleared ${v.where}.`,
  ],
  short: `The register shows only a licence to explore here. Satellites saw ${v.ha} of land cleared.`,
});

// Four pictures of the same land. `where` is "6 km from Wassa Dunkwa, in Aowin"
export const spread = (v: { where: string; years: string; first: string; ha: string }): Words => ({
  full: [
    `This is the same 5 km of land, ${v.where}, as seen by satellites in ${v.years}.\n\n${v.ha} hectares were cleared here in the last 12 months alone, with signs of mining and no licence to mine.`,
    `Start with ${v.first} and swipe. It is the same 5 km of land each time, ${v.where}.\n\nSatellites saw ${v.ha} hectares cleared here in the last 12 months, with signs of mining and no licence to mine.`,
  ],
  short: `The same 5 km of land, ${v.where}, in ${v.years}. There is no licence to mine here.`,
});

// ---- Several places ----
export const twelveShapes = (): Words => ({
  full: ['These are twelve of the largest patches this tracker follows with signs of mining and no licence to mine.\n\nEvery outline is real, traced from satellite data, and all are drawn at the same scale.'],
  short: 'Twelve patches of land cleared with no licence to mine, drawn at the same scale.',
});

export const tenTowns = (v: { first: string; ha: string }): Words => ({
  full: [`Ten towns and villages with signs of mining nearby, ranked by the land cleared with no mining licence within 1 km of them in the last 12 months.\n\n${v.first} is at the top, with ${v.ha}.`],
  short: 'Ten towns and villages, ranked by the land cleared with no mining licence within 1 km of them in 12 months.',
});

export const newest = (v: { since: string }): Words => ({
  full: [`These are the six newest patches with signs of mining and no licence to mine that satellites have a clear picture of.\n\nEach is 2 hectares or more, and all were first seen since ${v.since}.`],
  short: 'The six newest patches of land with signs of mining and no licence to mine, as seen by satellites.',
});

// ---- Numbers ----
export const rate = (v: { perDay: string; ha: string; date: string }): Words => ({
  full: [`Every day, on average, about ${v.perDay} football pitches of land are cleared with no mining licence in the parts of Ghana this tracker checks.\n\nThat is ${v.ha} hectares in the 12 months up to ${v.date}.`],
  short: `About ${v.perDay} football pitches of land are cleared with no mining licence every day, on average.`,
});

export const licence = (v: { share: string; ha: string }): Words => ({
  full: [`${v.share} of the land cleared in the parts of Ghana this tracker checks has no licence to mine on it, going by the Minerals Commission's own register.\n\nThat is ${v.ha} hectares in the last 12 months.`],
  short: `${v.share} of the land cleared in 12 months has no licence to mine on it.`,
});

export const district = (v: { name: string; ha: string; pitches: string; standing: string }): Words => ({
  full: [
    `In ${v.name}, ${v.ha} hectares (about ${v.pitches} football pitches) of land was cleared with no mining licence in 12 months.\n\nIt is ${v.standing} with the most in the areas this tracker checks.`,
    `In ${v.name}, ${v.ha} hectares (about ${v.pitches} football pitches) of land was cleared with no mining licence in 12 months.\n\nThese are three of the largest patches with signs of mining.`,
  ],
  short: `In ${v.name}, ${v.ha} hectares of land was cleared with no mining licence in 12 months.`,
});

export const districts = (v: { n: string; first: string; ha: string; pitches: string }): Words => ({
  full: [`These ${v.n} districts have the most land cleared with no mining licence in the areas this tracker checks.\n\n${v.first} is at the top: ${v.ha} hectares in 12 months, about ${v.pitches} football pitches.`],
  short: `The ${v.n} districts with the most land cleared with no mining licence in 12 months.`,
});

export const sizes = (v: { tenths: string; share: string; many: string; n: string }): Words => ({
  full: [`${v.tenths} in 10 patches of land cleared with no mining licence are under 5 hectares. Together they make up ${v.share} of that land.\n\nNot a few huge pits. ${v.many} small ones, ${v.n} patches in all.`],
  short: `${v.tenths} in 10 patches of land cleared with no mining licence are under 5 hectares.`,
});

export const dotsMap = (v: { n: string }): Words => ({
  full: [`Every dot in this image is a patch of land cleared IN THE LAST 12 MONTHS with no mining licence attributed.\n\nThere are ${v.n} of them, and bigger dots are bigger patches.`],
  short: `${v.n} patches of land cleared in 12 months with no mining licence attributed.`,
});

export const waterTest = (v: { n: string }): Words => ({
  full: [`${v.n} cleared patches with no licence to mine also show open water in or beside them. Mining pits fill with water, so this tracker labels them Likely galamsey.\n\nIt is a guess from the satellite, not a finding.`],
  short: `${v.n} cleared patches with no licence to mine also show open water, a sign of mining.`,
});

// `when` is "in December 2026", or "from 1 to 27 December 2026" (weeks.ts firstSeen)
export const month = (v: { when: string; ha: string; n: string }): Words => ({
  full: [`Satellites first saw ${v.ha} hectares of newly cleared land with no mining licence ${v.when}, in ${v.n} patches.\n\nNASA takes several weeks to confirm clearing, so this number can still go up.`],
  short: `${v.ha} hectares of land with no mining licence first seen cleared ${v.when}.`,
});

// ---- Water ----
export const cityWater = (v: { lead: string; ha: string; plants: string; tap: string }): Words => ({
  full: [
    `${v.lead}\n\nUpstream, ${v.ha} hectares of land was cleared with no mining licence in 12 months. ${MUD}`,
    `${v.ha} hectares of land was cleared with no mining licence in 12 months, all of it on land that drains to ${v.plants}. ${v.tap}.\n\n${MUD}`,
    `Upstream of ${v.plants}, satellites saw ${v.ha} hectares of land cleared with no mining licence in 12 months.\n\n${v.tap}. ${MUD}`,
  ],
  short: `Upstream of ${v.plants}, ${v.ha} hectares of land was cleared with no mining licence in 12 months.`,
});

export const allPlants = (v: { plant: string; river: string; ha: string }): Words => ({
  full: [`Land is being cleared with no mining licence upstream of Ghana's water treatment plants.\n\nThe most is above the ${v.plant} plant, on the ${v.river}: ${v.ha} hectares in 12 months. ${MUD}`],
  short: "Land cleared with no mining licence in 12 months, upstream of the plants that treat Ghana's drinking water.",
});

// `stretch` is "5 km of the Birim at Kibi", or "5 km of the Pra, 53 km before the sea" when no town is close
export const river = (v: { stretch: string; ha: string; patches: string }): Words => ({
  full: [
    `This is ${v.stretch}, as seen by satellites.\n\nThe rings mark ${v.patches} cleared in 12 months close to the water, ${v.ha} hectares in all, with signs of mining and no licence to mine. ${DOWNSTREAM}`,
    `${v.stretch}. Close to the water, satellites saw ${v.patches} cleared in 12 months, ${v.ha} hectares in all, with signs of mining and no licence to mine.\n\n${DOWNSTREAM}`,
  ],
  short: `${v.stretch}. The rings mark ${v.ha} hectares cleared near the water, with signs of mining and no licence to mine.`,
});

// ---- Explainers ----
export const readPictures = (): Words => ({
  full: ['How to read these satellite pictures:\n\nGreen is forest or farmland.\nOrange is bare ground, where the soil is dug up.\nDark ponds are water, often in mining pits.\nThe white ring marks the patch the post is about.'],
  short: 'How to read these satellite pictures.',
});

export const checkLicence = (): Words => ({
  full: ["For every patch of cleared land, this tracker checks the Minerals Commission's public register.\n\nNo licence at all, or only one to explore, means no licence to mine there. Mining without one is galamsey."],
  short: 'How this tracker checks the licence on every patch of cleared land.',
});

export const howItWorks = (): Words => ({
  full: ['How this tracker works:\n\n1. Satellites photograph Ghana every few days.\n2. NASA flags land that has lost its plant cover.\n3. Every Monday, each patch is checked against the licence register.\n\nIt runs by itself.'],
  short: 'How this tracker sees galamsey from space.',
});
