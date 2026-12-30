// One download shared by everyone who asks for it. A failed one is forgotten, so the next try loads it again
export function once<T>(get: () => Promise<T>): () => Promise<T> {
  let asked: Promise<T> | null = null;
  return () => (asked ??= get().catch((e) => { asked = null; throw e; }));
}

export async function json<T>(address: string): Promise<T> {
  const r = await fetch(address);
  if (!r.ok) throw new Error(`${address} ${r.status}`);
  return r.json();
}
