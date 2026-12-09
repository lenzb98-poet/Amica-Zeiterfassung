import { useEffect, useMemo, useState, type FormEvent } from 'react'
import type { Klient } from '../lib/typen'
import { klientFarbe } from '../lib/farben'
import { formatiereDauer, formatiereStunden } from '../lib/format'
import { adresseVon } from '../lib/geo'
import {
  erstelleTagesplan,
  minutenVon,
  plusTage,
  rhythmusText,
  tagTextMittel,
  terminDauer,
  terminEnde,
  terminStart,
  zeitText,
  type Luecke,
  type Termin,
  type Weg,
  type Wegrechner,
} from '../lib/planung'
import {
  ladeTermine,
  serienLaenge,
  termineAnlegen,
  terminAendern,
  type TerminDaten,
  type Umfang,
} from '../lib/termine'
import Blatt from './Blatt'
import KlientenWahl from './KlientenWahl'
import { AutoSymbol, OrtSymbol, WiederholenSymbol } from './Symbole'

export type TerminVorlage = {
  client_id?: string
  date: string
  start: number
  dauer?: number
  wochen?: number
}

type Props = {
  klienten: Klient[]
  /** Bekannte Termine, um die übliche Dauer je Klient vorzuschlagen. */
  bekannte: Termin[]
  weg: Wegrechner
  vorlage?: TerminVorlage
  termin?: Termin
  onGespeichert: () => void
  onSchliessen: () => void
}

const DAUERN = [60, 90, 120, 180]
const RHYTHMEN = [
  { wochen: 0, text: 'Einmalig' },
  { wochen: 1, text: 'Jede Woche' },
  { wochen: 2, text: 'Alle 2 Wochen' },
  { wochen: 4, text: 'Alle 4 Wochen' },
]

function dauerText(min: number): string {
  if (min % 60 === 0) return `${min / 60} Std`
  if (min % 60 === 30) return `${Math.floor(min / 60)},5 Std`
  return formatiereDauer(min)
}

