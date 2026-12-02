export function norm(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\s*[\(\[].*?(remaster|live|deluxe|edition|version|mono|stereo).*?[\)\]]/g, "")
    .replace(/\s+-\s+.*(remaster|live|version).*$/g, "")
    .replace(/&/g, "and").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

function lev(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]; d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return d[b.length];
}

export function similarity(a: string, b: string): number {
  const x = norm(a), y = norm(b);
  if (!x && !y) return 1;
  if (x === y) return 1;
  return 1 - lev(x, y) / Math.max(x.length, y.length);
}
