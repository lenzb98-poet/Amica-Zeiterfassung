import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Klient } from '../lib/typen'
import { klientFarbe } from '../lib/farben'
import { formatiereEuro, formatiereKm, formatiereStunden } from '../lib/format'
import {
  WOCHENTAGE_KURZ,
  datumVon,
  erstelleTagesplan,
  isoVon,
  istVorbei,
  kalenderwoche,
  plusTage,
  sortiereTermine,
  tagTextLang,
  tagTextMittel,
  terminDauer,
  terminEnde,
  terminStart,
  wochenStart,
  wochenTitel,
  wochentage,
  zeitText,
  type Tagesplan,
  type Termin,
} from '../lib/planung'
import { ladeTermine, tabelleFehlt, zeitAusTerminErfassen } from '../lib/termine'
import { useWege } from '../lib/useWege'
import Kalenderraster from './Kalenderraster'
import TerminDialog, { type TerminVorlage } from './TerminDialog'
import TerminDetails from './TerminDetails'
import PlatzFinder from './PlatzFinder'
import { LinksSymbol, PlusSymbol, RechtsSymbol, ZauberSymbol } from './Symbole'

type Ansicht = 'tag' | 'woche'
type Dialog = { art: 'neu'; vorlage: TerminVorlage } | { art: 'bearbeiten'; termin: Termin } | null
type Meldung = { text: string; rueckgaengig?: () => void }

const ANSICHT_SPEICHER = 'amica-planung-ansicht'

function startAnsicht(): Ansicht {
  const gespeichert = localStorage.getItem(ANSICHT_SPEICHER)
  if (gespeichert === 'tag' || gespeichert === 'woche') return gespeichert
  return window.innerWidth < 720 ? 'tag' : 'woche'
}

type Props = {
  onKlientOeffnen: (klient: Klient) => void
}

