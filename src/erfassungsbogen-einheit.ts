// Einheit aus einem Erfassungsbogen von erfassungsbogen.app (Issue #10): kommt in die Spalte „Einsatzstelle“, mit taktischem Zeichen,
// Stärke (F/UF/H) und Herkunft. Fahrzeuge und Funkrufname werden hier bewusst nicht übernommen (Entscheidung des Nutzers).

import type { Bogen } from './erfassungsbogen';
import { jetztMinute } from './uebersicht';
import { staerkeZahl, type Einheit } from './typen';
import { zeichen } from './zeichen';

/**
 * THW-Einheitstyp des Erfassungsbogens (Code in wattnpapa/bos-vokabulare, THW_EINHEITSTYPEN) → Kennung des taktischen Zeichens.
 * Nur eindeutige Zuordnungen; fehlt ein Code, wird die Einheit ohne Zeichen eingetragen und das Zeichen lässt sich von Hand wählen.
 * Bewusst ohne Zeichen: FGr Ortung (A)/(B)/(C) bekommen das allgemeine Zeichen der FGr Ortung, Tr Log-TS und Tr Log-TL (kein passendes Zeichen).
 */
const ZEICHEN_JE_TYP: Readonly<Record<number, string>> = {
  1: 'Media_Team', 2: 'VOST', 3: 'Zugtrupp', 4: 'Bergungsgruppe', 5: 'Bergungsgruppe_ASH',
  6: 'FGr_Räumen_A', 7: 'FGr_Räumen_B', 8: 'FGr_Räumen_C', 9: 'FGr_Wassergefahren_A', 10: 'FGr_Wassergefahren_B',
  11: 'FGr_Brückenbau', 12: 'FGr_Ortung', 13: 'FGr_Ortung', 14: 'FGr_Ortung', 15: 'FGr_Sprengen',
  16: 'FGr_Notversorgung_und_Notinstandsetzung', 17: 'SEEBA', 18: 'FGr_Schwere_Bergung_A', 19: 'FGr_Schwere_Bergung_B',
  20: 'Trupp_ESS', 21: 'Trupp_MHP', 22: 'Trupp_UL', 23: 'FGr_Bergungstauchen', 24: 'FGr_Infrastruktur', 25: 'FGr_Elektroversorgung',
  26: 'FGr_Trinkwasser', 27: 'FGr_Wassserschaden-Pumpen_A', 28: 'FGr_Wassserschaden-Pumpen_B', 29: 'FGr_Wassserschaden-Pumpen_C',
  30: 'FGr_Ölschaden_A', 31: 'FGr_Ölschaden_B', 32: 'FGr_Ölschaden_C', 33: 'SEEWA', 34: 'ENT', 35: 'SEELift',
  36: 'Zugtrupp_FZ-Logistik', 37: 'FGr_Logistik_Materialwirtschaft', 38: 'FGr_Logistik-Verpflegung', 40: 'SysBR',
  41: 'Zugtrupp_FZ-FK', 42: 'FGr_Führungsunterstützung', 43: 'FGr_Kommunikation_A', 44: 'FGr_Kommunikation_B', 45: 'Stab',
  46: 'OV-Stab', 47: 'FGr_Logistik_Materialerhaltungstrupp', 48: 'FGr_Logistik_Materialwirtschaft_Verbrauchsgüterversorgungstrupp',
};

/** Kennung des taktischen Zeichens zum Bogen; leer, wenn es keines gibt */
export function zeichenFuer(b: Bogen): string {
  const name = b.thwTyp != null ? ZEICHEN_JE_TYP[b.thwTyp] : undefined;
  const id = name ? `THW_Einheiten/${name}` : '';
  return id && zeichen(id) ? id : '';
}

/** Einheit für die Spalte „Einsatzstelle“. Eintreffzeit = Einsatzbeginn aus dem Bogen, sonst `jetzt`. */
export function einheitAusBogen(b: Bogen, id: string, jetzt = new Date()): Einheit {
  return {
    id,
    z: zeichenFuer(b),
    name: b.einheit,
    st: [staerkeZahl(b.st[0]), staerkeZahl(b.st[1]), staerkeZahl(b.st[2])],
    herkunft: b.herkunft,
    bemerkung: b.uebung ? 'ÜBUNG' : '',
    spalte: 'e',
    za: '',
    zm: '',
    ze: b.eintreffen || jetztMinute(jetzt),
  };
}

/** Steht dieselbe Einheit (gleiche Bezeichnung und Herkunft) schon in der Übersicht? */
export const schonVorhanden = (einheiten: readonly Einheit[], e: Einheit): Einheit | undefined =>
  einheiten.find((x) => x.name.trim().toLowerCase() === e.name.trim().toLowerCase() && x.herkunft.trim().toLowerCase() === e.herkunft.trim().toLowerCase());
