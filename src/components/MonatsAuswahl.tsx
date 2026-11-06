// Eigene Auswahllisten statt <input type="month">, das Safari auf dem Mac nicht kennt.
const MONATE = Array.from({ length: 12 }, (_, i) =>
  new Intl.DateTimeFormat('de-DE', { month: 'long' }).format(new Date(2000, i, 1)),
)

function jahreAuswahl(monat: string): string[] {
  const aktuell = new Date().getFullYear()
  const jahre = new Set([Number(monat.slice(0, 4))])
  for (let j = aktuell - 3; j <= aktuell + 1; j++) jahre.add(j)
  return [...jahre].sort((a, b) => b - a).map(String)
}

type Props = {
  titel: string
  /** Format JJJJ-MM. */
  wert: string
  onAendern: (monat: string) => void
}

export default function MonatsAuswahl({ titel, wert, onAendern }: Props) {
  return (
    <div className="feldpaar">
      <label className="field">
        {titel}
        <select value={wert.slice(5)} onChange={(e) => onAendern(`${wert.slice(0, 4)}-${e.target.value}`)}>
          {MONATE.map((name, i) => (
            <option key={name} value={String(i + 1).padStart(2, '0')}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Jahr
        <select value={wert.slice(0, 4)} onChange={(e) => onAendern(`${e.target.value}-${wert.slice(5)}`)}>
          {jahreAuswahl(wert).map((j) => (
            <option key={j} value={j}>
              {j}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
