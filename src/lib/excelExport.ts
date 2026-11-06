import type { Rechnung } from './typen'
import type { Fahrt } from './steuer'
import { KM_PAUSCHALE } from './steuer'
import { FIRMA } from './firma'
import { formatiereDatumLang, heuteIso } from './format'
import {
  listenDateiname,
  rechnungenImZeitraum,
  statusText,
  summiere,
  zeitraumTitel,
  type Zeitraum,
} from './rechnungsliste'

const datum = (iso: string) => new Date(`${iso}T00:00:00Z`)

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const FUELLUNG = { bezahlt: '#E4EFE0', offen: '#FFF1CF' }
const BETRAG = '#,##0.00 "€"'

/** Rechnungen eines Zeitraums als Excel-Datei, bezahlte und offene farbig unterschieden. */
export async function erzeugeRechnungsliste(rechnungen: Rechnung[], zeitraum: Zeitraum): Promise<File> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')

  const liste = rechnungenImZeitraum(rechnungen, zeitraum)
  const summen = summiere(liste)
  const spalten = 9
  const zeile = (...zellen: unknown[]) =>
    Array.from({ length: spalten }, (_, i) => (zellen[i] ?? null) as never)
  const fett = (value: string | number, extra: object = {}) => ({ value, fontWeight: 'bold' as const, ...extra })

  const kopf = [
    'Rechnungsnummer',
    'Rechnungsdatum',
    'Leistung von',
    'Leistung bis',
    'Empfänger',
    'Stunden',
    'Betrag',
    'Status',
    'Bezahlt am',
  ].map((value) => ({ value, fontWeight: 'bold' as const, backgroundColor: '#E7EFEE' }))

  const zeilen = liste.map((r) => {
    const minuten = r.items.reduce((summe, pos) => summe + pos.minutes, 0)
    const backgroundColor = FUELLUNG[r.status]
    return [
      { value: r.number, backgroundColor },
      { value: datum(r.invoice_date), type: Date, format: 'dd.mm.yyyy', backgroundColor },
      { value: datum(r.period_start), type: Date, format: 'dd.mm.yyyy', backgroundColor },
      { value: datum(r.period_end), type: Date, format: 'dd.mm.yyyy', backgroundColor },
      { value: r.recipient.name, backgroundColor },
      { value: Math.round((minuten / 60) * 100) / 100, type: Number, format: '0.00', backgroundColor },
      { value: Number(r.total), type: Number, format: BETRAG, backgroundColor },
      { value: statusText(r), backgroundColor },
      r.paid_at
        ? { value: datum(r.paid_at), type: Date, format: 'dd.mm.yyyy', backgroundColor }
        : { value: '', backgroundColor },
    ]
  })

  const summenZeile = (titel: string, s: { anzahl: number; betrag: number }, extra: object = {}) =>
    zeile(
      fett(titel, extra),
      null,
      null,
      null,
      { value: `${s.anzahl} ${s.anzahl === 1 ? 'Rechnung' : 'Rechnungen'}`, ...extra },
      null,
      { value: s.betrag, type: Number, format: BETRAG, fontWeight: 'bold' as const, ...extra },
    )

  const blatt = [
    zeile(fett(`Rechnungsliste ${zeitraumTitel(zeitraum)}`, { fontSize: 14 })),
    zeile({ value: `${FIRMA.name} · Stand ${formatiereDatumLang(heuteIso())}`, color: '#6b746f' }),
    zeile(),
    kopf,
    ...zeilen,
    zeile(),
    summenZeile('Bezahlt', summen.bezahlt, { backgroundColor: FUELLUNG.bezahlt }),
    summenZeile('Offen', summen.offen, { backgroundColor: FUELLUNG.offen }),
    summenZeile('Gesamt', summen.gesamt),
  ]

  const blob = await writeXlsxFile(blatt as never, {
    sheet: 'Rechnungsliste',
    columns: [
      { width: 16 },
      { width: 15 },
      { width: 13 },
      { width: 13 },
      { width: 26 },
      { width: 10 },
      { width: 13 },
      { width: 30 },
      { width: 13 },
    ],
    stickyRowsCount: 4,
  }).toBlob()

  return new File([blob], listenDateiname(zeitraum, 'xlsx'), { type: XLSX })
}

/** Alle Rechnungen eines Jahres, z. B. für die Steuerberatung. */
export function erzeugeJahresliste(rechnungen: Rechnung[], jahr: number): Promise<File> {
  return erzeugeRechnungsliste(rechnungen, { von: `${jahr}-01`, bis: `${jahr}-12` })
}

/** Fahrtenliste als Nachweis der betrieblichen Fahrten für das Finanzamt. */
export async function erzeugeFahrtenliste(fahrten: Fahrt[], jahr: number): Promise<File> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')

  const kopf = ['Datum', 'Klient', 'Adresse', 'Zweck', 'Kilometer (hin und zurück)', 'Absetzbar'].map(
    (value) => ({ value, fontWeight: 'bold' as const, backgroundColor: '#E7EFEE' }),
  )
  const zeilen = fahrten.map((f) => [
    { value: datum(f.datum), type: Date, format: 'dd.mm.yyyy' },
    { value: f.klient },
    { value: f.adresse },
    { value: f.zweck },
    { value: f.km, type: Number, format: '0.0' },
    { value: f.betrag, type: Number, format: '#,##0.00 "€"' },
  ])
  const summeKm = Math.round(fahrten.reduce((s, f) => s + f.km, 0) * 10) / 10
  const summeBetrag = Math.round(fahrten.reduce((s, f) => s + f.betrag, 0) * 100) / 100
  const summe = [
    { value: 'Summe', fontWeight: 'bold' as const },
    { value: `${fahrten.length} Fahrten` },
    null,
    { value: `${KM_PAUSCHALE.toFixed(2).replace('.', ',')} € je km` },
    { value: summeKm, type: Number, format: '0.0', fontWeight: 'bold' as const },
    { value: summeBetrag, type: Number, format: '#,##0.00 "€"', fontWeight: 'bold' as const },
  ]

  const blob = await writeXlsxFile([kopf, ...zeilen, [], summe], {
    sheet: `Fahrten ${jahr}`,
    columns: [{ width: 12 }, { width: 22 }, { width: 32 }, { width: 20 }, { width: 14 }, { width: 12 }],
    stickyRowsCount: 1,
  }).toBlob()

  return new File([blob], `Fahrten_${jahr}_Amica.xlsx`, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}
