import { useMemo, useState } from 'react'
import type { Klient } from '../lib/typen'
import { klientFarbe, transparent } from '../lib/farben'
import { SucheSymbol } from './Symbole'

type Props = {
  klienten: Klient[]
  wert: string | null
  onWahl: (id: string) => void
}

/** Klienten als farbige Kärtchen zum Antippen, ab vielen Klienten mit Suche. */
export default function KlientenWahl({ klienten, wert, onWahl }: Props) {
  const [suche, setSuche] = useState('')
  const gefiltert = useMemo(() => {
    const s = suche.trim().toLowerCase()
    return s ? klienten.filter((k) => k.name.toLowerCase().includes(s)) : klienten
  }, [klienten, suche])

  if (!klienten.length) {
    return <p className="hinweis">Lege zuerst unter „Zeiterfassung“ einen Klienten an.</p>
  }

  return (
    <div className="klientenwahl">
      {klienten.length > 8 && (
        <label className="suchfeld">
          <SucheSymbol />
          <input
            value={suche}
            onChange={(e) => setSuche(e.target.value)}
            placeholder="Klient suchen"
            aria-label="Klient suchen"
          />
        </label>
      )}
      <div className="klientenwahl-liste" role="radiogroup" aria-label="Klient">
        {gefiltert.map((k) => {
          const farbe = klientFarbe(k)
          const aktiv = k.id === wert
          return (
            <button
              key={k.id}
              type="button"
              role="radio"
              aria-checked={aktiv}
              className={`klient-chip${aktiv ? ' aktiv' : ''}`}
              style={
                {
                  '--farbe': farbe,
                  '--farbe-hell': transparent(farbe, 0.14),
                } as React.CSSProperties
              }
              onClick={() => onWahl(k.id)}
            >
              <span className="chip-punkt" />
              {k.name}
            </button>
          )
        })}
        {gefiltert.length === 0 && <p className="hinweis">Kein Klient gefunden.</p>}
      </div>
    </div>
  )
}
