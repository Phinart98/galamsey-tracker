// Puts a post together as one single post for X: the words, the link or links, then the hashtag (Philip, December
// 2026: nobody opened the replies that used to carry the link). No imports, so the tests can run it on its own.

export const TAG = '#StopGalamseyNow';
export const LIMIT = 280; // X without a paid account
const LINK = 23; // X counts every link as 23 characters, however long it is

// A kind of post says the same thing in a few ways. `full` take turns from week to week. `short` is plain enough to
// fit with the longest place names, and is used when none of the full ones does.
export interface Words { full: string[]; short: string }

// The length X counts: a link is 23 (X also links a bare "example.com"), and characters outside the common alphabets and punctuation count double
export function xLength(text: string): number {
  let n = 0;
  const words = text.normalize('NFC').replace(/https?:\/\/\S+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|org|net|gh|info|co|tv|news|online)\b\S*/gi, () => { n += LINK; return ''; });
  for (const ch of words) {
    const c = ch.codePointAt(0)!;
    n += c <= 0x10ff || (c >= 0x2000 && c <= 0x200d) || (c >= 0x2010 && c <= 0x201f) || (c >= 0x2032 && c <= 0x2037) ? 1 : 2;
  }
  return n;
}

const join = (body: string, links: string[]) => [body, links.join('\n'), TAG].filter(Boolean).join('\n\n');
const fits = (text: string) => xLength(text) <= LIMIT;

// The first wording that fits, starting from this week's (`turn`). It never throws: one long name must not cost the
// day's studio. If even the short one is too long (a newsroom with a very long name), it is cut at a whole word.
export function compose({ full, short }: Words, links: string[], turn = 0): string {
  const start = full.length ? ((turn % full.length) + full.length) % full.length : 0;
  for (const body of [...full.slice(start), ...full.slice(0, start), short]) {
    const text = join(body, links);
    if (fits(text)) return text;
  }
  const words = short.split(' ');
  while (words.length > 1 && !fits(join(`${words.join(' ')}...`, links))) words.pop();
  return join(`${words.join(' ')}...`, links);
}

// The size that keeps a river post's title on one line: 52 px up to 35 letters, smaller for longer ones
export const titleSize = (title: string) => Math.min(52, Math.floor((52 * 35) / title.length));
