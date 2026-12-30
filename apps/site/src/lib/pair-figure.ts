// The before and after pictures of one place, built in the browser for the map's card and the river's card.
// The picture viewer (components/Viewer.astro) finds them by data-pair and data-open, so a tap opens them large.
// The cards style .mini and .when themselves
import { longDate, pictureAlt, shortDate } from './format';

export interface PairShown { id: string; title: string; lat: number; lon: number; src: string; before: string; after: string }

/** `taken` goes between "Before, " and the date. */
export function pairFigure(p: PairShown, taken = ''): HTMLElement {
  const fig = document.createElement('figure');
  fig.className = 'mini';
  Object.assign(fig.dataset, { pair: '', title: p.title, href: `/places/${p.id}/`, lat: String(p.lat), lon: String(p.lon) });
  for (const side of ['before', 'after'] as const) {
    const date = longDate(p[side]);
    fig.dataset[side] = p.src;
    fig.dataset[`${side}Date`] = date;
    const a = document.createElement('a');
    a.href = p.src; a.dataset.open = side;
    const img = document.createElement('img');
    img.src = p.src; img.width = 720; img.height = 720; img.dataset.half = side;
    img.alt = pictureAlt(side, date);
    const spot = document.createElement('i');
    spot.className = 'spot'; spot.setAttribute('aria-hidden', 'true');
    const frame = document.createElement('span');
    frame.className = 'chip-frame';
    frame.append(img, spot);
    const when = document.createElement('span');
    when.className = 'when';
    when.textContent = `${side === 'before' ? 'Before' : 'After'}, ${taken}${shortDate(p[side])}`;
    a.append(frame, when);
    fig.append(a);
  }
  return fig;
}
