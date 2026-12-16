// Fachlogik der Kräfteübersicht – ohne Oberfläche und Speicher, damit sie testbar bleibt.
//
// Ablauf: Einheiten eintragen und von Spalte zu Spalte verschieben (Arbeitsstand, laufend änderbar) → „Fertigstellen“ schreibt den
// aktuellen Stand mit Datum/Uhrzeit und Prüfsumme fest. Der Arbeitsstand bleibt danach änderbar, der festgeschriebene Stand nicht.

import type { Einheit, Spalte, Staerke, Stand, Uebersicht } from './typen';
import { taktisch } from './zeit';

const hex = (buf: ArrayBuffer): string => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

export async function sha256(text: string): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('Diese Umgebung bietet keine Prüfsummen (nur über https nutzbar).');
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}

// ---------- Einheiten ----------

/** Jetzt, auf die Minute genau – mehr zeigt die Datum-Zeit-Gruppe nicht */
export function jetztMinute(jetzt = new Date()): string {
  return new Date(Math.floor(jetzt.getTime() / 60000) * 60000).toISOString();
}

const ZEITFELD = { a: 'za', m: 'zm', e: 'ze' } as const;
const REIHE: Readonly<Record<Spalte, number>> = { a: 0, m: 1, e: 2 };

/**
 * Einheit in eine andere Spalte setzen. Die zugehörige Zeit wird eingetragen, wenn sie noch fehlt. Beim Zurücksetzen entfallen
 * die Zeiten der späteren Spalten, weil sie dann nicht mehr stimmen.
 */
export function verschieben(e: Einheit, spalte: Spalte, jetzt = new Date()): Einheit {
  const neu: Einheit = { ...e, st: [...e.st], spalte };
  if (REIHE[spalte] < REIHE.e) neu.ze = '';
  if (REIHE[spalte] < REIHE.m) neu.zm = '';
  const feld = ZEITFELD[spalte];
  if (!neu[feld]) neu[feld] = jetztMinute(jetzt);
  return neu;
}

export interface StaerkeTeile {
  /** „F/UF/H=“ */
  vorn: string;
  /** Gesamtstärke (wird unterstrichen) */
  gesamt: string;
}

/** Stärke in der Schreibweise F/UF/H=Gesamt – oder null, wenn nichts eingetragen ist. */
export function staerkeTeile(st: Staerke): StaerkeTeile | null {
  if (st.every((v) => !v.trim())) return null;
  const [f, u, h] = st.map((v) => Number(v) || 0) as [number, number, number];
  return { vorn: `${f}/${u}/${h}=`, gesamt: String(f + u + h) };
}

/** Summe der Stärken einer Spalte; null, wenn dort keine Stärke eingetragen ist */
export function staerkeSumme(einheiten: Einheit[], spalte: Spalte): StaerkeTeile | null {
  const mit = einheiten.filter((e) => e.spalte === spalte && staerkeTeile(e.st));
  if (!mit.length) return null;
  return staerkeTeile([0, 1, 2].map((i) => String(mit.reduce((s, e) => s + (Number(e.st[i]) || 0), 0))) as Staerke);
}

/** Eingetragene Zeiten einer Einheit in zeitlicher Folge der Spalten */
export function zeitZeilen(e: Einheit): [string, string][] {
  return ([['angef.', e.za], ['abger.', e.zm], ['eingetr.', e.ze]] as [string, string][]).filter(([, z]) => z).map(([n, z]) => [n, taktisch(z)]);
}

// ---------- Stände ----------

const einheitWerte = (e: Einheit): unknown[] => [e.id, e.spalte, e.z, e.name, ...e.st, e.herkunft, e.bemerkung, e.za, e.zm, e.ze];
const inhalt = (o: { einsatz: string; einheiten: Einheit[] }): string => JSON.stringify([o.einsatz, o.einheiten.map(einheitWerte)]);

export const pruefsumme = (s: Stand): Promise<string> =>
  sha256(JSON.stringify(['tz-kraefteuebersicht-1', s.ueb, s.nr, s.zeit, s.einsatz, s.einheiten.map(einheitWerte)]));

export interface Pruefergebnis {
  ok: boolean;
  grund?: string;
}

export async function pruefen(s: Stand): Promise<Pruefergebnis> {
  return (await pruefsumme(s)) === s.h ? { ok: true } : { ok: false, grund: 'Inhalt verändert' };
}

