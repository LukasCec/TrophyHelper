const norm = (s: string) => s.toLowerCase().replace(/[’'`]/g, "'").replace(/\s+/g, " ");
const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Pozícia názvu achievementu v texte guidu. Krátke / jednoslovné názvy ("Protected", "Blessed") sú bežné slová,
 * preto sa pri nich vyžaduje presný zápis a celé slovo, nech sa nechytajú náhodné vety.
 */
export function findName(text: string, name: string): number {
  const short = name.split(/\s+/).length < 2 || name.length < 12;
  if (short) {
    const m = new RegExp(`(?<![\\p{L}\\p{N}])${esc(name)}(?![\\p{L}\\p{N}])`, "u").exec(text);
    return m ? m.index : -1;
  }
  return norm(text).indexOf(norm(name));
}

export function snippetAround(text: string, at: number, len: number): string {
  const from = Math.max(0, at - 120);
  return (from > 0 ? "…" : "") + text.slice(from, at + len + 280).trim() + "…";
}
