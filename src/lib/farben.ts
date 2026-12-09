import type { Klient } from './typen'

/**
 * Kalenderfarben für Klienten. Gedeckte Töne, die zum Grün der App passen
 * und als heller Hintergrund mit dunkler Schrift gut lesbar bleiben.
 */
export const KLIENT_FARBEN: { wert: string; name: string }[] = [
  { wert: '#2f6f6b', name: 'Petrol' },
  { wert: '#5b9a6e', name: 'Salbei' },
  { wert: '#8a9a3a', name: 'Oliv' },
  { wert: '#c9a227', name: 'Senf' },
  { wert: '#e08a2e', name: 'Orange' },
  { wert: '#d9654b', name: 'Koralle' },
  { wert: '#c4577a', name: 'Rose' },
  { wert: '#8a6fc0', name: 'Lavendel' },
  { wert: '#4a86c5', name: 'Himmel' },
  { wert: '#5f6f7f', name: 'Schiefer' },
]

function streuwert(text: string): number {
  let wert = 0
  for (let i = 0; i < text.length; i++) wert = (wert * 31 + text.charCodeAt(i)) >>> 0
  return wert
}

/** Die gewählte Farbe des Klienten, sonst eine feste aus seiner ID. */
export function klientFarbe(klient: Pick<Klient, 'id' | 'color'> | null | undefined): string {
  if (!klient) return '#9aa39e'
  if (klient.color) return klient.color
  return KLIENT_FARBEN[streuwert(klient.id) % KLIENT_FARBEN.length].wert
}

/** Die am seltensten vergebene Farbe – Vorschlag für neue Klienten. */
export function freiesteFarbe(klienten: Pick<Klient, 'id' | 'color'>[]): string {
  const zaehler = new Map(KLIENT_FARBEN.map((f) => [f.wert, 0]))
  for (const k of klienten) {
    const farbe = klientFarbe(k)
    zaehler.set(farbe, (zaehler.get(farbe) ?? 0) + 1)
  }
  return [...zaehler.entries()].sort((a, b) => a[1] - b[1])[0][0]
}

/** "#2f6f6b" + 0.15 → "rgba(47, 111, 107, 0.15)" */
export function transparent(hex: string, deckkraft: number): string {
  const zahl = parseInt(hex.slice(1), 16)
  return `rgba(${(zahl >> 16) & 255}, ${(zahl >> 8) & 255}, ${zahl & 255}, ${deckkraft})`
}
