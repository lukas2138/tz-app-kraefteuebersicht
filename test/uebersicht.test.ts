import { describe, expect, it } from 'vitest';
import { PDF_DATEN_KRAEFTE, TeileSammler, dateiInhalt, dateiLesen, lesen, linkFuer, qrInhalte } from '../src/codec';
import { HARKE_ADRESSE, harkeHerkunftErlaubt } from '../src/fuehrungsharke';
import { SEITE, dateiName, pdfErzeugen, umbrechen } from '../src/pdf';
import { datenAuslesen } from '../src/pdfdaten';
import { normalisieren, type Einheit, type Stand, type Uebersicht } from '../src/typen';
import {
  alsUebersicht, arbeitsstand, fertigstellen, passenderStand, pruefen, staerkeSumme, staerkeTeile, verschieben, zusammenfuehren,
} from '../src/uebersicht';
import { KATEGORIEN, ZEICHEN, suchen, zeichen, zeichenSvg } from '../src/zeichen';

const T = (hm: string): string => `2026-12-16T${hm}:00.000Z`;

function einheit(teil: Partial<Einheit> = {}): Einheit {
  return { id: 'e1', z: 'THW_Einheiten/Zugtrupp', name: 'Zugtrupp', st: ['1', '1', '2'], herkunft: 'OV Lehrte', bemerkung: '', spalte: 'a', za: T('08:30'), zm: '', ze: '', ...teil };
}
function neu(teil: Partial<Uebersicht> = {}): Uebersicht {
  return { id: 'u1', einsatz: 'Hochwasser', einheiten: [einheit(), einheit({ id: 'e2', spalte: 'm', st: ['0', '2', '7'], bemerkung: 'Pumpen' })], staende: [], erstellt: T('08:00'), ...teil };
}
const klon = <X>(x: X): X => structuredClone(x);

describe('Einheiten', () => {
  it('Verschieben trägt die Zeit ein, Zurücksetzen nimmt spätere Zeiten weg', () => {
    const m = verschieben(einheit(), 'm', new Date('2026-12-16T09:10:42Z'));
    expect(m).toMatchObject({ spalte: 'm', za: T('08:30'), zm: T('09:10'), ze: '' });
    const e = verschieben(m, 'e', new Date(T('10:00')));
    expect(e.ze).toBe(T('10:00'));
    expect(verschieben(e, 'm', new Date(T('11:00')))).toMatchObject({ zm: T('09:10'), ze: '' });
    expect(verschieben(e, 'a')).toMatchObject({ za: T('08:30'), zm: '', ze: '' });
    // direkt vor Ort: keine erfundene Abrückzeit
    expect(verschieben(einheit(), 'e', new Date(T('10:00')))).toMatchObject({ zm: '', ze: T('10:00') });
  });
  it('Stärke und Summe', () => {
    expect(staerkeTeile(['', '', ''])).toBeNull();
    expect(staerkeTeile(['1', '', '8'])).toEqual({ vorn: '1/0/8=', gesamt: '9' });
    const l = [einheit(), einheit({ id: 'x', st: ['0', '2', '7'] }), einheit({ id: 'y', spalte: 'e' })];
    expect(staerkeSumme(l, 'a')).toEqual({ vorn: '1/3/9=', gesamt: '13' });
    expect(staerkeSumme(l, 'm')).toBeNull();
  });
});

describe('Stände', () => {
  it('Fertigstellen schreibt fest, der Arbeitsstand bleibt änderbar', async () => {
    const u = neu();
    const s = await fertigstellen(u, '', new Date('2026-12-16T09:00:30Z'));
    expect(s).toMatchObject({ nr: '1', zeit: T('09:00') });
    expect((await pruefen(s)).ok).toBe(true);
    expect(passenderStand(u)).toEqual(s);
    u.einheiten[0] = verschieben(u.einheiten[0] as Einheit, 'm');
    expect(passenderStand(u)).toBeNull();
    expect(s.einheiten[0]?.spalte).toBe('a');
    expect((await fertigstellen(u, T('10:00'))).nr).toBe('2');
    await expect(fertigstellen(neu({ einheiten: [] }))).rejects.toThrow('mindestens eine Einheit');
  });
  it('erkennt Veränderungen an jeder Angabe', async () => {
    const s = await fertigstellen(neu(), T('09:00'));
    for (const f of ['ueb', 'nr', 'einsatz', 'zeit'] as const) expect((await pruefen({ ...s, [f]: s[f] + 'x' })).ok, f).toBe(false);
    for (const f of ['id', 'z', 'name', 'herkunft', 'bemerkung', 'spalte', 'za', 'zm', 'ze'] as const) {
      const k = klon(s);
      (k.einheiten[0] as unknown as Record<string, string>)[f] += 'x';
      expect((await pruefen(k)).ok, f).toBe(false);
    }
    const k = klon(s);
    (k.einheiten[0] as Einheit).st[1] = '9';
    expect((await pruefen(k)).ok).toBe(false);
  });
});

