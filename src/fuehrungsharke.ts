// Übergabe der Einheiten an die App „Führungsharke“ (tz-app-fuehrungsharke) auf demselben Gerät (Issue #7).
//
// Gleicher Ablauf wie bei der Lagekarte (lagekarte.ts):
//   1. Hier wird die Führungsharke in einem neuen Tab mit „#kraefteuebersicht-empfang“ geöffnet.
//   2. Die Führungsharke meldet sich mit { art: 'tz-fuehrungsharke-bereit' }.
//   3. Hier wird die PDF (mit eingebetteten Daten „tz-kraefteuebersicht.json“) geschickt: { art: 'tz-kraefteuebersicht', name, pdf }.
//   4. Die Führungsharke zeigt die Einheiten zur Auswahl und antwortet mit { art: 'tz-fuehrungsharke-ergebnis', ok, text }.
// Es werden nur Nachrichten des geöffneten Fensters und von bekannten Adressen angenommen.
//
// Ist die Führungsharke bereits in einem Tab geöffnet, gehen die Einheiten über deren Brücke (unsichtbares iframe „bruecke.html“) dorthin:
//   hier → Brücke: { art: 'tz-fuehrungsharke-suchen' } | { art: 'tz-kraefteuebersicht', pdf }
//   Brücke → hier: { art: 'tz-fuehrungsharke-bruecke-bereit' } | { art: 'tz-fuehrungsharke-tabs', tabs } | { art: 'tz-fuehrungsharke-ergebnis', ok, text } | { art: 'tz-fuehrungsharke-keiner' }

/** VITE_HARKE_ADRESSE: andere Adresse für einen lokalen Test */
const ADRESSE_TEST = ((import.meta.env.VITE_HARKE_ADRESSE as string | undefined) ?? '').trim();

export const HARKE_ADRESSE = ADRESSE_TEST || 'https://fuehrungsharke.tz-lehrte.de/';

