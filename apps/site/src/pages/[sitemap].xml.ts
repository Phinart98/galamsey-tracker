import { bulletins, places, redirects } from '../lib/data';
import { rivers } from '../lib/rivers';
import { sitemapFiles } from '../lib/sitemap';
import { spreads } from '../lib/spread';

// Every page search engines should find, in the same form as the canonical links (with the trailing slash).
// The map builds its list in the browser, so without this file crawlers would miss most place pages.
// Merged places only redirect, so they are left out.
export function getStaticPaths() {
  const paths = [
    '/', '/map/', '/news/', '/method/', '/data/', '/about/',
    ...(rivers.length ? ['/rivers/', ...rivers.map((r) => `/rivers/${r.slug}/`)] : []),
    ...(spreads.length ? ['/years/'] : []),
    ...bulletins.map((b) => `/bulletins/${b.month}/`),
    ...places.filter((p) => !redirects.has(p.id)).map((p) => `/places/${p.id}/`),
  ];
  return Object.entries(sitemapFiles(paths, import.meta.env.SITE))
    .map(([file, xml]) => ({ params: { sitemap: file.replace('.xml', '') }, props: { xml } }));
}

export function GET({ props }: { props: { xml: string } }) {
  return new Response(props.xml, { headers: { 'Content-Type': 'application/xml' } });
}
