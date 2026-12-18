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
  /** Nur im Kalender: ein schon erfasster Zeiteintrag, kein geplanter Termin. */
  aus_zeiterfassung?: boolean
  /** Nur bei erfassten Zeiten: wurde schon in einer Rechnung abgerechnet. */
  abgerechnet?: boolean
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

/* ---------- Tagesplan ---------- */

/** Zwischenraum zwischen zwei Terminen: "gut" oder Überschneidung. */
export type LueckenStatus = 'gut' | 'ueberschneidung'

export type Luecke = {
  vor: Termin
  nach: Termin
  /** Freie Minuten zwischen Ende und nächstem Beginn (negativ = Überschneidung). */
  frei: number
  status: LueckenStatus
}

export type Tagesplan = {
  termine: Termin[]
  luecken: Luecke[]
  arbeitsMinuten: number
  /** Summe aller freien Minuten zwischen den Terminen des Tages. */
  zwischenMinuten: number
  /** Anzahl der Überschneidungen. */
  probleme: number
}

export function erstelleTagesplan(termineDesTages: Termin[]): Tagesplan {
  const termine = sortiereTermine(termineDesTages)
  const luecken: Luecke[] = []
  for (let i = 1; i < termine.length; i++) {
    const vor = termine[i - 1]
    const nach = termine[i]
    const frei = terminStart(nach) - terminEnde(vor)
    luecken.push({ vor, nach, frei, status: frei < 0 ? 'ueberschneidung' : 'gut' })
  }

  return {
    termine,
    luecken,
    arbeitsMinuten: termine.reduce((s, t) => s + terminDauer(t), 0),
    zwischenMinuten: luecken.reduce((s, l) => s + Math.max(0, l.frei), 0),
    probleme: luecken.filter((l) => l.status === 'ueberschneidung').length,
  }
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
