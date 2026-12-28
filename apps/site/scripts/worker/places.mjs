// Runs on Cloudflare for /places/* and /og/places/* only (_routes.json). Place pages and their share cards are
// published many to a file (scripts/bundle.mjs), and this hands out the one that was asked for.
// bundle.mjs writes this function into dist/_worker.js as text, so it can only use its own arguments.
export function makeWorker(config, hashId) {
  const KINDS = [
    { re: /^\/places\/([^/]+?)(\/|\/index\.html)?$/, name: 'pages', type: 'text/html; charset=utf-8', cache: 'public, max-age=0, must-revalidate' },
    { re: /^\/og\/places\/([^/]+)\.jpg$/, name: 'cards', type: 'image/jpeg', cache: 'public, max-age=14400, must-revalidate' },
  ];
  // A script's answers do not get the headers Cloudflare Pages adds to plain files, so they are set here
  const headers = (more) => new Headers({
    'Access-Control-Allow-Origin': '*',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    // Says which publish answered, for the check in deploy-site.mjs
    ...(config.build && { 'X-Site-Build': config.build }),
    ...(config.noindex && { 'X-Robots-Tag': 'noindex, nofollow' }),
    ...more,
  });

  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      const kind = KINDS.find((k) => k.re.test(url.pathname));
      // Nothing here has this address: Cloudflare answers with the site's own 404 page
      if (!kind || !config[kind.name]) return env.ASSETS.fetch(request);
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method not allowed', { status: 405, headers: headers({ Allow: 'GET, HEAD' }) });
      }
      const [, id, end] = kind.re.exec(url.pathname);

      const bundle = await env.ASSETS.fetch(new URL(`/bundles/${kind.name}-${hashId(id) % config[kind.name]}.bin`, url));
      // Every bundle is published with this script, so a missing one is a fault: never say the place is gone
      if (!bundle.ok) return new Response('This page could not be loaded. Please try again.', { status: 503, headers: headers({ 'Cache-Control': 'no-store' }) });
      const bytes = new Uint8Array(await bundle.arrayBuffer());
      const line = bytes.indexOf(10);
      const index = JSON.parse(new TextDecoder().decode(bytes.subarray(0, line)));
      if (!Object.hasOwn(index, id)) return env.ASSETS.fetch(request);

      if (kind.name === 'pages' && end !== '/') {
        return new Response(null, { status: 308, headers: headers({ Location: `/places/${id}/${url.search}` }) });
      }
      const [start, length, etag] = index[id];
      const h = headers({ 'Content-Type': kind.type, 'Cache-Control': kind.cache, ...(etag && { ETag: etag }) });
      // Cloudflare may hand the ETag back in its weak form, W/"..."
      const seen = (request.headers.get('If-None-Match') ?? '').split(',').map((t) => t.trim().replace(/^W\//, ''));
      if (etag && seen.includes(etag)) return new Response(null, { status: 304, headers: h });
      const from = line + 1 + start;
      return new Response(request.method === 'HEAD' ? null : bytes.slice(from, from + length), { headers: h });
    },
  };
}
