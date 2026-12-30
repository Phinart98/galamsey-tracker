// The towns file for the home page search and the map's town filter, downloaded once in a visit to a page (pages/towns.json.ts)
import { json, once } from './once';
import { townKeys, type TownRow } from './towns';

export const loadTowns = once(async () => {
  const rows = await json<TownRow[]>('/towns.json');
  return { rows, keys: townKeys(rows) };
});
