/** Kleine Linien-Symbole, passend zur Schrift (1em groß, Farbe = Textfarbe). */
type P = { className?: string }

function Symbol({ children, className }: P & { children: React.ReactNode }) {
  return (
    <svg
      className={`symbol${className ? ` ${className}` : ''}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

export const RadSymbol = (p: P) => (
  <Symbol {...p}>
    <circle cx="5.5" cy="16.5" r="3.5" />
    <circle cx="18.5" cy="16.5" r="3.5" />
    <path d="M5.5 16.5L9 9h6l3.5 7.5" />
    <path d="M9 9l3 7.5L15 9" />
    <path d="M8 6h3" />
    <path d="M15 9l-1-3h2.5" />
  </Symbol>
)

export const OrtSymbol = (p: P) => (
  <Symbol {...p}>
    <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
    <circle cx="12" cy="9.5" r="2.5" />
  </Symbol>
)

export const UhrSymbol = (p: P) => (
  <Symbol {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </Symbol>
)

export const WiederholenSymbol = (p: P) => (
  <Symbol {...p}>
    <path d="M17 2l3 3-3 3" />
    <path d="M4 11V9a4 4 0 0 1 4-4h12" />
    <path d="M7 22l-3-3 3-3" />
    <path d="M20 13v2a4 4 0 0 1-4 4H4" />
  </Symbol>
)

export const InfoSymbol = (p: P) => (
  <Symbol {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 16v-5" />
    <path d="M12 8h.01" />
  </Symbol>
)

export const SchliessenSymbol = (p: P) => (
  <Symbol {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Symbol>
)

export const LinksSymbol = (p: P) => (
  <Symbol {...p}>
    <path d="M15 18l-6-6 6-6" />
  </Symbol>
)

export const RechtsSymbol = (p: P) => (
  <Symbol {...p}>
    <path d="M9 18l6-6-6-6" />
  </Symbol>
)

export const PlusSymbol = (p: P) => (
  <Symbol {...p}>
    <path d="M12 5v14M5 12h14" />
  </Symbol>
)

export const SucheSymbol = (p: P) => (
  <Symbol {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-4-4" />
  </Symbol>
)

export const ZauberSymbol = (p: P) => (
  <Symbol {...p}>
    <path d="M15 4V2M15 10V8M11 6h2M17 6h2" />
    <path d="M3 21l11-11 2 2L5 23z" transform="translate(0 -2)" />
  </Symbol>
)

export const HakenSymbol = (p: P) => (
  <Symbol {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Symbol>
)

export const StiftSymbol = (p: P) => (
  <Symbol {...p}>
    <path d="M4 20h4L19 9l-4-4L4 16z" />
  </Symbol>
)
