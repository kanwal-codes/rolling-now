/** Scales to [0,1]; when every value is the same they all become 0.5 (no information either way). */
export function minMax(v: number[]): number[] {
  const min = Math.min(...v);
  const max = Math.max(...v);
  return v.map((x) => (max === min ? 0.5 : (x - min) / (max - min)));
}

export function cosine(a: ArrayLike<number> | null, b: ArrayLike<number> | null): number {
  if (!a || !b) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na === 0 || nb === 0 ? 0 : dot / (Math.sqrt(na) * Math.sqrt(nb));
}
