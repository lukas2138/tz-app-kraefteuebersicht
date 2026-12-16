// Weitergabe eines festgeschriebenen Standes über Link, QR-Code und Datei.
//   #s=…           kompletter Stand
//   #q=ID.i.n.…    Teil i von n – falls ein Stand nicht in einen QR-Code passt
// Der Teil hinter „#“ wird vom Browser nicht an den Server geschickt – die Daten bleiben beim Nutzer.

import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { normalisieren, standNormalisieren, type Stand, type Uebersicht } from './typen';

const VERSION = 1;

export function b64url(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function vonB64url(str: string): Uint8Array {
  const s = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '==='.slice((s.length + 3) % 4));
  const b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return b;
}

/** Zeit auf volle Minute kurz schreiben (Minuten seit 1970, Basis 36), sonst unverändert */
function zeitKurz(iso: string): string {
  const t = new Date(iso).getTime();
  return iso && t > 0 && t % 60000 === 0 && new Date(t).toISOString() === iso ? (t / 60000).toString(36) : iso;
}
function zeitLang(v: unknown): string {
  const t = v == null ? '' : String(v);
  return /^[0-9a-z]+$/.test(t) ? new Date(parseInt(t, 36) * 60000).toISOString() : t;
}

/** Kurzform: Einheiten als Listen, leere Angaben am Ende weggelassen. */
function kompakt(s: Stand): unknown {
  return {
    v: VERSION,
    u: s.ueb,
    n: s.nr,
    e: s.einsatz,
    z: zeitKurz(s.zeit),
    h: s.h,
    k: s.einheiten.map((e) => {
      const w = [e.id, e.spalte, e.z, e.name, zeitKurz(e.za), zeitKurz(e.zm), zeitKurz(e.ze), ...e.st, e.herkunft, e.bemerkung];
      while (w.length && !w.at(-1)) w.pop();
      return w;
    }),
  };
}

function langform(o: unknown): Stand {
  if (!o || typeof o !== 'object' || (o as { v?: unknown }).v !== VERSION) throw new Error('Unbekanntes Datenformat');
  const r = o as Record<string, unknown>;
  const s = standNormalisieren({
    ueb: r.u,
    nr: r.n,
    einsatz: r.e,
    zeit: zeitLang(r.z),
    h: r.h,
    einheiten: (Array.isArray(r.k) ? r.k : []).filter(Array.isArray).map((w: unknown[]) => ({
      id: w[0], spalte: w[1], z: w[2], name: w[3], za: zeitLang(w[4]), zm: zeitLang(w[5]), ze: zeitLang(w[6]), st: w.slice(7, 10), herkunft: w[10], bemerkung: w[11],
    })),
  });
  if (!s || !s.h) throw new Error('Ungültige Daten');
  return s;
}

function packen(o: unknown): string {
  return b64url(deflateSync(strToU8(JSON.stringify(o)), { level: 9 }));
}

function entpacken(str: string): unknown {
  return JSON.parse(strFromU8(inflateSync(vonB64url(str)))) as unknown;
}

/**
 * Feste Adresse der App in Link und QR-Code – unabhängig davon, unter welcher Adresse die App gerade läuft.
 * Eingelesen werden Codes mit jeder Adresse, maßgeblich ist nur der Teil hinter „#“.
 */
export const APP_ADRESSE = 'https://kraefteuebersicht.tz-lehrte.de/';
export const basis = (): string => APP_ADRESSE;

/** Link mit dem kompletten Stand. */
export function linkFuer(s: Stand): string {
  return basis() + '#s=' + packen(kompakt(s));
}

/** Höchstlänge eines Links pro QR-Code – darüber wird der Code zu dicht, um ihn vom Bildschirm sicher zu lesen. */
export const QR_MAX_LAENGE = 1300;

