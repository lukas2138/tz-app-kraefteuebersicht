// Einheiten-Erfassungsbogen von https://erfassungsbogen.app lesen (Issue #17 in tz-app-einsatztagebuch, #10 in tz-app-kraefteuebersicht).
//
// Jede PDF des Erfassungsbogens trägt den kompletten Bogen als eingebettete Datei „erfassungsbogen.json“ (Datenmodell „EEB“,
// github.com/wattnpapa/eeb-format, src/model.ts). Hier wird nur gelesen, was die TZ-Apps brauchen: Einheit, Herkunft, Stärke,
// Fahrzeuge, Eintreffzeit und Übungskennzeichen. Der Bogen selbst wird nie verändert.
//
// Diese Datei gibt es gleichlautend in tz-app-einsatztagebuch und tz-app-kraefteuebersicht – Änderungen in beiden pflegen.
//
// Herkunft: Die Kurzformen der THW-Einheitstypen, Fahrzeugtypen, Funkruf-Kennwörter und Ebenen sowie die Großstadtregelung der
// Funkrufnamen stammen aus github.com/wattnpapa/bos-vokabulare (src/thw.ts) und github.com/wattnpapa/erfassungsbogen
// (src/vokabulare/thw-funkrufname-ort.ts), © Johannes Rudolph, Lizenz EUPL-1.2. Übernommen am 18.12.2026, Schreibweise der
// Texte wie in src/app/hilfen.ts des Erfassungsbogens. Codes sind dort „append-only“: Neue Codes erscheinen hier als „#Code“,
// bis die Tabellen nachgezogen werden.

/** Name der eingebetteten Datei in der PDF des Erfassungsbogens */
export const EEB_DATEI = 'erfassungsbogen.json';

/** Verweis in ein Vokabular des Erfassungsbogens: Code oder Freitext */
interface Wert {
  code?: number;
  freitext?: string;
}

/** Was aus einem Bogen übernommen wird */
export interface Bogen {
  /** Einheit, z. B. „FGr N“; bei einem Bogen für eine Einzelperson ihre Funktion */
  einheit: string;
  /** Herkunft, z. B. „OV Lehrte“ bzw. „Feuerwehr Wardenburg“ */
  herkunft: string;
  /** Führer, Unterführer, Helfer */
  st: [number, number, number];
  fahrzeuge: string[];
  /** Einsatzbeginn aus dem Bogen (ISO), sonst leer */
  eintreffen: string;
  uebung: boolean;
  /** Stand des Bogens (ISO) */
  stand: string;
  /** THW-Einheitstyp (Code), falls vorhanden – für das taktische Zeichen */
  thwTyp: number | null;
  einzelperson: boolean;
}

const THW = 1;

const ORGANISATION: Readonly<Record<number, string>> = {
  1: 'THW', 2: 'Feuerwehr', 3: 'Polizei', 4: 'Bundespolizei', 5: 'DRK', 6: 'Johanniter (JUH)', 7: 'Malteser (MHD)', 8: 'ASB', 9: 'DLRG',
  10: 'Bundeswehr', 11: 'Rettungsdienst', 255: 'Sonstige',
};

const EINHEITSTYP: Readonly<Record<number, string>> = { 1: "MT", 2: "VOST", 3: "ZTr TZ", 4: "B", 5: "B (ASH)", 6: "FGr R (A)", 7: "FGr R (B)", 8: "FGr R (C)", 9: "FGr W (A)", 10: "FGr W (B)", 11: "FGr BrB", 12: "FGr O (A)", 13: "FGr O (B)", 14: "FGr O (C)", 15: "FGr Sp", 16: "FGr N", 17: "SEEBA", 18: "FGr SB (A)", 19: "FGr SB (B)", 20: "Tr ESS", 21: "Tr MHP", 22: "Tr UL", 23: "FGr BT", 24: "FGr I", 25: "FGr E", 26: "FGr TW", 27: "FGr WP (A)", 28: "FGr WP (B)", 29: "FGr WP (C)", 30: "FGr Öl (A)", 31: "FGr Öl (B)", 32: "FGr Öl (C)", 33: "SEEWA", 34: "ENT", 35: "SEElift", 36: "ZTr FZ Log", 37: "FGr Log-MW", 38: "FGr Log-V", 39: "Tr Log-TS", 40: "Sys BR500", 41: "ZTr FZ FK", 42: "FGr F", 43: "FGr K (A)", 44: "FGr K (B)", 45: "Stab", 46: "OV-Stab", 47: "Tr Log-M", 48: "Tr Log-VG", 49: "Tr Log-TL" };

