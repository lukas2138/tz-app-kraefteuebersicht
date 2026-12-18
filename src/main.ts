import './style.css';
import { PDF_DATEN_KRAEFTE, TeileSammler, dateiInhalt, dateiLesen, linkFuer, lesen, qrInhalte, type Teil } from './codec';
import { empfangen, scannerAdresse, scannerKennungAusAdresse, verbinden, type Empfaenger, type Sender } from './fernscanner';
import { HARKE_ADRESSE, HARKE_FENSTER, HarkeBruecke, anHarkeUebergeben } from './fuehrungsharke';
import { lagekarteGeraet } from './geraete';
import { LAGEKARTE_ADRESSE, LAGEKARTE_FENSTER, LagekarteBruecke, anLagekarteUebergeben } from './lagekarte';
import { dateiName, pdfErzeugen } from './pdf';
import { datenAuslesen } from './pdfdaten';
import { EEB_DATEI, bogenLesen } from './erfassungsbogen';
import { einheitAusBogen, schonVorhanden } from './erfassungsbogen-einheit';
import { ErfassungsbogenSammler, istErfassungsbogenCode } from './erfassungsbogen-qr';
import { herunterladen, qrPdf, qrPngSpeichern, qrSvg } from './qr';
import { KameraLeser, codeAusDatei, kameraVerfuegbar } from './qrleser';
import * as speicher from './speicher';
import './thema';
import { SPALTEN, SPALTE_NAME, staerkeZahl, type Einheit, type Spalte, type Stand, type Uebersicht } from './typen';
import {
  alsUebersicht, arbeitsstand, einsatzName, fertigstellen, naechsteNr, passenderStand, pruefen, staerkeSumme, staerkeTeile, standName, verschieben, zeitZeilen,
  zusammenfuehren, type StaerkeTeile,
} from './uebersicht';
import { KATEGORIEN, kategorieName, suchen, zeichen, zeichenSvg } from './zeichen';
import { datumTaktisch, klartext, taktisch } from './zeit';

// ---------- Hilfen ----------

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Element #${id} fehlt`);
  return el as T;
}

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (z) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[z] ?? z);

let toastZeit = 0;
function melden(text: string, dauer = 3500): void {
  const m = $('toast');
  m.textContent = text;
  m.classList.add('sichtbar');
  clearTimeout(toastZeit);
  toastZeit = window.setTimeout(() => m.classList.remove('sichtbar'), dauer);
}

function fehler(e: unknown): void {
  melden(e instanceof Error ? e.message : String(e), 6000);
}

/** Führt eine Aktion aus, sperrt dabei den Knopf und meldet Fehler. */
async function mitKnopf(knopf: HTMLButtonElement, f: () => Promise<void>): Promise<void> {
  if (knopf.disabled) return;
  knopf.disabled = true;
  try {
    await f();
  } catch (e) {
    fehler(e);
  } finally {
    knopf.disabled = false;
  }
}

/** ISO → Wert für <input type="datetime-local"> (Ortszeit) */
function alsLokal(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const z = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
}