export default function Planung({ onKlientOeffnen }: Props) {
  const [heute, setHeute] = useState(() => isoVon(new Date()))
  const [datum, setDatum] = useState(heute)
  const [ansicht, setAnsicht] = useState<Ansicht>(startAnsicht)
  const [klienten, setKlienten] = useState<Klient[]>([])
  const [termine, setTermine] = useState<Termin[]>([])
  const [offene, setOffene] = useState<Termin[]>([])
  const [offeneAufgeklappt, setOffeneAufgeklappt] = useState(false)
  const [laedt, setLaedt] = useState(true)
  const [geladeneWoche, setGeladeneWoche] = useState<string | null>(null)
  const [fehlt, setFehlt] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  const [stand, setStand] = useState(0)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [details, setDetails] = useState<Termin | null>(null)
  const [finderOffen, setFinderOffen] = useState(false)
  const [meldung, setMeldung] = useState<Meldung | null>(null)

  const montag = wochenStart(datum)
  const tage = useMemo(() => wochentage(montag), [montag])

  useEffect(() => {
    localStorage.setItem(ANSICHT_SPEICHER, ansicht)
  }, [ansicht])

  // Mitternacht überstehen, falls die App offen bleibt.
  useEffect(() => {
    const t = window.setInterval(() => setHeute(isoVon(new Date())), 60_000)
    return () => window.clearInterval(t)
  }, [])

  useEffect(() => {
    supabase
      .from('clients')
      .select('*')
      .order('name')
      .then(({ data, error }) => {
        if (error) setFehler('Die Klienten konnten nicht geladen werden.')
        else setKlienten(data ?? [])
      })
  }, [stand])

  useEffect(() => {
    let abgebrochen = false
    setLaedt(true)
    ladeTermine(montag, plusTage(montag, 6)).then(({ data, error }) => {
      if (abgebrochen) return
      if (tabelleFehlt(error)) setFehlt(true)
      else if (error) setFehler('Die Termine konnten nicht geladen werden.')
      else {
        setTermine(data ?? [])
        setFehler(null)
      }
      setGeladeneWoche(montag)
      setLaedt(false)
    })
    return () => {
      abgebrochen = true
    }
  }, [montag, stand])

  // Vergangene Termine, deren Zeit noch nicht erfasst ist (letzte 8 Wochen).
  useEffect(() => {
    ladeTermine(plusTage(heute, -56), heute).then(({ data }) => {
      setOffene(sortiereTermine((data ?? []).filter((t) => !t.time_entry_id && istVorbei(t))).reverse())
    })
  }, [heute, stand])

  const neuLaden = useCallback(() => setStand((s) => s + 1), [])

  const klientenKarte = useMemo(() => new Map(klienten.map((k) => [k.id, k])), [klienten])
  const klientName = useCallback((id: string) => klientenKarte.get(id)?.name ?? 'Unbekannt', [klientenKarte])
  const weg = useWege(klienten)

  const plaene = useMemo(() => {
    const karte = new Map<string, Tagesplan>()
    for (const d of tage) karte.set(d, erstelleTagesplan(termine.filter((t) => t.date === d), weg))
    return karte
  }, [tage, termine, weg])

  const sichtbareTage = ansicht === 'woche' ? tage : [datum]
  const bilanz = useMemo(() => {
    const liste = sichtbareTage.map((d) => plaene.get(d)!).filter(Boolean)
    let umsatz = 0
    let umsatzVollstaendig = true
    for (const p of liste) {
      for (const t of p.termine) {
        const satz = klientenKarte.get(t.client_id)?.hourly_rate
        if (satz == null) umsatzVollstaendig = false
        else umsatz += (terminDauer(t) / 60) * satz
      }
    }
    return {
      anzahl: liste.reduce((s, p) => s + p.termine.length, 0),
      arbeit: liste.reduce((s, p) => s + p.arbeitsMinuten, 0),
      wegMin: liste.reduce((s, p) => s + p.wegMinuten, 0),
      wegKm: liste.reduce((s, p) => s + p.wegKm, 0),
      probleme: liste.reduce((s, p) => s + p.probleme, 0),
      umsatz,
      umsatzVollstaendig,
    }
  }, [sichtbareTage, plaene, klientenKarte])

  /* ----- Navigation ----- */

  const blaettern = useCallback(
    (richtung: number) => setDatum((d) => plusTage(d, richtung * (ansicht === 'woche' ? 7 : 1))),
    [ansicht],
  )

  const offenesFenster = !!(dialog || details || finderOffen)
  useEffect(() => {
    if (offenesFenster) setMeldung(null)
  }, [offenesFenster])
  useEffect(() => {
    function taste(e: KeyboardEvent) {
      if (offenesFenster || e.metaKey || e.ctrlKey || e.altKey) return
      const ziel = e.target as HTMLElement
      if (ziel.closest('input, textarea, select, [contenteditable]')) return
      if (e.key === 'ArrowLeft') blaettern(-1)
      else if (e.key === 'ArrowRight') blaettern(1)
      else if (e.key === 't' || e.key === 'T') setDatum(isoVon(new Date()))
      else if (e.key === 'n' || e.key === 'N') neuerTermin()
      else return
      e.preventDefault()
    }
    document.addEventListener('keydown', taste)
    return () => document.removeEventListener('keydown', taste)
  })

  // Wischen nach links/rechts blättert (nicht während ein Termin gezogen wird).
  const wischStart = useRef<{ x: number; y: number } | null>(null)

  /* ----- Aktionen ----- */

  function neuerTermin(vorlage?: Partial<TerminVorlage>) {
    const jetzt = new Date()
    const naechsteVolle = Math.min(20 * 60, Math.ceil((jetzt.getHours() * 60 + jetzt.getMinutes() + 1) / 60) * 60)
    const tag = vorlage?.date ?? (ansicht === 'woche' && tage.includes(heute) ? heute : datum)
    setDialog({
      art: 'neu',
      vorlage: { date: tag, start: tag === heute ? naechsteVolle : 9 * 60, ...vorlage },
    })
  }

  function zeigeMeldung(m: Meldung) {
    setMeldung(m)
  }
  useEffect(() => {
    if (!meldung) return
    const t = window.setTimeout(() => setMeldung(null), 6000)
    return () => window.clearTimeout(t)
  }, [meldung])

  async function verschieben(t: Termin, neuesDatum: string, start: number, ende: number) {
    const vorher = { date: t.date, start_time: t.start_time, end_time: t.end_time }
    const nachher = { date: neuesDatum, start_time: zeitText(start), end_time: zeitText(ende) }
    setTermine((liste) => liste.map((x) => (x.id === t.id ? { ...x, ...nachher } : x)))
    const { error } = await supabase.from('appointments').update(nachher).eq('id', t.id)
    if (error) {
      setTermine((liste) => liste.map((x) => (x.id === t.id ? { ...x, ...vorher } : x)))
      setFehler('Der Termin konnte nicht verschoben werden.')
      return
    }
    zeigeMeldung({
      text: `${klientName(t.client_id)} → ${tagTextMittel(neuesDatum)}, ${zeitText(start)}–${zeitText(ende)}`,
      rueckgaengig: async () => {
        setTermine((liste) => liste.map((x) => (x.id === t.id ? { ...x, ...vorher } : x)))
        await supabase.from('appointments').update(vorher).eq('id', t.id)
        setMeldung(null)
      },
    })
  }

  async function schnellErfassen(t: Termin) {
    const { error } = await zeitAusTerminErfassen(t)
    if (error) {
      setFehler('Die Zeit konnte nicht erfasst werden.')
      return
    }
    zeigeMeldung({ text: `Zeit für ${klientName(t.client_id)} erfasst` })
    neuLaden()
  }

  if (fehlt) {
    return (
      <section className="seite">
        <div className="karte einrichtung">
          <h2>Planung einrichten</h2>
          <p>
            Für den Kalender braucht die Datenbank einmalig eine kleine Erweiterung (Termine und Farben
            je Klient). Dazu im Supabase-Dashboard unter <strong>SQL Editor</strong> den Inhalt der Datei{' '}
            <code>supabase/migrations/20261209_planung.sql</code> ausführen und diese Seite neu laden.
          </p>
        </div>
      </section>
    )
  }

  const tagPlan = plaene.get(datum)
  const feierabend =
    tagPlan && tagPlan.termine.length && tagPlan.heimweg
      ? terminEnde(tagPlan.termine[tagPlan.termine.length - 1]) + tagPlan.heimweg.minuten
      : null
  const losGehts =
    tagPlan && tagPlan.termine.length && tagPlan.anfahrt ? terminStart(tagPlan.termine[0]) - tagPlan.anfahrt.minuten : null

  return (
    <section className="seite planung">
      <header className="planung-kopf">
        <div className="planung-titel">
          <h2>{ansicht === 'woche' ? wochenTitel(montag) : tagTextLang(datum)}</h2>
          <span className="kw">KW {kalenderwoche(montag)}</span>
        </div>
        <div className="planung-steuerung">
          <div className="blaettern">
            <button
              type="button"
              className="rund-knopf"
              onClick={() => blaettern(-1)}
              aria-label={ansicht === 'woche' ? 'Vorige Woche' : 'Voriger Tag'}
            >
              <LinksSymbol />
            </button>
            <button
              type="button"
              className="ghost heute-knopf"
              onClick={() => setDatum(heute)}
              disabled={ansicht === 'woche' ? tage.includes(heute) : datum === heute}
            >
              Heute
            </button>
            <button
              type="button"
              className="rund-knopf"
              onClick={() => blaettern(1)}
              aria-label={ansicht === 'woche' ? 'Nächste Woche' : 'Nächster Tag'}
            >
              <RechtsSymbol />
            </button>
          </div>
          <div className="segmente klein" role="radiogroup" aria-label="Ansicht">
            {(['tag', 'woche'] as Ansicht[]).map((a) => (
              <button
                key={a}
                type="button"
                role="radio"
                aria-checked={ansicht === a}
                className={`segment${ansicht === a ? ' aktiv' : ''}`}
                onClick={() => setAnsicht(a)}
              >
                {a === 'tag' ? 'Tag' : 'Woche'}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="planung-aktionen">
        <button type="button" className="primary mit-symbol" onClick={() => neuerTermin()}>
          <PlusSymbol /> Termin
        </button>
        <button type="button" className="ghost mit-symbol finder-knopf" onClick={() => setFinderOffen(true)}>
          <ZauberSymbol /> <span className="nur-gross">Wo passt ein neuer Termin?</span>
          <span className="nur-klein">Wo passt es?</span>
        </button>
      </div>

      {fehler && (
        <p className="error" role="alert">
          {fehler}
        </p>
      )}

      <div className={`kennzahlen${laedt ? ' laedt' : ''}`}>
        <div className="kennzahl">
          <span className="kennzahl-wert">{bilanz.anzahl}</span>
          <span className="kennzahl-titel">{bilanz.anzahl === 1 ? 'Termin' : 'Termine'}</span>
        </div>
        <div className="kennzahl">
          <span className="kennzahl-wert">{formatiereStunden(bilanz.arbeit)}</span>
          <span className="kennzahl-titel">Std bei Klienten</span>
        </div>
        <div className="kennzahl">
          <span className="kennzahl-wert">
            {bilanz.umsatzVollstaendig ? '' : '≥ '}
            {formatiereEuro(bilanz.umsatz).replace(/,00\s€/, ' €')}
          </span>
          <span className="kennzahl-titel">voraussichtlich</span>
        </div>
        <div className="kennzahl">
          <span className="kennzahl-wert">{formatiereStunden(bilanz.wegMin)}</span>
          <span className="kennzahl-titel">Std unterwegs · {formatiereKm(Math.round(bilanz.wegKm))}</span>
        </div>
      </div>

      {bilanz.probleme > 0 && (
        <p className="planung-warnung" role="status">
          {bilanz.probleme === 1
            ? 'An einer Stelle reicht die Zeit für den Weg nicht – rot markiert.'
            : `An ${bilanz.probleme} Stellen reicht die Zeit für den Weg nicht – rot markiert.`}
        </p>
      )}

      {offene.length > 0 && (
        <div className="karte offene-erfassung">
          <button
            type="button"
            className="offene-kopf"
            aria-expanded={offeneAufgeklappt}
            onClick={() => setOffeneAufgeklappt((w) => !w)}
          >
            <span className="offen-punkt" />
            <span>
              {offene.length === 1
                ? '1 vergangener Termin ist noch nicht als Zeit erfasst'
                : `${offene.length} vergangene Termine sind noch nicht als Zeit erfasst`}
            </span>
            <span className="offene-pfeil">{offeneAufgeklappt ? 'Weniger' : 'Anzeigen'}</span>
          </button>
          {offeneAufgeklappt && (
            <ul className="offene-liste">
              {offene.slice(0, 12).map((t) => (
                <li key={t.id}>
                  <button type="button" className="offene-termin" onClick={() => setDetails(t)}>
                    <span className="chip-punkt" style={{ background: klientFarbe(klientenKarte.get(t.client_id)) }} />
                    <span>
                      <strong>{klientName(t.client_id)}</strong>
                      <span className="hinweis">
                        {' '}
                        · {tagTextMittel(t.date)}, {zeitText(terminStart(t))}–{zeitText(terminEnde(t))}
                      </span>
                    </span>
                  </button>
                  <button type="button" className="ghost schmal" onClick={() => schnellErfassen(t)}>
                    Erfassen
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {ansicht === 'tag' && (
        <>
          <div className="wochenstreifen" role="tablist" aria-label="Tag wählen">
            {tage.map((d) => {
              const p = plaene.get(d)
              const farben = [...new Set(p?.termine.map((t) => klientFarbe(klientenKarte.get(t.client_id))) ?? [])]
              return (
                <button
                  key={d}
                  type="button"
                  role="tab"
                  aria-selected={d === datum}
                  className={`streifen-tag${d === datum ? ' aktiv' : ''}${d === heute ? ' heute' : ''}`}
                  onClick={() => setDatum(d)}
                >
                  <span className="streifen-wt">{WOCHENTAGE_KURZ[(datumVon(d).getDay() + 6) % 7]}</span>
                  <span className="streifen-zahl">{datumVon(d).getDate()}</span>
                  <span className="streifen-punkte">
                    {farben.slice(0, 4).map((f) => (
                      <span key={f} style={{ background: f }} />
                    ))}
                    {p && p.probleme > 0 && <span className="problem" />}
                  </span>
                </button>
              )
            })}
          </div>
          {tagPlan && tagPlan.termine.length > 0 && losGehts !== null && feierabend !== null && (
            <p className="tagesbogen">
              Losfahren um <strong>{zeitText(losGehts)}</strong> · wieder zu Hause ca.{' '}
              <strong>{zeitText(feierabend)}</strong>
            </p>
          )}
        </>
      )}

      <div
        className="kalender-huelle"
        onTouchStart={(e) => {
          const t = e.touches[0]
          wischStart.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null
        }}
        onTouchEnd={(e) => {
          const s = wischStart.current
          wischStart.current = null
          if (!s || document.body.classList.contains('zieht')) return
          const t = e.changedTouches[0]
          const dx = t.clientX - s.x
          const dy = t.clientY - s.y
          if (Math.abs(dx) > 70 && Math.abs(dy) < 45) blaettern(dx < 0 ? 1 : -1)
        }}
      >
        <Kalenderraster
          key={`${ansicht}-${ansicht === 'woche' ? montag : datum}`}
          tage={sichtbareTage}
          termine={termine.filter((t) => sichtbareTage.includes(t.date) || ansicht === 'woche')}
          klienten={klientenKarte}
          weg={weg}
          heute={heute}
          zeigeKopf={ansicht === 'woche'}
          bereit={!laedt && geladeneWoche === montag}
          onLeerTippen={(d, minute) => neuerTermin({ date: d, start: minute })}
          onTerminTippen={setDetails}
          onVerschieben={verschieben}
        />
      </div>

      {!laedt && termine.length === 0 && (
        <p className="hinweis zentriert">
          Diese Woche ist noch leer. Tippe auf eine freie Stelle im Kalender, um einen Termin einzutragen.
        </p>
      )}

      <p className="hinweis klein zentriert tipp">
        Tipp: Termin gedrückt halten und ziehen zum Verschieben · unten am Termin ziehen ändert die Dauer.
      </p>

      {dialog && (
        <TerminDialog
          klienten={klienten}
          bekannte={termine}
          weg={weg}
          vorlage={dialog.art === 'neu' ? dialog.vorlage : undefined}
          termin={dialog.art === 'bearbeiten' ? dialog.termin : undefined}
          onSchliessen={() => setDialog(null)}
          onGespeichert={() => {
            const ziel = dialog.art === 'neu' ? dialog.vorlage.date : null
            setDialog(null)
            if (ziel && !tage.includes(ziel)) setDatum(ziel)
            neuLaden()
          }}
        />
      )}

      {details && (
        <TerminDetails
          termin={details}
          klient={klientenKarte.get(details.client_id)}
          plan={plaene.get(details.date)}
          klientName={klientName}
          onSchliessen={() => setDetails(null)}
          onBearbeiten={() => {
            setDialog({ art: 'bearbeiten', termin: details })
            setDetails(null)
          }}
          onGeaendert={() => {
            setDetails(null)
            neuLaden()
          }}
          onKlientOeffnen={(k) => {
            setDetails(null)
            onKlientOeffnen(k)
          }}
        />
      )}

      {finderOffen && (
        <PlatzFinder
          klienten={klienten}
          heute={heute}
          onSchliessen={() => setFinderOffen(false)}
          onEinplanen={(v) => {
            setFinderOffen(false)
            setDialog({ art: 'neu', vorlage: { client_id: v.client_id, date: v.date, start: v.start, dauer: v.dauer, wochen: v.wochen } })
          }}
        />
      )}

      {meldung && (
        <div className="meldung" role="status">
          <span>{meldung.text}</span>
          {meldung.rueckgaengig && (
            <button type="button" onClick={meldung.rueckgaengig}>
              Rückgängig
            </button>
          )}
        </div>
      )}
    </section>
  )
}
