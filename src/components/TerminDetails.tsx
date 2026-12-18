import { useState } from 'react'
import type { Klient } from '../lib/typen'
import { klientFarbe } from '../lib/farben'
import { formatiereDauer, formatiereEuro } from '../lib/format'
import { adresseVon, routenLink } from '../lib/geo'
import {
  istVorbei,
  isoVon,
  rhythmusText,
  tagTextLang,
  terminDauer,
  terminEnde,
  terminStart,
  zeitText,
  type Tagesplan,
  type Termin,
} from '../lib/planung'
import { terminLoeschen, zeitAusTerminErfassen, type Umfang } from '../lib/termine'
import Blatt from './Blatt'
import Unterschriftsfeld from './Unterschriftsfeld'
import { HakenSymbol, InfoSymbol, OrtSymbol, StiftSymbol, UhrSymbol, WiederholenSymbol } from './Symbole'

type Props = {
  termin: Termin
  klient: Klient | undefined
  plan: Tagesplan | undefined
  klientName: (id: string) => string
  onBearbeiten: () => void
  onGeaendert: () => void
  onSchliessen: () => void
  onKlientOeffnen: (klient: Klient) => void
}

export default function TerminDetails({
  termin,
  klient,
  plan,
  klientName,
  onBearbeiten,
  onGeaendert,
  onSchliessen,
  onKlientOeffnen,
}: Props) {
  const [loeschFrage, setLoeschFrage] = useState(false)
  const [unterschreiben, setUnterschreiben] = useState(false)
  const [arbeitet, setArbeitet] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)

  const farbe = klientFarbe(klient)
  const adresse = klient ? adresseVon(klient) : null
  const dauer = terminDauer(termin)
  const heuteOderFrueher = termin.date <= isoVon(new Date()) || istVorbei(termin)
  const vorher = plan?.luecken.find((l) => l.nach.id === termin.id)

  async function erfassen(unterschrift: string | null) {
    setArbeitet(true)
    setFehler(null)
    const { error } = await zeitAusTerminErfassen(termin, unterschrift)
    setArbeitet(false)
    if (error) {
      setFehler('Die Zeit konnte nicht erfasst werden.')
      return
    }
    onGeaendert()
  }

  async function loeschen(umfang: Umfang) {
    setArbeitet(true)
    const { error } = await terminLoeschen(termin, umfang)
    setArbeitet(false)
    if (error) {
      setFehler('Der Termin konnte nicht gelöscht werden.')
      return
    }
    onGeaendert()
  }

  return (
    <>
      <Blatt
        titel={klient?.name ?? 'Termin'}
        farbe={farbe}
        onSchliessen={onSchliessen}
        fuss={
          termin.aus_zeiterfassung ? (
            klient && (
              <div className="knopfreihe">
                <button type="button" className="primary" onClick={() => onKlientOeffnen(klient)}>
                  In der Zeiterfassung öffnen
                </button>
              </div>
            )
          ) : loeschFrage ? (
            <div className="loesch-frage">
              <span>{termin.series_id ? 'Welche Termine löschen?' : 'Diesen Termin löschen?'}</span>
              <div className="knopfreihe">
                <button type="button" className="ghost" onClick={() => setLoeschFrage(false)}>
                  Behalten
                </button>
                <button type="button" className="ghost loeschen" disabled={arbeitet} onClick={() => loeschen('einer')}>
                  {termin.series_id ? 'Nur diesen' : 'Löschen'}
                </button>
                {termin.series_id && (
                  <button
                    type="button"
                    className="ghost loeschen"
                    disabled={arbeitet}
                    onClick={() => loeschen('folgende')}
                  >
                    Diesen und alle folgenden
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="knopfreihe details-knoepfe">
              <button type="button" className="ghost loeschen" onClick={() => setLoeschFrage(true)}>
                Löschen
              </button>
              <button type="button" className="ghost" onClick={onBearbeiten}>
                <StiftSymbol /> Bearbeiten
              </button>
            </div>
          )
        }
      >
        <ul className="details-liste">
          <li>
            <UhrSymbol />
            <span>
              <strong>{tagTextLang(termin.date)}</strong>
              <br />
              {zeitText(terminStart(termin))} – {zeitText(terminEnde(termin))} Uhr · {formatiereDauer(dauer)}
              {klient?.hourly_rate != null && (
                <span className="hinweis"> · {formatiereEuro((dauer / 60) * klient.hourly_rate)}</span>
              )}
            </span>
          </li>

          {!termin.aus_zeiterfassung && termin.series_id && (
            <li>
              <WiederholenSymbol />
              <span>{rhythmusText(termin.repeat_weeks)}</span>
            </li>
          )}

          {adresse && (
            <li>
              <OrtSymbol />
              <span className="details-adresse">
                {adresse}
                <a className="route-knopf" href={routenLink(adresse)} target="_blank" rel="noreferrer">
                  Route
                </a>
              </span>
            </li>
          )}

          {vorher && (
            <li className={vorher.status === 'ueberschneidung' ? 'weg-ueberschneidung' : undefined}>
              <UhrSymbol />
              <span>
                {vorher.status === 'ueberschneidung'
                  ? `Überschneidet sich mit ${klientName(vorher.vor.client_id)}`
                  : `${formatiereDauer(vorher.frei)} Zwischenraum nach ${klientName(vorher.vor.client_id)} (bis ${zeitText(terminEnde(vorher.vor))})`}
              </span>
            </li>
          )}

          {termin.note && (
            <li>
              <StiftSymbol />
              <span>{termin.note}</span>
            </li>
          )}

          {klient?.info && (
            <li>
              <InfoSymbol />
              <span className="details-info">{klient.info}</span>
            </li>
          )}
        </ul>

        {termin.aus_zeiterfassung ? (
          <div className="erfasst-hinweis">
            <HakenSymbol />
            <span>
              Aus der Zeiterfassung{termin.abgerechnet ? ' · schon abgerechnet' : ' · noch nicht abgerechnet'}
            </span>
          </div>
        ) : termin.time_entry_id ? (
          <div className="erfasst-hinweis">
            <HakenSymbol />
            <span>Zeit ist erfasst.</span>
            {klient && (
              <button type="button" className="text-knopf" onClick={() => onKlientOeffnen(klient)}>
                In der Zeiterfassung ansehen
              </button>
            )}
          </div>
        ) : (
          heuteOderFrueher && (
            <div className="erfassen-box">
              <p>
                <strong>Termin stattgefunden?</strong> Mit einem Tipp wird er als Zeit erfasst und
                taucht in der nächsten Rechnung auf.
              </p>
              <div className="knopfreihe">
                <button type="button" className="ghost" disabled={arbeitet} onClick={() => erfassen(null)}>
                  Ohne Unterschrift
                </button>
                <button type="button" className="primary" disabled={arbeitet} onClick={() => setUnterschreiben(true)}>
                  Mit Unterschrift erfassen
                </button>
              </div>
            </div>
          )
        )}

        {fehler && (
          <p className="error" role="alert">
            {fehler}
          </p>
        )}
      </Blatt>

      {unterschreiben && (
        <Unterschriftsfeld
          onAbbrechen={() => setUnterschreiben(false)}
          onSpeichern={(daten) => {
            setUnterschreiben(false)
            erfassen(daten)
          }}
        />
      )}
    </>
  )
}