function vonLokal(wert: string): string {
  if (!wert) return '';
  const d = new Date(wert);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

const AKTIV_SCHLUESSEL = 'tz-kraefteuebersicht-aktiv';
const KATEGORIE_SCHLUESSEL = 'tz-kraefteuebersicht-kategorie';

// ---------- Zustand ----------

let aktiv: Uebersicht;
/** Prüfsumme des angezeigten Standes; leer = Arbeitsstand */
let ansicht = '';
let renderLauf = 0;

const einsatzFeld = $<HTMLInputElement>('f-einsatz');

/** festgeschriebener Stand, der gerade angezeigt wird (null = Arbeitsstand) */
const gezeigterStand = (): Stand | null => aktiv.staende.find((s) => s.h === ansicht) ?? null;
/** Stand für Link, QR-Code und Lagekarte: der angezeigte oder der, der dem Arbeitsstand unverändert entspricht */
const fertigerStand = (): Stand | null => gezeigterStand() ?? passenderStand(aktiv);
/** Inhalt für PDF und Druck */
const ausgabe = (): Stand => fertigerStand() ?? arbeitsstand(aktiv);

const staerkeHtml = (t: StaerkeTeile | null): string => (t ? `${t.vorn}<u>${t.gesamt}</u>` : '');

// ---------- Liste ----------

function listeRendern(): void {
  const ul = $('uebersichten');
  const liste = speicher.alle().sort((a, b) => (b.geaendert ?? b.erstellt).localeCompare(a.geaendert ?? a.erstellt));
  ul.innerHTML = '';
  for (const u of liste) {
    const li = document.createElement('li');
    const n = u.einheiten.length;
    const letzter = u.staende.at(-1);
    li.innerHTML = `<button class="eintrag-liste${u.id === aktiv.id ? ' aktiv' : ''}">
        <span class="liste-symbol${n ? '' : ' zu'}" title="Anzahl der Einheiten">${n}</span>
        <span class="liste-text"><strong>${esc(einsatzName(u))}</strong>
        <small>${letzter ? `Stand ${esc(letzter.nr)} · ${taktisch(letzter.zeit)}` : 'Noch kein Stand'}</small></span>
      </button>`;
    li.querySelector('button')?.addEventListener('click', () => {
      laden(u.id);
      document.body.classList.remove('liste-offen');
    });
    ul.appendChild(li);
  }
}

// ---------- Laden / Anzeigen ----------

function laden(id: string, stand = ''): void {
  const u = speicher.hole(id);
  if (!u) return;
  aktiv = u;
  ansicht = stand;
  localStorage.setItem(AKTIV_SCHLUESSEL, id);
  render();
}

const NACHBARN: Readonly<Record<Spalte, readonly [Spalte | null, Spalte | null]>> = { a: [null, 'm'], m: ['a', 'e'], e: ['m', null] };

function einheitHtml(e: Einheit, fest: boolean): string {
  const z = zeichen(e.z);
  const st = staerkeTeile(e.st);
  const [zurueck, weiter] = NACHBARN[e.spalte];
  const name = e.name.trim() || z?.n || 'Einheit';
  const schieber = (ziel: Spalte | null, pfeil: string): string =>
    ziel ? `<button class="knopf klein" data-nach="${ziel}" aria-label="${esc(name)}: nach ${SPALTE_NAME[ziel]}">${pfeil === '‹' ? '‹ ' : ''}${SPALTE_NAME[ziel]}${pfeil === '›' ? ' ›' : ''}</button>` : '';
  return `<li class="einheit" data-id="${esc(e.id)}">
      <${fest ? 'div' : 'button type="button" data-bearbeiten title="Bearbeiten"'} class="einheit-inhalt">
        <span class="einheit-zeichen">${z ? `<span class="zeichen-bild">${zeichenSvg(z, true)}</span>` : ''}${st ? `<span class="staerke">${staerkeHtml(st)}</span>` : ''}</span>
        <span class="einheit-text"><strong>${esc(name)}</strong>
          ${e.herkunft.trim() ? `<span>${esc(e.herkunft)}</span>` : ''}
          ${zeitZeilen(e).map(([n, t]) => `<small>${n} ${t}</small>`).join('')}
          ${e.bemerkung.trim() ? `<span class="einheit-bemerkung">${esc(e.bemerkung)}</span>` : ''}
        </span>
      </${fest ? 'div' : 'button'}>
      ${fest ? '' : `<div class="einheit-knoepfe">${schieber(zurueck, '‹')}${schieber(weiter, '›')}</div>`}
    </li>`;
}

function tafelRendern(): void {
  const stand = gezeigterStand();
  const einheiten = (stand ?? aktiv).einheiten;
  for (const sp of SPALTEN) {
    const el = document.querySelector<HTMLElement>(`.spalte[data-spalte="${sp}"]`);
    if (!el) continue;
    const liste = einheiten.filter((e) => e.spalte === sp);
    const summe = staerkeSumme(einheiten, sp);
    (el.querySelector('.spalte-summe') as HTMLElement).innerHTML = summe ? `Stärke: ${staerkeHtml(summe)}` : '';
    (el.querySelector('.einheiten') as HTMLElement).innerHTML = liste.map((e) => einheitHtml(e, !!stand)).join('') || '<li class="leer">Keine Einheiten.</li>';
    (el.querySelector('[data-neu]') as HTMLElement).hidden = !!stand;
  }
  $('btn-eeb').hidden = !!stand;
}

function render(): void {
  const stand = gezeigterStand();
  if (!stand) ansicht = '';
  const fest = !!stand;
  if (document.activeElement !== einsatzFeld || fest) einsatzFeld.value = (stand ?? aktiv).einsatz;
  einsatzFeld.readOnly = fest;

  $<HTMLSelectElement>('f-stand').innerHTML =
    '<option value="">Arbeitsstand</option>' +
    [...aktiv.staende].reverse().map((s) => `<option value="${esc(s.h)}">Stand ${esc(s.nr)} · ${taktisch(s.zeit)}</option>`).join('');
  $<HTMLSelectElement>('f-stand').value = ansicht;
  $('stand-hinweis').hidden = !fest;
  $('herkunft').hidden = !aktiv.eingelesen;
  $('aktionen-entwurf').hidden = fest;
  tafelRendern();
  standRendern();
  void pruefungAnzeigen(++renderLauf);
}

/** Anzeigen, die sich bei jeder Änderung des Arbeitsstandes ändern */
function standRendern(): void {
  const stand = gezeigterStand();
  const fertig = fertigerStand();
  const stEl = $('stand');
  stEl.textContent = stand ? `Stand ${stand.nr}` : 'Arbeitsstand';
  stEl.className = 'marke' + (stand ? ' ende' : ' grau');
  stEl.title = stand ? klartext(stand.zeit) : '';
  $('fertig-hinweis').textContent = fertig
    ? `Entspricht Stand ${fertig.nr} (${taktisch(fertig.zeit)}).`
    : aktiv.staende.length
      ? 'Seit dem letzten Stand geändert. Fertigstellen schreibt den jetzigen Stand fest.'
      : 'Schreibt den jetzigen Stand mit Datum und Uhrzeit fest. Danach kann weitergearbeitet werden.';
  $<HTMLButtonElement>('btn-fertig').disabled = !aktiv.einheiten.length;
  const teilen = $<HTMLButtonElement>('btn-teilen');
  teilen.disabled = !fertig;
  teilen.title = fertig ? '' : ERST_FERTIG;
  harkeKnopfZeigen();
  karteKnopfZeigen();
  teilenVorbereiten();
  listeRendern();
}

async function pruefungAnzeigen(lauf: number): Promise<void> {
  const el = $('pruef');
  const stand = gezeigterStand();
  el.hidden = true;
  if (!stand) return;
  let text: string;
  let ok = false;
  try {
    const r = await pruefen(stand);
    ok = r.ok;
    text = r.ok ? '✓ Prüfsumme in Ordnung' : `⚠ ${r.grund}`;
  } catch (e) {
    text = '⚠ ' + (e instanceof Error ? e.message : String(e));
  }
  if (lauf !== renderLauf) return;
  el.hidden = false;
  el.textContent = text;
  el.className = ok ? 'marke' : 'marke warn';
  el.title = `Prüfsumme ${stand.h}`;
}

// ---------- Bearbeiten (nur Arbeitsstand) ----------

function aendern(f: (u: Uebersicht) => void, tafel = true): void {
  if (gezeigterStand()) return;
  f(aktiv);
  speicher.speichere(aktiv);
  if (tafel) tafelRendern();
  standRendern();
}

einsatzFeld.addEventListener('input', () => aendern((u) => (u.einsatz = einsatzFeld.value), false));
$<HTMLSelectElement>('f-stand').addEventListener('change', () => {
  ansicht = $<HTMLSelectElement>('f-stand').value;
  render();
});
$('btn-arbeitsstand').addEventListener('click', () => {
  ansicht = '';
  render();
});

$('tafel').addEventListener('click', (ev) => {
  const ziel = ev.target as HTMLElement;
  const neu = ziel.closest<HTMLElement>('[data-neu]');
  if (neu) {
    einheitOeffnen(verschieben(speicher.leereEinheit('a'), neu.dataset.neu as Spalte), true);
    zeichenOeffnen();
    return;
  }
  const id = ziel.closest<HTMLElement>('.einheit')?.dataset.id;
  const e = aktiv.einheiten.find((x) => x.id === id);
  if (!e || gezeigterStand()) return;
  const nach = ziel.closest<HTMLElement>('[data-nach]')?.dataset.nach as Spalte | undefined;
  if (nach) {
    // ans Ende der neuen Spalte
    aendern((u) => (u.einheiten = [...u.einheiten.filter((x) => x.id !== e.id), verschieben(e, nach)]));
    melden(`${e.name.trim() || 'Einheit'}: ${SPALTE_NAME[nach]}.`);
  } else if (ziel.closest('[data-bearbeiten]')) einheitOeffnen(e, false);
});

// ---------- Einheit bearbeiten ----------

const dlgEinheit = $<HTMLDialogElement>('dlg-einheit');
const eh = {
  name: $<HTMLInputElement>('eh-name'),
  spalte: $<HTMLSelectElement>('eh-spalte'),
  st: [0, 1, 2].map((i) => $<HTMLInputElement>(`eh-st${i}`)),
  herkunft: $<HTMLInputElement>('eh-herkunft'),
  za: $<HTMLInputElement>('eh-za'),
  zm: $<HTMLInputElement>('eh-zm'),
  ze: $<HTMLInputElement>('eh-ze'),
  bemerkung: $<HTMLTextAreaElement>('eh-bemerkung'),
};
let entwurf: Einheit = speicher.leereEinheit('a');
let entwurfNeu = false;

function zeitenZeigen(): void {
  for (const f of ['za', 'zm', 'ze'] as const) eh[f].value = alsLokal(entwurf[f]);
}
function zeichenZeigen(): void {
  const z = zeichen(entwurf.z);
  $('eh-zeichen').innerHTML = z ? zeichenSvg(z) : '<span>Zeichen wählen</span>';
  $('eh-zeichen').setAttribute('aria-label', z ? `Zeichen: ${z.n} – ändern` : 'Zeichen wählen');
}
function staerkeZeigen(): void {
  $('eh-st').innerHTML = staerkeHtml(staerkeTeile(entwurf.st)) || '–';
}

function einheitOeffnen(e: Einheit, neu: boolean): void {
  entwurf = structuredClone(e);
  entwurfNeu = neu;
  $('eh-titel').textContent = neu ? 'Einheit hinzufügen' : 'Einheit bearbeiten';
  $('eh-entfernen').hidden = neu;
  eh.name.value = e.name;
  eh.spalte.value = e.spalte;
  eh.st.forEach((f, i) => (f.value = e.st[i] ?? ''));
  eh.herkunft.value = e.herkunft;
  eh.bemerkung.value = e.bemerkung;
  zeitenZeigen();
  zeichenZeigen();
  staerkeZeigen();
  dlgEinheit.showModal();
}

eh.name.addEventListener('input', () => (entwurf.name = eh.name.value));
eh.herkunft.addEventListener('input', () => (entwurf.herkunft = eh.herkunft.value));
eh.bemerkung.addEventListener('input', () => (entwurf.bemerkung = eh.bemerkung.value));
eh.st.forEach((f, i) =>
  f.addEventListener('input', () => {
    f.value = staerkeZahl(f.value);
    entwurf.st[i] = f.value;
    staerkeZeigen();
  })
);
for (const f of ['za', 'zm', 'ze'] as const) eh[f].addEventListener('change', () => (entwurf[f] = vonLokal(eh[f].value)));
eh.spalte.addEventListener('change', () => {
  entwurf = verschieben(entwurf, eh.spalte.value as Spalte);
  zeitenZeigen();
});
$('eh-abbrechen').addEventListener('click', () => dlgEinheit.close());
$('eh-entfernen').addEventListener('click', () => {
  const id = entwurf.id;
  aendern((u) => (u.einheiten = u.einheiten.filter((x) => x.id !== id)));
  dlgEinheit.close();
  melden('Einheit entfernt.');
});
$<HTMLFormElement>('eh-form').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const e = entwurf;
  for (const f of ['name', 'herkunft', 'bemerkung'] as const) e[f] = e[f].trim();
  if (!e.name) e.name = zeichen(e.z)?.n ?? '';
  if (!e.name) {
    melden('Bitte ein Zeichen wählen oder eine Bezeichnung eintragen.', 5000);
    eh.name.focus();
    return;
  }
  aendern((u) => {
    const alt = u.einheiten.find((x) => x.id === e.id);
    // in derselben Spalte bleibt der Platz erhalten, sonst ans Ende der neuen Spalte
    if (alt && alt.spalte === e.spalte) u.einheiten = u.einheiten.map((x) => (x.id === e.id ? e : x));
    else u.einheiten = [...u.einheiten.filter((x) => x.id !== e.id), e];
  });
  dlgEinheit.close();
});

