import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../lib/data';

// The land that counts: the checked areas, inside the forest zone and Ghana. Written by the weekly run
export function GET() {
  return new Response(fs.readFileSync(path.join(DATA, 'covered.geojson')), {
    headers: { 'Content-Type': 'application/geo+json' },
  });
}