const FAHRZEUGTYP: Readonly<Record<number, string>> = { 1: "FmKW", 2: "FüKW", 3: "FüKomKW", 4: "GKW", 5: "MTW FGr", 6: "MLW IV", 7: "LKW Kipper", 8: "LKW Lbw", 9: "LKW Lkr", 10: "LKW Lkr gl", 11: "LKW WLF", 12: "LKW WLF Tank", 13: "SZM", 14: "Auflieger", 15: "PKW gl", 16: "Bagger", 17: "Radlader", 18: "Teleskoplader", 19: "Schreitbagger", 20: "Mobilkran", 21: "Gabelstapler", 22: "MzAB", 23: "MTW TZ", 24: "MTW gl", 25: "MzKW", 26: "MzGW", 27: "MTW OV", 28: "LKW K Lkr", 29: "Auflieger Plane/Spriegel", 30: "Auflieger Container", 40: "Anh 2t", 41: "Anh K", 42: "Anh FüLa", 43: "Anh Plane/Spriegel", 44: "Anh Plattform", 45: "Anh Tieflader", 46: "Anh DLE", 47: "Anh NEA mittel", 48: "Anh NEA groß", 49: "Anh NEA sehr groß", 50: "Anh SwPu klein", 51: "Anh SwPu mittel", 52: "Anh SwPu groß", 53: "Anh TWAA", 54: "Anh BDF", 55: "Anh ASH", 56: "Anh Kühl", 57: "Anh 12t Koffer", 58: "Anh 5t Tandem", 59: "Anh FGr Log-MW", 60: "AB", 61: "WB", 62: "Cont 10ft", 63: "Cont 20ft", 64: "ABK", 65: "Cont Werkstatt" };

const KENNWORT: Readonly<Record<number, string>> = { 1: "Heros", 2: "Florian", 3: "Rotkreuz", 4: "Akkon", 5: "Johannes", 6: "Sama", 7: "Pelikan" };

/** THW-Ebenen; andere Organisationen haben eigene Tabellen, dort steht nur der Name */
const THW_EBENE: Readonly<Record<number, string>> = { 1: "OV", 2: "RB", 3: "LV" };

/** Großstadtregelung: OV-Kürzel → Ortsteil, OV-Kennzahl, Stellen */
const GROSSSTADT: Readonly<Record<string, [string, number, 1 | 2]>> = {
  OBEM: ['Berlin', 1, 2], OFRK: ['Berlin', 2, 2], OPKW: ['Berlin', 3, 2], OCHA: ['Berlin', 4, 2], OSPA: ['Berlin', 5, 2], OSTZ: ['Berlin', 6, 2],
  OTES: ['Berlin', 7, 2], ONKO: ['Berlin', 8, 2], OTRE: ['Berlin', 9, 2], OMZH: ['Berlin', 10, 2], OLIC: ['Berlin', 11, 2], OREI: ['Berlin', 12, 2],
  OHHM: ['Hamburg', 1, 1], OHHA: ['Hamburg', 2, 1], OHHE: ['Hamburg', 3, 1], OHHN: ['Hamburg', 4, 1], OHHW: ['Hamburg', 5, 1], OHHB: ['Hamburg', 6, 1],
  OHHH: ['Hamburg', 7, 1], OKNW: ['Köln', 4, 1], OKPZ: ['Köln', 7, 1], OKOT: ['Köln', 10, 1],
};

const objekt = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const zahl = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
const liste = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(objekt) : []);

function wert(v: unknown, tabelle: Readonly<Record<number, string>> | null): string {
  if (!objekt(v)) return '';
  const w = v as Wert;
  if (typeof w.code === 'number' && w.code > 0) return (tabelle && tabelle[w.code]) || `#${w.code}`;
  return text(w.freitext);
}

/** Ort ohne Klammerzusatz des Ortsverzeichnisses: „Oldenburg (NI)“ → „Oldenburg“ */
const ortOhneZusatz = (ort: string): string => ort.replace(/\s*\([^()]*\)\s*$/, '');

