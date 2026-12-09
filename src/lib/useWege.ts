import { useEffect, useMemo, useState } from 'react'
import type { Klient } from './typen'
import { HEIM_ADRESSE, adresseVon, gemerkteKoordinate, sucheKoordinate, type Koordinate } from './geo'
import { erstelleWegrechner, type Wegrechner } from './planung'

/**
 * Liefert einen Wegrechner für alle Klienten. Fehlende Koordinaten werden
 * im Hintergrund nachgeschlagen; sobald welche da sind, wird neu gerechnet.
 * `extra` erlaubt zusätzliche Orte (z. B. die Adresse eines Interessenten).
 */
export function useWege(klienten: Klient[], extra?: Record<string, string | null>): Wegrechner {
  const [stand, setStand] = useState(0)
  const extraSchluessel = JSON.stringify(extra ?? {})

  const adressen = useMemo(() => {
    const liste = new Map<string, string | null>()
    for (const k of klienten) liste.set(k.id, adresseVon(k))
    for (const [id, adr] of Object.entries(extra ?? {})) liste.set(id, adr)
    return liste
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [klienten, extraSchluessel])

  useEffect(() => {
    let abgebrochen = false
    const fehlend = [HEIM_ADRESSE, ...adressen.values()].filter(
      (a): a is string => !!a && gemerkteKoordinate(a) === undefined,
    )
    if (!fehlend.length) return
    ;(async () => {
      for (const adresse of new Set(fehlend)) {
        await sucheKoordinate(adresse)
        if (abgebrochen) return
        setStand((s) => s + 1)
      }
    })()
    return () => {
      abgebrochen = true
    }
  }, [adressen])

  return useMemo(() => {
    const koordinaten = new Map<string, Koordinate | null>()
    for (const [id, adr] of adressen) koordinaten.set(id, adr ? gemerkteKoordinate(adr) ?? null : null)
    const heim = gemerkteKoordinate(HEIM_ADRESSE) ?? null
    return erstelleWegrechner(new Map(klienten.map((k) => [k.id, k])), koordinaten, heim)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adressen, stand])
}
