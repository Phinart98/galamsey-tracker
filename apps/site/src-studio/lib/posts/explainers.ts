// Explainers: the same words every time, posted rarely, so readers learn how to read the evidence
import { INK, PINK, SIGNAL, explainerPost } from '../designs';
import * as words from '../words';
import { SITE, compose, lead, photo, type Post } from './rules';

// A real pair to explain: the town of the week's, or else the largest pictured patch
const example = lead?.place ?? photo[0];

export const explainerPosts: Post[] = [
  {
    slug: 'explain-pictures', kind: 'How to read the pictures', title: 'How to read the pictures',
    alt: 'A before and after satellite pair with four notes on how to read it: green, orange, dark ponds and the ring.',
    text: compose(words.readPictures(), [`${SITE}/method`]),
    render: () => explainerPost({ title: 'How to read the pictures', pair: example ? { before: example.chips.before, after: example.chips.after } : undefined, points: [
      { mark: '', markColor: '#2E6B34', head: 'Green', body: 'Forest, farms and bush.' },
      { mark: '', markColor: '#C46A2B', head: 'Orange and cream', body: 'Bare ground, where the soil has been dug up.' },
      { mark: '', markColor: '#1D3A4F', head: 'Dark ponds', body: 'Water, often in mining pits.' },
      { mark: '', ring: true, head: 'The white ring', body: 'The patch the post is about. Each picture is about 1.6 km across.' },
    ] }),
  },
  {
    slug: 'explain-licence', kind: 'How we check the licence', title: 'How we check the licence',
    alt: 'How each patch is checked against the licence register: no licence, or only a licence to explore, means no licence to mine, which is what galamsey is.',
    text: compose(words.checkLicence(), [`${SITE}/method#licences`]),
    render: () => explainerPost({ title: 'How we check the licence', points: [
      { mark: '', markColor: SIGNAL, head: 'No licence', body: "Nothing on the Minerals Commission's register for this land." },
      { mark: '', markColor: PINK, head: 'Prospecting only', body: 'A licence to search for minerals. It does not allow mining.' },
      { mark: '', markColor: INK, head: 'Galamsey', body: 'Mining without a licence to mine. Both labels above mean there is none.' },
      { mark: '', markColor: '#888', head: 'What we post', body: 'Only land with no licence to mine. We check the register again every week.' },
    ] }),
  },
  {
    slug: 'explain-satellites', kind: 'How satellites see it', title: 'How satellites see it',
    alt: 'Four points: satellites pass every few days, NASA flags land that lost its cover, every Monday each patch gets its licence and pictures, and it runs by itself.',
    text: compose(words.howItWorks(), [`${SITE}/method`]),
    render: () => explainerPost({ title: 'How satellites see it', points: [
      { mark: '1', head: 'Satellites pass every few days', body: 'American Landsat and European Sentinel-2 satellites photograph the same land again and again.' },
      { mark: '2', head: 'NASA flags lost plant cover', body: 'Its land-change data marks where cover is gone. We keep patches of 1 hectare or more in the forest zone.' },
      { mark: '3', head: 'Every Monday, a fresh check', body: 'Each patch is matched to the licence register and gets the clearest before and after picture.' },
      { mark: '4', head: 'No one in the loop', body: 'It runs by itself on free tools, and the method is public.' },
    ] }),
  },
];