export default function TerminDialog({ klienten, bekannte, weg, vorlage, termin, onGespeichert, onSchliessen }: Props) {
  const bearbeiten = !!termin
  const [clientId, setClientId] = useState<string | null>(termin?.client_id ?? vorlage?.client_id ?? null)
  const [datum, setDatum] = useState(termin?.date ?? vorlage?.date ?? '')
  const [start, setStart] = useState(zeitText(termin ? terminStart(termin) : vorlage?.start ?? 9 * 60))
  const [dauer, setDauer] = useState(termin ? terminDauer(termin) : vorlage?.dauer ?? 120)
  const [dauerVonHand, setDauerVonHand] = useState(!!termin || !!vorlage?.dauer)
  const [wochen, setWochen] = useState(vorlage?.wochen ?? 0)
  const [bis, setBis] = useState(() => plusTage(termin?.date ?? vorlage?.date ?? '', 7 * 13 - 1))
  const [notiz, setNotiz] = useState(termin?.note ?? '')
  const [notizOffen, setNotizOffen] = useState(!!termin?.note)
  const [umfang, setUmfang] = useState<Umfang>('einer')
  const [speichert, setSpeichert] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  const [umfeld, setUmfeld] = useState<Termin[] | null>(null)

  const klient = klienten.find((k) => k.id === clientId) ?? null
  const startMin = start ? minutenVon(start) : null
  const endeMin = startMin !== null ? startMin + dauer : null
  const gueltig = !!clientId && !!datum && startMin !== null && endeMin !== null && endeMin <= 24 * 60 - 1 && dauer >= 15

  // Übliche Dauer des Klienten übernehmen, solange nicht von Hand gewählt.
  function klientWaehlen(id: string) {
    setClientId(id)
    if (dauerVonHand) return
    const letzte = [...bekannte].reverse().find((t) => t.client_id === id)
    if (letzte) setDauer(terminDauer(letzte))
  }

  const dauerAuswahl = useMemo(() => {
    const liste = [...DAUERN]
    if (!liste.includes(dauer)) liste.push(dauer)
    return liste.sort((a, b) => a - b)
  }, [dauer])

  const serienDaten = useMemo(() => {
    if (bearbeiten || !wochen || !datum || !bis || bis < datum) return [datum]
    const liste: string[] = []
    for (let d = datum; d <= bis && liste.length < 60; d = plusTage(d, 7 * wochen)) liste.push(d)
    return liste
  }, [bearbeiten, wochen, datum, bis])

  // Termine rund um den gewählten Zeitraum laden, um zu prüfen, ob es passt.
  useEffect(() => {
    if (!datum) return
    let abgebrochen = false
    const letzter = serienDaten[serienDaten.length - 1] ?? datum
    const t = window.setTimeout(async () => {
      const { data } = await ladeTermine(datum, letzter)
      if (!abgebrochen) setUmfeld(data ?? [])
    }, 200)
    return () => {
      abgebrochen = true
      window.clearTimeout(t)
    }
  }, [datum, serienDaten])

  const pruefung = useMemo(() => {
    if (!umfeld || !gueltig || !clientId || startMin === null || endeMin === null) return null
    const ergebnisse = serienDaten.map((d) => {
      const neu: Termin = {
        id: '__neu__',
        client_id: clientId,
        date: d,
        start_time: zeitText(startMin),
        end_time: zeitText(endeMin),
        note: null,
        series_id: null,
        repeat_weeks: null,
        time_entry_id: null,
        created_at: '',
      }
      const tag = umfeld.filter((t) => t.date === d && t.id !== termin?.id)
      const plan = erstelleTagesplan([...tag, neu], weg)
      const vorher = plan.luecken.find((l) => l.nach.id === '__neu__') ?? null
      const nachher = plan.luecken.find((l) => l.vor.id === '__neu__') ?? null
      const schlecht = [vorher, nachher].some((l) => l && (l.status === 'zuKnapp' || l.status === 'ueberschneidung'))
      return { datum: d, plan, vorher, nachher, schlecht, erster: plan.termine[0]?.id === '__neu__' }
    })
    return ergebnisse
  }, [umfeld, gueltig, clientId, startMin, endeMin, serienDaten, weg, termin?.id])

  async function speichern(e: FormEvent) {
    e.preventDefault()
    if (!gueltig || speichert || startMin === null || endeMin === null || !clientId) return
    setSpeichert(true)
    setFehler(null)
    const daten: TerminDaten = {
      client_id: clientId,
      date: datum,
      start_time: zeitText(startMin),
      end_time: zeitText(endeMin),
      note: notiz.trim() || null,
    }
    const { error } = termin
      ? await terminAendern(termin, daten, umfang)
      : await termineAnlegen(daten, wochen, wochen ? bis : null)
    setSpeichert(false)
    if (error) {
      setFehler('Der Termin konnte nicht gespeichert werden.')
      return
    }
    onGespeichert()
  }

  const anzahl = !bearbeiten && wochen && bis >= datum ? serienLaenge(datum, wochen, bis) : 1
  const farbe = klient ? klientFarbe(klient) : undefined

  return (
    <Blatt
      titel={bearbeiten ? 'Termin bearbeiten' : 'Neuer Termin'}
      onSchliessen={onSchliessen}
      farbe={farbe}
      fuss={
        <div className="knopfreihe">
          <button type="button" className="ghost" onClick={onSchliessen}>
            Abbrechen
          </button>
          <button type="submit" form="termin-formular" className="primary" disabled={!gueltig || speichert}>
            {speichert
              ? 'Speichern …'
              : bearbeiten
                ? 'Änderungen speichern'
                : anzahl > 1
                  ? `${anzahl} Termine eintragen`
                  : 'Termin eintragen'}
          </button>
        </div>
      }
    >
      <form id="termin-formular" className="termin-formular" onSubmit={speichern}>
        <div className="field">
          Klient
          <KlientenWahl klienten={klienten} wert={clientId} onWahl={klientWaehlen} />
          {klient && adresseVon(klient) && (
            <span className="feld-hinweis mit-symbol">
              <OrtSymbol />
              {adresseVon(klient)}
            </span>
          )}
        </div>

        <div className="feldpaar">
          <label className="field">
            Datum
            <input type="date" value={datum} onChange={(e) => setDatum(e.target.value)} required />
          </label>
          <label className="field feld-zeit">
            Beginn
            <input type="time" step={900} value={start} onChange={(e) => setStart(e.target.value)} required />
          </label>
        </div>

        <div className="field">
          Dauer
          <div className="segmente" role="radiogroup" aria-label="Dauer">
            {dauerAuswahl.map((d) => (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={dauer === d}
                className={`segment${dauer === d ? ' aktiv' : ''}`}
                onClick={() => {
                  setDauer(d)
                  setDauerVonHand(true)
                }}
              >
                {dauerText(d)}
              </button>
            ))}
            <label className="segment-bis">
              bis
              <input
                type="time"
                step={900}
                value={endeMin !== null ? zeitText(endeMin) : ''}
                onChange={(e) => {
                  if (!e.target.value || startMin === null) return
                  const neu = minutenVon(e.target.value) - startMin
                  if (neu >= 15) {
                    setDauer(neu)
                    setDauerVonHand(true)
                  }
                }}
                aria-label="Ende"
              />
            </label>
          </div>
        </div>

        {!bearbeiten && (
          <div className="field">
            Wiederholen
            <div className="segmente" role="radiogroup" aria-label="Wiederholen">
              {RHYTHMEN.map((r) => (
                <button
                  key={r.wochen}
                  type="button"
                  role="radio"
                  aria-checked={wochen === r.wochen}
                  className={`segment${wochen === r.wochen ? ' aktiv' : ''}`}
                  onClick={() => setWochen(r.wochen)}
                >
                  {r.text}
                </button>
              ))}
            </div>
            {wochen > 0 && (
              <label className="serie-bis">
                bis einschließlich
                <input type="date" value={bis} min={datum} onChange={(e) => setBis(e.target.value)} />
                <span className="feld-hinweis">{anzahl} Termine</span>
              </label>
            )}
          </div>
        )}

        {bearbeiten && termin?.series_id && (
          <div className="field">
            <span className="mit-symbol">
              <WiederholenSymbol /> Teil einer Serie ({rhythmusText(termin.repeat_weeks)?.toLowerCase()})
            </span>
            <div className="segmente" role="radiogroup" aria-label="Änderung gilt für">
              <button
                type="button"
                role="radio"
                aria-checked={umfang === 'einer'}
                className={`segment${umfang === 'einer' ? ' aktiv' : ''}`}
                onClick={() => setUmfang('einer')}
              >
                Nur dieser Termin
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={umfang === 'folgende'}
                className={`segment${umfang === 'folgende' ? ' aktiv' : ''}`}
                onClick={() => setUmfang('folgende')}
              >
                Auch alle folgenden
              </button>
            </div>
          </div>
        )}

        {notizOffen ? (
          <label className="field">
            Notiz
            <textarea
              value={notiz}
              onChange={(e) => setNotiz(e.target.value)}
              rows={2}
              placeholder="z. B. Arzttermin begleiten, Einkauf mitbringen"
            />
          </label>
        ) : (
          <button type="button" className="text-knopf" onClick={() => setNotizOffen(true)}>
            + Notiz hinzufügen
          </button>
        )}

        <Pruefung ergebnisse={pruefung} klienten={klienten} serie={serienDaten.length > 1} />

        {fehler && (
          <p className="error" role="alert">
            {fehler}
          </p>
        )}
      </form>
    </Blatt>
  )
}