// ---------- Zeichenauswahl ----------

const dlgZeichen = $<HTMLDialogElement>('dlg-zeichen');
const zSuche = $<HTMLInputElement>('z-suche');
const zKategorie = $<HTMLSelectElement>('z-kategorie');
zKategorie.innerHTML = '<option value="">Alle Kategorien</option>' + KATEGORIEN.map((k) => `<option value="${esc(k)}">${esc(kategorieName(k))}</option>`).join('');
{
  const k = localStorage.getItem(KATEGORIE_SCHLUESSEL);
  zKategorie.value = k !== null && (k === '' || KATEGORIEN.includes(k)) ? k : (KATEGORIEN[0] ?? '');
}

function rasterRendern(): void {
  $('z-raster').innerHTML =
    suchen(zSuche.value, zKategorie.value)
      .map((z) => `<button type="button" class="zeichen-wahl" data-id="${esc(z.id)}" title="${esc(z.n)} (${esc(kategorieName(z.k))})">${zeichenSvg(z)}<span>${esc(z.n)}</span></button>`)
      .join('') || '<p class="leer">Kein Zeichen gefunden.</p>';
  $('z-raster').scrollTop = 0;
}

function zeichenOeffnen(): void {
  zSuche.value = '';
  rasterRendern();
  dlgZeichen.showModal();
  // auf dem Handy nicht gleich die Tastatur öffnen
  if (!matchMedia('(pointer: coarse)').matches) zSuche.focus();
}

function zeichenSetzen(id: string): void {
  // Die Bezeichnung folgt dem Zeichen, solange sie nicht von Hand geändert wurde
  if (!entwurf.name.trim() || entwurf.name === zeichen(entwurf.z)?.n) entwurf.name = eh.name.value = zeichen(id)?.n ?? '';
  entwurf.z = id;
  zeichenZeigen();
  dlgZeichen.close();
  if (entwurfNeu && !matchMedia('(pointer: coarse)').matches) eh.name.select();
}

$('eh-zeichen').addEventListener('click', zeichenOeffnen);
let sucheZeit = 0;
zSuche.addEventListener('input', () => {
  clearTimeout(sucheZeit);
  sucheZeit = window.setTimeout(rasterRendern, 120);
});
zKategorie.addEventListener('change', () => {
  localStorage.setItem(KATEGORIE_SCHLUESSEL, zKategorie.value);
  rasterRendern();
});
$('z-raster').addEventListener('click', (ev) => {
  const id = (ev.target as HTMLElement).closest<HTMLElement>('.zeichen-wahl')?.dataset.id;
  if (id) zeichenSetzen(id);
});
$('z-ohne').addEventListener('click', () => zeichenSetzen(''));

// ---------- Fertigstellen ----------

