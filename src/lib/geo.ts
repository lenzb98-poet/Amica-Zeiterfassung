import type { Klient } from './typen'

/** "Soorstr. 74, 14050 Berlin" – oder null, wenn Straße oder Ort fehlen. */
export function adresseVon(klient: Pick<Klient, 'street' | 'postal_code' | 'city'>): string | null {
  const strasse = klient.street?.trim()
  const ort = [klient.postal_code?.trim(), klient.city?.trim()].filter(Boolean).join(' ')
  if (!strasse || !ort) return null
  return `${strasse}, ${ort}`.replace(/\s+/g, ' ')
}

/** Link, der die Route zur Adresse in Google Maps (bzw. der Karten-App) öffnet. */
export function routenLink(adresse: string): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(adresse)}`
}
