import type { Klient } from './typen'
import { luftlinieKm, type Koordinate } from './geo'

export type Termin = {
  id: string
  client_id: string
  date: string
  start_time: string
  end_time: string
  note: string | null
  series_id: string | null
  repeat_weeks: number | null
  time_entry_id: string | null
  created_at: string
}

/* ---------- Datum und Uhrzeit ---------- */

export function isoVon(datum: Date): string {
  const m = String(datum.getMonth() + 1).padStart(2, '0')
  const t = String(datum.getDate()).padStart(2, '0')
  return `${datum.getFullYear()}-${m}-${t}`
}

export function datumVon(iso: string): Date {
  return new Date(`${iso}T00:00:00`)
}

export function plusTage(iso: string, tage: number): string {
  const d = datumVon(iso)
  d.setDate(d.getDate() + tage)
  return isoVon(d)
}

/** Montag der Woche, in der das Datum liegt. */
export function wochenStart(iso: string): string {
  const d = datumVon(iso)
  const abstand = (d.getDay() + 6) % 7
  return plusTage(iso, -abstand)
}

export function wochentage(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => plusTage(start, i))
}

export function tageZwischen(von: string, bis: string): number {
  return Math.round((datumVon(bis).getTime() - datumVon(von).getTime()) / 86_400_000)
}

/** 0 = Montag … 6 = Sonntag */
export function wochentagIndex(iso: string): number {
  return (datumVon(iso).getDay() + 6) % 7
}

export const WOCHENTAGE_KURZ = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']

const tagLang = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })
const tagMittel = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })
const monatJahr = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' })

export function tagTextLang(iso: string): string {
  return tagLang.format(datumVon(iso))
}

export function tagTextMittel(iso: string): string {
  return tagMittel.format(datumVon(iso))
}

/** Überschrift einer Woche, z. B. "Dezember 2026" oder "Dez. – Jan. 2027". */
export function wochenTitel(start: string): string {
  const ende = plusTage(start, 6)
  const a = datumVon(start)
  const b = datumVon(ende)
  if (a.getMonth() === b.getMonth()) return monatJahr.format(a)
  const kurz = new Intl.DateTimeFormat('de-DE', { month: 'short' })
  return `${kurz.format(a)} – ${kurz.format(b)} ${b.getFullYear()}`
}

/** Kalenderwoche nach ISO 8601. */
export function kalenderwoche(iso: string): number {
  const d = datumVon(iso)
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7))
  const ersteWoche = new Date(d.getFullYear(), 0, 4)
  return 1 + Math.round(((d.getTime() - ersteWoche.getTime()) / 86_400_000 - 3 + ((ersteWoche.getDay() + 6) % 7)) / 7)
}

/** "14:30:00" → 870 */
export function minutenVon(zeit: string): number {
  const [h, m] = zeit.split(':').map(Number)
  return h * 60 + m
}

