import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { Klient } from '../lib/typen'
import { klientFarbe, transparent } from '../lib/farben'
import {
  WOCHENTAGE_KURZ,
  datumVon,
  erstelleTagesplan,
  istVorbei,
  terminDauer,
  terminEnde,
  terminStart,
  verteileSpalten,
  wochentagIndex,
  zeitText,
  wegText,
  type Luecke,
  type Termin,
  type Wegrechner,
} from '../lib/planung'
import { formatiereStunden } from '../lib/format'
import { RadSymbol } from './Symbole'

const PX = 1 // Pixel pro Minute
const RASTER = 15
const LANGES_DRUECKEN_MS = 320

type Props = {
  tage: string[]
  termine: Termin[]
  klienten: Map<string, Klient>
  weg: Wegrechner
  heute: string
  zeigeKopf: boolean
  /** Erst wenn die Termine dieser Tage geladen sind, wird zur passenden Uhrzeit gescrollt. */
  bereit: boolean
  onLeerTippen: (datum: string, minute: number) => void
  onTerminTippen: (termin: Termin) => void
  onVerschieben: (termin: Termin, datum: string, start: number, ende: number) => void
}

type Ziehen = {
  termin: Termin
  modus: 'verschieben' | 'dauer'
  zeiger: number
  art: string
  x0: number
  y0: number
  scroll0: number
  tag0: number
  aktiv: boolean
  abgebrochen: boolean
  timer: number | null
}

type Vorschau = { id: string; datum: string; start: number; ende: number }

function blockiereScrollen(e: TouchEvent) {
  e.preventDefault()
}

