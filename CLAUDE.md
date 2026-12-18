# Regeln für Änderungen an tz-app-kraefteuebersicht

## Anleitung immer mitpflegen (verbindlich)

`anleitung.html` beschreibt die Nutzung und alle Möglichkeiten der App. **Bei jeder Änderung** an Funktionen,
Bedienung, Knopf- oder Feldbeschriftungen, Formaten, PDF-Ausgabe, Weitergabe/Einlesen, Übergabe an die Lagekarte,
Grenzen oder Verhalten **wird `anleitung.html` im selben Commit angepasst**. Die Anleitung darf nie etwas beschreiben, das es
nicht (mehr) gibt, und muss jede neue Funktion enthalten. Danach `README.md` auf Stimmigkeit prüfen.
`test/anleitung.test.ts` prüft, dass jeder Knopf der App in der Anleitung vorkommt.

Ausnahme: rein interne Änderungen ohne sichtbare Auswirkung (Refactoring, Tests, Build).

## Weitere Arbeitsweise

- Vom Nutzer im Chat genannte Issues als GitHub-Issue im Repo anlegen und mit `Fixes #n` im Commit schließen.
- Sprache in Oberfläche, Anleitung, Commits und Issues: Deutsch.
- `npm run build` (Typprüfung + Tests + Build) muss vor dem Push durchlaufen.
- Link und QR-Code verwenden die feste Adresse `https://kraefteuebersicht.tz-lehrte.de/` (`src/codec.ts`, `APP_ADRESSE`).
- Vom Nutzer entschieden: Layout nach der Vorlage „Kräfteübersicht“, DIN A4 hoch; „Einsatzstelle“ ist eine Spalte ohne Unterteilung; je Einheit
  Stärke, Zeitpunkte, Herkunft, Bemerkung; Arbeitsstand laufend änderbar, festgeschriebene Stände unveränderlich; Daten bleiben lokal.
- Ergänzt gegenüber der Vorlage: Einsatz und Stand rechts in der Titelzeile (beim Arbeitsstand mit der Zeit der PDF-Erstellung), Summe der Stärken unten in jeder Spalte,
  Unterstrich bei allen drei Spaltenüberschriften (Vorlage: nur „Einsatzstelle“).
- Schreibweise der Stärke (`F/UF/H=Gesamt`, Gesamt unterstrichen) und Kennungen der Zeichen sind wie in tz-app-schadenkonten.
- Die Kräfteübersicht führt nur die eigene und unterstellte Einheiten; übergeordnete Führungsstellen gehören in die Führungsharke (tz-app-fuehrungsharke).
- `src/pdfdaten.ts` ist gleichlautend mit tz-app-meldung; der Name der eingebetteten Datei steht in `src/codec.ts`.
- Beim Einlesen werden nicht festgeschriebene Änderungen nie überschrieben (`zusammenfuehren` in `src/uebersicht.ts`).

## Taktische Zeichen

