import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import type { Klient, Zeiteintrag } from '../lib/typen'
import {
  berechneMinuten,
  formatiereDatum,
  formatiereDauer,
  formatiereEuro,
  formatiereUhrzeit,
  gruppiereNachMonat,
  heuteIso,
} from '../lib/format'
import Klientenfoto from './Klientenfoto'
import Unterschriftsfeld from './Unterschriftsfeld'
import Aktionsmenue from './Aktionsmenue'
import { klientFarbe } from '../lib/farben'
import type { Termin } from '../lib/planung'

type Props = {
  klient: Klient
  onZurueck: () => void
}

export default function Klientenseite({ klient, onZurueck }: Props) {
  const [eintraege, setEintraege] = useState<Zeiteintrag[]>([])
  const [laedt, setLaedt] = useState(true)
  const [fehler, setFehler] = useState<string | null>(null)

  const [datum, setDatum] = useState(heuteIso)
  const [start, setStart] = useState('')
  const [ende, setEnde] = useState('')
  const [notiz, setNotiz] = useState('')
  const [unterschrift, setUnterschrift] = useState<string | null>(null)
  const [unterschriftOffen, setUnterschriftOffen] = useState(false)
  const [speichert, setSpeichert] = useState(false)
  const [bearbeiteterEintrag, setBearbeiteterEintrag] = useState<Zeiteintrag | null>(null)
  const formularRef = useRef<HTMLFormElement>(null)
  const [geplante, setGeplante] = useState<Termin[]>([])
  const [ausTermin, setAusTermin] = useState<string | null>(null)

  useEffect(() => {
    ladeEintraege()
    ladeGeplante()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [klient.id])

  /** Geplante Termine (Reiter "Planung") von heute und gestern, die noch nicht erfasst sind. */
  async function ladeGeplante() {
    const heute = heuteIso()
    const gestern = new Date()
    gestern.setDate(gestern.getDate() - 1)
    const { data, error } = await supabase
      .from('appointments')
      .select('*')
      .eq('client_id', klient.id)
      .is('time_entry_id', null)
      .gte('date', gestern.toLocaleDateString('sv-SE'))
      .lte('date', heute)
      .order('date')
      .order('start_time')
    // Ohne Planungs-Tabelle einfach nichts anzeigen.
    setGeplante(error ? [] : ((data ?? []) as Termin[]))
  }

  function terminUebernehmen(t: Termin) {
    setBearbeiteterEintrag(null)
    setDatum(t.date)
    setStart(t.start_time.slice(0, 5))
    setEnde(t.end_time.slice(0, 5))
    if (t.note) setNotiz(t.note)
    setAusTermin(t.id)
  }

  async function ladeEintraege() {
    setLaedt(true)
    const { data, error } = await supabase
      .from('time_entries')
      .select('*')
      .eq('client_id', klient.id)
      .order('entry_date', { ascending: false })

    if (error) {
      setFehler('Die Zeiten konnten nicht geladen werden.')
    } else {
      setEintraege(data ?? [])
      setFehler(null)
    }
    setLaedt(false)
  }

  const monate = useMemo(() => gruppiereNachMonat(eintraege), [eintraege])

  const dauerVorschau = start && ende ? berechneMinuten(start, ende) : null

  function formularLeeren() {
    setStart('')
    setEnde('')
    setNotiz('')
    setUnterschrift(null)
    setDatum(heuteIso())
    setBearbeiteterEintrag(null)
    setAusTermin(null)
  }

  function eintragBearbeiten(eintrag: Zeiteintrag) {
    setBearbeiteterEintrag(eintrag)
    setDatum(eintrag.entry_date)
    setStart(eintrag.start_time?.slice(0, 5) ?? '')
    setEnde(eintrag.end_time?.slice(0, 5) ?? '')
    setNotiz(eintrag.note ?? '')
    setUnterschrift(eintrag.signature)
    formularRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  async function eintragSpeichern(event: FormEvent) {
    event.preventDefault()
    if (speichert || !start || !ende) return

    setSpeichert(true)
    setFehler(null)

    const daten = {
      entry_date: datum,
      start_time: start,
      end_time: ende,
      minutes: berechneMinuten(start, ende),
      note: notiz.trim() || null,
      signature: unterschrift,
    }
    const { data: gespeichert, error } = bearbeiteterEintrag
      ? await supabase.from('time_entries').update(daten).eq('id', bearbeiteterEintrag.id).select('id')
      : await supabase.from('time_entries').insert({ ...daten, client_id: klient.id }).select('id')

    if (error) {
      setFehler('Der Eintrag konnte nicht gespeichert werden.')
      setSpeichert(false)
      return
    }

    // Termin aus der Planung als erfasst markieren.
    if (ausTermin && !bearbeiteterEintrag && gespeichert?.[0]) {
      await supabase.from('appointments').update({ time_entry_id: gespeichert[0].id }).eq('id', ausTermin)
      await ladeGeplante()
    }

    formularLeeren()
    setSpeichert(false)
    await ladeEintraege()
  }

  async function eintragLoeschen(eintrag: Zeiteintrag) {
    const sicher = window.confirm(
      `Eintrag vom ${formatiereDatum(eintrag.entry_date)} wirklich löschen?`,
    )
    if (!sicher) return

    const { error } = await supabase.from('time_entries').delete().eq('id', eintrag.id)
    if (error) {
      setFehler('Der Eintrag konnte nicht gelöscht werden.')
      return
    }
    if (bearbeiteterEintrag?.id === eintrag.id) formularLeeren()
    await ladeEintraege()
  }

  return (
    <section className="seite">
      <button type="button" className="zurueck" onClick={onZurueck}>
        ← Alle Klienten
      </button>

      <header className="klient-kopf">
        <Klientenfoto pfad={klient.photo_path} name={klient.name} farbe={klientFarbe(klient)} />
        <div>
          <h2>{klient.name}</h2>
          {klient.hourly_rate !== null && (
            <p className="klient-satz">{formatiereEuro(klient.hourly_rate)} / Std.</p>
          )}
          {klient.info && <p className="klient-info">{klient.info}</p>}
        </div>
      </header>

      {fehler && (
        <p className="error" role="alert">
          {fehler}
        </p>
      )}

      <form className="karte formular" onSubmit={eintragSpeichern} ref={formularRef}>
        <h3>{bearbeiteterEintrag ? 'Eintrag bearbeiten' : 'Zeit eintragen'}</h3>

        {!bearbeiteterEintrag && geplante.length > 0 && (
          <div className="geplant-vorschlaege">
            {geplante.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`geplant-chip${ausTermin === t.id ? ' aktiv' : ''}`}
                onClick={() => terminUebernehmen(t)}
              >
                <span className="geplant-titel">
                  {t.date === heuteIso() ? 'Heute geplant' : 'Gestern geplant'}
                </span>
                <span>
                  {t.start_time.slice(0, 5)} – {t.end_time.slice(0, 5)}
                </span>
                <span className="geplant-aktion">{ausTermin === t.id ? 'übernommen ✓' : 'übernehmen'}</span>
              </button>
            ))}
          </div>
        )}

        <label className="field">
          Datum
          <input type="date" value={datum} onChange={(e) => setDatum(e.target.value)} required />
        </label>

        <div className="feldpaar">
          <label className="field">
            Von
            <input type="time" value={start} onChange={(e) => setStart(e.target.value)} required />
          </label>
          <label className="field">
            Bis
            <input type="time" value={ende} onChange={(e) => setEnde(e.target.value)} required />
          </label>
        </div>

        {dauerVorschau !== null && (
          <p className="dauer-vorschau">Dauer: {formatiereDauer(dauerVorschau)}</p>
        )}

        <label className="field">
          Information zum Einsatz
          <textarea
            value={notiz}
            onChange={(e) => setNotiz(e.target.value)}
            rows={3}
            placeholder="z. B. Einkauf, Begleitung zum Arzt, Hausarbeit"
          />
        </label>

        <div className="field">
          Unterschrift des Kunden
          <button
            type="button"
            className="unterschrift-feld"
            onClick={() => setUnterschriftOffen(true)}
          >
            {unterschrift ? (
              <img src={unterschrift} alt="Erfasste Unterschrift" />
            ) : (
              <span className="unterschrift-hinweis">Zum Unterschreiben tippen</span>
            )}
          </button>
          {unterschrift && (
            <button type="button" className="ghost schmal" onClick={() => setUnterschrift(null)}>
              Unterschrift entfernen
            </button>
          )}
        </div>

        <div className="knopfreihe formular-knoepfe">
          {bearbeiteterEintrag && (
            <button type="button" className="ghost" onClick={formularLeeren}>
              Abbrechen
            </button>
          )}
          <button type="submit" className="primary" disabled={speichert || !start || !ende}>
            {speichert ? 'Speichern …' : bearbeiteterEintrag ? 'Änderungen speichern' : 'Eintrag speichern'}
          </button>
        </div>
      </form>

      {laedt ? (
        <p className="hinweis">Zeiten werden geladen …</p>
      ) : monate.length === 0 ? (
        <p className="hinweis">Noch keine Zeiten für diesen Klienten erfasst.</p>
      ) : (
        monate.map((monat) => (
          <section key={monat.schluessel} className="monat">
            <header className="monat-kopf">
              <h3>{monat.titel}</h3>
              <span className="monat-summe">{formatiereDauer(monat.minutenGesamt)}</span>
            </header>

            <ul className="eintragsliste">
              {monat.eintraege.map((eintrag) => (
                <li key={eintrag.id} className="karte eintrag">
                  <div className="eintrag-kopf">
                    <span className="eintrag-datum">{formatiereDatum(eintrag.entry_date)}</span>
                    <span className="eintrag-kopf-rechts">
                      <span className="eintrag-dauer">{formatiereDauer(eintrag.minutes)}</span>
                      {eintrag.invoice_id ? (
                        <span className="status status-bezahlt">abgerechnet</span>
                      ) : (
                        <Aktionsmenue
                          label={`Aktionen für Eintrag vom ${formatiereDatum(eintrag.entry_date)}`}
                          onBearbeiten={() => eintragBearbeiten(eintrag)}
                          onLoeschen={() => eintragLoeschen(eintrag)}
                        />
                      )}
                    </span>
                  </div>

                  {eintrag.start_time && eintrag.end_time && (
                    <p className="eintrag-zeit">
                      {formatiereUhrzeit(eintrag.start_time)} – {formatiereUhrzeit(eintrag.end_time)}
                    </p>
                  )}

                  {eintrag.note && <p className="eintrag-notiz">{eintrag.note}</p>}

                  {eintrag.signature && (
                    <img
                      className="eintrag-unterschrift"
                      src={eintrag.signature}
                      alt="Unterschrift des Kunden"
                    />
                  )}

                </li>
              ))}
            </ul>
          </section>
        ))
      )}

      {unterschriftOffen && (
        <Unterschriftsfeld
          onAbbrechen={() => setUnterschriftOffen(false)}
          onSpeichern={(datenUrl) => {
            setUnterschrift(datenUrl)
            setUnterschriftOffen(false)
          }}
        />
      )}
    </section>
  )
}
