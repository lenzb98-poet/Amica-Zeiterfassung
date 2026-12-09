import { useEffect, useMemo, useState } from 'react'
import type { Klient } from '../lib/typen'
import { klientFarbe, transparent } from '../lib/farben'
import { normalisiereAdresse } from '../lib/geo'
import {
  NEUE_ADRESSE,
  WOCHENTAGE_KURZ,
  findePlaetze,
  minutenVon,
  plusTage,
  tagTextMittel,
  terminEnde,
  terminStart,
  zeitText,
  type Platzvorschlag,
  type Termin,
} from '../lib/planung'
import { ladeTermine } from '../lib/termine'
import { useWege } from '../lib/useWege'
import Blatt from './Blatt'
import KlientenWahl from './KlientenWahl'
import { RadSymbol } from './Symbole'

type Props = {
  klienten: Klient[]
  heute: string
  onEinplanen: (v: { client_id: string; date: string; start: number; dauer: number; wochen: number }) => void
  onSchliessen: () => void
}

const EINSTELLUNGEN = 'amica-platzfinder-v1'

type Einstellungen = { tage: number[]; von: string; bis: string }

function ladeEinstellungen(): Einstellungen {
  try {
    const gespeichert = JSON.parse(localStorage.getItem(EINSTELLUNGEN) ?? 'null')
    if (gespeichert?.tage && gespeichert.von && gespeichert.bis) return gespeichert
  } catch {
    // Standardwerte
  }
  return { tage: [0, 1, 2, 3, 4], von: '08:00', bis: '18:00' }
}

const DAUERN = [60, 90, 120, 180]
const WOCHENTAG_LANG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']

