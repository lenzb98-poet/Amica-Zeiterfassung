import { FIRMA } from './firma'
import { monatsgrenzen, monatsTitel, tageUeberfaellig } from './format'
import type { Rechnung } from './typen'

/** Monate im Format JJJJ-MM, beide Grenzen eingeschlossen. */
export type Zeitraum = { von: string; bis: string }

const runde = (wert: number) => Math.round(wert * 100) / 100

/** Rechnungen mit Rechnungsdatum im Zeitraum, nach Nummer sortiert. */
export function rechnungenImZeitraum(rechnungen: Rechnung[], { von, bis }: Zeitraum): Rechnung[] {
  const start = monatsgrenzen(von).start
  const ende = monatsgrenzen(bis).ende
  return rechnungen
    .filter((r) => r.invoice_date >= start && r.invoice_date <= ende)
    .sort((a, b) => a.number_seq - b.number_seq)
}

export type Rechnungssumme = { anzahl: number; betrag: number }

export function summiere(liste: Rechnung[]) {
  const teil = (status: Rechnung['status']): Rechnungssumme => {
    const passend = liste.filter((r) => r.status === status)
    return { anzahl: passend.length, betrag: runde(passend.reduce((s, r) => s + Number(r.total), 0)) }
  }
  const bezahlt = teil('bezahlt')
  const offen = teil('offen')
  return {
    bezahlt,
    offen,
    gesamt: { anzahl: bezahlt.anzahl + offen.anzahl, betrag: runde(bezahlt.betrag + offen.betrag) },
    minuten: liste.reduce((s, r) => s + r.items.reduce((m, pos) => m + pos.minutes, 0), 0),
  }
}

/** Statustext einer Rechnung, offene mit Hinweis auf Überfälligkeit. */
export function statusText(rechnung: Rechnung): string {
  if (rechnung.status === 'bezahlt') return 'bezahlt'
  const tage = tageUeberfaellig(rechnung.invoice_date, FIRMA.zahlungszielTage)
  return tage > 0 ? `offen – überfällig seit ${tage} ${tage === 1 ? 'Tag' : 'Tagen'}` : 'offen'
}

/** "Mai 2026 – Oktober 2026", bei einem einzigen Monat nur "Mai 2026". */
export function zeitraumTitel({ von, bis }: Zeitraum): string {
  return von === bis ? monatsTitel(von) : `${monatsTitel(von)} – ${monatsTitel(bis)}`
}

export function listenDateiname({ von, bis }: Zeitraum, endung: 'xlsx' | 'pdf'): string {
  return `Rechnungsliste_${von}_bis_${bis}_Amica.${endung}`
}

/** Monat um n Monate verschieben (JJJJ-MM). */
export function monatVerschieben(monat: string, n: number): string {
  const [jahr, m] = monat.split('-').map(Number)
  const d = new Date(jahr, m - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
