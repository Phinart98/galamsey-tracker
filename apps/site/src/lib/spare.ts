// `make`, except that something it cannot make (a picture cut short, say) is told and replaced by `spare`, so one bad
// file does not stop the site from being published. More than `most` of them means something else is wrong: then it fails
export function withSpare<T>(make: (id: string) => Promise<T>, spare: () => Promise<T>, most: number, say: (s: string) => void = console.log) {
  let failed = 0;
  return async (id: string) => {
    try {
      return await make(id);
    } catch (e) {
      if (++failed > most) throw e;
      say(`::warning::${id} could not be drawn, so the spare one is used: ${(e as Error).message}`);
      return spare();
    }
  };
}