export default function PlatzFinder({ klienten, heute, onEinplanen, onSchliessen }: Props) {
  const [fuer, setFuer] = useState<'klient' | 'adresse'>(klienten.length ? 'klient' : 'adresse')
  const [clientId, setClientId] = useState<string | null>(null)
  const [strasse, setStrasse] = useState('')
  const [plz, setPlz] = useState('')
  const [ort, setOrt] = useState('Berlin')
  const [dauer, setDauer] = useState(120)
  const [rhythmus, setRhythmus] = useState(1)
  const [einst, setEinst] = useState<Einstellungen>(ladeEinstellungen)
  const [termine, setTermine] = useState<Termin[] | null>(null)

  useEffect(() => {
    localStorage.setItem(EINSTELLUNGEN, JSON.stringify(einst))
  }, [einst])

  const ab = plusTage(heute, 1)
  useEffect(() => {
    ladeTermine(ab, plusTage(ab, 7 * 4 * 4)).then(({ data }) => setTermine(data ?? []))
  }, [ab])

  // Erst nach einer kurzen Tipp-Pause nachschlagen, nicht bei jeder Taste.
  const getippt = fuer === 'adresse' ? normalisiereAdresse(strasse, plz, ort) : null
  const [neueAdresse, setNeueAdresse] = useState<string | null>(null)
  useEffect(() => {
    const t = window.setTimeout(() => setNeueAdresse(getippt), 900)
    return () => window.clearTimeout(t)
  }, [getippt])
  const extra = useMemo(() => (neueAdresse ? { [NEUE_ADRESSE]: neueAdresse } : undefined), [neueAdresse])
  const weg = useWege(klienten, extra)

  const wer = fuer === 'klient' ? clientId : neueAdresse ? NEUE_ADRESSE : null
  const vonMin = minutenVon(einst.von || '08:00')
  const bisMin = minutenVon(einst.bis || '18:00')

  const vorschlaege = useMemo(() => {
    if (!termine || !wer || !einst.tage.length || bisMin - vonMin < dauer) return null
    return findePlaetze({
      termine,
      wer,
      dauer,
      fensterVon: vonMin,
      fensterBis: bisMin,
      wochentage: einst.tage,
      weg,
      ab,
      rhythmus,
    })
  }, [termine, wer, dauer, vonMin, bisMin, einst.tage, weg, ab, rhythmus])

  const nachTag = useMemo(() => {
    const karte = new Map<string, Termin[]>()
    for (const t of termine ?? []) karte.set(t.date, [...(karte.get(t.date) ?? []), t])
    return karte
  }, [termine])

  function tagUmschalten(i: number) {
    setEinst((e) => ({
      ...e,
      tage: e.tage.includes(i) ? e.tage.filter((t) => t !== i) : [...e.tage, i].sort(),
    }))
  }

  return (
    <Blatt titel="Wo passt ein neuer Termin?" onSchliessen={onSchliessen} breit>
      <div className="platzfinder">
        <div className="segmente" role="radiogroup" aria-label="Für wen">
          <button
            type="button"
            role="radio"
            aria-checked={fuer === 'klient'}
            className={`segment${fuer === 'klient' ? ' aktiv' : ''}`}
            onClick={() => setFuer('klient')}
          >
            Bestehender Klient
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={fuer === 'adresse'}
            className={`segment${fuer === 'adresse' ? ' aktiv' : ''}`}
            onClick={() => setFuer('adresse')}
          >
            Neue Anfrage (Adresse)
          </button>
        </div>

        {fuer === 'klient' ? (
          <KlientenWahl klienten={klienten} wert={clientId} onWahl={setClientId} />
        ) : (
          <div className="adresse-felder">
            <label className="field">
              Straße und Hausnummer
              <input value={strasse} onChange={(e) => setStrasse(e.target.value)} placeholder="z. B. Soorstr. 74" />
            </label>
            <div className="feldpaar">
              <label className="field feld-plz">
                PLZ
                <input value={plz} onChange={(e) => setPlz(e.target.value)} inputMode="numeric" placeholder="14050" />
              </label>
              <label className="field">
                Ort
                <input value={ort} onChange={(e) => setOrt(e.target.value)} />
              </label>
            </div>
          </div>
        )}

        <div className="platz-optionen">
          <div className="field">
            Dauer
            <div className="segmente" role="radiogroup" aria-label="Dauer">
              {DAUERN.map((d) => (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={dauer === d}
                  className={`segment${dauer === d ? ' aktiv' : ''}`}
                  onClick={() => setDauer(d)}
                >
                  {d % 60 ? `${Math.floor(d / 60)},5` : d / 60} Std
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            Rhythmus
            <div className="segmente" role="radiogroup" aria-label="Rhythmus">
              {[
                [1, 'Jede Woche'],
                [2, 'Alle 2 Wochen'],
                [0, 'Einmalig'],
              ].map(([w, text]) => (
                <button
                  key={w}
                  type="button"
                  role="radio"
                  aria-checked={rhythmus === w}
                  className={`segment${rhythmus === w ? ' aktiv' : ''}`}
                  onClick={() => setRhythmus(w as number)}
                >
                  {text}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            Wann kann ich?
            <div className="tage-wahl">
              {WOCHENTAGE_KURZ.map((t, i) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={einst.tage.includes(i)}
                  className={`tag-knopf${einst.tage.includes(i) ? ' aktiv' : ''}`}
                  onClick={() => tagUmschalten(i)}
                >
                  {t}
                </button>
              ))}
              <span className="zeitfenster">
                <input
                  type="time"
                  step={1800}
                  value={einst.von}
                  onChange={(e) => setEinst({ ...einst, von: e.target.value })}
                  aria-label="Frühester Beginn"
                />
                –
                <input
                  type="time"
                  step={1800}
                  value={einst.bis}
                  onChange={(e) => setEinst({ ...einst, bis: e.target.value })}
                  aria-label="Spätestes Ende"
                />
              </span>
            </div>
          </div>
        </div>

        <section className="vorschlaege" aria-live="polite">
          {!wer ? (
            <p className="hinweis">
              {fuer === 'klient'
                ? 'Wähle einen Klienten – die besten Plätze erscheinen sofort.'
                : 'Gib die Adresse ein – die besten Plätze erscheinen sofort.'}
            </p>
          ) : !vorschlaege ? (
            <p className="hinweis">Einen Moment …</p>
          ) : vorschlaege.length === 0 ? (
            <p className="hinweis">
              In diesem Zeitfenster ist leider kein Platz mit genug Wegzeit frei. Probiere andere Tage oder
              ein größeres Zeitfenster.
            </p>
          ) : (
            <>
              <h3 className="vorschlaege-titel">Die besten Plätze</h3>
              <ol className="vorschlag-liste">
                {vorschlaege.map((v, i) => (
                  <Vorschlag
                    key={`${v.datum}-${v.start}`}
                    v={v}
                    beste={i === 0}
                    serie={rhythmus > 0}
                    tag={nachTag.get(v.datum) ?? []}
                    klienten={klienten}
                    farbe={fuer === 'klient' ? klientFarbe(klienten.find((k) => k.id === clientId)) : '#2f6f6b'}
                    fensterVon={vonMin}
                    fensterBis={bisMin}
                    kannEinplanen={fuer === 'klient' && !!clientId}
                    onEinplanen={() =>
                      clientId && onEinplanen({ client_id: clientId, date: v.datum, start: v.start, dauer, wochen: rhythmus })
                    }
                  />
                ))}
              </ol>
              {fuer === 'adresse' && (
                <p className="hinweis klein">
                  Gefällt dir ein Platz? Lege die Person unter „Zeiterfassung“ als Klienten an – dann kannst du
                  den Termin hier direkt eintragen.
                </p>
              )}
            </>
          )}
        </section>
      </div>
    </Blatt>
  )
}

type VorschlagProps = {
  v: Platzvorschlag
  beste: boolean
  serie: boolean
  tag: Termin[]
  klienten: Klient[]
  farbe: string
  fensterVon: number
  fensterBis: number
  kannEinplanen: boolean
  onEinplanen: () => void
}

function Vorschlag({ v, beste, serie, tag, klienten, farbe, fensterVon, fensterBis, kannEinplanen, onEinplanen }: VorschlagProps) {
  const name = (id: string) => klienten.find((k) => k.id === id)?.name ?? 'Termin'
  const von = Math.min(fensterVon, ...tag.map(terminStart)) - 30
  const bis = Math.max(fensterBis, ...tag.map(terminEnde)) + 30
  const pos = (m: number) => `${((m - von) / (bis - von)) * 100}%`

  return (
    <li className={`karte vorschlag${beste ? ' beste' : ''}`}>
      <div className="vorschlag-kopf">
        <div>
          {beste && <span className="beste-marke">Beste Wahl</span>}
          <strong className="vorschlag-zeit">
            {serie ? `${WOCHENTAG_LANG[v.wochentag]}s` : tagTextMittel(v.datum)}, {zeitText(v.start)} – {zeitText(v.ende)}
          </strong>
          <span className="vorschlag-text">
            <RadSymbol />
            {v.mehrWeg <= 5 ? 'kaum Umweg' : `ca. +${v.mehrWeg} Min Radweg`}
            {v.vorher && ` · nach ${name(v.vorher.client_id)}`}
            {v.nachher && ` · vor ${name(v.nachher.client_id)}`}
            {!v.vorher && !v.nachher && ' · Tag noch frei'}
            {serie && v.passtWochen !== undefined && v.passtWochen < (v.gepruefteWochen ?? 0) && (
              <span className="warnung"> · passt in {v.passtWochen} von {v.gepruefteWochen} Wochen</span>
            )}
          </span>
        </div>
        {kannEinplanen && (
          <button type="button" className="primary schmal" onClick={onEinplanen}>
            Einplanen
          </button>
        )}
      </div>

      <div className="mini-tag" aria-hidden="true">
        {tag.map((t) => {
          const f = klientFarbe(klienten.find((k) => k.id === t.client_id))
          return (
            <span
              key={t.id}
              className="mini-block"
              style={{
                left: pos(terminStart(t)),
                width: `calc(${pos(terminEnde(t))} - ${pos(terminStart(t))})`,
                background: transparent(f, 0.28),
                borderColor: f,
              }}
            />
          )
        })}
        <span
          className="mini-block neu"
          style={{
            left: pos(v.start),
            width: `calc(${pos(v.ende)} - ${pos(v.start)})`,
            borderColor: farbe,
            background: transparent(farbe, 0.18),
          }}
        />
        {[8, 10, 12, 14, 16, 18].map((h) =>
          h * 60 > von && h * 60 < bis ? (
            <span key={h} className="mini-stunde" style={{ left: pos(h * 60) }}>
              {h}
            </span>
          ) : null,
        )}
      </div>
    </li>
  )
}
