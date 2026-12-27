// Google News gives its own link instead of the newsroom's
export const viaGoogle = (link: string) => /^https?:\/\/news\.google\.com\//i.test(link);
