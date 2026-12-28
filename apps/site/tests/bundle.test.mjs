import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { bundleSite } from '../scripts/bundle.mjs';

// A small built site: 300 places, one id with a "-2" ending, cards for every third, words in other alphabets
const ids = Array.from({ length: 299 }, (_, i) => `2026-01-${5000 + i}n1800w`).concat('2026-01-5000n1800w-2');
const page = (id) => `<html><h1>${id}</h1>\nTwo lines, Ɔ and é ${'x'.repeat(id.charCodeAt(12))}</html>`;
const card = (id) => Buffer.from([255, 216, 10, 0, ...Buffer.from(id), 10]);
const site = (list) => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'bundle-test-'));
  fs.writeFileSync(path.join(dist, '404.html'), 'site 404');
  for (const [i, id] of list.entries()) {
    fs.mkdirSync(path.join(dist, 'places', id), { recursive: true });
    fs.writeFileSync(path.join(dist, 'places', id, 'index.html'), page(id));
    if (i % 3) continue;
    fs.mkdirSync(path.join(dist, 'og/places'), { recursive: true });
    fs.writeFileSync(path.join(dist, 'og/places', `${id}.jpg`), card(id));
  }
  return dist;
};
// Answers like Cloudflare's file server: the file, else the site's 404 page
const assets = (dist) => ({
  ASSETS: {
    fetch: async (r) => {
      const file = path.join(dist, new URL(r.url ?? r).pathname);
      return fs.existsSync(file) && fs.statSync(file).isFile() ? new Response(fs.readFileSync(file)) : new Response('site 404', { status: 404 });
    },
  },
});

let dist, ask, made;
before(async () => {
  dist = site(ids);
  made = await bundleSite(dist);
  // The very file that is published
  fs.copyFileSync(path.join(dist, '_worker.js'), path.join(dist, 'worker-copy.mjs'));
  const { default: worker } = await import(pathToFileURL(path.join(dist, 'worker-copy.mjs')));
  ask = (address, init) => worker.fetch(new Request(`https://galamseytracker.org${address}`, init), assets(dist));
});
after(() => fs.rmSync(dist, { recursive: true, force: true }));

test('every page and card comes back exactly', async () => {
  for (const [i, id] of ids.entries()) {
    const res = await ask(`/places/${id}/`);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), page(id));
    if (i % 3) continue;
    assert.deepEqual(Buffer.from(await (await ask(`/og/places/${id}.jpg`)).arrayBuffer()), card(id));
  }
});

test('the single files are gone and only place addresses run the script', () => {
  assert.equal(fs.existsSync(path.join(dist, 'places')), false);
  assert.equal(fs.existsSync(path.join(dist, 'og/places')), false);
  assert.deepEqual([made.pages, made.cards, made.bundles], [300, 100, 20]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dist, '_routes.json'), 'utf8')).include, ['/places/*', '/og/places/*']);
});

