// The pictures over the years, copied from pipeline/out/spread (restored from the spread-state release, where
// spread.yml keeps them beside places.json). Used by prepare-data.mjs (local builds) and deploy-pictures.mjs (the weekly
// run). The last set's pictures are there too: the site still live links to them until the new site is up.
import fs from 'node:fs';
import path from 'node:path';

// Copies the pictures into `root`/spread and returns how many there are (none before the first yearly run)
export function copySpread(out, root) {
  const dir = path.join(out, 'spread');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.webp')) : [];
  if (files.length) fs.mkdirSync(path.join(root, 'spread'), { recursive: true });
  for (const f of files) fs.copyFileSync(path.join(dir, f), path.join(root, 'spread', f));
  return files.length;
}
