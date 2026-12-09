import { useEffect, useRef, type ReactNode } from 'react'
import { SchliessenSymbol } from './Symbole'

type Props = {
  titel: ReactNode
  onSchliessen: () => void
  children: ReactNode
  fuss?: ReactNode
  /** Farbiger Streifen oben, z. B. die Klientenfarbe. */
  farbe?: string
  breit?: boolean
}

/**
 * Pop-up-Fenster: auf dem Handy ein Blatt von unten, auf größeren
 * Bildschirmen ein Fenster in der Mitte. Esc und Tippen daneben schließen.
 */
export default function Blatt({ titel, onSchliessen, children, fuss, farbe, breit }: Props) {
  const innenRef = useRef<HTMLDivElement>(null)
  const schliessenRef = useRef(onSchliessen)
  schliessenRef.current = onSchliessen

  useEffect(() => {
    function taste(e: KeyboardEvent) {
      if (e.key === 'Escape') schliessenRef.current()
    }
    document.addEventListener('keydown', taste)
    const vorher = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', taste)
      document.body.style.overflow = vorher
    }
  }, [])

  return (
    <div
      className="blatt-hintergrund"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onSchliessen()
      }}
    >
      <div
        ref={innenRef}
        className={`blatt${breit ? ' breit' : ''}`}
        role="dialog"
        aria-modal="true"
        style={farbe ? ({ '--blatt-farbe': farbe } as React.CSSProperties) : undefined}
      >
        {farbe && <div className="blatt-streifen" aria-hidden="true" />}
        <header className="blatt-kopf">
          <h2>{titel}</h2>
          <button type="button" className="blatt-zu" onClick={onSchliessen} aria-label="Schließen">
            <SchliessenSymbol />
          </button>
        </header>
        <div className="blatt-inhalt">{children}</div>
        {fuss && <footer className="blatt-fuss">{fuss}</footer>}
      </div>
    </div>
  )
}