describe('Zusammenführen', () => {
  const geaendert = (u: Uebersicht): Uebersicht => {
    const k = klon(u);
    k.einheiten.push(einheit({ id: 'neu' }));
    return k;
  };
  it('neu, gleich, neuerer Stand', async () => {
    const u = neu();
    const s1 = await fertigstellen(u, T('09:00'));
    expect(zusammenfuehren(null, alsUebersicht(s1)).art).toBe('neu');
    const hier = alsUebersicht(s1);
    expect(zusammenfuehren(hier, alsUebersicht(s1)).art).toBe('gleich');
    const u2 = geaendert(u);
    const s2 = await fertigstellen(u2, T('10:00'));
    const r = zusammenfuehren(hier, alsUebersicht(s2));
    expect(r.art).toBe('uebernommen');
    expect(r.uebersicht.einheiten).toEqual(s2.einheiten);
    expect(r.uebersicht.staende).toEqual([s1, s2]);
    // ein älterer Stand ändert den Arbeitsstand nicht
    const alt = zusammenfuehren(alsUebersicht(s2), alsUebersicht(s1));
    expect(alt.art).toBe('behalten');
    expect(alt.uebersicht.einheiten).toEqual(s2.einheiten);
    expect(zusammenfuehren(r.uebersicht, alsUebersicht(s1)).art).toBe('gleich');
  });
  it('überschreibt keine ungesicherten Änderungen', async () => {
    const u = neu();
    const s1 = await fertigstellen(u, T('09:00'));
    const hier = alsUebersicht(s1);
    hier.einheiten = [einheit({ name: 'eigene Änderung' })];
    const andere = geaendert(u);
    const s2 = await fertigstellen(andere, T('10:00'));
    const r = zusammenfuehren(hier, alsUebersicht(s2));
    expect(r.art).toBe('behalten');
    expect(r.uebersicht.einheiten[0]?.name).toBe('eigene Änderung');
    expect(r.uebersicht.staende).toHaveLength(2);
  });
});

describe('Weitergabe', () => {
  it('Link und QR-Code enthalten den ganzen Stand', async () => {
    const s = await fertigstellen(neu({ einheiten: [einheit({ bemerkung: 'Zeile 1\nZeile 2', zm: '2026-12-16T08:40:11.123Z' }), einheit({ id: 'e2', z: '', st: ['', '', ''], herkunft: '', za: '' })] }), T('09:00'));
    const link = linkFuer(s);
    expect(link.startsWith('https://kraefteuebersicht.tz-lehrte.de/#s=')).toBe(true);
    for (const t of [link, qrInhalte(s)[0] ?? '']) expect(lesen(t)).toEqual({ art: 'stand', stand: s });
    expect((await pruefen(s)).ok).toBe(true);
  });
  it('viele Einheiten auf mehrere QR-Codes', async () => {
    const einheiten = ZEICHEN.slice(0, 80).map((z, i) => einheit({ id: `k${(i * 7919) % 99991}`, z: z.id, name: z.n, st: [String(i % 3), String(i % 5), String(i % 11)], za: new Date(Date.parse(T('08:00')) + i * 420000).toISOString() }));
    const s = await fertigstellen(neu({ einheiten }), T('09:00'));
    const qr = qrInhalte(s);
    expect(qr.length).toBeGreaterThan(1);
    const sammler = new TeileSammler();
    let fertig: Stand | undefined;
    for (const c of [...qr].reverse()) {
      const g = lesen(c);
      if (g.art === 'teil') fertig = sammler.hinzu(g.teil).stand ?? fertig;
    }
    expect(fertig).toEqual(s);
  });
  it('Datei', async () => {
    const u = neu();
    await fertigstellen(u, T('09:00'));
    expect(dateiLesen(dateiInhalt([{ ...u, eingelesen: true }]))[0]).toEqual(u);
    expect(() => dateiLesen('{}')).toThrow('Keine Datei');
  });
});