function fertigOeffnen(): void {
  $('fertig-name').textContent = einsatzName(aktiv);
  $('fertig-nr').textContent = naechsteNr(aktiv);
  $<HTMLInputElement>('fertig-zeit').value = '';
  $<HTMLDialogElement>('dlg-fertig').showModal();
}

async function fertigAusfuehren(): Promise<void> {
  const kopie = structuredClone(aktiv);
  const stand = await fertigstellen(kopie, vonLokal($<HTMLInputElement>('fertig-zeit').value));
  aktiv = kopie;
  speicher.speichere(aktiv);
  $<HTMLDialogElement>('dlg-fertig').close();
  render();
  melden(`Stand ${stand.nr} fertiggestellt (${taktisch(stand.zeit)}) – jetzt weitergeben: PDF oder Link & QR-Code.`, 6000);
}

$('btn-uebernehmen').addEventListener('click', () => {
  const s = gezeigterStand();
  if (!s) return;
  $('ueb-name').textContent = standName(s);
  $('ueb-warnung').textContent = passenderStand(aktiv) || !aktiv.einheiten.length
    ? 'Der jetzige Arbeitsstand ist als Stand festgeschrieben und geht nicht verloren.'
    : 'Achtung: Der jetzige Arbeitsstand ist nicht festgeschrieben und geht dabei verloren.';
  $('ueb-warnung').classList.toggle('teilen-warnung', !passenderStand(aktiv) && !!aktiv.einheiten.length);
  $<HTMLDialogElement>('dlg-uebernehmen').showModal();
});
$('ueb-abbrechen').addEventListener('click', () => $<HTMLDialogElement>('dlg-uebernehmen').close());
$('ueb-ok').addEventListener('click', () => {
  const s = gezeigterStand();
  $<HTMLDialogElement>('dlg-uebernehmen').close();
  if (!s) return;
  ansicht = '';
  aktiv.einsatz = s.einsatz;
  aktiv.einheiten = structuredClone(s.einheiten);
  speicher.speichere(aktiv);
  render();
  melden(`Stand ${s.nr} ist jetzt der Arbeitsstand.`);
});

// ---------- PDF ----------