type Ergebnis = {
  datum: string
  plan: ReturnType<typeof erstelleTagesplan>
  vorher: Luecke | null
  nachher: Luecke | null
  schlecht: boolean
  erster: boolean
}

function Pruefung({ ergebnisse, klienten, serie }: { ergebnisse: Ergebnis[] | null; klienten: Klient[]; serie: boolean }) {
  if (!ergebnisse) {
    return (
      <div className="pruefung leer" aria-live="polite">
        Wähle Klient und Uhrzeit – dann siehst du hier, ob die Wege passen.
      </div>
    )
  }

  const name = (id: string) => klienten.find((k) => k.id === id)?.name ?? 'Termin'

  if (serie) {
    const schlechte = ergebnisse.filter((e) => e.schlecht)
    return (
      <div className={`pruefung ${schlechte.length ? 'warnung' : 'gut'}`} aria-live="polite">
        {schlechte.length === 0 ? (
          <strong>Passt an allen {ergebnisse.length} Terminen – genug Zeit für die Wege.</strong>
        ) : (
          <>
            <strong>
              An {schlechte.length} von {ergebnisse.length} Tagen wird es eng:
            </strong>
            <ul>
              {schlechte.slice(0, 4).map((e) => (
                <li key={e.datum}>
                  {tagTextMittel(e.datum)}: {beschreibeProblem(e, name)}
                </li>
              ))}
              {schlechte.length > 4 && <li>… und {schlechte.length - 4} weitere</li>}
            </ul>
          </>
        )}
      </div>
    )
  }

  const e = ergebnisse[0]
  return (
    <div className={`pruefung ${e.schlecht ? 'warnung' : 'gut'}`} aria-live="polite">
      <ul className="pruefung-wege">
        {e.erster ? (
          <li>
            <AutoSymbol />
            <span>
              Erster Termin des Tages · {wegText(e.plan.anfahrt)} von zu Hause
            </span>
          </li>
        ) : (
          e.vorher && <WegZeile luecke={e.vorher} richtung="vorher" name={name(e.vorher.vor.client_id)} />
        )}
        {e.nachher ? (
          <WegZeile luecke={e.nachher} richtung="nachher" name={name(e.nachher.nach.client_id)} />
        ) : (
          <li>
            <AutoSymbol />
            <span>Letzter Termin · {wegText(e.plan.heimweg)} nach Hause</span>
          </li>
        )}
      </ul>
      <p className="pruefung-bilanz">
        Der Tag danach: {formatiereStunden(e.plan.arbeitsMinuten)} Std bei Klienten ·{' '}
        {formatiereStunden(e.plan.wegMinuten)} Std unterwegs
      </p>
    </div>
  )
}

