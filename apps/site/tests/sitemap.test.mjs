import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sitemapFiles } from '../src/lib/sitemap.ts';

const SITE = 'https://galamseytracker.org';
const paths = (n) => Array.from({ length: n }, (_, i) => `/places/${i}/`);
const links = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

test('one file up to 50,000 links', () => {
  const files = sitemapFiles(paths(50_000), SITE);
  assert.deepEqual(Object.keys(files), ['sitemap.xml']);
  assert.match(files['sitemap.xml'], /<urlset /);
  assert.equal(links(files['sitemap.xml']).length, 50_000);
});

test('past that, the same address lists smaller files that hold every link once', () => {
  const files = sitemapFiles(paths(50_001), SITE);
  assert.match(files['sitemap.xml'], /<sitemapindex /);
  assert.deepEqual(links(files['sitemap.xml']), [`${SITE}/sitemap-1.xml`, `${SITE}/sitemap-2.xml`]);
  const all = [...links(files['sitemap-1.xml']), ...links(files['sitemap-2.xml'])];
  assert.deepEqual(all, paths(50_001).map((p) => SITE + p));
});
