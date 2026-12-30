import { active, summary, type Place } from '../lib/data';
import { noLicenceToMine } from '../lib/format';

const FIELDS = ['id', 'ha', 'first_seen', 'last_seen', 'licence', 'near', 'near_km', 'district', 'lat', 'lon'] as const;
// Every row repeats the data date, so a copy saved months ago still says how old it is
const DATA_UP_TO = summary?.data_date ?? '';
// Blank until the weekly job has measured the place. It only measures land with no licence to mine, and `likely` is
// also blank when the land has got one since
const water = (p: Place) => (p.signs && 'water' in p.signs ? p.signs.water : null);
const likely = (p: Place) => (water(p) == null || !noLicenceToMine(p.licence) ? null : p.likely_galamsey ? 'yes' : 'no');
// Town names come from OpenStreetMap, which anyone can edit. A text cell starting with = + - or @ would run as a
// formula in Excel or Google Sheets, so it gets a leading apostrophe (numbers such as -1.9 are left alone)
const safe = (v: unknown) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v));
const cell = (v: unknown) => (v == null ? '' : /[",\n]/.test(safe(v)) ? `"${safe(v).replaceAll('"', '""')}"` : safe(v));

export function GET() {
  const rows = active.map((p) => [...FIELDS.map((f) => cell(p[f])), cell(likely(p)), cell(water(p)), DATA_UP_TO].join(','));
  return new Response([[...FIELDS, 'likely_galamsey', 'open_water_share', 'data_up_to'].join(','), ...rows].join('\n') + '\n', { headers: { 'Content-Type': 'text/csv; charset=utf-8' } });
}