test('headers are the ones the site already sent', async () => {
  const p = await ask(`/places/${ids[0]}/`);
  assert.equal(p.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(p.headers.get('cache-control'), 'public, max-age=0, must-revalidate');
  assert.equal(p.headers.get('etag'), null);
  assert.equal(p.headers.get('x-robots-tag'), null);
  const c = await ask(`/og/places/${ids[0]}.jpg`);
  assert.equal(c.headers.get('content-type'), 'image/jpeg');
  assert.equal(c.headers.get('cache-control'), 'public, max-age=14400, must-revalidate');
  for (const r of [p, c]) {
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  }
});

test('an unchanged card is not sent again, in the plain or the weak form', async () => {
  const at = `/og/places/${ids[0]}.jpg`;
  const etag = (await ask(at)).headers.get('etag');
  for (const tag of [etag, `W/${etag}`, `"other", W/${etag}`]) assert.equal((await ask(at, { headers: { 'If-None-Match': tag } })).status, 304);
  assert.equal((await ask(at, { headers: { 'If-None-Match': '"other"' } })).status, 200);
});

test('old links without the slash go to the page', async () => {
  for (const end of ['', '/index.html']) {
    const res = await ask(`/places/${ids[0]}${end}?a=1`);
    assert.equal(res.status, 308);
    assert.equal(res.headers.get('location'), `/places/${ids[0]}/?a=1`);
  }
});

test('an address with no place gets the site 404 page', async () => {
  for (const a of ['/places/none-such/', '/places/none-such', '/places/', '/places/__proto__/', '/places/constructor', '/places/a%2Fb/',
    '/places/%E0%A4%A/', `/places/${ids[0]}/more/`, `/og/places/${ids[1]}.jpg`, '/og/places/toString.jpg', `/og/places/${ids[0]}.png`]) {
    const res = await ask(a);
    assert.equal(res.status, 404, a);
    assert.equal(await res.text(), 'site 404', a);
  }
});

test('HEAD sends no body, and nothing can be posted', async () => {
  const head = await ask(`/places/${ids[0]}/`, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.equal((await ask(`/places/${ids[0]}/`, { method: 'POST' })).status, 405);
});

test('a missing bundle is a fault, not a place that has gone', async () => {
  const broken = site(ids.slice(0, 5));
  await bundleSite(broken, { noindex: true });
  fs.copyFileSync(path.join(broken, '_worker.js'), path.join(broken, 'worker-copy.mjs'));
  const { default: worker } = await import(pathToFileURL(path.join(broken, 'worker-copy.mjs')));
  const go = () => worker.fetch(new Request(`https://x.test/places/${ids[0]}/`), assets(broken));
  assert.equal((await go()).headers.get('x-robots-tag'), 'noindex, nofollow'); // a hidden copy
  fs.rmSync(path.join(broken, 'bundles'), { recursive: true });
  assert.equal((await go()).status, 503);
  fs.rmSync(broken, { recursive: true });
});

test('a site without places is left alone', async () => {
  const empty = site([]);
  assert.equal((await bundleSite(empty)).bundles, 0);
  assert.deepEqual(fs.readdirSync(empty), ['404.html']);
  fs.rmSync(empty, { recursive: true });
});

test('the visit counter goes on every page once, before </body>, and the publish is stamped', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bundle-test-'));
  try {
    fs.mkdirSync(path.join(d, 'places/a'), { recursive: true });
    fs.mkdirSync(path.join(d, 'og/places'), { recursive: true });
    fs.writeFileSync(path.join(d, 'places/a/index.html'), '<html><body>Ɔ $& </body></html>');
    fs.writeFileSync(path.join(d, 'og/places/a.jpg'), card('a'));
    await bundleSite(d, { build: 'b1', counter: "<script data-cf-beacon='$1'></script>" });
    fs.copyFileSync(path.join(d, '_worker.js'), path.join(d, 'worker-copy.mjs'));
    const { default: worker } = await import(pathToFileURL(path.join(d, 'worker-copy.mjs')));
    const get = (address) => worker.fetch(new Request(`https://galamseytracker.org${address}`), assets(d));
    const res = await get('/places/a/');
    assert.equal(res.headers.get('x-site-build'), 'b1');
    assert.equal(await res.text(), "<html><body>Ɔ $& <script data-cf-beacon='$1'></script></body></html>");
    const img = await get('/og/places/a.jpg');
    assert.equal(img.headers.get('x-site-build'), 'b1');
    assert.deepEqual(Buffer.from(await img.arrayBuffer()), card('a'));
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test('a page with nowhere to put the counter stops the publish, with the originals still there', async () => {
  const d = site(ids.slice(0, 2));
  try {
    await assert.rejects(bundleSite(d, { counter: '<script></script>' }), /has no <\/body>/);
    assert.ok(fs.existsSync(path.join(d, 'places', ids[0], 'index.html')));
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});
