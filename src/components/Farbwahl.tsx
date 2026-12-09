import { KLIENT_FARBEN } from '../lib/farben'

type Props = {
  wert: string
  onWahl: (farbe: string) => void
}

/** Runde Farbfelder zum Antippen – die Farbe des Klienten im Kalender. */
export default function Farbwahl({ wert, onWahl }: Props) {
  return (
    <div className="farbwahl" role="radiogroup" aria-label="Farbe im Kalender">
      {KLIENT_FARBEN.map((f) => (
        <button
          key={f.wert}
          type="button"
          role="radio"
          aria-checked={wert === f.wert}
          aria-label={f.name}
          title={f.name}
          className={`farbfeld${wert === f.wert ? ' gewaehlt' : ''}`}
          style={{ background: f.wert, color: f.wert }}
          onClick={() => onWahl(f.wert)}
        />
      ))}
    </div>
  )
}