/** QR-Code-Inhalte. Passt alles in einen Code, ist es ein #s=-Link, sonst mehrere #q=-Teile. */
export function qrInhalte(s: Stand): string[] {
  const daten = packen(kompakt(s));
  const einzeln = basis() + '#s=' + daten;
  if (einzeln.length <= QR_MAX_LAENGE) return [einzeln];
  const kennung = Math.random().toString(36).slice(2, 8);
  const kopf = basis().length + 4 + kennung.length + 10;
  const stueck = Math.max(200, QR_MAX_LAENGE - kopf);
  const n = Math.ceil(daten.length / stueck);
  return Array.from({ length: n }, (_, i) => `${basis()}#q=${kennung}.${i + 1}.${n}.${daten.slice(i * stueck, (i + 1) * stueck)}`);
}

export interface Teil {
  kennung: string;
  i: number;
  n: number;
  daten: string;
}

export type Gelesen = { art: 'stand'; stand: Stand } | { art: 'teil'; teil: Teil };

/** Liest einen Link bzw. QR-Code-Inhalt. */
export function lesen(text: string): Gelesen {
  const t = text.trim();
  const m = t.match(/#s=([A-Za-z0-9_-]+)/);
  if (m?.[1]) return { art: 'stand', stand: langform(entpacken(m[1])) };
  const q = t.match(/#q=([a-z0-9]+)\.(\d+)\.(\d+)\.([A-Za-z0-9_-]+)/);
  if (q?.[1] && q[4]) return { art: 'teil', teil: { kennung: q[1], i: Number(q[2]), n: Number(q[3]), daten: q[4] } };
  throw new Error('Kein Code einer Kräfteübersicht');
}

/** Sammelt die Teile mehrteiliger QR-Codes; liefert den Stand, sobald alle Teile da sind. */
export class TeileSammler {
  private readonly teile = new Map<string, Map<number, Teil>>();

  hinzu(t: Teil): { stand?: Stand; vorhanden: number; n: number } {
    const m = this.teile.get(t.kennung) ?? new Map<number, Teil>();
    this.teile.set(t.kennung, m);
    m.set(t.i, t);
    if (m.size < t.n) return { vorhanden: m.size, n: t.n };
    const daten = Array.from({ length: t.n }, (_, i) => m.get(i + 1)?.daten ?? '').join('');
    this.teile.delete(t.kennung);
    return { stand: langform(entpacken(daten)), vorhanden: t.n, n: t.n };
  }
}

// ---------- Datei (JSON) – Sicherung und in der PDF eingebettete Daten ----------

export const DATEI_FORMAT = 'tz-kraefteuebersicht';
/** Name der in der PDF eingebetteten Datei */
export const PDF_DATEN_KRAEFTE = 'tz-kraefteuebersicht.json';

export interface Datei {
  format: typeof DATEI_FORMAT;
  version: 1;
  exportiert: string;
  /** In der PDF eines Standes: genau eine Übersicht, deren `staende` nur diesen Stand enthält */
  uebersichten: Uebersicht[];
}

export function dateiInhalt(uebersichten: Uebersicht[], zeitpunkt = new Date()): string {
  const datei: Datei = {
    format: DATEI_FORMAT,
    version: 1,
    exportiert: zeitpunkt.toISOString(),
    // „eingelesen“ ist nur ein lokaler Vermerk
    uebersichten: uebersichten.map(({ eingelesen: _e, ...u }) => u),
  };
  return JSON.stringify(datei);
}

export function dateiLesen(text: string): Uebersicht[] {
  const KEINE = 'Keine Datei der App „Kräfteübersicht“.';
  let o: unknown;
  try {
    o = JSON.parse(text);
  } catch {
    throw new Error(KEINE);
  }
  if (!o || typeof o !== 'object' || (o as { format?: unknown }).format !== DATEI_FORMAT) throw new Error(KEINE);
  const r = o as Partial<Datei>;
  const liste = (Array.isArray(r.uebersichten) ? r.uebersichten : []).map(normalisieren).filter((e): e is Uebersicht => !!e);
  if (!liste.length) throw new Error('Die Datei enthält keine Kräfteübersicht.');
  return liste;
}
