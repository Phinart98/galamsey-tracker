import { carded } from '../../../lib/data';
import { placeCard } from '../../../lib/og';
import { hectares, placeName } from '../../../lib/format';
import { withSpare } from '../../../lib/spare';
import { GET as homeCard } from '../home.jpg';

const byId = new Map(carded.map((p) => [p.id, p]));
// The same share of the places as may lack a picture when the pictures are published (scripts/pairs.mjs)
const draw = withSpare(async (id) => {
  const p = byId.get(id)!;
  const card = await placeCard({ title: `${hectares(p.ha)} cleared ${placeName(p)}`, licence: p.licence, likely: !!p.likely_galamsey, before: p.chips.before, after: p.chips.after });
  return new Response(new Uint8Array(card), { headers: { 'Content-Type': 'image/jpeg' } });
}, homeCard, Math.ceil(0.02 * carded.length));

export function getStaticPaths() {
  return carded.map((place) => ({ params: { id: place.id } }));
}

export const GET = ({ params }: { params: { id: string } }) => draw(params.id);
