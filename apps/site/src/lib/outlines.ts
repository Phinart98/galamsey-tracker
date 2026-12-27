// Real patch outlines, from the weekly run's working files (the weekly and daily studio jobs restore them)
import fs from 'node:fs';
import path from 'node:path';

export const outlines = (() => {
  const file = path.join(process.cwd(), '../../pipeline/out/places/latest.geojson');
  const map = new Map<string, number[][][]>();
  if (!fs.existsSync(file)) return map;
  for (const f of JSON.parse(fs.readFileSync(file, 'utf8')).features) {
    const g = f.geometry;
    if (g?.type === 'Polygon') map.set(f.properties.id, g.coordinates);
    else if (g?.type === 'MultiPolygon') map.set(f.properties.id, g.coordinates.flat());
  }
  return map;
})();
