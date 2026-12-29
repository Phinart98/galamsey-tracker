// Areas switched on lately, from the weekly run (pipeline summary.new_areas): part of the total, not new clearing.
// On its own, without format.ts, so the test can load it
export interface NewAreas { since: string; names: string[]; ha: number; places: number }

// The areas the numbers on the site really cover: switched on, and counted by the last weekly run. A publish between
// switching one on and that run must not say it is counted yet
export function countedTiles<T extends { enabled: boolean }>(all: Record<string, T>, summary: { tiles: string[] } | null) {
  return Object.fromEntries(Object.entries(all).filter(([id, t]) => t.enabled && (!summary || summary.tiles.includes(id))));
}

export function addedLine(a: NewAreas | undefined) {
  if (!a) return null;
  const month = new Date(a.since).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const many = a.names.length > 1;
  const names = many ? `${a.names.slice(0, -1).join(', ')} and ${a.names.at(-1)}` : a.names[0];
  return `Since ${month} we also count land around ${names}. ${many ? 'They hold' : 'It holds'} ${a.ha.toLocaleString('en-GB')} of these hectares.`;
}