async function pdfBlob(s = ausgabe(), jetzt = new Date()): Promise<Blob> {
  const r = await pdfErzeugen(s, aktiv.geaendert, jetzt);
  return new Blob([r.bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
}

// Teilen über das Teilen-Menü des Geräts (Web Share API): navigator.share() muss unmittelbar aus dem Klick
// heraus aufgerufen werden – deshalb wird die PDF vorab im Hintergrund erzeugt.
const teilenMoeglich = typeof navigator.share === 'function' && typeof navigator.canShare === 'function';
const pdfTeilbar = ((): boolean => {
  if (!teilenMoeglich) return false;
  try {
    return navigator.canShare({ files: [new File(['%PDF'], 'test.pdf', { type: 'application/pdf' })] });
  } catch {
    return false;
  }
})();

const standSchluessel = (): string => `${aktiv.id}:${aktiv.geaendert ?? ''}:${ausgabe().h}`;
let fertigePdf: { schluessel: string; blob: Blob; name: string; minute: string } | null = null;
let teilenZeit = 0;

function teilenVorbereiten(): void {
  if (!pdfTeilbar) return;
  clearTimeout(teilenZeit);
  teilenZeit = window.setTimeout(() => {
    const schluessel = standSchluessel();
    const jetzt = new Date();
    const s = ausgabe();
    // Beim Arbeitsstand steht die Uhrzeit in der PDF
    const minute = s.h ? '' : taktisch(jetzt);
    if (fertigePdf?.schluessel === schluessel && fertigePdf.minute === minute) return;
    const name = dateiName(s, '.pdf', jetzt);
    pdfBlob(s, jetzt)
      .then((blob) => {
        if (standSchluessel() === schluessel) fertigePdf = { schluessel, blob, name, minute };
      })
      .catch(() => undefined);
  }, 400);
}

// Uhrzeit der vorbereiteten PDF aktuell halten
const teilenAuffrischen = (): void => {
  if (document.visibilityState === 'visible' && !ausgabe().h) teilenVorbereiten();
};
if (pdfTeilbar) {
  setInterval(teilenAuffrischen, 15_000);
  document.addEventListener('visibilitychange', teilenAuffrischen);
}

function pdfTeilen(): Promise<void> {
  if (fertigePdf?.schluessel === standSchluessel()) {
    const { blob: bereit, name } = fertigePdf;
    const datei = new File([bereit], name, { type: 'application/pdf' });
    // ohne vorheriges await – sonst verfällt die Nutzeraktion
    return navigator.share({ files: [datei], title: `Kräfteübersicht ${aktiv.einsatz}`.trim() }).catch((e: unknown) => {
      if ((e as Error).name === 'AbortError') return;
      herunterladen(bereit, name);
      melden('Teilen wurde vom Browser abgelehnt – PDF gespeichert.', 6000);
    });
  }
  const name = dateiName(ausgabe(), '.pdf');
  return pdfBlob().then((blob) => {
    herunterladen(blob, name);
    melden('Die PDF war noch nicht fertig vorbereitet – sie wurde gespeichert.', 6000);
  });
}

// ---------- Link & QR ----------

const ERST_FERTIG = 'Bitte zuerst fertigstellen – weitergegeben wird ein festgeschriebener Stand.';
let qrStand: Stand | null = null;
let qrCodes: string[] = [];
let qrIndex = 0;

function qrZeigen(): void {
  $('qr').innerHTML = qrSvg(qrCodes[qrIndex] ?? '');
  $('qr-blaettern').hidden = qrCodes.length < 2;
  $('qr-stand').textContent = `Code ${qrIndex + 1} von ${qrCodes.length}`;
}

function teilenOeffnen(): void {
  qrStand = fertigerStand();
  if (!qrStand) throw new Error(ERST_FERTIG);
  qrCodes = qrInhalte(qrStand);
  qrIndex = 0;
  $<HTMLTextAreaElement>('link').value = linkFuer(qrStand);
  $('teilen-umfang').textContent =
    `${standName(qrStand)}. ` + (qrCodes.length > 1 ? `QR-Code: verteilt auf ${qrCodes.length} Codes – alle nacheinander einlesen.` : 'QR-Code: der ganze Stand in einem Code.');
  qrZeigen();
  $<HTMLDialogElement>('dlg-teilen').showModal();
}

// ---------- Einlesen (Link, QR-Code, Datei) ----------

const istLeer = (u: Uebersicht): boolean => !u.einheiten.length && !u.staende.length && !u.einsatz.trim();

function uebernehmen(ein: Uebersicht): string {
  const r = zusammenfuehren(speicher.hole(ein.id), ein);
  const u = r.uebersicht;
  if (r.art === 'neu') u.eingelesen = true;
  speicher.speichere(u);
  // die leere Übersicht vom ersten Start wird nicht mehr gebraucht
  for (const e of speicher.alle()) if (e.id !== u.id && istLeer(e)) speicher.loesche(e.id);
  const name = `„${einsatzName(ein)}“`;
  const letzter = ein.staende.at(-1);
  // Weicht der Arbeitsstand hier ab, wird der eingelesene Stand angezeigt
  laden(u.id, r.art === 'behalten' && letzter ? letzter.h : '');
  switch (r.art) {
    case 'neu':
      return `Kräfteübersicht ${name} eingelesen.`;
    case 'uebernommen':
      return `Kräfteübersicht ${name} aktualisiert.`;
    case 'gleich':
      return `Kräfteübersicht ${name} ist auf diesem Gerät bereits aktuell.`;
    case 'behalten':
      return `${letzter ? `Stand ${letzter.nr} (${taktisch(letzter.zeit)}) ${r.neueStaende ? 'ergänzt' : 'ist schon vorhanden'}. ` : ''}Der Arbeitsstand auf diesem Gerät blieb unverändert.`;
  }
}

async function dateiEinlesen(datei: File): Promise<void> {
  const bytes = new Uint8Array(await datei.arrayBuffer());
  const istPdf = datei.type === 'application/pdf' || /\.pdf$/i.test(datei.name) || new TextDecoder().decode(bytes.subarray(0, 5)) === '%PDF-';
  let text: string | null;
  if (istPdf) {
    text = await datenAuslesen(bytes, PDF_DATEN_KRAEFTE);
    if (!text) throw new Error('Diese PDF enthält keine Kräfteübersicht (nur PDFs aus der App „Kräfteübersicht“ lassen sich einlesen).');
  } else text = new TextDecoder().decode(bytes);
  const liste = dateiLesen(text);
  const texte = liste.map(uebernehmen);
  melden(liste.length > 1 ? `${liste.length} Kräfteübersichten eingelesen.` : (texte[0] ?? ''), 7000);
}

// ---------- QR-Code einlesen ----------

const sammler = new TeileSammler();
const gefunden = new Map<string, Stand>();
const teilStand = new Map<string, string>();
const leser = new KameraLeser($<HTMLVideoElement>('qrl-video'), (t) => codeVerarbeiten(t));
let letzterCode = '';

function qrlStatus(text: string, istFehler = false): void {
  const s = $('qrl-status');
  s.textContent = text;
  s.classList.toggle('fehler', istFehler);
}

function qrlListe(): void {
  const ul = $('qrl-liste');
  ul.innerHTML = '';
  for (const [, t] of teilStand) ul.insertAdjacentHTML('beforeend', `<li>▦ <span>${esc(t)}</span></li>`);
  for (const s of gefunden.values()) ul.insertAdjacentHTML('beforeend', `<li>✓ <span>${esc(standName(s))}</span></li>`);
  for (const t of eebGelesen) ul.insertAdjacentHTML('beforeend', `<li>⤒ <span>${esc(t)}</span></li>`);
  $<HTMLButtonElement>('qrl-uebernehmen').disabled = !gefunden.size;
}

function teilAufnehmen(t: Teil): void {
  const r = sammler.hinzu(t);
  if (r.stand) {
    teilStand.delete(t.kennung);
    gefunden.set(r.stand.h, r.stand);
    qrlStatus(`Alle ${r.n} Codes gelesen: ${standName(r.stand)}.`);
    if (leser.aktiv) leserStoppen();
  } else {
    teilStand.set(t.kennung, `Mehrteiliger Code: ${r.vorhanden} von ${r.n} gelesen`);
    qrlStatus(`Code ${t.i} von ${t.n} gelesen – weiter mit dem nächsten.`);
  }
  qrlListe();
}

function codeVerarbeiten(text: string): void {
  if (text === letzterCode) return;
  letzterCode = text;
  if (istErfassungsbogenCode(text)) {
    erfassungsbogenCode(text);
    return;
  }
  try {
    const g = lesen(text);
    if (g.art === 'stand') {
      gefunden.set(g.stand.h, g.stand);
      qrlStatus(`Gelesen: ${standName(g.stand)}.`);
      if (leser.aktiv) leserStoppen();
      qrlListe();
    } else teilAufnehmen(g.teil);
  } catch {
    qrlStatus('Kein Code einer Kräfteübersicht und kein Erfassungsbogen.', true);
  }
}

function leserStoppen(): void {
  leser.stoppen();
  $('qrl-kamera').hidden = true;
  $('qrl-kamera-btn').textContent = '📷 Kamera starten';
}

function qrLesenOeffnen(): void {
  gefunden.clear();
  eebSammler.leeren();
  eebGelesen.length = 0;
  teilStand.clear();
  letzterCode = '';
  qrlStatus('');
  qrlListe();
  $('qrl-kamera-btn').hidden = !kameraVerfuegbar();
  $<HTMLDialogElement>('dlg-qr-lesen').showModal();
}

// ---------- Neue Übersicht ----------

function neueUebersicht(): void {
  if (!istLeer(aktiv)) {
    const u = speicher.leer();
    speicher.speichere(u);
    laden(u.id);
  }
  einsatzFeld.focus();
}

// ---------- Ereignisse ----------

$('btn-liste').addEventListener('click', () => document.body.classList.toggle('liste-offen'));
$('btn-neu').addEventListener('click', neueUebersicht);

$('btn-fertig').addEventListener('click', fertigOeffnen);
$('fertig-abbrechen').addEventListener('click', () => $<HTMLDialogElement>('dlg-fertig').close());
const btnFertigOk = $<HTMLButtonElement>('fertig-ok');
btnFertigOk.addEventListener('click', () => void mitKnopf(btnFertigOk, fertigAusfuehren));

const btnPdf = $<HTMLButtonElement>('btn-pdf');
btnPdf.addEventListener('click', () => void mitKnopf(btnPdf, async () => herunterladen(await pdfBlob(), dateiName(ausgabe(), '.pdf'))));
const btnDrucken = $<HTMLButtonElement>('btn-drucken');
btnDrucken.addEventListener('click', () => {
  // Fenster sofort öffnen (sonst blockiert der Browser das Pop-up), PDF danach hineinladen
  const w = window.open('', '_blank');
  void mitKnopf(btnDrucken, async () => {
    try {
      const blob = await pdfBlob();
      const url = URL.createObjectURL(blob);
      if (w) w.location.href = url;
      else herunterladen(blob, dateiName(ausgabe(), '.pdf'));
      setTimeout(() => URL.revokeObjectURL(url), 120_000);
    } catch (e) {
      w?.close();
      throw e;
    }
  });
});
const btnPdfTeilen = $<HTMLButtonElement>('btn-pdf-teilen');
btnPdfTeilen.hidden = !pdfTeilbar;
btnPdfTeilen.addEventListener('click', () => void mitKnopf(btnPdfTeilen, pdfTeilen));

$('btn-teilen').addEventListener('click', () => {
  try {
    teilenOeffnen();
  } catch (e) {
    fehler(e);
  }
});
$('qr-zurueck').addEventListener('click', () => {
  qrIndex = (qrIndex - 1 + qrCodes.length) % qrCodes.length;
  qrZeigen();
});
$('qr-weiter').addEventListener('click', () => {
  qrIndex = (qrIndex + 1) % qrCodes.length;
  qrZeigen();
});
$('btn-link-kopieren').addEventListener('click', () => {
  const t = $<HTMLTextAreaElement>('link').value;
  navigator.clipboard.writeText(t).then(
    () => melden('Link kopiert.'),
    () => {
      $<HTMLTextAreaElement>('link').select();
      melden('Bitte den markierten Link kopieren.');
    }
  );
});
const btnLinkTeilen = $<HTMLButtonElement>('btn-link-teilen');
btnLinkTeilen.hidden = !('share' in navigator);
btnLinkTeilen.addEventListener('click', () => {
  navigator.share({ title: `Kräfteübersicht ${qrStand ? standName(qrStand) : ''}`, url: $<HTMLTextAreaElement>('link').value }).catch(() => undefined);
});
const btnQrPng = $<HTMLButtonElement>('btn-qr-png');
btnQrPng.addEventListener('click', () =>
  void mitKnopf(btnQrPng, () =>
    qrPngSpeichern(qrCodes[qrIndex] ?? '', dateiName(qrStand ?? ausgabe(), qrCodes.length > 1 ? `_QR_${qrIndex + 1}von${qrCodes.length}.png` : '_QR.png'))
  )
);
const btnQrPdf = $<HTMLButtonElement>('btn-qr-pdf');
btnQrPdf.addEventListener('click', () =>
  void mitKnopf(btnQrPdf, async () => {
    const bytes = await qrPdf(qrCodes, `Kräfteübersicht ${standName(qrStand ?? ausgabe())}`);
    herunterladen(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), dateiName(qrStand ?? ausgabe(), '_QR-Codes.pdf'));
  })
);

// ---------- Übergabe an die Führungsharke (Issue #7) ----------

const btnHarke = $<HTMLButtonElement>('btn-harke');
const harke = new HarkeBruecke(() => harkeKnopfZeigen());

function harkeKnopfZeigen(): void {
  const tab = harke.tabs[0];
  btnHarke.disabled = !ausgabe().einheiten.length;
  btnHarke.title = btnHarke.disabled
    ? 'Bitte zuerst eine Einheit eintragen.'
    : tab
      ? `Die Führungsharke ist bereits geöffnet${tab.einsatz ? ` („${tab.einsatz}“)` : ''} – die Einheiten gehen in diesen Tab.`
      : 'Öffnet die Führungsharke in einem neuen Tab.';
}

function harkeUebergeben(): void {
  const s = ausgabe();
  const pdf = (): Promise<Uint8Array> => pdfErzeugen(s, aktiv.geaendert).then((r) => r.bytes);
  if (harke.vorhanden) {
    void mitKnopf(btnHarke, async () => {
      melden('Einheiten werden an die geöffnete Führungsharke übergeben …');
      const r = await harke.senden(await pdf());
      if (r) melden((r.ok ? '✓ ' : '⚠ ') + r.text + (r.ok ? ' Sie ist bereits in einem Tab geöffnet – bitte dorthin wechseln.' : ''), 10000);
      else melden('Die Führungsharke ist nicht mehr geöffnet. Bitte noch einmal „→ An Führungsharke übergeben“ tippen – sie öffnet sich dann neu.', 8000);
    });
    return;
  }
  // Fenster direkt im Klick öffnen, sonst blockiert der Browser das Pop-up
  const w = window.open(HARKE_ADRESSE + '#kraefteuebersicht-empfang', HARKE_FENSTER);
  if (!w) {
    fehler(new Error('Die Führungsharke konnte nicht geöffnet werden (Pop-up blockiert?). Alternativ die PDF speichern und dort einlesen.'));
    return;
  }
  void mitKnopf(btnHarke, async () => {
    melden('Führungsharke wird geöffnet …');
    const r = await anHarkeUebergeben(w, pdf().then((bytes) => ({ name: dateiName(s, '.pdf'), bytes })));
    melden((r.ok ? '✓ ' : '⚠ ') + r.text, 8000);
  });
}
btnHarke.addEventListener('click', harkeUebergeben);

// ---------- Übergabe an die Lagekarte ----------

const btnKarte = $<HTMLButtonElement>('btn-lagekarte');
const bruecke = new LagekarteBruecke(() => karteKnopfZeigen());

function karteKnopfZeigen(): void {
  const tab = bruecke.tabs[0];
  btnKarte.disabled = !fertigerStand();
  btnKarte.title = !fertigerStand()
    ? ERST_FERTIG
    : tab
      ? `Die Lagekarte ist bereits geöffnet${tab.einsatz ? ` („${tab.einsatz}“)` : ''} – die Übersicht geht in diesen Tab.`
      : 'Öffnet die Lagekarte in einem neuen Tab.';
}

function karteNeuerTab(s: Stand): void {
  // Fenster direkt im Klick öffnen, sonst blockiert der Browser das Pop-up.
  // Der feste Fenstername sorgt dafür, dass ein von hier geöffneter Tab wiederverwendet wird.
  const w = window.open(LAGEKARTE_ADRESSE + '#kraefteuebersicht-empfang', LAGEKARTE_FENSTER);
  if (!w) {
    fehler(new Error('Die Lagekarte konnte nicht geöffnet werden (Pop-up blockiert?). Alternativ die PDF speichern und dort einlesen.'));
    return;
  }
  const pdf = pdfErzeugen(s).then((r) => ({ name: dateiName(s, '.pdf'), bytes: r.bytes }));
  void mitKnopf(btnKarte, async () => {
    melden('Lagekarte wird geöffnet …');
    const r = await anLagekarteUebergeben(w, pdf);
    melden((r.ok ? '✓ ' : '⚠ ') + r.text, 8000);
  });
}

function karteUebergeben(aufDiesemGeraet = false): void {
  const s = fertigerStand();
  if (!s) {
    fehler(new Error(ERST_FERTIG));
    return;
  }
  if (anderesGeraet.gekoppelt && !aufDiesemGeraet) {
    void mitKnopf(btnKarte, () => anderesGeraet.uebergeben(async () => (await pdfErzeugen(s)).bytes));
    return;
  }
  if (!bruecke.vorhanden) {
    karteNeuerTab(s);
    return;
  }
  void mitKnopf(btnKarte, async () => {
    melden('Kräfteübersicht wird an die geöffnete Lagekarte übergeben …');
    const r = await bruecke.senden((await pdfErzeugen(s)).bytes);
    if (r) {
      melden((r.ok ? '✓ ' : '⚠ ') + r.text + (r.ok ? ' Die Lagekarte ist bereits in einem Tab geöffnet – bitte dorthin wechseln.' : ''), 10000);
      return;
    }
    melden('Die Lagekarte ist nicht mehr geöffnet. Bitte noch einmal „→ An Lagekarte übergeben“ tippen – sie öffnet sich dann neu.', 8000);
  });
}
const anderesGeraet = lagekarteGeraet({ app: 'kraefteuebersicht', melden, lokal: () => karteUebergeben(true) });
btnKarte.addEventListener('click', () => karteUebergeben());

$('btn-loeschen').addEventListener('click', () => {
  $('loeschen-name').textContent = einsatzName(aktiv);
  $<HTMLDialogElement>('dlg-loeschen').showModal();
});
$('loeschen-abbrechen').addEventListener('click', () => $<HTMLDialogElement>('dlg-loeschen').close());
$('loeschen-sichern').addEventListener('click', () => btnPdf.click());
$('loeschen-ok').addEventListener('click', () => {
  speicher.loesche(aktiv.id);
  $<HTMLDialogElement>('dlg-loeschen').close();
  const rest = speicher.alle();
  const naechste = rest[0] ?? speicher.leer();
  if (!rest.length) speicher.speichere(naechste);
  laden(naechste.id);
  melden('Kräfteübersicht gelöscht.');
});

const btnAlle = $<HTMLButtonElement>('btn-alle-sichern');
btnAlle.addEventListener('click', () =>
  void mitKnopf(btnAlle, async () => {
    const blob = new Blob([dateiInhalt(speicher.alle())], { type: 'application/json' });
    herunterladen(blob, `Kraefteuebersichten_Sicherung_${datumTaktisch(new Date())}.json`);
  })
);
$<HTMLInputElement>('datei-import').addEventListener('change', (ev) => {
  const input = ev.target as HTMLInputElement;
  const datei = input.files?.[0];
  input.value = '';
  if (datei) dateiEinlesen(datei).catch(fehler);
});

// ---------- Erfassungsbogen von erfassungsbogen.app einlesen (Issue #10) ----------

async function erfassungsbogenEinlesen(dateien: File[]): Promise<void> {
  if (gezeigterStand()) throw new Error('Ein festgeschriebener Stand wird angezeigt – erst „Zum Arbeitsstand“ tippen.');
  const meldungen: string[] = [];
  for (const datei of dateien) {
    const json = await datenAuslesen(new Uint8Array(await datei.arrayBuffer()), EEB_DATEI).catch(() => null);
    if (!json) {
      meldungen.push(`„${datei.name}“ enthält keinen Erfassungsbogen (nur PDFs von erfassungsbogen.app).`);
      continue;
    }
    meldungen.push(bogenEinfuegen(json).text);
  }
  melden(meldungen.join(' '), 8000);
}

/** Einheit aus einem Erfassungsbogen (JSON) in die Einsatzstelle des Arbeitsstands setzen; `ok` = neu eingetragen */
function bogenEinfuegen(json: string): { ok: boolean; text: string } {
  if (gezeigterStand()) throw new Error('Ein festgeschriebener Stand wird angezeigt – erst „Zum Arbeitsstand“ tippen.');
  const e = einheitAusBogen(bogenLesen(json), speicher.leereEinheit('e').id);
  const name = [e.name, e.herkunft].filter(Boolean).join(' ');
  const da = schonVorhanden(aktiv.einheiten, e);
  if (da) return { ok: false, text: `${name} steht bereits in der Übersicht (${SPALTE_NAME[da.spalte]}) und wurde nicht noch einmal eingetragen.` };
  aendern((u) => (u.einheiten = [...u.einheiten, e]));
  return { ok: true, text: `${name}: Einsatzstelle.` };
}

// ---------- QR-Code des Erfassungsbogens (erfassungsbogen.app, Issue #12) ----------

const eebSammler = new ErfassungsbogenSammler();
/** im Dialog eingelesene Erfassungsbögen (Anzeige) */
const eebGelesen: string[] = [];

function erfassungsbogenCode(text: string): void {
  try {
    const r = eebSammler.aufnehmen(text);
    if (r.art === 'teil') {
      teilStand.set('erfassungsbogen', `Erfassungsbogen: ${r.haben} von ${r.anzahl} Codes gelesen`);
      qrlStatus(r.neu ? `Erfassungsbogen: ${r.haben} von ${r.anzahl} Codes gelesen – weiter mit dem nächsten.` : 'Diesen Teil gab es schon – weiter mit dem nächsten.');
    } else {
      teilStand.delete('erfassungsbogen');
      const e = bogenEinfuegen(r.json);
      eebGelesen.push(e.text);
      // Der Dialog bleibt offen: so lassen sich mehrere Einheiten nacheinander einlesen
      qrlStatus(`${e.text}${e.ok ? ' Weitere Erfassungsbögen können direkt gescannt werden.' : ''}`, !e.ok);
    }
  } catch (e) {
    teilStand.delete('erfassungsbogen');
    qrlStatus(e instanceof Error ? e.message : String(e), true);
  }
  qrlListe();
}

$<HTMLInputElement>('eeb-import').addEventListener('change', (ev) => {
  const input = ev.target as HTMLInputElement;
  const dateien = [...(input.files ?? [])];
  input.value = '';
  if (dateien.length) erfassungsbogenEinlesen(dateien).catch(fehler);
});

$('btn-qr-lesen').addEventListener('click', qrLesenOeffnen);
$('qrl-kamera-btn').addEventListener('click', () => {
  if (leser.aktiv) {
    leserStoppen();
    return;
  }
  $('qrl-kamera').hidden = false;
  $('qrl-kamera-btn').textContent = '■ Kamera stoppen';
  leser.starten().catch((e: unknown) => {
    leserStoppen();
    qrlStatus('Kamera nicht verfügbar: ' + (e instanceof Error ? e.message : String(e)), true);
  });
});
$<HTMLInputElement>('qrl-datei').addEventListener('change', (ev) => {
  const input = ev.target as HTMLInputElement;
  const dateien = [...(input.files ?? [])];
  input.value = '';
  void (async () => {
    for (const d of dateien) {
      const t = await codeAusDatei(d).catch(() => null);
      if (t) codeVerarbeiten(t);
      else qrlStatus(`In „${d.name}“ wurde kein QR-Code gefunden.`, true);
    }
  })();
});

// ---------- Handy als Scanner (PC-Seite) ----------

let empfaenger: Empfaenger | null = null;

function handyStatus(text: string, art: 'ok' | 'fehler' | '' = ''): void {
  const s = $('qrl-handy-status');
  s.textContent = text;
  s.className = 'qrl-status' + (art ? ' ' + art : '');
}

function handyBeenden(): void {
  empfaenger?.beenden();
  empfaenger = null;
  $('qrl-handy').hidden = true;
  $('qrl-handy-btn').hidden = false;
}

async function handyKoppeln(): Promise<void> {
  if (leser.aktiv) leserStoppen();
  $('qrl-handy').hidden = false;
  $('qrl-handy-btn').hidden = true;
  $('qrl-handy-qr').innerHTML = '';
  handyStatus('Verbindung wird vorbereitet …');
  try {
    empfaenger = await empfangen({
      verbunden: (geraet) => handyStatus(`✓ Handy verbunden (${geraet}) – QR-Codes jetzt mit dem Handy scannen.`, 'ok'),
      getrennt: () => handyStatus('Handy getrennt. Zum erneuten Verbinden den Code noch einmal scannen.'),
      fehler: (t) => handyStatus(t, 'fehler'),
      code: (text) => {
        letzterCode = '';
        codeVerarbeiten(text);
        const st = $('qrl-status');
        return { ok: !st.classList.contains('fehler'), text: st.textContent || 'Übertragen.' };
      },
    });
    $('qrl-handy-qr').innerHTML = qrSvg(scannerAdresse(empfaenger.kennung));
    handyStatus('Warte auf das Handy …');
  } catch (e) {
    handyStatus(e instanceof Error ? e.message : String(e), 'fehler');
  }
}

$('qrl-handy-btn').addEventListener('click', () => void handyKoppeln());
$('qrl-handy-ende').addEventListener('click', handyBeenden);

// ---------- Scanner-Modus (Handy-Seite) ----------

let sender: Sender | null = null;
let fsLeser: KameraLeser | null = null;
let fsLetzter = '';

function fsStatus(text: string, art: 'ok' | 'fehler' | '' = ''): void {
  const s = $('fs-status');
  s.textContent = text;
  s.className = 'qrl-status' + (art ? ' ' + art : '');
}

function fsKameraStarten(): void {
  if (!fsLeser || fsLeser.aktiv) return;
  $('fs-kamera').hidden = false;
  $('fs-kamera-btn').hidden = true;
  fsLeser.starten().catch((e: unknown) => {
    $('fs-kamera').hidden = true;
    $('fs-kamera-btn').hidden = false;
    fsStatus('Kamera nicht verfügbar: ' + (e instanceof Error ? e.message : String(e)), 'fehler');
  });
}

function scannerModus(kennung: string): void {
  $<HTMLDialogElement>('dlg-fernscanner').showModal();
  fsLeser = new KameraLeser($<HTMLVideoElement>('fs-video'), (text) => {
    if (text === fsLetzter || !sender) return;
    fsLetzter = text;
    sender.senden(text);
    fsStatus('Gesendet – warte auf den PC …');
  });
  verbinden(kennung, {
    verbunden: () => {
      fsStatus('✓ Mit dem PC verbunden – QR-Code vor die Kamera halten.', 'ok');
      fsKameraStarten();
    },
    getrennt: () => {
      fsStatus('Verbindung zum PC beendet.', 'fehler');
      fsLeser?.stoppen();
    },
    fehler: (t) => fsStatus(t, 'fehler'),
    antwort: (ok, text) => {
      fsStatus(`${ok ? '✓' : '⚠'} PC: ${text}`, ok ? 'ok' : 'fehler');
      $('fs-liste').insertAdjacentHTML('afterbegin', `<li>${ok ? '✓' : '⚠'} <span>${esc(text)}</span></li>`);
      if (navigator.vibrate) navigator.vibrate(ok ? 80 : [60, 60, 60]);
      if (!ok) setTimeout(() => (fsLetzter = ''), 2500);
    },
  })
    .then((s) => (sender = s))
    .catch((e: unknown) => fsStatus(e instanceof Error ? e.message : String(e), 'fehler'));
}

$('fs-kamera-btn').addEventListener('click', fsKameraStarten);
$('fs-ende').addEventListener('click', () => {
  fsLeser?.stoppen();
  sender?.beenden();
  sender = null;
  history.replaceState(null, '', location.pathname + location.search);
  $<HTMLDialogElement>('dlg-fernscanner').close();
});
$<HTMLDialogElement>('dlg-fernscanner').addEventListener('cancel', (ev) => ev.preventDefault());

const dlgQr = $<HTMLDialogElement>('dlg-qr-lesen');
dlgQr.addEventListener('close', () => {
  leserStoppen();
  handyBeenden();
});
$('qrl-abbrechen').addEventListener('click', () => dlgQr.close());
$('qrl-uebernehmen').addEventListener('click', () => {
  const texte = [...gefunden.values()].map((s) => uebernehmen(alsUebersicht(s)));
  dlgQr.close();
  melden(texte.join(' '), 7000);
});

// ---------- Start ----------

function start(): void {
  const liste = speicher.alle();
  const gemerkt = localStorage.getItem(AKTIV_SCHLUESSEL);
  let u = liste.find((e) => e.id === gemerkt) ?? liste[0];
  if (!u) {
    u = speicher.leer();
    speicher.speichere(u);
  }
  laden(u.id);

  // Handy als Scanner für einen PC: #scanner=…
  const scannerKennung = scannerKennungAusAdresse(location.hash);
  if (scannerKennung) scannerModus(scannerKennung);

  // Weitergabe per Link: #s=… (komplett) oder #q=… (Teil eines mehrteiligen QR-Codes)
  const hash = location.hash;
  if (/#[sq]=/.test(hash)) {
    history.replaceState(null, '', location.pathname + location.search);
    try {
      const g = lesen(hash);
      if (g.art === 'stand') melden(uebernehmen(alsUebersicht(g.stand)), 7000);
      else {
        qrLesenOeffnen();
        teilAufnehmen(g.teil);
      }
    } catch (e) {
      fehler(e);
    }
  }
}

start();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => undefined);
}
