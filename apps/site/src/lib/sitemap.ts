// One sitemap file holds at most 50,000 links. Up to that, /sitemap.xml lists them all. Past it, /sitemap.xml (the
// address search engines know) lists /sitemap-1.xml, /sitemap-2.xml and so on, which hold the links.
const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';
const NS = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';

// File name to its text
export function sitemapFiles(paths: string[], site: string, max = 50_000): Record<string, string> {
  const locs = (tag: string, list: string[]) => list.map((p) => `<${tag}><loc>${new URL(p, site).href}</loc></${tag}>`).join('\n');
  const links = (list: string[]) => `${HEAD}<urlset ${NS}>\n${locs('url', list)}\n</urlset>\n`;
  if (paths.length <= max) return { 'sitemap.xml': links(paths) };
  const parts = Array.from({ length: Math.ceil(paths.length / max) }, (_, i) => paths.slice(i * max, (i + 1) * max));
  return {
    'sitemap.xml': `${HEAD}<sitemapindex ${NS}>\n${locs('sitemap', parts.map((_, i) => `/sitemap-${i + 1}.xml`))}\n</sitemapindex>\n`,
    ...Object.fromEntries(parts.map((part, i) => [`sitemap-${i + 1}.xml`, links(part)])),
  };
}
