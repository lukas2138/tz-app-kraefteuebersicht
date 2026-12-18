// Erfassungsbogen von erfassungsbogen.app einlesen (Issue #10). Die PDF unter test/daten ist ein Übungsbogen der App (erfundene Personen).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EEB_DATEI, bogenLesen } from '../src/erfassungsbogen';
import { einheitAusBogen, schonVorhanden, zeichenFuer } from '../src/erfassungsbogen-einheit';
import { datenAuslesen } from '../src/pdfdaten';
import { zeichen } from '../src/zeichen';

const bogen = (einheit: Record<string, unknown>, ergaenzt: Record<string, unknown> = {}): string =>
  JSON.stringify({ schemaVersion: 13, stand: 3532741, einheit, einsatz: {}, personal: [], staerkeManuell: { fuehrer: 1, unterfuehrer: 2, mannschaft: 9 }, fahrzeuge: [], ...ergaenzt });

describe('Erfassungsbogen einlesen', () => {
  it('legt die Einheit aus der PDF in der Einsatzstelle an', async () => {
    const pdf = new Uint8Array(readFileSync(resolve(import.meta.dirname, 'daten/erfassungsbogen-uebung-fgr-n.pdf')));
    const json = await datenAuslesen(pdf, EEB_DATEI);
    expect(json).toBeTruthy();
    const jetzt = new Date(2026, 11, 18, 9, 30, 45);
    const e = einheitAusBogen(bogenLesen(json ?? ''), 'abc12345', jetzt);
    expect(e).toEqual({
      id: 'abc12345',
      z: 'THW_Einheiten/FGr_Notversorgung_und_Notinstandsetzung',
      name: 'FGr N',
      st: ['0', '2', '7'],
      herkunft: 'OV Lehrte',
      bemerkung: 'ÜBUNG',
      spalte: 'e',
      za: '',
      zm: '',
      ze: new Date(2026, 11, 18, 9, 30).toISOString(),
    });
  });

  it('übernimmt den Einsatzbeginn als Eintreffzeit', () => {
    const b = bogenLesen(bogen({ organisation: 1, einheitsTyp: { code: 4 }, hierarchie: [{ bezeichnung: { code: 1 }, name: 'Lehrte' }] }, { einsatz: { einsatzbeginn: 3532741 } }));
    expect(einheitAusBogen(b, 'x').ze).toBe(new Date(2020, 0, 1, 0, 3532741).toISOString());
  });

  it('jedes zugeordnete Zeichen gibt es', () => {
    for (let typ = 1; typ <= 49; typ++) {
      const b = bogenLesen(bogen({ organisation: 1, einheitsTyp: { code: typ }, hierarchie: [] }));
      const z = zeichenFuer(b);
      if (z) expect(zeichen(z), `Typ ${typ}`).not.toBeNull();
    }
    expect(zeichenFuer(bogenLesen(bogen({ organisation: 1, einheitsTyp: { code: 49 }, hierarchie: [] })))).toBe('');
  });

  it('andere Organisationen ohne Zeichen, Herkunft mit Organisation', () => {
    const b = bogenLesen(bogen({ organisation: 2, einheitsTyp: { freitext: 'Löschzug' }, hierarchie: [{ bezeichnung: { code: 1 }, name: 'Wardenburg' }] }));
    const e = einheitAusBogen(b, 'x');
    expect([e.z, e.name, e.herkunft, e.st.join('/')]).toEqual(['', 'Löschzug', 'Feuerwehr Wardenburg', '1/2/9']);
  });

  it('erkennt eine schon eingetragene Einheit', () => {
    const b = bogenLesen(bogen({ organisation: 1, einheitsTyp: { code: 16 }, hierarchie: [{ bezeichnung: { code: 1 }, name: 'Lehrte' }] }));
    const e = einheitAusBogen(b, 'x');
    expect(schonVorhanden([{ ...e, id: 'y', spalte: 'a', name: 'fgr n ' }], e)?.id).toBe('y');
    expect(schonVorhanden([{ ...e, herkunft: 'OV Sehnde' }], e)).toBeUndefined();
  });
});