/** Zeitpunkt des Bogens (Minuten seit 01.01.2020 in Ortszeit) → ISO; leer, wenn nicht gesetzt */
function zeitpunkt(v: unknown): string {
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return '';
  const d = new Date(2020, 0, 1, 0, Math.round(v));
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

/** Funkrufname wie gesprochen, z. B. „Heros Lehrte 24/55“ (Großstadtregelung: „Heros Berlin 06/22/51“) */
function funkruf(fr: unknown, org: number, ebene0: Record<string, unknown> | undefined): string {
  if (!objekt(fr)) return '';
  const teile = (Array.isArray(fr.teile) ? fr.teile : []).filter((t): t is number => typeof t === 'number' && Number.isFinite(t));
  const kennwort = wert(fr.kennwort, KENNWORT);
  const eigen = fr.eigenerStandort === true;
  const gross = org === THW && eigen && ebene0 ? GROSSSTADT[text(ebene0.kurz).toUpperCase()] : undefined;
  if (gross) {
    const [ort, kennzahl, stellen] = gross;
    const zahlen = teile.length && teile.length < 3 ? [kennzahl, ...teile] : teile;
    return [kennwort, ort, zahlen.map((t, i) => String(t).padStart(i === 0 ? stellen : 2, '0')).join('/')].filter(Boolean).join(' ');
  }
  const ort = eigen ? ortOhneZusatz(text(ebene0?.name)) : text(fr.ort);
  return [kennwort, ort, teile.join('/')].filter(Boolean).join(' ');
}

/** Liest den Inhalt von „erfassungsbogen.json“; wirft mit verständlicher Meldung, wenn es kein Erfassungsbogen ist. */
export function bogenLesen(json: string): Bogen {
  let o: unknown;
  try {
    o = JSON.parse(json);
  } catch {
    throw new Error('Die Daten des Erfassungsbogens sind beschädigt.');
  }
  if (!objekt(o) || !objekt(o.einheit) || typeof o.schemaVersion !== 'number') throw new Error('Die Daten des Erfassungsbogens sind beschädigt.');
  const e = o.einheit;
  const org = zahl(e.organisation);
  const thw = org === THW;
  const ebenen = liste(e.hierarchie);
  const ebene0 = ebenen[0];
  const ort = ortOhneZusatz(text(ebene0?.name));
  const einzelperson = e.einzelperson === true;
  const personal = liste(o.personal);

  // Einheit: THW mit Kurzform („FGr N“), sonst wie im Bogen
  let einheit = wert(e.einheitsTyp, thw ? EINHEITSTYP : null);
  if (einzelperson && !einheit) einheit = wert(liste(personal[0]?.funktionen)[0], null);

  // Herkunft: THW „OV Lehrte“; andere Organisationen „Feuerwehr Wardenburg“ (Organisationsname, wenn angegeben)
  let herkunft: string;
  if (thw) {
    const ebene = ebene0 ? wert(ebene0.bezeichnung, THW_EBENE) : '';
    herkunft = [ebene && !ebene.startsWith('#') ? ebene : '', ort].filter(Boolean).join(' ');
  } else {
    const name = text(e.organisationName) || ORGANISATION[org] || '';
    herkunft = name && ort && name.toLowerCase().includes(ort.toLowerCase()) ? name : [name, ort].filter(Boolean).join(' ');
  }
  if (!einheit) einheit = thw ? 'THW-Einheit' : 'Einheit';

  // Stärke: von Hand erfasst oder aus dem Personal (Stärkerolle 2 = Führer, 1 = Unterführer, 0 = Helfer)
  let st: [number, number, number];
  if (objekt(o.staerkeManuell)) {
    const m = o.staerkeManuell;
    st = [zahl(m.fuehrer), zahl(m.unterfuehrer), zahl(m.mannschaft)];
  } else {
    const f = personal.filter((p) => p.staerkeRolle === 2).length;
    const u = personal.filter((p) => p.staerkeRolle === 1).length;
    st = [f, u, personal.length - f - u];
  }

  const fahrzeuge = liste(o.fahrzeuge)
    .map((f) => [wert(f.typ, thw ? FAHRZEUGTYP : null), funkruf(f.funkrufname, org, ebene0), text(f.kennzeichen)].filter(Boolean).join(', '))
    .filter(Boolean);

  const typ = objekt(e.einheitsTyp) ? (e.einheitsTyp as Wert).code : undefined;
  // Vor Schema 7 war der Stand ein Kalendertag (Tage seit 2020), danach Minuten
  const standRoh = zahl(o.stand);
  const stand = zeitpunkt(o.schemaVersion < 7 ? standRoh * 1440 : standRoh);
  return {
    einheit,
    herkunft,
    st,
    fahrzeuge,
    eintreffen: objekt(o.einsatz) ? zeitpunkt(o.einsatz.einsatzbeginn) : '',
    uebung: o.uebung === true,
    stand,
    thwTyp: thw && typeof typ === 'number' && typ > 0 && !einzelperson ? typ : null,
    einzelperson,
  };
}

/** Stärke in der Schreibweise der TZ-Apps: F/UF/H=Gesamt, z. B. 0/1/8=9 */
export const staerkeText = (st: readonly [number, number, number]): string => `${st[0]}/${st[1]}/${st[2]}=${st[0] + st[1] + st[2]}`;

/** z. B. „FGr N OV Lehrte“ */
export const bogenName = (b: Bogen): string => [b.einheit, b.herkunft].filter(Boolean).join(' ');