/** Adressen, unter denen die Führungsharke läuft */
export function harkeHerkunftErlaubt(origin: string): boolean {
  if (origin === new URL(HARKE_ADRESSE).origin) return true;
  if (origin === 'https://fuehrungsharke.tz-lehrte.de' || origin === 'https://lukas2138.github.io') return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

export interface HarkeErgebnis {
  ok: boolean;
  text: string;
}

/**
 * Öffnet die Führungsharke und übergibt die PDF. `fenster` muss direkt im Klick geöffnet worden sein
 * (sonst blockiert der Browser das Pop-up); die PDF darf danach noch erzeugt werden.
 */
export function anHarkeUebergeben(fenster: Window, pdf: Promise<{ name: string; bytes: Uint8Array }>, wartezeit = 30000): Promise<HarkeErgebnis> {
  return new Promise((ok, fehler) => {
    let gesendet = false;
    const ende = (): void => {
      window.removeEventListener('message', empfang);
      clearTimeout(uhr);
      clearInterval(zu);
    };
    const uhr = setTimeout(() => {
      ende();
      fehler(new Error('Die Führungsharke hat nicht geantwortet. Bitte dort die PDF über „⤒ Aus Kräfteübersicht übernehmen“ einlesen.'));
    }, wartezeit);
    const zu = setInterval(() => {
      if (fenster.closed) {
        ende();
        fehler(new Error('Das Fenster der Führungsharke wurde geschlossen.'));
      }
    }, 500);
    const empfang = (ev: MessageEvent): void => {
      if (ev.source !== fenster || !harkeHerkunftErlaubt(ev.origin)) return;
      const d = ev.data as { art?: string; ok?: boolean; text?: string } | null;
      if (d?.art === 'tz-fuehrungsharke-bereit' && !gesendet) {
        gesendet = true;
        pdf.then(
          ({ name, bytes }) => fenster.postMessage({ art: 'tz-kraefteuebersicht', name, pdf: bytes }, ev.origin),
          (e: unknown) => {
            ende();
            fehler(e instanceof Error ? e : new Error(String(e)));
          }
        );
      }
      if (d?.art === 'tz-fuehrungsharke-ergebnis') {
        ende();
        ok({ ok: !!d.ok, text: String(d.text ?? '') });
      }
    };
    window.addEventListener('message', empfang);
  });
}

/** Name des Führungsharke-Tabs, den diese App öffnet – ein zweites „An Führungsharke übergeben“ verwendet ihn wieder. */
export const HARKE_FENSTER = 'tz-fuehrungsharke';

export interface HarkeTab {
  einsatz: string;
  aktiv: number;
}

/** Verbindung zu bereits geöffneten Führungsharke-Tabs über die Brücke. */
export class HarkeBruecke {
  private rahmen: HTMLIFrameElement | null = null;
  private bereit = false;
  private herkunft = '';
  private offen: ((r: HarkeErgebnis | null) => void) | null = null;
  /** zuletzt bekannte offene Führungsharke-Tabs */
  tabs: HarkeTab[] = [];

  constructor(private readonly geaendert: () => void = () => undefined) {
    if (typeof document === 'undefined') return;
    window.addEventListener('message', this.empfang);
    const f = document.createElement('iframe');
    f.src = new URL('bruecke.html', HARKE_ADRESSE).href;
    f.hidden = true;
    f.tabIndex = -1;
    f.setAttribute('aria-hidden', 'true');
    f.title = 'Verbindung zur Führungsharke';
    document.body.appendChild(f);
    this.rahmen = f;
    // Liste aktuell halten, wenn die Seite wieder in den Vordergrund kommt
    window.addEventListener('focus', () => this.suchen());
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && this.suchen());
  }

  /** Ist ein Führungsharke-Tab bekannt? */
  get vorhanden(): boolean {
    return this.bereit && this.tabs.length > 0;
  }

  suchen(): void {
    if (this.bereit) this.rahmen?.contentWindow?.postMessage({ art: 'tz-fuehrungsharke-suchen' }, this.herkunft);
  }

  /** PDF an den zuletzt genutzten offenen Führungsharke-Tab; null, wenn keiner (mehr) antwortet. */
  senden(pdf: Uint8Array): Promise<HarkeErgebnis | null> {
    const ziel = this.rahmen?.contentWindow;
    if (!this.bereit || !ziel) return Promise.resolve(null);
    this.offen?.(null);
    return new Promise((ok) => {
      const uhr = setTimeout(() => this.fertig(null), 8000);
      this.offen = (r) => {
        clearTimeout(uhr);
        ok(r);
      };
      ziel.postMessage({ art: 'tz-kraefteuebersicht', pdf }, this.herkunft);
    });
  }

  private fertig(r: HarkeErgebnis | null): void {
    const f = this.offen;
    this.offen = null;
    f?.(r);
  }

  private readonly empfang = (ev: MessageEvent): void => {
    if (!this.rahmen || ev.source !== this.rahmen.contentWindow || !harkeHerkunftErlaubt(ev.origin)) return;
    const d = ev.data as { art?: string; tabs?: unknown; ok?: unknown; text?: unknown } | null;
    switch (d?.art) {
      case 'tz-fuehrungsharke-bruecke-bereit':
        this.bereit = true;
        this.herkunft = ev.origin;
        this.suchen();
        break;
      case 'tz-fuehrungsharke-tabs':
        this.tabs = Array.isArray(d.tabs)
          ? (d.tabs as Record<string, unknown>[]).map((t) => ({ einsatz: String(t.einsatz ?? ''), aktiv: Number(t.aktiv) || 0 }))
          : [];
        this.geaendert();
        break;
      case 'tz-fuehrungsharke-ergebnis':
        this.fertig({ ok: !!d.ok, text: String(d.text ?? '') });
        break;
      case 'tz-fuehrungsharke-keiner':
        this.tabs = [];
        this.geaendert();
        this.fertig(null);
        break;
    }
  };
}