describe('PDF', () => {
  it('ist A4 hoch, enthält die Daten und ist reproduzierbar', async () => {
    const s = await fertigstellen(neu(), T('09:00'));
    const a = await pdfErzeugen(s);
    expect(a.blaetter).toBe(1);
    expect([SEITE.b, SEITE.h]).toEqual([595.28, 841.89]);
    expect(dateiLesen((await datenAuslesen(a.bytes, PDF_DATEN_KRAEFTE)) ?? '')[0]?.staende).toEqual([s]);
    expect(Buffer.from((await pdfErzeugen(s)).bytes).equals(Buffer.from(a.bytes))).toBe(true);
  });
  it('leerer Vordruck, Arbeitsstand und Folgeblätter', async () => {
    expect((await pdfErzeugen(arbeitsstand(neu({ einsatz: '', einheiten: [] })))).blaetter).toBe(1);
    const viele = neu({ einheiten: Array.from({ length: 30 }, (_, i) => einheit({ id: `n${i}`, name: 'Sehr lange Bezeichnung '.repeat(3), bemerkung: '🚒 '.repeat(20) })) });
    const r = await pdfErzeugen(arbeitsstand(viele), T('09:00'));
    expect(r.blaetter).toBeGreaterThan(1);
    const ein = dateiLesen((await datenAuslesen(r.bytes, PDF_DATEN_KRAEFTE)) ?? '')[0];
    expect(ein?.einheiten).toEqual(viele.einheiten);
    expect(ein?.staende).toEqual([]);
  });
  it('trennt lange Wörter möglichst am Bindestrich', () => {
    expect(umbrechen('FGr Wasserschaden-Pumpen', 18, (x) => x.length, 1)).toEqual(['FGr', 'Wasserschaden-', 'Pumpen']);
    expect(umbrechen('ABCDEFGH', 3, (x) => x.length, 1)).toEqual(['ABC', 'DEF', 'GH']);
  });
  it('Dateiname', async () => {
    const s = await fertigstellen(neu({ einsatz: 'Hochwasser / Süd' }), T('09:00'));
    expect(dateiName(s, '.pdf')).toMatch(/^Kraefteuebersicht_Hochwasser-Süd_Stand1_16\d{4}DEZ26\.pdf$/);
  });
});

describe('Taktische Zeichen', () => {
  it('jedes Zeichen ist vollständig und eindeutig', () => {
    expect(new Set(ZEICHEN.map((z) => z.id)).size).toBe(ZEICHEN.length);
    for (const z of ZEICHEN) {
      expect(z.f.length, z.id).toBeGreaterThan(0);
      for (const [d, f, l, , a] of z.f) {
        for (const p of a ? [d, a] : [d]) expect(p, z.id).toMatch(/^M[-\d. MLCZ]+$/);
        for (const c of [f, l]) expect(c, z.id).toMatch(/^(#[0-9A-F]{6})?$/);
      }
      expect(z.b[2] > z.b[0] && z.b[3] > z.b[1], z.id).toBe(true);
    }
  });
  it('nur Einheiten und Personen, keine Betroffenen', () => {
    expect(KATEGORIEN.every((k) => /(Einheiten|Personen)$/.test(k))).toBe(true);
    expect(zeichen('Personen/Verletzte_Person')).toBeNull();
    expect(zeichenSvg(ZEICHEN[0] as (typeof ZEICHEN)[number])).toContain('<path');
  });
  it('keine 1. und 2. Bergungsgruppe, keine FGr Beleuchtung und keine Führungskräfte davon, die Bergungsgruppe bleibt', () => {
    expect(ZEICHEN.filter((z) => /\/[12]\._Bergungsgruppe|_B_[12]$|Beleuchtung|_Bel$/.test(z.id))).toEqual([]);
    expect(suchen('bergungsgruppe', 'THW_Einheiten').map((z) => z.n)).toEqual(['Bergungsgruppe', 'Bergungsgruppe ASH', 'Bergungsgruppe EGS']);
  });
  it('jedes Zeichen lässt sich in die PDF zeichnen', async () => {
    const einheiten = ZEICHEN.map((z, i) => einheit({ id: `z${i}`, z: z.id, name: z.n }));
    expect((await pdfErzeugen(arbeitsstand(neu({ einheiten })))).blaetter).toBeGreaterThan(5);
  });
  it('Suche', () => {
    expect(suchen('zugtrupp', 'THW_Einheiten')[0]?.id).toBe('THW_Einheiten/Zugtrupp');
    expect(suchen('löschzug', 'THW_Einheiten')[0]?.id).toBe('Feuerwehr_Einheiten/Löschzug');
    expect(suchen('', 'Zoll_Einheiten')).toHaveLength(1);
  });
});

describe('Fremde Daten', () => {
  it('werden in Form gebracht', () => {
    expect(normalisieren({})).toBeNull();
    const u = normalisieren({ id: 'x', einheiten: [{ spalte: 'q', za: 'quatsch', st: ['<b>', '12345', 4] }, null, 'x'], staende: [{ ueb: 'andere', h: 'a' }, { ueb: 'x' }] });
    expect(u?.einheiten).toHaveLength(1);
    expect(u?.einheiten[0]).toMatchObject({ spalte: 'a', za: '', st: ['', '123', '4'] });
    expect(u?.staende).toEqual([]);
  });
});

describe('Übergabe an die Führungsharke', () => {
  it('nimmt Antworten nur von deren Adressen an', () => {
    expect(HARKE_ADRESSE).toBe('https://fuehrungsharke.tz-lehrte.de/');
    expect(harkeHerkunftErlaubt('https://fuehrungsharke.tz-lehrte.de')).toBe(true);
    for (const o of ['https://example.org', 'http://fuehrungsharke.tz-lehrte.de', 'https://lagekarte.tz-lehrte.de', 'null']) expect(harkeHerkunftErlaubt(o), o).toBe(false);
  });
});