export default function Kalenderraster({
  tage,
  termine,
  klienten,
  weg,
  heute,
  zeigeKopf,
  bereit,
  onLeerTippen,
  onTerminTippen,
  onVerschieben,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const spaltenRef = useRef<HTMLDivElement>(null)
  const ziehRef = useRef<Ziehen | null>(null)
  // Ein Tippen öffnet den Termin erst beim folgenden "click". Sonst landet
  // dieser click auf dem Knopf, der gerade unter dem Finger aufgeht.
  const getipptRef = useRef<string | null>(null)
  const [vorschau, setVorschau] = useState<Vorschau | null>(null)
  const vorschauRef = useRef<Vorschau | null>(null)
  vorschauRef.current = vorschau
  const [jetzt, setJetzt] = useState(() => new Date())

  useEffect(() => {
    const takt = window.setInterval(() => setJetzt(new Date()), 60_000)
    return () => window.clearInterval(takt)
  }, [])

  // Sichtbarer Bereich: 6–22 Uhr, bei Bedarf erweitert.
  const { vonStunde, bisStunde } = useMemo(() => {
    let von = 6
    let bis = 22
    for (const t of termine) {
      von = Math.min(von, Math.floor(terminStart(t) / 60))
      bis = Math.max(bis, Math.ceil(terminEnde(t) / 60))
    }
    return { vonStunde: von, bisStunde: bis }
  }, [termine])
  const vonMin = vonStunde * 60
  const hoehe = (bisStunde - vonStunde) * 60 * PX

  // Sobald die Termine da sind, einmal zur passenden Uhrzeit scrollen:
  // zum ersten Termin bzw. am heutigen Tag eine Stunde vor jetzt.
  const gescrollt = useRef(false)
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el || gescrollt.current || !bereit) return
    gescrollt.current = true
    const erste = termine
      .filter((t) => tage.includes(t.date))
      .reduce((min, t) => Math.min(min, terminStart(t)), 24 * 60)
    const jetztMin = jetzt.getHours() * 60 + jetzt.getMinutes()
    const ziel = tage.includes(heute) ? Math.min(erste, jetztMin - 60) : Math.min(erste, 7 * 60 + 30)
    el.scrollTop = Math.max(0, (Math.max(ziel, 6 * 60) - 30 - vonMin) * PX)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bereit])

  // Termine je Tag, mit der laufenden Verschiebung als Vorschau.
  const termineJeTag = useMemo(() => {
    const karte = new Map<string, Termin[]>(tage.map((d) => [d, []]))
    for (const t of termine) {
      let eintrag = t
      if (vorschau && vorschau.id === t.id) {
        eintrag = { ...t, date: vorschau.datum, start_time: zeitText(vorschau.start), end_time: zeitText(vorschau.ende) }
      }
      karte.get(eintrag.date)?.push(eintrag)
    }
    return karte
  }, [termine, tage, vorschau])

  const plaene = useMemo(() => {
    const karte = new Map<string, ReturnType<typeof erstelleTagesplan>>()
    for (const [d, liste] of termineJeTag) karte.set(d, erstelleTagesplan(liste, weg))
    return karte
  }, [termineJeTag, weg])

  /* ----- Ziehen & Ablegen ----- */

  // Feste Funktionen für die Fenster-Ereignisse, die immer die aktuelle
  // Fassung der Handler aufrufen (sonst ließen sie sich nicht abmelden).
  const handlerRef = useRef({ bewegung: (_e: PointerEvent) => {}, los: (_e: PointerEvent) => {}, abbruch: () => {} })
  const fest = useMemo(
    () => ({
      bewegung: (e: PointerEvent) => handlerRef.current.bewegung(e),
      los: (e: PointerEvent) => handlerRef.current.los(e),
      abbruch: () => handlerRef.current.abbruch(),
    }),
    [],
  )

  function aufraeumen() {
    const z = ziehRef.current
    if (z?.timer) window.clearTimeout(z.timer)
    window.removeEventListener('pointermove', fest.bewegung)
    window.removeEventListener('pointerup', fest.los)
    window.removeEventListener('pointercancel', fest.abbruch)
    window.removeEventListener('touchmove', blockiereScrollen)
    document.body.classList.remove('zieht')
    ziehRef.current = null
  }

  function aktivieren(z: Ziehen) {
    z.aktiv = true
    window.addEventListener('touchmove', blockiereScrollen, { passive: false })
    document.body.classList.add('zieht')
    navigator.vibrate?.(8)
    setVorschau({
      id: z.termin.id,
      datum: z.termin.date,
      start: terminStart(z.termin),
      ende: terminEnde(z.termin),
    })
  }

  function beiBewegung(e: PointerEvent) {
    const z = ziehRef.current
    if (!z || e.pointerId !== z.zeiger) return
    const dx = e.clientX - z.x0
    const dy = e.clientY - z.y0

    if (!z.aktiv) {
      const weit = Math.hypot(dx, dy)
      if (z.art === 'touch' && z.modus === 'verschieben') {
        // Vor dem langen Drücken bewegt = der Finger will scrollen.
        if (weit > 8) {
          z.abgebrochen = true
          aufraeumen()
        }
        return
      }
      if (weit < 4) return
      aktivieren(z)
    }

    const scroller = scrollRef.current
    const spalten = spaltenRef.current
    if (!scroller || !spalten) return

    // Am Rand automatisch weiterscrollen.
    const r = scroller.getBoundingClientRect()
    if (e.clientY < r.top + 36) scroller.scrollTop -= 12
    else if (e.clientY > r.bottom - 36) scroller.scrollTop += 12

    const dyGesamt = dy + (scroller.scrollTop - z.scroll0)
    const delta = Math.round(dyGesamt / PX / RASTER) * RASTER
    const start0 = terminStart(z.termin)
    const ende0 = terminEnde(z.termin)
    const minMin = vonStunde * 60
    const maxMin = bisStunde * 60

    if (z.modus === 'verschieben') {
      const dauer = ende0 - start0
      const start = Math.min(Math.max(start0 + delta, minMin), maxMin - dauer)
      const breite = spalten.getBoundingClientRect().width / tage.length
      const tag = Math.min(tage.length - 1, Math.max(0, z.tag0 + Math.round(dx / breite)))
      setVorschau({ id: z.termin.id, datum: tage[tag], start, ende: start + dauer })
    } else {
      const ende = Math.min(Math.max(ende0 + delta, start0 + RASTER), maxMin)
      setVorschau({ id: z.termin.id, datum: z.termin.date, start: start0, ende })
    }
  }

  function beiLoslassen(e: PointerEvent) {
    const z = ziehRef.current
    if (!z || e.pointerId !== z.zeiger) return
    const v = vorschauRef.current
    const termin = z.termin
    const warAktiv = z.aktiv
    aufraeumen()
    setVorschau(null)

    if (warAktiv && v) {
      const geaendert =
        v.datum !== termin.date || v.start !== terminStart(termin) || v.ende !== terminEnde(termin)
      if (geaendert) onVerschieben(termin, v.datum, v.start, v.ende)
    } else if (!z.abgebrochen && z.modus === 'verschieben') {
      getipptRef.current = termin.id
    }
  }

  function beiAbbruch() {
    aufraeumen()
    setVorschau(null)
  }

  function beiDruecken(e: React.PointerEvent, termin: Termin, modus: Ziehen['modus']) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.stopPropagation()
    if (ziehRef.current) aufraeumen()

    const z: Ziehen = {
      termin,
      modus,
      zeiger: e.pointerId,
      art: e.pointerType,
      x0: e.clientX,
      y0: e.clientY,
      scroll0: scrollRef.current?.scrollTop ?? 0,
      tag0: Math.max(0, tage.indexOf(termin.date)),
      aktiv: false,
      abgebrochen: false,
      timer: null,
    }
    ziehRef.current = z

    if (e.pointerType === 'touch') {
      if (modus === 'dauer') aktivieren(z)
      else z.timer = window.setTimeout(() => ziehRef.current === z && aktivieren(z), LANGES_DRUECKEN_MS)
    }

    window.addEventListener('pointermove', fest.bewegung)
    window.addEventListener('pointerup', fest.los)
    window.addEventListener('pointercancel', fest.abbruch)
  }

  handlerRef.current = { bewegung: beiBewegung, los: beiLoslassen, abbruch: beiAbbruch }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => aufraeumen(), [])

  function leerGetippt(e: React.MouseEvent<HTMLDivElement>, datum: string) {
    if (e.target !== e.currentTarget) return
    const r = e.currentTarget.getBoundingClientRect()
    const minute = vonMin + (e.clientY - r.top) / PX
    onLeerTippen(datum, Math.floor(minute / 30) * 30)
  }

  const jetztMin = jetzt.getHours() * 60 + jetzt.getMinutes()

  return (
    <div className={`kalender${zeigeKopf ? '' : ' ohne-kopf'}`} style={{ '--tage': tage.length } as CSSProperties}>
      {zeigeKopf && (
        <div className="kalender-kopf">
          <div className="kalender-ecke" />
          {tage.map((d) => {
            const plan = plaene.get(d)
            return (
              <div key={d} className={`kalender-tag-kopf${d === heute ? ' heute' : ''}`}>
                <span className="kopf-wochentag">{WOCHENTAGE_KURZ[wochentagIndex(d)]}</span>
                <span className="kopf-zahl">{datumVon(d).getDate()}</span>
                <span className="kopf-summe">
                  {plan && plan.termine.length > 0 ? `${formatiereStunden(plan.arbeitsMinuten)} Std` : ' '}
                  {plan && plan.probleme > 0 && <span className="kopf-warnung" title="Zu wenig Wegzeit" />}
                </span>
              </div>
            )
          })}
        </div>
      )}

      <div className="kalender-scroll" ref={scrollRef}>
        <div className="kalender-koerper" style={{ height: hoehe }}>
          <div className="kalender-uhrzeiten" aria-hidden="true">
            {Array.from({ length: bisStunde - vonStunde }, (_, i) => (
              <span key={i} style={{ top: i * 60 * PX }}>
                {i === 0 ? '' : `${vonStunde + i}:00`}
              </span>
            ))}
          </div>

          <div className="kalender-spalten" ref={spaltenRef}>
            {tage.map((d) => {
              const plan = plaene.get(d)!
              const spalten = verteileSpalten(plan.termine)
              return (
                <div
                  key={d}
                  className={`kalender-spalte${d === heute ? ' heute' : ''}${d < heute ? ' vergangen' : ''}`}
                  onClick={(e) => leerGetippt(e, d)}
                  role="presentation"
                >
                  {plan.luecken.map((l) => (
                    <Wegmarke key={`${l.vor.id}-${l.nach.id}`} luecke={l} vonMin={vonMin} />
                  ))}

                  {plan.termine.map((t) => {
                    const klient = klienten.get(t.client_id)
                    const farbe = klientFarbe(klient)
                    const s = spalten.get(t.id) ?? { spalte: 0, spalten: 1 }
                    const dauer = terminDauer(t)
                    const zieht = vorschau?.id === t.id
                    const vorbei = istVorbei(t, jetzt)
                    const offen = vorbei && !t.time_entry_id
                    const stil: CSSProperties = {
                      top: (terminStart(t) - vonMin) * PX,
                      height: Math.max(22, dauer * PX - 2),
                      left: `calc(${(s.spalte / s.spalten) * 100}% + 2px)`,
                      width: `calc(${100 / s.spalten}% - 4px)`,
                      '--farbe': farbe,
                      '--farbe-hell': transparent(farbe, 0.16),
                      '--farbe-mittel': transparent(farbe, 0.32),
                    } as CSSProperties
                    return (
                      <div
                        key={t.id}
                        className={[
                          'termin-block',
                          zieht && 'zieht',
                          vorbei && 'vorbei',
                          dauer < 45 && 'kurz',
                          s.spalten > 1 && 'ueberlappt',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        style={stil}
                        onPointerDown={(e) => beiDruecken(e, t, 'verschieben')}
                        onClick={(e) => {
                          e.stopPropagation()
                          if (getipptRef.current === t.id) {
                            getipptRef.current = null
                            onTerminTippen(t)
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            onTerminTippen(t)
                          }
                        }}
                        role="button"
                        tabIndex={0}
                        aria-label={`${klient?.name ?? 'Termin'}, ${zeitText(terminStart(t))} bis ${zeitText(terminEnde(t))}`}
                      >
                        <span className="termin-name">
                          {klient?.name ?? 'Unbekannt'}
                          {t.time_entry_id && <span className="termin-haken" title="Zeit erfasst">✓</span>}
                          {offen && <span className="termin-offen" title="Zeit noch nicht erfasst" />}
                        </span>
                        <span className="termin-zeit">
                          {zeitText(terminStart(t))} – {zeitText(terminEnde(t))}
                        </span>
                        {dauer >= 75 && t.note && <span className="termin-notiz">{t.note}</span>}
                        <span
                          className="termin-griff"
                          onPointerDown={(e) => beiDruecken(e, t, 'dauer')}
                          aria-hidden="true"
                        />
                      </div>
                    )
                  })}

                  {d === heute && jetztMin >= vonMin && jetztMin <= bisStunde * 60 && (
                    <div className="jetzt-linie" style={{ top: (jetztMin - vonMin) * PX }} aria-hidden="true" />
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

function Wegmarke({ luecke, vonMin }: { luecke: Luecke; vonMin: number }) {
  const { frei, weg, status } = luecke
  const text =
    status === 'ueberschneidung'
      ? 'Überschneidung'
      : status === 'zuKnapp'
        ? `${wegText(weg)} · nur ${frei} frei`
        : wegText(weg)

  if (frei >= 24) {
    return (
      <div
        className={`wegmarke band ${status}`}
        style={{ top: (terminEnde(luecke.vor) - vonMin) * PX, height: frei * PX }}
        title={`${weg.km.toLocaleString('de-DE')} km`}
      >
        <span className="wegmarke-pille">
          <RadSymbol />
          {text}
        </span>
      </div>
    )
  }
  return (
    <div
      className={`wegmarke eng ${status}`}
      style={{ top: (terminStart(luecke.nach) - vonMin) * PX - 11 }}
      title={`${weg.km.toLocaleString('de-DE')} km`}
    >
      <span className="wegmarke-pille">
        <RadSymbol />
        {text}
      </span>
    </div>
  )
}
