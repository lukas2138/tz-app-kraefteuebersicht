// QR-Codes und Links von erfassungsbogen.app lesen (Issue #19 in tz-app-einsatztagebuch, #12 in tz-app-kraefteuebersicht).
//
// Ein QR-Code des Erfassungsbogens ist ein Link „https://erfassungsbogen.app/#…“; die Daten stehen im Fragment hinter „#“
// (Format „EEB2“: Base41 bzw. Base64url, roher Deflate-Strom, Binärformat). Große Bögen sind auf mehrere QR-Codes verteilt
// („EEBS.<Teil>.<Anzahl>.<Kennung>.“), die hier gesammelt werden. Entschlüsselt wird mit dem unveränderten Codec aus
// wattnpapa/eeb-format (src/eeb/, EUPL-1.2). Eine Signatur des Bogens wird nicht geprüft und nicht übernommen.
//
// Ergebnis ist der Bogen als JSON in derselben Form, die erfassungsbogen.app beim Speichern schreibt und in jede PDF einbettet
// („erfassungsbogen.json“) – lesbar mit bogenLesen() aus erfassungsbogen.ts und auf erfassungsbogen.app über „Aus Datei laden…“.
//
// Diese Datei gibt es gleichlautend in tz-app-einsatztagebuch und tz-app-kraefteuebersicht – Änderungen in beiden pflegen.

import { Inflate, deflateSync } from 'fflate';
import {
  decodePayload,
  istSegmentNutzlast,
  istVorlageNutzlast,
  parseSegmentUrl,
  payloadAusText,
  segmentSammeln,
  segmentePayload,
  type Kompressor,
  type SegmentTeil,
} from './eeb/codec';
import { mitTransportVersion } from './eeb/model';

/** Adressen, deren Links als Erfassungsbogen gelesen werden */
const ADRESSEN = /^https?:\/\/(www\.)?erfassungsbogen\.app\/?(index\.html)?#/i;

/** Obergrenze für entpackte Daten (wie im Original: echte Bögen haben wenige Kilobyte) */
const MAX_ENTPACKT = 4 * 1024 * 1024;

const kompressor: Kompressor = {
  deflateRaw: (daten) => deflateSync(daten),
  inflateRaw(daten) {
    const teile: Uint8Array[] = [];
    let laenge = 0;
    const entpacker = new Inflate((stueck) => {
      laenge += stueck.length;
      if (laenge > MAX_ENTPACKT) throw new Error('Die Daten des Erfassungsbogens sind zu groß.');
      teile.push(stueck);
    });
    entpacker.push(daten, true);
    const aus = new Uint8Array(laenge);
    let pos = 0;
    for (const t of teile) {
      aus.set(t, pos);
      pos += t.length;
    }
    return aus;
  },
};

/** Ist der gelesene Text ein QR-Code bzw. Link von erfassungsbogen.app? */
export const istErfassungsbogenCode = (text: string): boolean => ADRESSEN.test(text.trim());

export type QrErgebnis =
  /** vollständiger Bogen als JSON */
  | { art: 'bogen'; json: string }
  /** Teil eines mehrteiligen Codes; `neu` = dieser Teil fehlte noch */
  | { art: 'teil'; haben: number; anzahl: number; neu: boolean };

/** Sammelt die Codes eines Erfassungsbogens. Wirft mit verständlicher Meldung, wenn ein Code nicht lesbar ist. */
export class ErfassungsbogenSammler {
  private teile: SegmentTeil[] = [];

  leeren(): void {
    this.teile = [];
  }

  aufnehmen(text: string): QrErgebnis {
    if (istVorlageNutzlast(text)) throw new Error('Das ist eine Vorlage des Erfassungsbogens, kein ausgefüllter Bogen.');
    let payload: Uint8Array | null;
    if (istSegmentNutzlast(text)) {
      let teil: SegmentTeil;
      try {
        teil = parseSegmentUrl(text);
      } catch {
        throw new Error('Dieser Teil des Erfassungsbogens ist nicht lesbar.');
      }
      const r = segmentSammeln(this.teile, teil);
      this.teile = r.teile;
      if (r.status !== 'vollständig') return { art: 'teil', haben: r.haben, anzahl: r.anzahl, neu: r.status !== 'duplikat' };
      try {
        payload = segmentePayload(this.teile);
      } catch {
        this.teile = [];
        throw new Error('Die Teile passen nicht zusammen. Bitte alle Teile dieses Erfassungsbogens noch einmal einlesen.');
      } finally {
        this.teile = [];
      }
    } else {
      payload = payloadAusText(text);
    }
    if (!payload) throw new Error('Dieser QR-Code des Erfassungsbogens ist nicht lesbar.');
    let bogen;
    try {
      bogen = decodePayload(payload, kompressor);
    } catch (e) {
      const text = e instanceof Error ? e.message : '';
      throw new Error(
        /Schema|Version/i.test(text)
          ? 'Dieser Erfassungsbogen hat eine neuere Formatversion, die diese App noch nicht kennt. Bitte die PDF des Bogens einlesen.'
          : 'Die Daten des Erfassungsbogens sind beschädigt.'
      );
    }
    return { art: 'bogen', json: JSON.stringify(mitTransportVersion(bogen), null, 2) };
  }
}
