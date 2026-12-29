// Areas switched on lately, from the weekly run (pipeline summary.new_areas): part of the total, not new clearing.
// On its own, without format.ts, so the test can load it
export interface NewAreas { since: string; names: string[]; ha: number; places: number }

export function addedLine(a: NewAreas | undefined) {
  if (!a) return null;
  const month = new Date(a.since).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const many = a.names.length > 1;
  const names = many ? `${a.names.slice(0, -1).join(', ')} and ${a.names.at(-1)}` : a.names[0];
  return `Since ${month} we also count land around ${names}. ${many ? 'They hold' : 'It holds'} ${a.ha.toLocaleString('en-GB')} of these hectares.`;
}
