// PDF nach der Vorlage „Kräfteübersicht“ (DIN A4 hoch) mit pdf-lib – Vektoren und durchsuchbarer Text.
// Aufteilung, Linien und Überschriften stammen aus der Vorlage (Bild 487 × 656 px, Rahmen 470 px breit): Titelzeile, darunter die
// Spalten „Angefordert“, „Auf dem Marsch“ (breiter) und „Einsatzstelle“. In der Vorlage ist nur „Einsatzstelle“ unterstrichen, hier alle drei. Zusätzlich stehen rechts in der Titelzeile
// Einsatz und Stand und unten in jeder Spalte die Summe der Stärken.
// Die Daten werden als Datei „tz-kraefteuebersicht.json“ eingebettet (siehe pdfdaten.ts).
// Eine leere Übersicht ergibt einen leeren Vordruck zum Ausfüllen von Hand.

import {
  PDFDocument, PDFNumber, PDFOperator, PDFOperatorNames, StandardFonts, appendBezierCurve, clipEvenOdd, closePath, concatTransformationMatrix, endPath, fill,
  fillAndStroke, lineTo, moveTo, popGraphicsState, pushGraphicsState, rgb, setFillingRgbColor, setLineWidth, setStrokingRgbColor, stroke,
  type PDFFont, type PDFPage,
} from 'pdf-lib';
import { PDF_DATEN_KRAEFTE, dateiInhalt } from './codec';
import { datenEinbetten } from './pdfdaten';
import { SPALTEN, SPALTE_NAME, type Einheit, type Spalte, type Stand } from './typen';
import { alsUebersicht, staerkeSumme, staerkeTeile, zeitZeilen, type StaerkeTeile } from './uebersicht';
import { zeichen, type Zeichen } from './zeichen';
import { taktisch } from './zeit';

/** A4 hoch in pt */
export const SEITE = { b: 595.28, h: 841.89 };
/** Lage des äußeren Rahmens auf der Seite (pt, von oben links) */
const RAHMEN = { x: 28, y: 26, b: SEITE.b - 56, h: 780 };
/** Vorlagen-Pixel → pt */
const K = RAHMEN.b / 470;
const TITEL_U = 36 * K;
/** Spaltengrenzen der Vorlage */
const GRENZEN: Readonly<Record<Spalte, readonly [number, number]>> = { a: [0, 137 * K], m: [137 * K, 333 * K], e: [333 * K, RAHMEN.b] };
/** Einträge stehen zwischen diesen Höhen */
const OBEN = TITEL_U + 34;
const UNTEN = RAHMEN.h - 26;
const RAND = 7;
/** Breite des Platzes für das Zeichen; Maßstab so, dass das breiteste Zeichen hineinpasst */
const ZEICHEN_B = 50;
const MASSSTAB = ZEICHEN_B / 238;
const TEXT_X = RAND + ZEICHEN_B + 6;
const ABSTAND = 11;

const SCHWARZ = rgb(0, 0, 0);
const DUNKELGRAU = rgb(0.35, 0.35, 0.35);

interface Schriften {
  n: PDFFont;
  b: PDFFont;
  zeichen: Set<number>;
}

const ERSATZ: Record<string, string> = { '→': '->', '←': '<-', '⇒': '=>', '≥': '>=', '≤': '<=', '✓': 'v', '…': '...', '\t': '  ' };

/** Ersetzt Zeichen, die die PDF-Standardschrift nicht kennt (z. B. Emojis). */
function bereinigen(s: Schriften, text: string): string {
  let aus = '';
  for (const z of text.normalize('NFC')) {
    const cp = z.codePointAt(0) ?? 63;
    if (s.zeichen.has(cp)) aus += z;
    else aus += ERSATZ[z] ?? (cp < 32 ? '' : '?');
  }
  return aus;
}

export type Messen = (text: string, groesse: number) => number;

/** Bricht Text in Zeilen der Breite `breite` um; Zeilenumbrüche im Text bleiben erhalten, überlange Wörter werden geteilt. */
export function umbrechen(text: string, breite: number, messen: Messen, groesse: number): string[] {
  const zeilen: string[] = [];
  for (const absatz of text.replace(/\r\n?/g, '\n').split('\n')) {
    let zeile = '';
    for (const wort of absatz.split(/ +/)) {
      const kandidat = zeile ? zeile + ' ' + wort : wort;
      if (messen(kandidat, groesse) <= breite) {
        zeile = kandidat;
        continue;
      }
      if (zeile) zeilen.push(zeile);
      zeile = '';
      let rest = wort;
      while (messen(rest, groesse) > breite) {
        let n = rest.length - 1;
        while (n > 1 && messen(rest.slice(0, n), groesse) > breite) n--;
        // möglichst hinter Binde- oder Schrägstrich trennen
        const strich = Math.max(rest.lastIndexOf('-', n - 1), rest.lastIndexOf('/', n - 1)) + 1;
        if (strich > 1) n = strich;
        zeilen.push(rest.slice(0, n));
        rest = rest.slice(n);
      }
      zeile = rest;
    }
    zeilen.push(zeile);
  }
  while (zeilen.length && !zeilen.at(-1)?.trim()) zeilen.pop();
  return zeilen;
}

