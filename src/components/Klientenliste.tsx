import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { STANDARD_LEISTUNG, type Anrede, type Klient } from '../lib/typen'
import { formatiereEuro, formatiereKm, leseBetrag } from '../lib/format'
import Klientenfoto from './Klientenfoto'
import Aktionsmenue from './Aktionsmenue'
import Farbwahl from './Farbwahl'
import { freiesteFarbe, klientFarbe } from '../lib/farben'

type Props = {
  onKlientOeffnen: (klient: Klient) => void
}

export default function Klientenliste({ onKlientOeffnen }: Props) {
  const [klienten, setKlienten] = useState<Klient[]>([])
  const [laedt, setLaedt] = useState(true)
  const [fehler, setFehler] = useState<string | null>(null)
  const [formularOffen, setFormularOffen] = useState(false)
  const [bearbeiteterKlient, setBearbeiteterKlient] = useState<Klient | null>(null)

  const [vorname, setVorname] = useState('')
  const [nachname, setNachname] = useState('')
  const [info, setInfo] = useState('')
  const [stundensatz, setStundensatz] = useState('')
  const [entfernung, setEntfernung] = useState('')
  const [anrede, setAnrede] = useState<Anrede | ''>('')
  const [firma, setFirma] = useState('')
  const [strasse, setStrasse] = useState('')
  const [plz, setPlz] = useState('')
  const [ort, setOrt] = useState('')
  const [leistungsart, setLeistungsart] = useState(STANDARD_LEISTUNG)
  const [farbe, setFarbe] = useState('')
  const [foto, setFoto] = useState<File | null>(null)
  const [fotoEntfernen, setFotoEntfernen] = useState(false)
  const [speichert, setSpeichert] = useState(false)

  useEffect(() => {
    ladeKlienten()
  }, [])

  async function ladeKlienten() {
    setLaedt(true)
    const { data, error } = await supabase
      .from('clients')
      .select('*')
      .order('name', { ascending: true })

    if (error) {
      setFehler('Die Klienten konnten nicht geladen werden.')
    } else {
      setKlienten(data ?? [])
      setFehler(null)
    }
    setLaedt(false)
  }

  function formularZuruecksetzen() {
    setVorname('')
    setNachname('')
    setInfo('')
    setStundensatz('')
    setEntfernung('')
    setAnrede('')
    setFirma('')
    setStrasse('')
    setPlz('')
    setOrt('')
    setLeistungsart(STANDARD_LEISTUNG)
    setFoto(null)
    setFotoEntfernen(false)
    setFormularOffen(false)
    setBearbeiteterKlient(null)
  }

  function formularZumAnlegenOeffnen() {
    if (formularOffen && !bearbeiteterKlient) {
      formularZuruecksetzen()
      return
    }
    setBearbeiteterKlient(null)
    setVorname('')
    setNachname('')
    setInfo('')
    setStundensatz('')
    setEntfernung('')
    setAnrede('')
    setFirma('')
    setStrasse('')
    setPlz('')
    setOrt('')
    setLeistungsart(STANDARD_LEISTUNG)
    setFarbe(freiesteFarbe(klienten))
    setFoto(null)
    setFotoEntfernen(false)
    setFormularOffen(true)
  }

  function formularZumBearbeitenOeffnen(klient: Klient) {
    setBearbeiteterKlient(klient)
    setVorname(klient.first_name ?? '')
    setNachname(klient.last_name ?? '')
    setInfo(klient.info ?? '')
    setStundensatz(
      klient.hourly_rate === null ? '' : klient.hourly_rate.toFixed(2).replace('.', ',')
    )
    setEntfernung(klient.distance_km === null ? '' : String(klient.distance_km).replace('.', ','))
    setAnrede(klient.salutation ?? '')
    setFirma(klient.company ?? '')
    setStrasse(klient.street ?? '')
    setPlz(klient.postal_code ?? '')
    setOrt(klient.city ?? '')
    setLeistungsart(klient.service_type)
    setFarbe(klientFarbe(klient))
    setFoto(null)
    setFotoEntfernen(false)
    setFormularOffen(true)
  }

  async function ladeFotoHoch(datei: File): Promise<string | null> {
    const endung = datei.name.split('.').pop()?.toLowerCase() || 'jpg'
    const pfad = `${crypto.randomUUID()}.${endung}`
    const { error: uploadFehler } = await supabase.storage
      .from('client-photos')
      .upload(pfad, datei, { contentType: datei.type })

    if (uploadFehler) return null
    return pfad
  }

  const satz = leseBetrag(stundensatz)
  const km = leseBetrag(entfernung)
  const satzUngueltig = Number.isNaN(satz)
  const kmUngueltig = Number.isNaN(km)
  const eingabeUngueltig = satzUngueltig || kmUngueltig

  function stammdaten() {
    return {
      name: [vorname.trim(), nachname.trim()].filter(Boolean).join(' '),
      first_name: vorname.trim() || null,
      last_name: nachname.trim() || null,
      info: info.trim() || null,
      hourly_rate: satz,
      distance_km: km,
      salutation: anrede || null,
      company: firma.trim() || null,
      street: strasse.trim() || null,
      postal_code: plz.trim() || null,
      city: ort.trim() || null,
      service_type: leistungsart.trim() || STANDARD_LEISTUNG,
      color: farbe || null,
    }
  }

  /** Ohne Datenbank-Erweiterung gibt es die Spalte "color" noch nicht – dann ohne Farbe speichern. */
  function ohneFarbe<T extends { color?: string | null }>(daten: T): Omit<T, 'color'> {
    const { color: _farbe, ...rest } = daten
    return rest
  }

  function farbSpalteFehlt(error: { message?: string; code?: string } | null): boolean {
    return !!error && (error.code === 'PGRST204' || /color/.test(error.message ?? ''))
  }

  async function klientAnlegen(event: FormEvent) {
    event.preventDefault()
    if (speichert || !nachname.trim() || eingabeUngueltig) return

    setSpeichert(true)
    setFehler(null)

    let fotoPfad: string | null = null

    if (foto) {
      fotoPfad = await ladeFotoHoch(foto)
      if (!fotoPfad) {
        setFehler('Das Foto konnte nicht hochgeladen werden.')
        setSpeichert(false)
        return
      }
    }

    let { error } = await supabase.from('clients').insert({ ...stammdaten(), photo_path: fotoPfad })
    if (farbSpalteFehlt(error)) {
      ;({ error } = await supabase.from('clients').insert({ ...ohneFarbe(stammdaten()), photo_path: fotoPfad }))
    }

    if (error) {
      setFehler('Der Klient konnte nicht gespeichert werden.')
      setSpeichert(false)
      return
    }

    formularZuruecksetzen()
    setSpeichert(false)
    await ladeKlienten()
  }

  async function klientAktualisieren(event: FormEvent) {
    event.preventDefault()
    if (speichert || !nachname.trim() || eingabeUngueltig || !bearbeiteterKlient) return

    setSpeichert(true)
    setFehler(null)

    let fotoPfad = bearbeiteterKlient.photo_path

    if (foto) {
      const neuerPfad = await ladeFotoHoch(foto)
      if (!neuerPfad) {
        setFehler('Das Foto konnte nicht hochgeladen werden.')
        setSpeichert(false)
        return
      }
      fotoPfad = neuerPfad
    } else if (fotoEntfernen) {
      fotoPfad = null
    }

    let { error } = await supabase
      .from('clients')
      .update({ ...stammdaten(), photo_path: fotoPfad })
      .eq('id', bearbeiteterKlient.id)
    if (farbSpalteFehlt(error)) {
      ;({ error } = await supabase
        .from('clients')
        .update({ ...ohneFarbe(stammdaten()), photo_path: fotoPfad })
        .eq('id', bearbeiteterKlient.id))
    }

    if (error) {
      setFehler('Der Klient konnte nicht gespeichert werden.')
      setSpeichert(false)
      return
    }

    const altesFotoLoeschen =
      bearbeiteterKlient.photo_path && bearbeiteterKlient.photo_path !== fotoPfad
    if (altesFotoLoeschen) {
      await supabase.storage.from('client-photos').remove([bearbeiteterKlient.photo_path!])
    }

    formularZuruecksetzen()
    setSpeichert(false)
    await ladeKlienten()
  }

  async function klientLoeschen(klient: Klient) {
    const sicher = window.confirm(
      `„${klient.name}“ wirklich löschen? Alle erfassten Zeiten dieses Klienten gehen dabei verloren.`,
    )
    if (!sicher) return

    const { error } = await supabase.from('clients').delete().eq('id', klient.id)

    if (error) {
      setFehler('Der Klient konnte nicht gelöscht werden.')
      return
    }

    if (klient.photo_path) {
      await supabase.storage.from('client-photos').remove([klient.photo_path])
    }
    if (bearbeiteterKlient?.id === klient.id) formularZuruecksetzen()
    await ladeKlienten()
  }

  return (
    <section className="seite">
      <header className="seiten-kopf">
        <h2>Klienten</h2>
        <button className="primary schmal" onClick={formularZumAnlegenOeffnen}>
          {formularOffen && !bearbeiteterKlient ? 'Abbrechen' : 'Neuer Klient'}
        </button>
      </header>

      {fehler && (
        <p className="error" role="alert">
          {fehler}
        </p>
      )}

      {formularOffen && (
        <form
          className="karte formular"
          onSubmit={bearbeiteterKlient ? klientAktualisieren : klientAnlegen}
        >
          <h3>{bearbeiteterKlient ? 'Klient bearbeiten' : 'Neuer Klient'}</h3>

          <div className="feldpaar">
            <label className="field">
              Vorname
              <input
                value={vorname}
                onChange={(e) => setVorname(e.target.value)}
                autoFocus
              />
            </label>
            <label className="field">
              Nachname
              <input
                value={nachname}
                onChange={(e) => setNachname(e.target.value)}
                required
              />
            </label>
          </div>

          <div className="field">
            Farbe im Kalender
            <Farbwahl wert={farbe} onWahl={setFarbe} />
          </div>

          <label className="field">
            Anrede
            <select value={anrede} onChange={(e) => setAnrede(e.target.value as Anrede | '')}>
              <option value="">keine</option>
              <option value="Frau">Frau</option>
              <option value="Herr">Herr</option>
            </select>
          </label>

          <label className="field">
            Firma (erscheint auf der Rechnung)
            <input
              value={firma}
              onChange={(e) => setFirma(e.target.value)}
              autoComplete="off"
              placeholder="optional"
            />
          </label>

          <label className="field">
            Straße und Hausnummer
            <input
              value={strasse}
              onChange={(e) => setStrasse(e.target.value)}
              autoComplete="off"
              placeholder="z. B. Soorstr. 74"
            />
          </label>

          <div className="feldpaar">
            <label className="field feld-plz">
              PLZ
              <input
                value={plz}
                onChange={(e) => setPlz(e.target.value)}
                inputMode="numeric"
                autoComplete="off"
                placeholder="14050"
              />
            </label>
            <label className="field">
              Ort
              <input
                value={ort}
                onChange={(e) => setOrt(e.target.value)}
                autoComplete="off"
                placeholder="Berlin"
              />
            </label>
          </div>

          <label className="field">
            Wichtige Informationen
            <textarea
              value={info}
              onChange={(e) => setInfo(e.target.value)}
              rows={4}
              placeholder="z. B. Adresse, Schlüssel, Besonderheiten, Ansprechpartner"
            />
          </label>

          <label className="field">
            Stundensatz in €
            <input
              value={stundensatz}
              onChange={(e) => setStundensatz(e.target.value)}
              inputMode="decimal"
              placeholder="z. B. 35,00"
              aria-invalid={satzUngueltig}
            />
            {satzUngueltig && (
              <span className="error">Bitte einen Betrag wie 35 oder 35,50 eingeben.</span>
            )}
          </label>

          <label className="field">
            Entfernung in km (einfache Strecke)
            <input
              value={entfernung}
              onChange={(e) => setEntfernung(e.target.value)}
              inputMode="decimal"
              placeholder="z. B. 6,5"
              aria-invalid={kmUngueltig}
            />
            <span className={kmUngueltig ? 'error' : 'feld-hinweis'}>
              {kmUngueltig
                ? 'Bitte eine Zahl wie 6 oder 6,5 eingeben.'
                : 'Von dir zu Hause bis zum Klienten. Hin- und Rückweg rechnet die App selbst.'}
            </span>
          </label>

          <label className="field">
            Leistungsart auf der Rechnung
            <input value={leistungsart} onChange={(e) => setLeistungsart(e.target.value)} />
          </label>

          {bearbeiteterKlient?.photo_path && !fotoEntfernen && !foto && (
            <div className="feld-mit-aktion">
              <span className="hinweis">Aktuelles Foto bleibt, wenn kein neues gewählt wird.</span>
              <button
                type="button"
                className="ghost schmal"
                onClick={() => setFotoEntfernen(true)}
              >
                Foto entfernen
              </button>
            </div>
          )}

          <label className="field">
            {bearbeiteterKlient ? 'Neues Foto' : 'Foto'}
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                setFoto(e.target.files?.[0] ?? null)
                setFotoEntfernen(false)
              }}
            />
          </label>

          <div className="knopfreihe formular-knoepfe">
            <button type="button" className="ghost" onClick={formularZuruecksetzen}>
              Abbrechen
            </button>
            <button type="submit" className="primary" disabled={speichert || !nachname.trim() || eingabeUngueltig}>
              {speichert ? 'Speichern …' : bearbeiteterKlient ? 'Änderungen speichern' : 'Klient anlegen'}
            </button>
          </div>
        </form>
      )}

      {laedt ? (
        <p className="hinweis">Klienten werden geladen …</p>
      ) : klienten.length === 0 ? (
        <p className="hinweis">
          Noch keine Klienten angelegt. Über „Neuer Klient“ den ersten hinzufügen.
        </p>
      ) : (
        <ul className="klientenliste">
          {klienten.map((klient) => (
            <li key={klient.id} className="karte klient-karte">
              <button
                type="button"
                className="klient-knopf"
                onClick={() => onKlientOeffnen(klient)}
              >
                <Klientenfoto pfad={klient.photo_path} name={klient.name} farbe={klientFarbe(klient)} />
                <span className="klient-text">
                  <span className="klient-name">{klient.name}</span>
                  {(klient.hourly_rate !== null || klient.distance_km !== null) && (
                    <span className="klient-satz">
                      {[
                        klient.hourly_rate !== null && `${formatiereEuro(klient.hourly_rate)} / Std.`,
                        klient.distance_km !== null && `${formatiereKm(klient.distance_km)} entfernt`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  )}
                  {klient.info && <span className="klient-info">{klient.info}</span>}
                </span>
              </button>
              <Aktionsmenue
                label={`Aktionen für ${klient.name}`}
                onBearbeiten={() => formularZumBearbeitenOeffnen(klient)}
                onLoeschen={() => klientLoeschen(klient)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
