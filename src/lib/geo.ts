import type { Klient } from './typen'
import { FIRMA } from './firma'

export type Koordinate = { lat: number; lon: number }

/**
 * Adressen werden einmalig über OpenStreetMap (Nominatim) in Koordinaten
 * umgewandelt und auf dem Gerät gemerkt. Gesendet wird nur die Anschrift,
 * kein Name. Nominatim erlaubt höchstens eine Anfrage pro Sekunde.
 */
const SPEICHER = 'amica-geo-v1'
const NICHT_GEFUNDEN_ERNEUT_NACH = 7 * 24 * 60 * 60 * 1000

type Eintrag = { k: Koordinate | null; t: number }

function speicherLesen(): Record<string, Eintrag> {
  try {
    return JSON.parse(localStorage.getItem(SPEICHER) ?? '{}')
  } catch {
    return {}
  }
}

function speicherSchreiben(adresse: string, k: Koordinate | null) {
  const alles = speicherLesen()
  alles[adresse] = { k, t: Date.now() }
  try {
    localStorage.setItem(SPEICHER, JSON.stringify(alles))
  } catch {
    // Speicher voll oder gesperrt – dann eben beim nächsten Mal neu.
  }
}

export function normalisiereAdresse(strasse: string | null, plz: string | null, ort: string | null): string | null {
  const s = strasse?.trim()
  const rest = [plz?.trim(), ort?.trim()].filter(Boolean).join(' ')
  if (!s || !rest) return null
  return `${s}, ${rest}`.replace(/\s+/g, ' ')
}

export function adresseVon(klient: Pick<Klient, 'street' | 'postal_code' | 'city'>): string | null {
  return normalisiereAdresse(klient.street, klient.postal_code, klient.city)
}

export const HEIM_ADRESSE = `${FIRMA.strasse}, ${FIRMA.ort}`

/** undefined = noch nie gesucht, null = nicht gefunden. */
export function gemerkteKoordinate(adresse: string): Koordinate | null | undefined {
  const eintrag = speicherLesen()[adresse]
  if (!eintrag) return undefined
  if (!eintrag.k && Date.now() - eintrag.t > NICHT_GEFUNDEN_ERNEUT_NACH) return undefined
  return eintrag.k
}

let letzteAnfrage = 0
let warteschlange: Promise<unknown> = Promise.resolve()

async function frageNominatim(adresse: string): Promise<Koordinate | null> {
  const warten = Math.max(0, letzteAnfrage + 1100 - Date.now())
  if (warten) await new Promise((r) => setTimeout(r, warten))
  letzteAnfrage = Date.now()

  const url = new URL('https://nominatim.openstreetmap.org/search')
  url.searchParams.set('format', 'jsonv2')
  url.searchParams.set('limit', '1')
  url.searchParams.set('countrycodes', 'de')
  url.searchParams.set('accept-language', 'de')
  url.searchParams.set('q', adresse)

  const antwort = await fetch(url.toString(), { headers: { Accept: 'application/json' } })
  if (!antwort.ok) throw new Error(`Nominatim ${antwort.status}`)
  const treffer = (await antwort.json()) as { lat: string; lon: string }[]
  if (!treffer.length) return null
  return { lat: Number(treffer[0].lat), lon: Number(treffer[0].lon) }
}

/** Sucht eine Adresse (nacheinander, gemerkt). Netzfehler ergeben null, ohne zu merken. */
export function sucheKoordinate(adresse: string): Promise<Koordinate | null> {
  const gemerkt = gemerkteKoordinate(adresse)
  if (gemerkt !== undefined) return Promise.resolve(gemerkt)

  const ergebnis = warteschlange.then(async () => {
    const nochmal = gemerkteKoordinate(adresse)
    if (nochmal !== undefined) return nochmal
    try {
      const k = await frageNominatim(adresse)
      speicherSchreiben(adresse, k)
      return k
    } catch {
      return null
    }
  })
  warteschlange = ergebnis.catch(() => undefined)
  return ergebnis
}

/** Luftlinie in km. */
export function luftlinieKm(a: Koordinate, b: Koordinate): number {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLon = (b.lon - a.lon) * rad
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

/** Link, der die Route zur Adresse in Google Maps (bzw. der Karten-App) öffnet. */
export function routenLink(adresse: string): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(adresse)}`
}
