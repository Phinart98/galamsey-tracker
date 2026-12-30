import { isGalamsey, namesSomeone } from '../../src/lib/reports.mjs';

// Google News gives its own link instead of the newsroom's
export const viaGoogle = (link: string) => /^https?:\/\/news\.google\.com\//i.test(link);

// A tag or a search also finds stories about something else, and a headline goes into the picture as it was written
export const worthPosting = ({ title, lead }: { title: string; lead: string }) => isGalamsey(`${title}. ${lead}`) && !namesSomeone(title);
