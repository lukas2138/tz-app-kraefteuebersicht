# TZ-App Kräfteübersicht

Web-App zum Führen einer **Kräfteübersicht** nach der Vorlage (Angefordert, Auf dem Marsch, Einsatzstelle) mit taktischen Zeichen –
Weitergabe als PDF (DIN A4 hoch), Link oder QR-Code. Alles läuft im Browser, kein Login, kein Server, keine Cloud.

**Aufruf:** https://kraefteuebersicht.tz-lehrte.de/ (GitHub Pages)

## Funktionen

Die ausführliche Bedienungsanleitung steht in der App unter **„Anleitung“** (auf dem Handy „?“) (`anleitung.html`).
**Sie wird bei jeder Änderung der App mit angepasst** (siehe `CLAUDE.md`).

- **Drei Spalten wie Vorlage**; Einheiten per Knopfdruck weitersetzen, der Zeitpunkt wird dabei eingetragen.
- **Je Einheit**: taktisches Zeichen, Bezeichnung, Stärke (`F/UF/H=Gesamt`), Herkunft, Zeitpunkte (angefordert, abgerückt, eingetroffen), Bemerkung.
  Summe der Stärken je Spalte.
- **Erfassungsbogen einlesen** von [erfassungsbogen.app](https://erfassungsbogen.app) (keine TZ-App, Issue #10): PDF über
  „⤒ Erfassungsbogen einlesen“; die Einheit kommt mit Zeichen, Stärke und Herkunft in die Einsatzstelle (eingebettete Datei `erfassungsbogen.json`).
  QR-Codes des Bogens (auch mehrteilige) erkennt „▦ QR-Code einlesen“ (Issue #12); entschlüsselt mit dem unveränderten Codec aus
  wattnpapa/eeb-format (`src/eeb/`, EUPL-1.2), `src/erfassungsbogen-qr.ts` gleichlautend in tz-app-einsatztagebuch.
- **378 taktische Zeichen** für Einheiten und Personen mit Suche und Kategorien.
- **Arbeitsstand und Stände**: laufend änderbar; „Fertigstellen“ schreibt den jetzigen Stand mit Datum/Uhrzeit und Prüfsumme (SHA-256) fest.
- **PDF** (DIN A4 hoch, Vektoren) nach Vorlage, bei vielen Einheiten mehrere Blätter. Sie enthält die Daten als eingebettete Datei
  `tz-kraefteuebersicht.json` und lässt sich wieder einlesen.
- **Weitergabe**: PDF teilen (Teilen-Menü), Link, QR-Code (mehrteilig bei vielen Einheiten), QR-Codes als PDF, Handy als QR-Scanner für den PC.
- **Übergabe an die Führungsharke** (`tz-app-fuehrungsharke`) auf demselben Gerät; die Einheiten werden dort ausgewählt und eingeordnet.
- **Übergabe an die Lagekarte** (`tz-app-lagekarte`): auf demselben Gerät, auf einem anderen Gerät mit kurzem Code und ohne Internet per QR-Code, Datei
  oder Handscanner.
- Helles/dunkles Layout, offline-fähig (PWA), Sicherung aller Übersichten als Datei.

## Aufbau

TypeScript (strict) mit [Vite](https://vite.dev/), Tests mit Vitest. GitHub Actions baut bei jedem Push auf `main`
und veröffentlicht `dist/` auf GitHub Pages (`.github/workflows/pages.yml`).
In den Repository-Einstellungen muss unter *Settings → Pages → Source* „GitHub Actions“ gewählt und als
*Custom domain* `kraefteuebersicht.tz-lehrte.de` eingetragen sein (DNS: CNAME `kraefteuebersicht` → `lukas2138.github.io`).

| Pfad | Inhalt |
|---|---|
| `index.html`, `src/style.css` | Oberfläche (Design wie TZ-App Meldung) |
| `anleitung.html` | Anleitung – bei jeder Änderung mitpflegen |
| `src/main.ts` | Bedienung |
| `src/uebersicht.ts` | Fachlogik: Verschieben, Stärke, Stände, Prüfsumme, Zusammenführen |
| `src/zeichen.ts`, `src/zeichen.json` | taktische Zeichen als Pfade, Suche |
| `werkzeug/zeichen.py` | erzeugt `src/zeichen.json` aus dem Repository der Zeichen |
| `src/pdf.ts` | PDF nach Vorlage (A4 hoch) mit pdf-lib |
| `src/pdfdaten.ts` | Daten in der PDF einbetten/auslesen (gleichlautend mit tz-app-meldung) |
| `src/codec.ts` | Link/QR-Kodierung, Datei |
| `src/lagekarte.ts` | Übergabe an die Lagekarte (postMessage) |
| `src/fuehrungsharke.ts` | Übergabe an die Führungsharke (postMessage) |
| `src/kopplung.ts`, `src/geraete.ts` | Verbindung zur Lagekarte auf einem anderen Gerät (PeerJS/WebRTC) |
| `src/offline.ts`, `src/codeaustausch.ts` | Kopplung ohne Internet |
| `src/fernscanner.ts`, `src/qr.ts`, `src/qrleser.ts` | Handy als Scanner, QR-Codes erzeugen und lesen |
| `src/thema.ts`, `src/zeit.ts`, `src/speicher.ts` | hell/dunkel, Zeitformate, localStorage |
| `test/` | Tests |

```bash
npm ci
npm run dev        # Entwicklungsserver
npm test           # Tests
npm run build      # Typprüfung + Tests + Build nach dist/
```

Für einen lokalen Test der Übergabe: `VITE_LAGEKARTE_ADRESSE=http://localhost:5174/ npm run dev` (gibt die Übergabe frei).
Adresse der Führungsharke für einen lokalen Test: `VITE_HARKE_ADRESSE=http://localhost:5175/`.

Taktische Zeichen aktualisieren: `python3 werkzeug/zeichen.py <Klon von jonas-koeritz/Taktische-Zeichen>` (braucht `fonttools` und `brotli`).

## Lizenzen

- Taktische Zeichen: [Jonas Köritz](https://github.com/jonas-koeritz/Taktische-Zeichen), CC BY 4.0 (`public/LICENSE-Taktische-Zeichen.txt`);
  geändert: in Pfade umgewandelt, Beschriftungen aus Roboto Slab (Apache 2.0)
- Kurzformen der THW-Einheitstypen, Fahrzeugtypen und Funkruf-Kennwörter in `src/erfassungsbogen.ts`: [wattnpapa/bos-vokabulare](https://github.com/wattnpapa/bos-vokabulare),
  Johannes Rudolph, EUPL-1.2
- `src/eeb/codec.ts`, `src/eeb/model.ts`: unverändert aus [wattnpapa/eeb-format](https://github.com/wattnpapa/eeb-format), Johannes Rudolph, EUPL-1.2 (`src/eeb/LICENSE`)
- pdf-lib: MIT · PeerJS: MIT · fflate: MIT · qrcode-generator (Kazuhiko Arase): MIT · jsQR (Cosmo Wolfe): Apache 2.0
- Layout nach der Vorlage „Kräfteübersicht“
