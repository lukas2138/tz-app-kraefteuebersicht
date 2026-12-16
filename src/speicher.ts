// Lokale Ablage im Browser (localStorage). Nichts verlässt das Gerät.

import { normalisieren, type Einheit, type Spalte, type Uebersicht } from './typen';

const SCHLUESSEL = 'tz-kraefteuebersicht-v1';

export function neueId(): string {
  return crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '').slice(0, 16) : Math.random().toString(36).slice(2, 18);
}

export function alle(): Uebersicht[] {
  try {
    const roh: unknown = JSON.parse(localStorage.getItem(SCHLUESSEL) ?? '[]');
    if (!Array.isArray(roh)) return [];
    return roh.map(normalisieren).filter((e): e is Uebersicht => !!e);
  } catch {
    return [];
  }
}

function schreibe(liste: Uebersicht[]): void {
  try {
    localStorage.setItem(SCHLUESSEL, JSON.stringify(liste));
  } catch (e) {
    throw new Error('Speicher voll – bitte ältere Übersichten sichern und löschen. (' + String(e) + ')');
  }
}

export function hole(id: string): Uebersicht | null {
  return alle().find((e) => e.id === id) ?? null;
}

export function speichere(u: Uebersicht): void {
  const liste = alle();
  u.geaendert = new Date().toISOString();
  const i = liste.findIndex((e) => e.id === u.id);
  if (i >= 0) liste[i] = u;
  else liste.push(u);
  schreibe(liste);
}

export function loesche(id: string): void {
  schreibe(alle().filter((e) => e.id !== id));
}

export function leer(): Uebersicht {
  return { id: neueId(), einsatz: '', einheiten: [], staende: [], erstellt: new Date().toISOString() };
}

export function leereEinheit(spalte: Spalte): Einheit {
  // kurze Kennung: sie steht in jedem QR-Code
  return { id: neueId().slice(0, 8), z: '', name: '', st: ['', '', ''], herkunft: '', bemerkung: '', spalte, za: '', zm: '', ze: '' };
}