/** Pfad aus M, L, C, Z (absolute Koordinaten) → PDF-Befehle */
function pfad(d: string): PDFOperator[] {
  return [...d.matchAll(/([MLCZ])([^MLCZ]*)/g)].map(([, art, werte]) => {
    const [a = 0, b = 0, c = 0, e = 0, f = 0, g = 0] = (werte ?? '').trim().split(/\s+/).map(Number);
    return art === 'M' ? moveTo(a, b) : art === 'L' ? lineTo(a, b) : art === 'C' ? appendBezierCurve(a, b, c, e, f, g) : closePath();
  });
}

const farbwerte = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];

/** Zeichnet in pt, gemessen von der oberen linken Ecke des äußeren Rahmens. */
class Zeichner {
  constructor(
    readonly page: PDFPage,
    readonly s: Schriften
  ) {}

  private x(x: number): number {
    return RAHMEN.x + x;
  }
  private y(y: number): number {
    return SEITE.h - RAHMEN.y - y;
  }

  text(t: string, x: number, y: number, groesse: number, fett = false, farbe = SCHWARZ): void {
    const b = bereinigen(this.s, t);
    if (b) this.page.drawText(b, { x: this.x(x), y: this.y(y), size: groesse, font: fett ? this.s.b : this.s.n, color: farbe });
  }

  breite(t: string, groesse: number, fett = false): number {
    return (fett ? this.s.b : this.s.n).widthOfTextAtSize(bereinigen(this.s, t), groesse);
  }

  textMitte(t: string, x: number, y: number, groesse: number, fett = false, farbe = SCHWARZ): void {
    this.text(t, x - this.breite(t, groesse, fett) / 2, y, groesse, fett, farbe);
  }

  textRechts(t: string, xr: number, y: number, groesse: number, fett = false, farbe = SCHWARZ): void {
    this.text(t, xr - this.breite(t, groesse, fett), y, groesse, fett, farbe);
  }

  /** Größte Schrift bis `groesse`, mit der der Text in die Breite passt */
  passend(t: string, maxBreite: number, groesse: number, kleinste: number, fett: boolean): number {
    let g = groesse;
    while (g > kleinste && this.breite(t, g, fett) > maxBreite) g -= 0.25;
    return g;
  }

  /** Kürzt mit „...“, wenn der Text auch in kleinster Schrift nicht passt */
  gekuerzt(t: string, maxBreite: number, groesse: number, fett: boolean): string {
    if (this.breite(t, groesse, fett) <= maxBreite) return t;
    const z = [...t];
    while (z.length && this.breite(z.join('') + '...', groesse, fett) > maxBreite) z.pop();
    return z.join('') + '...';
  }

  flaeche(x: number, y: number, r: number, u: number, farbe: ReturnType<typeof rgb>): void {
    this.page.drawRectangle({ x: this.x(x), y: this.y(u), width: r - x, height: u - y, color: farbe });
  }

  rahmen(x: number, y: number, r: number, u: number, staerke: number): void {
    this.page.drawRectangle({ x: this.x(x), y: this.y(u), width: r - x, height: u - y, borderColor: SCHWARZ, borderWidth: staerke });
  }

  linie(x1: number, y1: number, x2: number, y2: number, staerke: number): void {
    this.page.drawLine({ start: { x: this.x(x1), y: this.y(y1) }, end: { x: this.x(x2), y: this.y(y2) }, thickness: staerke, color: SCHWARZ });
  }

  /** Taktisches Zeichen: Ecke (x, y) ist oben links im sichtbaren Bereich, `m` = pt je Einheit der Zeichenfläche */
  zeichen(t: Zeichen, x: number, y: number, m: number): void {
    const ops: PDFOperator[] = [
      pushGraphicsState(),
      concatTransformationMatrix(m, 0, 0, -m, this.x(x) - t.b[0] * m, this.y(y) + t.b[1] * m),
      // wie in SVG
      PDFOperator.of(PDFOperatorNames.SetLineMiterLimit, [PDFNumber.of(4)]),
    ];
    for (const [d, fuellung, linie, staerke, ausschnitt] of t.f) {
      ops.push(pushGraphicsState());
      if (ausschnitt) ops.push(...pfad(ausschnitt), clipEvenOdd(), endPath());
      if (fuellung) ops.push(setFillingRgbColor(...farbwerte(fuellung)));
      if (linie) ops.push(setStrokingRgbColor(...farbwerte(linie)), setLineWidth(staerke));
      ops.push(...pfad(d), fuellung && linie ? fillAndStroke() : fuellung ? fill() : stroke(), popGraphicsState());
    }
    this.page.pushOperators(...ops, popGraphicsState());
  }
}

