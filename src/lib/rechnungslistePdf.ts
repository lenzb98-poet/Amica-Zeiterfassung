import type { TDocumentDefinitions, TableCell } from 'pdfmake/interfaces'
import { FARBE, SCHRIFTEN, kleineUeberschrift, ladeRessourcen, mm } from './rechnungPdf'
import { FIRMA } from './firma'
import { formatiereDatumLang, formatiereEuro, formatiereStunden, heuteIso } from './format'
import {
  listenDateiname,
  rechnungenImZeitraum,
  statusText,
  summiere,
  zeitraumTitel,
  type Zeitraum,
} from './rechnungsliste'
import type { Rechnung } from './typen'

const FUELLUNG = { bezahlt: '#e9f2e6', offen: '#fff3d6' }
const STATUSFARBE = { bezahlt: FARBE.gruen, offen: '#9a5b00' }
const RAND = mm(14)
const BREITE = mm(297) - 2 * RAND

function dokument(liste: Rechnung[], zeitraum: Zeitraum, logo: string): TDocumentDefinitions {
  const summen = summiere(liste)
  const rechts = (text: string, extra: object = {}): TableCell => ({ text, alignment: 'right', ...extra })

  const kopf: TableCell[] = [
    kleineUeberschrift('Nummer'),
    kleineUeberschrift('Datum'),
    kleineUeberschrift('Empfänger'),
    kleineUeberschrift('Leistungszeitraum'),
    kleineUeberschrift('Std.', 'right'),
    kleineUeberschrift('Betrag', 'right'),
    kleineUeberschrift('Status'),
    kleineUeberschrift('Bezahlt am'),
  ]

  const zeilen: TableCell[][] = liste.map((r) => [
    { text: r.number, noWrap: true },
    { text: formatiereDatumLang(r.invoice_date), noWrap: true },
    r.recipient.name,
    `${formatiereDatumLang(r.period_start)} – ${formatiereDatumLang(r.period_end)}`,
    rechts(formatiereStunden(r.items.reduce((s, pos) => s + pos.minutes, 0))),
    rechts(formatiereEuro(Number(r.total)), { noWrap: true }),
    { text: statusText(r), color: STATUSFARBE[r.status], font: 'JostMedium' },
    r.paid_at ? formatiereDatumLang(r.paid_at) : '–',
  ])

  const summenZeile = (titel: string, s: { anzahl: number; betrag: number }, groesse = 10): TableCell[] => [
    { text: titel, bold: true, fontSize: groesse },
    { text: `${s.anzahl} ${s.anzahl === 1 ? 'Rechnung' : 'Rechnungen'}`, color: FARBE.grau, fontSize: groesse },
    { text: formatiereEuro(s.betrag), bold: true, alignment: 'right', fontSize: groesse },
  ]
  const summenFarbe = [FUELLUNG.bezahlt, FUELLUNG.offen, null]

  return {
    pageSize: 'A4',
    pageOrientation: 'landscape',
    pageMargins: [RAND, mm(12), RAND, mm(16)],
    info: { title: `Rechnungsliste ${zeitraumTitel(zeitraum)}`, author: FIRMA.name },
    defaultStyle: { font: 'Jost', fontSize: 10, lineHeight: 1.15, color: FARBE.tinte },

    footer: (seite, seiten) => ({
      margin: [RAND, mm(3), RAND, 0],
      fontSize: 8,
      color: FARBE.grau,
      columns: [
        { text: `${FIRMA.name} · ${FIRMA.strasse}, ${FIRMA.ort}` },
        { text: `Seite ${seite} von ${seiten}`, alignment: 'right' },
      ],
    }),

    content: [
      {
        columns: [
          {
            width: '*',
            stack: [
              { text: 'Rechnungsliste', fontSize: 20, font: 'JostMedium', color: FARBE.gruen },
              { text: zeitraumTitel(zeitraum), fontSize: 13, margin: [0, mm(1), 0, 0] },
              {
                text: `${FIRMA.name} · Stand ${formatiereDatumLang(heuteIso())}`,
                color: FARBE.grau,
                margin: [0, mm(1), 0, 0],
              },
            ],
          },
          { width: mm(44), image: logo, fit: [mm(44), mm(22)] },
        ],
      },

      liste.length === 0
        ? { text: 'Keine Rechnungen in diesem Zeitraum.', margin: [0, mm(8), 0, 0], color: FARBE.grau }
        : {
            margin: [0, mm(6), 0, 0],
            table: {
              headerRows: 1,
              dontBreakRows: true,
              widths: [mm(24), mm(24), '*', mm(48), mm(16), mm(26), mm(52), mm(24)],
              body: [kopf, ...zeilen],
            },
            layout: {
              fillColor: (zeile) => (zeile === 0 ? null : FUELLUNG[liste[zeile - 1].status]),
              hLineWidth: (i) => (i === 1 ? 1.4 : 0.6),
              hLineColor: (i) => (i === 1 ? FARBE.gruen : '#ffffff'),
              vLineWidth: () => 0,
              paddingLeft: () => mm(2),
              paddingRight: () => mm(2),
              paddingTop: () => mm(1.4),
              paddingBottom: () => mm(1.4),
            },
          },

      {
        unbreakable: true,
        margin: [BREITE - mm(110), mm(6), 0, 0],
        table: {
          widths: ['*', mm(32), mm(30)],
          body: [
            summenZeile('Bezahlt', summen.bezahlt),
            summenZeile('Offen', summen.offen),
            summenZeile('Gesamt', summen.gesamt, 11.5),
          ],
        },
        layout: {
          fillColor: (zeile) => summenFarbe[zeile] ?? null,
          hLineWidth: (i) => (i === 2 ? 1.4 : 0),
          hLineColor: () => FARBE.gruen,
          vLineWidth: () => 0,
          paddingLeft: () => mm(2),
          paddingRight: () => mm(2),
          paddingTop: () => mm(1.2),
          paddingBottom: () => mm(1.2),
        },
      },
    ],
  }
}

/** Rechnungsliste eines Zeitraums als PDF im Querformat. */
export async function erzeugeRechnungslistePdf(rechnungen: Rechnung[], zeitraum: Zeitraum): Promise<File> {
  const [{ default: pdfMake }, { vfs, logo }] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    ladeRessourcen(),
  ])
  const liste = rechnungenImZeitraum(rechnungen, zeitraum)
  const pdf = pdfMake.createPdf(dokument(liste, zeitraum, logo), undefined, SCHRIFTEN, vfs)
  const blob: Blob = await new Promise((aufloesen) => pdf.getBlob(aufloesen))
  return new File([blob], listenDateiname(zeitraum, 'pdf'), { type: 'application/pdf' })
}