`src/zeichen.json` wird mit `werkzeug/zeichen.py` aus einem Klon von
[jonas-koeritz/Taktische-Zeichen](https://github.com/jonas-koeritz/Taktische-Zeichen) erzeugt und nicht von Hand geändert. Die Kennungen stehen in
gespeicherten und weitergegebenen Daten: vorhandene nicht umbenennen. Nicht übernommene Zeichen stehen im Skript unter
`BETROFFENE` und `ENTFALLEN` (1. und 2. Bergungsgruppe, FGr Beleuchtung, jeweils samt Führungskräften). Fehlt ein Zeichen, wird die Einheit nur mit Text gezeigt.

## Schnittstelle zur App Führungsharke (`tz-app-fuehrungsharke`, Issue #7)

Hier gesendet (`src/fuehrungsharke.ts`), dort empfangen. Änderungen immer in beiden Repos; das gilt auch für den Aufbau von `tz-kraefteuebersicht.json`
(`src/typen.ts`) und die Kurzform in Link und QR-Code (`kompakt` in `src/codec.ts`), weil die Führungsharke beides liest.

- Neuer Tab: `https://fuehrungsharke.tz-lehrte.de/#kraefteuebersicht-empfang`. Die Führungsharke meldet `{ art: 'tz-fuehrungsharke-bereit' }`,
  erhält `{ art: 'tz-kraefteuebersicht', name, pdf }` und antwortet `{ art: 'tz-fuehrungsharke-ergebnis', ok, text }`.
- Bereits geöffneter Tab: unsichtbares iframe `bruecke.html` der Führungsharke (Nachrichten siehe Kopf von `src/fuehrungsharke.ts`).
- Übergeben wird die angezeigte Fassung, auch der Arbeitsstand. `Einheit.id` muss gleich bleiben: daran erkennt die Führungsharke Einheiten wieder.

## Schnittstelle zur App Lagekarte (`tz-app-lagekarte`, Issue #2)

Nachgebildet nach tz-app-memo. Beide Seiten immer zusammen ändern.

- Jede PDF enthält die eingebettete Datei `tz-kraefteuebersicht.json`: `{ format: 'tz-kraefteuebersicht', version: 1, exportiert, uebersichten: [Uebersicht] }`.
  In der PDF eines Standes steht genau eine Übersicht, deren `staende` nur diesen Stand enthält (`src/codec.ts`, Felder in `src/typen.ts`).
  `Uebersicht.id` und `Einheit.id` bleiben über alle Stände gleich.
- Neuer Tab: `https://lagekarte.tz-lehrte.de/#kraefteuebersicht-empfang`. Die Lagekarte meldet `{ art: 'tz-lagekarte-bereit' }` an
  `window.opener`, erhält `{ art: 'tz-kraefteuebersicht', name, pdf }` und antwortet `{ art: 'tz-lagekarte-ergebnis', ok, text }`.
- Bereits geöffneter Tab: unsichtbares iframe `bruecke.html` der Lagekarte. Nachrichten: `tz-lagekarte-suchen`, `tz-kraefteuebersicht` →
  `tz-lagekarte-bruecke-bereit`, `tz-lagekarte-tabs`, `tz-lagekarte-ergebnis`, `tz-lagekarte-keiner`.
- Anderes Gerät: `src/kopplung.ts` und `src/offline.ts` wie in tz-app-memo, hier mit `kraefteuebersicht` an zweiter Stelle in `APP_NAME`
  (dritte Stelle: `fuehrungsharke` in tz-app-fuehrungsharke).
  Die Lagekarte muss die Liste in dieser Reihenfolge übernehmen, weil `offline.ts` die Stelle überträgt. Weitere Quellen nur hinten anfügen.

## Erfassungsbogen von erfassungsbogen.app (Issue #10)

Keine TZ-App, nur Einlesen der PDF (eingebettete Datei `erfassungsbogen.json`, Datenmodell github.com/wattnpapa/eeb-format).
`src/erfassungsbogen.ts` ist gleichlautend in tz-app-einsatztagebuch; die Vokabular-Tabellen darin stammen aus wattnpapa/bos-vokabulare (EUPL-1.2,
Herkunftsvermerk im Dateikopf nicht entfernen). Zuordnung Einheitstyp → Zeichen in `src/erfassungsbogen-einheit.ts`.
Vom Nutzer entschieden: Einheit in die Spalte „Einsatzstelle“, Stärke `F/UF/H=Gesamt`, Herkunft; keine Fahrzeuge, kein Funkrufname.
QR-Codes des Erfassungsbogens (Issue #12): `src/erfassungsbogen-qr.ts` (gleichlautend in tz-app-einsatztagebuch) mit dem Codec aus `src/eeb/`
(unverändert aus wattnpapa/eeb-format, Stand in `src/eeb/HERKUNFT.md`, nie von Hand ändern). Der QR-Dialog bleibt nach einem Bogen offen.
