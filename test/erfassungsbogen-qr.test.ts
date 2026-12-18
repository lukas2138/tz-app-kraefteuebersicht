// QR-Codes von erfassungsbogen.app (Issue #19 bzw. #12). test/daten/erfassungsbogen-qr.json wurde mit dem Original-Codec
// (wattnpapa/eeb-format) aus zwei Übungsbögen der App erzeugt: einzeln, signiert, als Vorlage und in drei Teilen.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bogenLesen, bogenName, staerkeText } from '../src/erfassungsbogen';
import { ErfassungsbogenSammler, istErfassungsbogenCode } from '../src/erfassungsbogen-qr';

const v = JSON.parse(readFileSync(resolve(import.meta.dirname, 'daten/erfassungsbogen-qr.json'), 'utf8')) as {
  einzeln: string;
  einzelnJson: string;
  vorlage: string;
  signiert: string;
  teile: string[];
  teileJson: string;
};

describe('QR-Code des Erfassungsbogens', () => {
  it('erkennt Links von erfassungsbogen.app', () => {
    expect(istErfassungsbogenCode(v.einzeln)).toBe(true);
    expect(istErfassungsbogenCode(`  ${v.teile[0]}\n`)).toBe(true);
    expect(istErfassungsbogenCode('https://einsatztagebuch.tz-lehrte.de/#e=abc')).toBe(false);
    expect(istErfassungsbogenCode('https://erfassungsbogen.app/anleitung.html')).toBe(false);
  });

  it('liest einen einzelnen und einen signierten Code wie das Original', () => {
    for (const code of [v.einzeln, v.signiert]) {
      const r = new ErfassungsbogenSammler().aufnehmen(code);
      expect(r.art).toBe('bogen');
      if (r.art !== 'bogen') return;
      expect(JSON.parse(r.json)).toEqual(JSON.parse(v.einzelnJson));
      const b = bogenLesen(r.json);
      expect(bogenName(b)).toBe('FGr N OV Lehrte');
      expect(staerkeText(b.st)).toBe('0/2/7=9');
      expect(b.fahrzeuge[0]).toBe('MzGW, Heros Lehrte 24/55, THW-64404');
    }
  });

  it('sammelt mehrteilige Codes in beliebiger Reihenfolge', () => {
    const s = new ErfassungsbogenSammler();
    const [a, b, c] = v.teile as [string, string, string];
    expect(s.aufnehmen(c)).toEqual({ art: 'teil', haben: 1, anzahl: 3, neu: true });
    expect(s.aufnehmen(c)).toEqual({ art: 'teil', haben: 1, anzahl: 3, neu: false });
    expect(s.aufnehmen(a)).toEqual({ art: 'teil', haben: 2, anzahl: 3, neu: true });
    const r = s.aufnehmen(b);
    expect(r.art).toBe('bogen');
    if (r.art === 'bogen') expect(JSON.parse(r.json)).toEqual(JSON.parse(v.teileJson));
    // danach beginnt das Sammeln neu
    expect(s.aufnehmen(a)).toEqual({ art: 'teil', haben: 1, anzahl: 3, neu: true });
  });

  it('meldet Vorlagen, beschädigte und falsch zusammengesetzte Codes verständlich', () => {
    const s = new ErfassungsbogenSammler();
    expect(() => s.aufnehmen(v.vorlage)).toThrow(/Vorlage/);
    expect(() => s.aufnehmen(v.einzeln.slice(0, 90))).toThrow(/nicht lesbar|beschädigt/);
    expect(() => s.aufnehmen('https://erfassungsbogen.app/#EEBS.x')).toThrow(/nicht lesbar/);
    // Teil mit verfälschtem Inhalt: Prüfsumme passt nicht
    const [a, b, c] = v.teile as [string, string, string];
    const falsch = c.slice(0, -4) + (c.endsWith('0000') ? '1111' : '0000');
    s.aufnehmen(a);
    s.aufnehmen(b);
    expect(() => s.aufnehmen(falsch)).toThrow(/passen nicht zusammen|nicht lesbar/);
  });
});
