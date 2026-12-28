// The small copies of the newsrooms' pictures, from pipeline/out/news (pipeline/tracker/newspics.py chooses and makes them, and
// weekly.yml keeps them on the news-state release). Used by prepare-data.mjs: copies them to public/news and lists them in
// .data/news-pictures.json, which src/lib/news.ts reads. Without them the page shows its stories as text.
import fs from 'node:fs';
import path from 'node:path';
import { namesSomeone } from '../src/lib/reports.mjs';

/** Copies the pictures that may be shown and returns how many there are. Old copies go first, so one taken down is gone.
 * `news` is data/news.json. It is checked here as well as in newspics.py, whose step may fail and leave last week's list. */
export function copyNewsPictures(out, site, { reports = [], removed = [] } = {}) {
  const from = path.join(out, 'news'), to = path.join(site, 'public/news'), list = path.join(from, 'pictures.json');
  fs.rmSync(to, { recursive: true, force: true });
  const pictures = {};
  // The page hides a headline that names someone, and the picture could show the same name on a signboard
  const hidden = new Set([...removed, ...reports.filter((r) => namesSomeone(r.title ?? '')).map((r) => r.link)]);
  for (const [link, { image, file, w, h }] of Object.entries(fs.existsSync(list) ? JSON.parse(fs.readFileSync(list, 'utf8')) : {})) {
    if (!file || hidden.has(link) || hidden.has(image) || !fs.existsSync(path.join(from, file))) continue;
    fs.mkdirSync(to, { recursive: true });
    fs.copyFileSync(path.join(from, file), path.join(to, file));
    pictures[link] = { src: `/news/${file}`, w, h };
  }
  fs.mkdirSync(path.join(site, '.data'), { recursive: true });
  fs.writeFileSync(path.join(site, '.data/news-pictures.json'), JSON.stringify(pictures));
  return Object.keys(pictures).length;
}
