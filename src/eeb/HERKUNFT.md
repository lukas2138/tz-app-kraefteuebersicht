# Herkunft

`codec.ts` und `model.ts` sind **unverändert** übernommen aus
[wattnpapa/eeb-format](https://github.com/wattnpapa/eeb-format), Stand `b0292ac` (15.11.2026),
© Johannes Rudolph, Lizenz **EUPL-1.2** (`LICENSE` in diesem Ordner).

Sie entschlüsseln die QR-Codes und Links von [erfassungsbogen.app](https://erfassungsbogen.app)
(Format „EEB2“, Schema-Version 13). Genutzt von `src/erfassungsbogen-qr.ts`.

Nicht von Hand ändern. Bei einer neuen Schema-Version beide Dateien aus eeb-format neu übernehmen,
den Stand hier eintragen und die Tests laufen lassen – in tz-app-einsatztagebuch und tz-app-kraefteuebersicht.