/** Zeitliche Reihenfolge, bei gleicher Zeit nach Nummer */
const nachZeit = (a: Stand, b: Stand): number => a.zeit.localeCompare(b.zeit) || Number(a.nr) - Number(b.nr);

/** Der zuletzt festgeschriebene Stand, der dem Arbeitsstand genau entspricht; null, wenn es ungesicherte Änderungen gibt */
export function passenderStand(u: Uebersicht): Stand | null {
  const i = inhalt(u);
  return [...u.staende].sort(nachZeit).reverse().find((s) => inhalt(s) === i) ?? null;
}

export function naechsteNr(u: Uebersicht): string {
  return String(Math.max(0, ...u.staende.map((s) => Number(s.nr) || 0)) + 1);
}

/** Aktuellen Arbeitsstand festschreiben; liefert den neuen Stand. Ohne `zeit` gilt jetzt. */
export async function fertigstellen(u: Uebersicht, zeit = '', jetzt = new Date()): Promise<Stand> {
  if (!u.einheiten.length) throw new Error('Bitte zuerst mindestens eine Einheit eintragen.');
  const s: Stand = {
    ueb: u.id,
    nr: naechsteNr(u),
    einsatz: u.einsatz,
    zeit: zeit || jetztMinute(jetzt),
    einheiten: structuredClone(u.einheiten),
    h: '',
  };
  s.h = await pruefsumme(s);
  u.staende = [...u.staende, s].sort(nachZeit);
  return s;
}

/** Arbeitsstand in der Form eines Standes (für die PDF) */
export const arbeitsstand = (u: Uebersicht): Stand => ({ ueb: u.id, nr: '', einsatz: u.einsatz, zeit: '', einheiten: u.einheiten, h: '' });

/** Übersicht, wie sie mit einem einzelnen Stand weitergegeben wird */
export function alsUebersicht(s: Stand, ersatzZeit = new Date().toISOString()): Uebersicht {
  const zeit = s.zeit || ersatzZeit;
  return { id: s.ueb, einsatz: s.einsatz, einheiten: structuredClone(s.einheiten), staende: s.h ? [s] : [], erstellt: zeit, geaendert: zeit };
}

/**
 * neu         – Übersicht war nicht vorhanden
 * uebernommen – neuer Inhalt, auch als Arbeitsstand
 * behalten    – Stände ergänzt bzw. geprüft, der Arbeitsstand auf diesem Gerät weicht ab und bleibt
 * gleich      – alles schon vorhanden
 */
export type Ergebnis = { art: 'neu' | 'uebernommen' | 'behalten' | 'gleich'; uebersicht: Uebersicht; neueStaende: number };

/** Führt eine eingelesene Übersicht mit der gespeicherten zusammen. Ungesicherte Änderungen werden nie überschrieben. */
export function zusammenfuehren(hier: Uebersicht | null, ein: Uebersicht): Ergebnis {
  if (!hier) return { art: 'neu', uebersicht: ein, neueStaende: ein.staende.length };
  const bekannt = new Set(hier.staende.map((s) => s.h));
  const dazu = ein.staende.filter((s) => !bekannt.has(s.h));
  const basis = passenderStand(hier);
  const leer = !hier.einheiten.length && !hier.staende.length;
  const uebersicht: Uebersicht = { ...hier, staende: [...hier.staende, ...dazu].sort(nachZeit) };
  if (inhalt(hier) === inhalt(ein)) return { art: dazu.length ? 'uebernommen' : 'gleich', uebersicht, neueStaende: dazu.length };
  // Ein älterer Stand ändert den Arbeitsstand nicht
  const aelter = !!basis && (ein.geaendert ?? ein.erstellt) <= basis.zeit;
  if (leer || (basis && !aelter)) {
    uebersicht.einsatz = ein.einsatz;
    uebersicht.einheiten = ein.einheiten;
    return { art: 'uebernommen', uebersicht, neueStaende: dazu.length };
  }
  return { art: aelter && !dazu.length ? 'gleich' : 'behalten', uebersicht, neueStaende: dazu.length };
}

export const einsatzName = (o: { einsatz: string }): string => o.einsatz.trim() || 'Ohne Einsatzbezeichnung';

/** z. B. „Hochwasser · Stand 2 (161030DEZ26)“ */
export const standName = (s: Stand): string => `${einsatzName(s)} · ${s.h ? `Stand ${s.nr} (${taktisch(s.zeit)})` : 'Arbeitsstand'}`;
