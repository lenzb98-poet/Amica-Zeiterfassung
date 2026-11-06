import { useEffect, useRef, useState } from 'react'
import { dateiHerunterladen, dateiTeilen, kannDateiTeilen } from '../lib/datei'

type Props = {
  titel: string
  beschreibung: string
  /** Ändert sich der Schlüssel (z. B. der Zeitraum), wird die Datei neu vorbereitet. */
  schluessel: string
  erzeugen: () => Promise<File>
  deaktiviert?: boolean
}

/**
 * Bereitet die Datei im Hintergrund vor, damit ein einziges Tippen genügt:
 * Safari erlaubt Teilen nur direkt nach einem Tippen, nicht nach einer Wartezeit.
 */
export default function DateiBereit({ titel, beschreibung, schluessel, erzeugen, deaktiviert }: Props) {
  const [datei, setDatei] = useState<File | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const neuesteErzeugung = useRef(erzeugen)
  neuesteErzeugung.current = erzeugen

  useEffect(() => {
    setDatei(null)
    setFehler(null)
    if (deaktiviert) return
    let abgebrochen = false
    neuesteErzeugung.current().then(
      (fertig) => !abgebrochen && setDatei(fertig),
      () => !abgebrochen && setFehler('Die Datei konnte nicht erstellt werden.'),
    )
    return () => {
      abgebrochen = true
    }
  }, [schluessel, deaktiviert])

  async function teilen() {
    if (datei && !(await dateiTeilen(datei, titel))) setFehler('Teilen hat nicht geklappt.')
  }

  return (
    <div className="export">
      <div className="export-text">
        <span className="klient-name">{titel}</span>
        <span className="hinweis">{beschreibung}</span>
        {fehler && <span className="error">{fehler}</span>}
      </div>
      <div className="knopfreihe">
        {datei && kannDateiTeilen(datei) && (
          <button type="button" className="ghost schmal" onClick={teilen}>
            Teilen
          </button>
        )}
        <button
          type="button"
          className="primary schmal"
          disabled={!datei}
          onClick={() => datei && dateiHerunterladen(datei)}
        >
          {datei || deaktiviert || fehler ? 'Herunterladen' : 'Wird vorbereitet …'}
        </button>
      </div>
    </div>
  )
}
