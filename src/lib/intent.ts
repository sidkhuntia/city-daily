/** A tile was tapped before the city's bundle had arrived. */
let pending: string | null = null;

export function requestPlay(slug: string) {
  pending = slug;
}

export function takePlayRequest(slug: string): boolean {
  const wanted = pending === slug;
  pending = null;
  return wanted;
}
