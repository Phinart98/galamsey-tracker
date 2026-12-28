// Packs the built place pages and their share cards about 20 to a file, because Cloudflare Pages takes at most 20,000
// files per site and there is a page for every place. A small script on Cloudflare (scripts/worker/places.mjs) hands
// out the right one, so every address stays the same. Only for publishing: local builds keep one file per page.
//
// A bundle is one line of JSON, { id: [start, length, etag] } counted from after that line, then the files themselves.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { hashId } from '../src/lib/pictures.mjs';
import { makeWorker } from './worker/places.mjs';

export const PER_BUNDLE = 20;
const MAX_BYTES = 20 * 1024 * 1024; // Cloudflare refuses files over 25 MB

// files: [id, path] pairs. Returns how many bundles were written.
function pack(files, dir, name, withEtag) {
  const count = Math.ceil(files.length / PER_BUNDLE);
  const groups = Array.from({ length: count }, () => []);
  for (const f of files) groups[hashId(f[0]) % count].push(f);
  for (const [n, group] of groups.entries()) {
    const index = {};
    const bodies = [];
    let start = 0;
    for (const [id, file] of group) {
      const body = fs.readFileSync(file);
      index[id] = [start, body.length, ...(withEtag ? [`"${crypto.createHash('sha256').update(body).digest('hex').slice(0, 32)}"`] : [])];
      bodies.push(body);
      start += body.length;
    }
    const out = path.join(dir, `${name}-${n}.bin`);
    const bytes = Buffer.concat([Buffer.from(`${JSON.stringify(index)}\n`), ...bodies]);
    if (bytes.length > MAX_BYTES) throw new Error(`${name}-${n}.bin is ${bytes.length} bytes, too big for Cloudflare Pages`);
    fs.writeFileSync(out, bytes);
  }
  return count;
}

// Bundles the site in `dist` in place. Every page and card is asked for through the finished script and compared with
// the original before any original is removed. Returns the counts and one id of each kind, for the check after publishing.
export async function bundleSite(dist, { noindex = false } = {}) {
  const list = (dir, toFile) => (fs.existsSync(path.join(dist, dir))
    ? fs.readdirSync(path.join(dist, dir)).sort().map((name) => toFile(name)).filter(([, f]) => fs.existsSync(f)) : []);
  const pages = list('places', (id) => [id, path.join(dist, 'places', id, 'index.html')]);
  const cards = list('og/places', (f) => [f.replace(/\.jpg$/, ''), path.join(dist, 'og/places', f)]);
  if (!pages.length) return { pages: 0, cards: 0, bundles: 0, samplePage: null, sampleCard: null };

  const dir = path.join(dist, 'bundles');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir);
  const config = { pages: pack(pages, dir, 'pages', false), cards: pack(cards, dir, 'cards', true), noindex };

  // Written out as text: the script on Cloudflare is one file that imports nothing
  const code = `const makeWorker = ${makeWorker};\nconst hashId = ${hashId};\nexport default makeWorker(${JSON.stringify(config)}, hashId);\n`;
  const { default: worker } = await import(`data:text/javascript,${encodeURIComponent(code)}`);
  const env = {
    ASSETS: {
      fetch: async (r) => {
        const file = path.join(dist, new URL(r.url ?? r).pathname);
        return file.endsWith('.bin') && fs.existsSync(file) ? new Response(fs.readFileSync(file)) : new Response(null, { status: 404 });
      },
    },
  };
  for (const [files, address] of [[pages, (id) => `/places/${id}/`], [cards, (id) => `/og/places/${id}.jpg`]]) {
    for (const [id, file] of files) {
      const res = await worker.fetch(new Request(`https://site.test${address(id)}`), env);
      if (res.status !== 200 || !Buffer.from(await res.arrayBuffer()).equals(fs.readFileSync(file))) {
        throw new Error(`${address(id)} did not come back from its bundle as it went in`);
      }
    }
  }

  fs.writeFileSync(path.join(dist, '_worker.js'), code);
  // Every other address stays a plain file, which has no daily limit
  fs.writeFileSync(path.join(dist, '_routes.json'), JSON.stringify({ version: 1, include: ['/places/*', '/og/places/*'], exclude: [] }));
  fs.rmSync(path.join(dist, 'places'), { recursive: true });
  fs.rmSync(path.join(dist, 'og/places'), { recursive: true, force: true });
  return { pages: pages.length, cards: cards.length, bundles: config.pages + config.cards, samplePage: pages[0][0], sampleCard: cards[0]?.[0] ?? null };
}