interface Zeile {
  t: string;
  groesse: number;
  hoehe: number;
  fett: boolean;
  grau: boolean;
}

interface Block {
  zeichen: Zeichen | null;
  zeichenH: number;
  staerke: StaerkeTeile | null;
  zeilen: Zeile[];
  h: number;
}

/** Eintrag einer Einheit: links Zeichen mit Stärke darunter, rechts Bezeichnung, Herkunft, Zeiten, Bemerkung */
function block(s: Schriften, e: Einheit): Block {
  const [l, r] = GRENZEN[e.spalte];
  const breite = r - l - TEXT_X - 6;
  const zeilen: Zeile[] = [];
  const dazu = (text: string, groesse: number, hoehe: number, fett = false, grau = false): void => {
    if (!text.trim()) return;
    const font = fett ? s.b : s.n;
    for (const t of umbrechen(text.trim(), breite, (x, g) => font.widthOfTextAtSize(bereinigen(s, x), g), groesse)) zeilen.push({ t, groesse, hoehe, fett, grau });
  };
  dazu(e.name, 10, 11.5, true);
  dazu(e.herkunft, 9, 10.5);
  for (const [name, zeit] of zeitZeilen(e)) dazu(`${name} ${zeit}`, 8, 9.8, false, true);
  dazu(e.bemerkung, 8.5, 10);
  const z = zeichen(e.z);
  const zeichenH = z ? (z.b[3] - z.b[1]) * MASSSTAB : 0;
  const staerke = staerkeTeile(e.st);
  return { zeichen: z, zeichenH, staerke, zeilen, h: Math.max(zeichenH + (staerke ? 12 : 0), zeilen.reduce((h, t) => h + t.hoehe, 0)) };
}

/** Einträge einer Spalte auf Blätter verteilen (mindestens ein Blatt) */
function aufteilen(bloecke: Block[]): Block[][] {
  const blaetter: Block[][] = [[]];
  let y = OBEN;
  for (const b of bloecke) {
    if (blaetter.at(-1)?.length && y + b.h > UNTEN) {
      blaetter.push([]);
      y = OBEN;
    }
    blaetter.at(-1)?.push(b);
    y += b.h + ABSTAND;
  }
  return blaetter;
}

/** Stärke mittig um x, die Gesamtstärke unterstrichen */
function staerkeZeichnen(z: Zeichner, st: StaerkeTeile, x: number, y: number, groesse: number, maxBreite: number, vor = ''): void {
  const g = z.passend(vor + st.vorn + st.gesamt, maxBreite, groesse, 5, true);
  const links = x - z.breite(vor + st.vorn + st.gesamt, g, true) / 2;
  const unter = links + z.breite(vor + st.vorn, g, true);
  z.text(vor + st.vorn, links, y, g, true);
  z.text(st.gesamt, unter, y, g, true);
  z.linie(unter, y + 1.6, unter + z.breite(st.gesamt, g, true), y + 1.6, 0.7);
}

function eintrag(z: Zeichner, b: Block, x: number, y: number): void {
  const mitte = x + RAND + ZEICHEN_B / 2;
  if (b.zeichen) z.zeichen(b.zeichen, mitte - ((b.zeichen.b[2] - b.zeichen.b[0]) * MASSSTAB) / 2, y, MASSSTAB);
  if (b.staerke) staerkeZeichnen(z, b.staerke, mitte, y + b.zeichenH + 9, 9, ZEICHEN_B + 4);
  let zy = y;
  for (const t of b.zeilen) {
    zy += t.hoehe;
    z.text(t.t, x + TEXT_X, zy - 2.5, t.groesse, t.fett, t.grau ? DUNKELGRAU : SCHWARZ);
  }
}

