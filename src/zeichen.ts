// Taktische Zeichen für Einheiten und Personen (Quelle: github.com/jonas-koeritz/Taktische-Zeichen, umgewandelt mit werkzeug/zeichen.py).
// Die Zeichen liegen als reine Pfade vor; App (SVG, hier) und PDF (pdf.ts) zeichnen dieselben Daten.

import daten from './zeichen.json';

/** [Pfad aus M/L/C/Z, Füllung, Linienfarbe, Linienstärke, Ausschnitt (Pfad, Gerade-Ungerade-Regel)] – Farben #RRGGBB oder leer */
export type Form = [d: string, fuellung: string, linie: string, staerke: number, ausschnitt: string];

export interface Zeichen {
  id: string;
  /** Kategorie (Ordnername) */
  k: string;
  /** Anzeigename */
  n: string;
  /** sichtbarer Bereich x0, y0, x1, y1 in der Zeichenfläche 256 × 256 */
  b: [number, number, number, number];
  f: Form[];
}

export const ZEICHEN = daten as unknown as readonly Zeichen[];
const nachId = new Map(ZEICHEN.map((z) => [z.id, z]));
export const zeichen = (id: string): Zeichen | null => nachId.get(id) ?? null;

export const KATEGORIEN: readonly string[] = [...new Set(ZEICHEN.map((z) => z.k))];
export const kategorieName = (k: string): string => (k.includes('_') ? k.replace(/_/g, ' – ') : `${k} (allgemein)`);

let zaehler = 0;

/** Zeichen als <svg>. `knapp`: nur der sichtbare Bereich, sonst die ganze quadratische Zeichenfläche. */
export function zeichenSvg(z: Zeichen, knapp = false): string {
  const [x0, y0, x1, y1] = knapp ? z.b : [0, 0, 256, 256];
  const formen = z.f
    .map(([d, fuellung, linie, staerke, ausschnitt]) => {
      const id = ausschnitt ? `zc${++zaehler}` : '';
      const clip = id ? `<clipPath id="${id}"><path d="${ausschnitt}" clip-rule="evenodd"/></clipPath>` : '';
      return `${clip}<path d="${d}" fill="${fuellung || 'none'}"${linie ? ` stroke="${linie}" stroke-width="${staerke}"` : ''}${id ? ` clip-path="url(#${id})"` : ''}/>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" aria-hidden="true">${formen}</svg>`;
}

/** Suche: alle Begriffe müssen in Name oder Kategorie vorkommen; Treffer am Namensanfang zuerst. Mit Suchtext gilt die Kategorie nur als Vorrang. */
export function suchen(text: string, kategorie: string): Zeichen[] {
  const q = text.trim().toLowerCase();
  if (!q) return ZEICHEN.filter((z) => !kategorie || z.k === kategorie);
  const begriffe = q.split(/\s+/);
  const rang = (z: Zeichen): number => {
    const n = z.n.toLowerCase();
    return (n === q ? 0 : n.startsWith(q) ? 1 : 2) * 2 + (kategorie && z.k !== kategorie ? 1 : 0);
  };
  return ZEICHEN.filter((z) => {
    const heu = `${z.n} ${z.k.replace(/_/g, ' ')}`.toLowerCase();
    return begriffe.every((b) => heu.includes(b));
  }).sort((a, b) => rang(a) - rang(b));
}
