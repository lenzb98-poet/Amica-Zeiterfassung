import { useMemo, useState } from 'react'
import type { Rechnung } from '../lib/typen'
import { formatiereEuro, vormonat } from '../lib/format'
import {
  monatVerschieben,
  rechnungenImZeitraum,
  summiere,
  zeitraumTitel,
} from '../lib/rechnungsliste'
import { erzeugeRechnungsliste } from '../lib/excelExport'
import { erzeugeRechnungslistePdf } from '../lib/rechnungslistePdf'
import MonatsAuswahl from './MonatsAuswahl'
import DateiBereit from './DateiBereit'

/** Rechnungen eines Zeitraums auswählen und als Excel oder PDF herunterladen. */
export default function Rechnungsliste({ rechnungen }: { rechnungen: Rechnung[] }) {
  const [bis, setBis] = useState(vormonat)
  const [von, setVon] = useState(() => monatVerschieben(vormonat(), -5))

  const zeitraumFalsch = von > bis
  const zeitraum = { von, bis }
  const liste = useMemo(
    () => (zeitraumFalsch ? [] : rechnungenImZeitraum(rechnungen, zeitraum)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rechnungen, von, bis, zeitraumFalsch],
  )
  const summen = summiere(liste)
  const leer = liste.length === 0
  const schluessel = `${von}-${bis}-${liste.map((r) => `${r.id}${r.status}${r.paid_at ?? ''}`).join()}`

  return (
    <div className="karte formular">
      <div>
        <h3>Rechnungsliste</h3>
        <p className="hinweis">Alle Rechnungen eines Zeitraums, getrennt nach bezahlt und offen.</p>
      </div>

      <MonatsAuswahl titel="Von" wert={von} onAendern={setVon} />
      <MonatsAuswahl titel="Bis" wert={bis} onAendern={setBis} />

      {zeitraumFalsch ? (
        <p className="error">„Von“ liegt nach „Bis“. Bitte den Zeitraum anpassen.</p>
      ) : leer ? (
        <p className="hinweis">Keine Rechnungen im Zeitraum {zeitraumTitel(zeitraum)}.</p>
      ) : (
        <dl className="steuer-rechnung">
          <dt>
            Bezahlt ({summen.bezahlt.anzahl})
          </dt>
          <dd>{formatiereEuro(summen.bezahlt.betrag)}</dd>
          <dt>Offen ({summen.offen.anzahl})</dt>
          <dd>{formatiereEuro(summen.offen.betrag)}</dd>
          <dt className="summe">Gesamt ({summen.gesamt.anzahl})</dt>
          <dd className="summe">{formatiereEuro(summen.gesamt.betrag)}</dd>
        </dl>
      )}

      <DateiBereit
        titel="Excel-Liste"
        beschreibung="Zum Weiterbearbeiten, z. B. für die Steuerberatung."
        schluessel={`xlsx-${schluessel}`}
        erzeugen={() => erzeugeRechnungsliste(rechnungen, zeitraum)}
        deaktiviert={leer}
      />
      <DateiBereit
        titel="PDF-Liste"
        beschreibung="Zum Ansehen, Drucken und Verschicken."
        schluessel={`pdf-${schluessel}`}
        erzeugen={() => erzeugeRechnungslistePdf(rechnungen, zeitraum)}
        deaktiviert={leer}
      />
    </div>
  )
}