/** Rahmen, Titelzeile und Spaltenköpfe der Vorlage */
function vordruck(z: Zeichner, s: Stand, leer: boolean, jetzt: Date): void {
  z.rahmen(0, 0, RAHMEN.b, RAHMEN.h, 2.4);
  z.linie(0, TITEL_U, RAHMEN.b, TITEL_U, 2.4);
  for (const sp of ['m', 'e'] as const) z.linie(GRENZEN[sp][0], TITEL_U, GRENZEN[sp][0], RAHMEN.h, 2);
  z.text('Kräfteübersicht', 11, TITEL_U - 14, 22, true);
  if (!leer) {
    const rechts = RAHMEN.b - 9;
    const platz = rechts - 11 - z.breite('Kräfteübersicht', 22, true) - 16;
    const einsatz = s.einsatz.trim();
    if (einsatz) {
      const g = z.passend(einsatz, platz, 12, 8, true);
      z.textRechts(z.gekuerzt(einsatz, platz, g, true), rechts, 18, g, true);
    }
    z.textRechts(s.h ? `Stand ${s.nr}: ${taktisch(s.zeit)}` : `Arbeitsstand: ${taktisch(jetzt)}`, rechts, TITEL_U - 9, 10);
  }
  for (const sp of SPALTEN) {
    const [l, r] = GRENZEN[sp];
    z.textMitte(SPALTE_NAME[sp] + ':', (l + r) / 2, TITEL_U + 19, 13, true);
    z.linie(l + 9, TITEL_U + 24, r - 9, TITEL_U + 24, 0.8);
  }
}

export interface PdfErgebnis {
  bytes: Uint8Array;
  blaetter: number;
}

async function schriftenEinbetten(doc: PDFDocument): Promise<Schriften> {
  const [n, b] = await Promise.all([doc.embedFont(StandardFonts.Helvetica), doc.embedFont(StandardFonts.HelveticaBold)]);
  return { n, b, zeichen: new Set(n.getCharacterSet()) };
}

/** `ersatzZeit`: Zeitangabe der Datei, solange der Stand nicht festgeschrieben ist; `jetzt`: steht beim Arbeitsstand rechts oben */
export async function pdfErzeugen(s: Stand, ersatzZeit = new Date().toISOString(), jetzt = new Date()): Promise<PdfErgebnis> {
  const doc = await PDFDocument.create();
  const schriften = await schriftenEinbetten(doc);
  const leer = !s.einheiten.length && !s.einsatz.trim();
  const spalten = SPALTEN.map((sp) => aufteilen(s.einheiten.filter((e) => e.spalte === sp).map((e) => block(schriften, e))));
  const blaetter = Math.max(...spalten.map((b) => b.length));

  for (let i = 0; i < blaetter; i++) {
    const z = new Zeichner(doc.addPage([SEITE.b, SEITE.h]), schriften);
    vordruck(z, s, leer, jetzt);
    for (const [n, sp] of SPALTEN.entries()) {
      const [l, r] = GRENZEN[sp];
      let y = OBEN;
      for (const b of spalten[n]?.[i] ?? []) {
        eintrag(z, b, l, y);
        y += b.h + ABSTAND;
      }
      const summe = i === blaetter - 1 ? staerkeSumme(s.einheiten, sp) : null;
      if (summe) {
        z.linie(l, RAHMEN.h - 20, r, RAHMEN.h - 20, 0.8);
        staerkeZeichnen(z, summe, (l + r) / 2, RAHMEN.h - 7, 10.5, r - l - 10, 'Stärke: ');
      }
    }
    // Zeile unter dem Rahmen
    const unten = RAHMEN.h + 12;
    if (s.h) z.text(`Prüfsumme ${s.h.slice(0, 16)}`, 0, unten, 6.5, false, DUNKELGRAU);
    else if (!leer) z.text('ARBEITSSTAND – nicht fertiggestellt', 0, unten, 6.5, false, DUNKELGRAU);
    if (blaetter > 1) z.textRechts(`Blatt ${i + 1} von ${blaetter}`, RAHMEN.b, unten, 7.5, true);
  }

  // feste Zeitangaben → gleicher Stand ergibt dieselbe Datei
  const zeit = new Date(s.zeit || ersatzZeit);
  doc.setTitle(`Kräfteübersicht ${s.einsatz}`.trim());
  if (s.h) doc.setSubject(`Stand ${s.nr}: ${taktisch(s.zeit)}`);
  doc.setCreator('TZ-App Kräfteübersicht');
  doc.setProducer('TZ-App Kräfteübersicht (pdf-lib)');
  doc.setCreationDate(zeit);
  doc.setModificationDate(zeit);
  await datenEinbetten(doc, dateiInhalt([alsUebersicht(s, zeit.toISOString())], zeit), zeit, PDF_DATEN_KRAEFTE);
  return { bytes: await doc.save(), blaetter };
}

/** Dateiname, z. B. „Kraefteuebersicht_Hochwasser_Stand2_161030DEZ26.pdf“ */
export function dateiName(s: Stand, endung: string, jetzt = new Date()): string {
  const einsatz = s.einsatz.trim() ? `_${s.einsatz.trim().slice(0, 40)}` : '';
  const stand = s.h ? `_Stand${s.nr}_${taktisch(s.zeit)}` : `_Arbeitsstand_${taktisch(jetzt)}`;
  return `Kraefteuebersicht${einsatz}${stand}`.replace(/[^\p{L}\p{N}_.-]+/gu, '-') + endung;
}