function wegText(w: Weg | null): string {
  if (!w) return ''
  return `${w.genau ? '' : 'ca. '}${w.minuten} Min`
}

function WegZeile({ luecke, richtung, name }: { luecke: Luecke; richtung: 'vorher' | 'nachher'; name: string }) {
  const { status, frei, weg } = luecke
  const wann =
    richtung === 'vorher'
      ? `Vorher ${name} bis ${zeitText(terminEnde(luecke.vor))}`
      : `Danach ${name} ab ${zeitText(terminStart(luecke.nach))}`
  const bewertung =
    status === 'ueberschneidung'
      ? 'überschneidet sich!'
      : status === 'zuKnapp'
        ? `${wegText(weg)} Fahrt, aber nur ${frei} Min Zeit`
        : status === 'knapp'
          ? `${wegText(weg)} Fahrt – knapp, ${frei} Min Zeit`
          : `${wegText(weg)} Fahrt, ${frei} Min Zeit`
  return (
    <li className={status}>
      <AutoSymbol />
      <span>
        {wann} · {bewertung}
      </span>
    </li>
  )
}

function beschreibeProblem(e: Ergebnis, name: (id: string) => string): string {
  const l = [e.vorher, e.nachher].find((x) => x && (x.status === 'zuKnapp' || x.status === 'ueberschneidung'))
  if (!l) return 'eng'
  const andere = l.vor.id === '__neu__' ? l.nach : l.vor
  return l.status === 'ueberschneidung'
    ? `überschneidet sich mit ${name(andere.client_id)}`
    : `nur ${l.frei} Min bis ${name(andere.client_id)}, Fahrt ${wegText(l.weg)}`
}