/** 870 → "14:30" */
export function zeitText(minuten: number): string {
  const m = Math.max(0, Math.min(24 * 60 - 1, Math.round(minuten)))
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export function terminStart(t: Pick<Termin, 'start_time'>): number {
  return minutenVon(t.start_time)
}

export function terminEnde(t: Pick<Termin, 'end_time'>): number {
  return minutenVon(t.end_time)
}

export function terminDauer(t: Pick<Termin, 'start_time' | 'end_time'>): number {
  return terminEnde(t) - terminStart(t)
}

export function sortiereTermine(termine: Termin[]): Termin[] {
  return [...termine].sort(
    (a, b) => a.date.localeCompare(b.date) || a.start_time.localeCompare(b.start_time),
  )
}

/** Ist der Termin schon vorbei (Ende liegt vor jetzt)? */
export function istVorbei(t: Pick<Termin, 'date' | 'end_time'>, jetzt = new Date()): boolean {
  const heute = isoVon(jetzt)
  if (t.date !== heute) return t.date < heute
  return terminEnde(t) <= jetzt.getHours() * 60 + jetzt.getMinutes()
}

export function rhythmusText(wochen: number | null): string | null {
  if (!wochen) return null
  if (wochen === 1) return 'Jede Woche'
  return `Alle ${wochen} Wochen`
}

/* ---------- Wegzeiten ---------- */

/** Durchschnittstempo mit dem Fahrrad in der Stadt, inklusive Ampeln. */
const RAD_KMH = 15
/** Rad abschließen, zur Tür gehen. */
const ABSCHLIESSEN_MIN = 2
/** Radwege sind länger als die Luftlinie. */
const UMWEG_FAKTOR = 1.3
/** So viel Luft wünschen wir uns zusätzlich zur Fahrt. */
export const PUFFER_MIN = 10

export type Weg = {
  minuten: number
  km: number
  /** false = grobe Schätzung, weil eine Adresse fehlt. */
  genau: boolean
}

function wegAusKm(km: number, genau: boolean): Weg {
  const fahrt = (km / RAD_KMH) * 60 + ABSCHLIESSEN_MIN
  return { minuten: Math.max(5, Math.ceil(fahrt / 5) * 5), km: Math.round(km * 10) / 10, genau }
}

/** null steht für "zu Hause". */
export type Wegrechner = (von: string | null, nach: string | null) => Weg

export function erstelleWegrechner(
  klienten: Map<string, Pick<Klient, 'distance_km'>>,
  koordinaten: Map<string, Koordinate | null>,
  heim: Koordinate | null,
): Wegrechner {
  const cache = new Map<string, Weg>()

  return (von, nach) => {
    const schluessel = `${von}>${nach}`
    const gemerkt = cache.get(schluessel)
    if (gemerkt) return gemerkt

    let weg: Weg
    if (von === nach) {
      weg = { minuten: 0, km: 0, genau: true }
    } else {
      const a = von ? koordinaten.get(von) ?? null : heim
      const b = nach ? koordinaten.get(nach) ?? null : heim
      if (a && b) {
        weg = wegAusKm(luftlinieKm(a, b) * UMWEG_FAKTOR, true)
      } else {
        const kmA = von ? klienten.get(von)?.distance_km ?? null : 0
        const kmB = nach ? klienten.get(nach)?.distance_km ?? null : 0
        if (kmA !== null && kmB !== null && (von === null || nach === null)) {
          // Entfernung von zu Hause ist hinterlegt.
          weg = wegAusKm(Math.max(kmA, kmB), true)
        } else if (kmA !== null && kmB !== null) {
          weg = wegAusKm(Math.max(Math.abs(kmA - kmB), (kmA + kmB) * 0.6), false)
        } else {
          weg = wegAusKm(4, false)
        }
      }
    }
    cache.set(schluessel, weg)
    return weg
  }
}

/** Wegzeiten sind immer grobe Schätzungen fürs Fahrrad: "ca. 15 Min". */
export function wegText(w: Weg | null): string {
  return w ? `ca. ${w.minuten} Min` : ''
}

/* ---------- Tagesplan ---------- */

export type LueckenStatus = 'gut' | 'knapp' | 'zuKnapp' | 'ueberschneidung'

export type Luecke = {
  vor: Termin
  nach: Termin
  /** Freie Minuten zwischen Ende und nächstem Beginn (negativ = Überschneidung). */
  frei: number
  weg: Weg
  status: LueckenStatus
}

export type Tagesplan = {
  termine: Termin[]
  luecken: Luecke[]
  anfahrt: Weg | null
  heimweg: Weg | null
  arbeitsMinuten: number
  wegMinuten: number
  wegKm: number
  probleme: number
}

export function lueckenStatus(frei: number, wegMinuten: number): LueckenStatus {
  if (frei < 0) return 'ueberschneidung'
  if (frei < wegMinuten) return 'zuKnapp'
  if (frei < wegMinuten + PUFFER_MIN) return 'knapp'
  return 'gut'
}

export function erstelleTagesplan(termineDesTages: Termin[], weg: Wegrechner): Tagesplan {
  const termine = sortiereTermine(termineDesTages)
  const luecken: Luecke[] = []
  for (let i = 1; i < termine.length; i++) {
    const vor = termine[i - 1]
    const nach = termine[i]
    const w = weg(vor.client_id, nach.client_id)
    const frei = terminStart(nach) - terminEnde(vor)
    luecken.push({ vor, nach, frei, weg: w, status: lueckenStatus(frei, w.minuten) })
  }

  const anfahrt = termine.length ? weg(null, termine[0].client_id) : null
  const heimweg = termine.length ? weg(termine[termine.length - 1].client_id, null) : null
  const alleWege = [anfahrt, heimweg, ...luecken.map((l) => l.weg)].filter((w): w is Weg => !!w)

  return {
    termine,
    luecken,
    anfahrt,
    heimweg,
    arbeitsMinuten: termine.reduce((s, t) => s + terminDauer(t), 0),
    wegMinuten: alleWege.reduce((s, w) => s + w.minuten, 0),
    wegKm: alleWege.reduce((s, w) => s + w.km, 0),
    probleme: luecken.filter((l) => l.status === 'zuKnapp' || l.status === 'ueberschneidung').length,
  }
}

/* ---------- Passende Plätze finden ---------- */

export const NEUE_ADRESSE = '__neu__'

export type Platzvorschlag = {
  /** Erstes Datum (bei Serien: das erste Vorkommen). */
  datum: string
  wochentag: number
  start: number
  ende: number
  vorher: Termin | null
  nachher: Termin | null
  wegVorher: Weg
  wegNachher: Weg
  /** Zusätzliche Fahrzeit durch diesen Termin. */
  mehrWeg: number
  punkte: number
  /** Bei Serien: an wie vielen der geprüften Wochen es passt. */
  passtWochen?: number
  gepruefteWochen?: number
}

type Bewertung = Omit<Platzvorschlag, 'datum' | 'wochentag' | 'passtWochen' | 'gepruefteWochen'>

function bewerte(
  tagesTermine: Termin[],
  start: number,
  dauer: number,
  wer: string,
  weg: Wegrechner,
): Bewertung | null {
  const ende = start + dauer
  if (tagesTermine.some((t) => terminStart(t) < ende && terminEnde(t) > start)) return null

  const vorher = [...tagesTermine].reverse().find((t) => terminEnde(t) <= start) ?? null
  const nachher = tagesTermine.find((t) => terminStart(t) >= ende) ?? null

  const wegVorher = weg(vorher?.client_id ?? null, wer)
  const wegNachher = weg(wer, nachher?.client_id ?? null)

  let leerlauf = 0
  if (vorher) {
    const frei = start - terminEnde(vorher)
    if (frei < wegVorher.minuten + PUFFER_MIN) return null
    leerlauf += Math.min(120, frei - wegVorher.minuten - PUFFER_MIN)
  }
  if (nachher) {
    const frei = terminStart(nachher) - ende
    if (frei < wegNachher.minuten + PUFFER_MIN) return null
    leerlauf += Math.min(120, frei - wegNachher.minuten - PUFFER_MIN)
  }

  const bisher = weg(vorher?.client_id ?? null, nachher?.client_id ?? null)
  const mehrWeg = Math.max(0, wegVorher.minuten + wegNachher.minuten - (vorher || nachher ? bisher.minuten : 0))
  // Weniger Zusatzweg ist besser, Leerlauf zählt etwas, ein ganz leerer Tag
  // ist in Ordnung, aber ein Platz neben bestehenden Terminen ist meist klüger.
  const punkte = mehrWeg + leerlauf * 0.25 + (vorher || nachher ? 0 : 20)

  return { start, ende, vorher, nachher, wegVorher, wegNachher, mehrWeg, punkte }
}

function kandidatenStarts(
  tagesTermine: Termin[],
  dauer: number,
  wer: string,
  weg: Wegrechner,
  von: number,
  bis: number,
): number[] {
  const starts = new Set<number>()
  const auf15 = (m: number) => Math.ceil(m / 15) * 15
  const ab15 = (m: number) => Math.floor(m / 15) * 15
  for (let m = auf15(von); m + dauer <= bis; m += 60) starts.add(m)
  starts.add(auf15(von))
  for (const t of tagesTermine) {
    starts.add(auf15(terminEnde(t) + weg(t.client_id, wer).minuten + PUFFER_MIN))
    starts.add(ab15(terminStart(t) - PUFFER_MIN - weg(wer, t.client_id).minuten - dauer))
  }
  return [...starts].filter((s) => s >= von && s + dauer <= bis).sort((a, b) => a - b)
}

export type Platzsuche = {
  termine: Termin[]
  /** Für wen gesucht wird: Klienten-ID oder NEUE_ADRESSE. */
  wer: string
  dauer: number
  fensterVon: number
  fensterBis: number
  /** 0 = Montag … 6 = Sonntag */
  wochentage: number[]
  weg: Wegrechner
  /** Erster Tag, der in Frage kommt. */
  ab: string
  /** 0 = einmalig, sonst Abstand in Wochen. */
  rhythmus: number
  /** Termin, der gerade verschoben wird und deshalb nicht im Weg steht. */
  ohneTermin?: string
}

function termineNachTag(termine: Termin[], ohne?: string): Map<string, Termin[]> {
  const karte = new Map<string, Termin[]>()
  for (const t of sortiereTermine(termine)) {
    if (t.id === ohne) continue
    const liste = karte.get(t.date)
    if (liste) liste.push(t)
    else karte.set(t.date, [t])
  }
  return karte
}

/** Die besten freien Plätze, beste zuerst. */
export function findePlaetze(s: Platzsuche, anzahl = 6): Platzvorschlag[] {
  const nachTag = termineNachTag(s.termine, s.ohneTermin)
  const alle: Platzvorschlag[] = []

  if (s.rhythmus === 0) {
    for (let i = 0; i < 14; i++) {
      const datum = plusTage(s.ab, i)
      const wt = wochentagIndex(datum)
      if (!s.wochentage.includes(wt)) continue
      const tag = nachTag.get(datum) ?? []
      for (const start of kandidatenStarts(tag, s.dauer, s.wer, s.weg, s.fensterVon, s.fensterBis)) {
        const b = bewerte(tag, start, s.dauer, s.wer, s.weg)
        // Frühere Tage leicht bevorzugen.
        if (b) alle.push({ ...b, datum, wochentag: wt, punkte: b.punkte + i * 0.8 })
      }
    }
  } else {
    const WOCHEN = 4
    for (const wt of s.wochentage) {
      const erster = plusTage(s.ab, (wt - wochentagIndex(s.ab) + 7) % 7)
      const daten = Array.from({ length: WOCHEN }, (_, i) => plusTage(erster, i * 7 * s.rhythmus))
      const starts = new Set<number>()
      for (const d of daten) {
        for (const st of kandidatenStarts(nachTag.get(d) ?? [], s.dauer, s.wer, s.weg, s.fensterVon, s.fensterBis)) {
          starts.add(st)
        }
      }
      for (const start of starts) {
        const bewertungen = daten.map((d) => bewerte(nachTag.get(d) ?? [], start, s.dauer, s.wer, s.weg))
        const passend = bewertungen.filter((b): b is Bewertung => !!b)
        if (passend.length < WOCHEN - 1) continue
        // Typische Woche = erste passende; Punkte gemittelt, jede Lücke kostet viel.
        const beispiel = passend[0]
        const ersterPassend = daten[bewertungen.indexOf(beispiel)]
        const schnitt = passend.reduce((sum, b) => sum + b.punkte, 0) / passend.length
        alle.push({
          ...beispiel,
          datum: ersterPassend,
          wochentag: wt,
          punkte: schnitt + (WOCHEN - passend.length) * 40,
          passtWochen: passend.length,
          gepruefteWochen: WOCHEN,
        })
      }
    }
  }

  alle.sort((a, b) => a.punkte - b.punkte || a.datum.localeCompare(b.datum) || a.start - b.start)

  // Abwechslung: höchstens zwei Vorschläge je Tag, nicht fast gleichzeitig.
  const auswahl: Platzvorschlag[] = []
  for (const v of alle) {
    const gleicherTag = auswahl.filter((a) => (s.rhythmus ? a.wochentag === v.wochentag : a.datum === v.datum))
    if (gleicherTag.length >= 2) continue
    if (gleicherTag.some((a) => Math.abs(a.start - v.start) < 90)) continue
    auswahl.push(v)
    if (auswahl.length >= anzahl) break
  }
  return auswahl
}

/* ---------- Überlappende Termine nebeneinander ---------- */

export type Spalte = { spalte: number; spalten: number }

/** Verteilt sich überschneidende Termine eines Tages auf Spalten. */
export function verteileSpalten(termine: Termin[]): Map<string, Spalte> {
  const sortiert = sortiereTermine(termine)
  const ergebnis = new Map<string, Spalte>()
  let gruppe: Termin[] = []
  let gruppenEnde = -1
  let spaltenEnden: number[] = []

  function abschliessen() {
    const anzahl = spaltenEnden.length
    for (const t of gruppe) {
      const eintrag = ergebnis.get(t.id)
      if (eintrag) eintrag.spalten = anzahl
    }
    gruppe = []
    spaltenEnden = []
  }

  for (const t of sortiert) {
    const start = terminStart(t)
    if (start >= gruppenEnde) abschliessen()
    let spalte = spaltenEnden.findIndex((ende) => ende <= start)
    if (spalte === -1) {
      spalte = spaltenEnden.length
      spaltenEnden.push(terminEnde(t))
    } else {
      spaltenEnden[spalte] = terminEnde(t)
    }
    gruppe.push(t)
    gruppenEnde = Math.max(gruppenEnde, terminEnde(t))
    ergebnis.set(t.id, { spalte, spalten: 1 })
  }
  abschliessen()
  return ergebnis
}
