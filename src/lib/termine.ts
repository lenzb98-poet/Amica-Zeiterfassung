import type { PostgrestError } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { minutenVon, plusTage, terminDauer, type Termin } from './planung'

/** Die Tabelle gibt es noch nicht – die Datenbank-Erweiterung fehlt. */
export function tabelleFehlt(error: PostgrestError | null): boolean {
  if (!error) return false
  return error.code === '42P01' || error.code === 'PGRST205' || /appointments/.test(error.message ?? '')
}

export async function ladeTermine(von: string, bis: string) {
  return supabase
    .from('appointments')
    .select('*')
    .gte('date', von)
    .lte('date', bis)
    .order('date')
    .order('start_time')
    .returns<Termin[]>()
}

/**
 * Bereits erfasste Zeiten (Reiter "Zeiterfassung") als Kalendereinträge.
 * Zeiten, die zu einem geplanten Termin gehören, fehlen hier, damit nichts
 * doppelt erscheint; Einträge ohne Uhrzeit oder über Mitternacht auch.
 */
export async function ladeErfassteZeiten(von: string, bis: string): Promise<Termin[]> {
  const { data, error } = await supabase
    .from('time_entries')
    .select('id, client_id, entry_date, start_time, end_time, note, invoice_id, created_at')
    .gte('entry_date', von)
    .lte('entry_date', bis)
    .not('start_time', 'is', null)
    .not('end_time', 'is', null)
  if (error || !data?.length) return []

  const { data: verknuepft } = await supabase
    .from('appointments')
    .select('time_entry_id')
    .in('time_entry_id', data.map((z) => z.id))
  const belegt = new Set((verknuepft ?? []).map((a) => a.time_entry_id as string))

  return data
    .filter((z) => !belegt.has(z.id) && minutenVon(z.end_time) > minutenVon(z.start_time))
    .map((z) => ({
      id: `z-${z.id}`,
      client_id: z.client_id,
      date: z.entry_date,
      start_time: z.start_time,
      end_time: z.end_time,
      note: z.note,
      series_id: null,
      repeat_weeks: null,
      time_entry_id: z.id,
      created_at: z.created_at,
      aus_zeiterfassung: true,
      abgerechnet: !!z.invoice_id,
    }))
}

export type TerminDaten = {
  client_id: string
  date: string
  start_time: string
  end_time: string
  note: string | null
}

/** Legt einen Termin oder eine ganze Serie an (alle `wochen` Wochen bis `bis`). */
export async function termineAnlegen(daten: TerminDaten, wochen: number, bis: string | null) {
  if (!wochen || !bis) {
    return supabase.from('appointments').insert({ ...daten, series_id: null, repeat_weeks: null })
  }
  const serie = crypto.randomUUID()
  const zeilen = []
  for (let d = daten.date; d <= bis && zeilen.length < 60; d = plusTage(d, 7 * wochen)) {
    zeilen.push({ ...daten, date: d, series_id: serie, repeat_weeks: wochen })
  }
  return supabase.from('appointments').insert(zeilen)
}

/** Anzahl Termine, die eine Serie bis zum Enddatum ergibt. */
export function serienLaenge(start: string, wochen: number, bis: string): number {
  let n = 0
  for (let d = start; d <= bis && n < 60; d = plusTage(d, 7 * wochen)) n++
  return n
}

export type Umfang = 'einer' | 'folgende'

export async function terminAendern(alt: Termin, neu: TerminDaten, umfang: Umfang) {
  if (umfang === 'einer' || !alt.series_id) {
    return supabase.from('appointments').update(neu).eq('id', alt.id)
  }
  // Alle folgenden Termine der Serie: gleiche Uhrzeit/Klient/Notiz,
  // Datum um denselben Abstand verschoben.
  const { data, error } = await supabase
    .from('appointments')
    .select('*')
    .eq('series_id', alt.series_id)
    .gte('date', alt.date)
    .returns<Termin[]>()
  if (error) return { error }
  const verschiebung = Math.round(
    (new Date(`${neu.date}T00:00:00`).getTime() - new Date(`${alt.date}T00:00:00`).getTime()) / 86_400_000,
  )
  const zeilen = (data ?? []).map((t) => ({
    ...t,
    ...neu,
    date: plusTage(t.date, verschiebung),
  }))
  return supabase.from('appointments').upsert(zeilen)
}

export async function terminLoeschen(t: Termin, umfang: Umfang) {
  if (umfang === 'einer' || !t.series_id) {
    return supabase.from('appointments').delete().eq('id', t.id)
  }
  return supabase.from('appointments').delete().eq('series_id', t.series_id).gte('date', t.date)
}

/** Erfasst die Zeit eines Termins und verknüpft beide. */
export async function zeitAusTerminErfassen(t: Termin, unterschrift: string | null = null) {
  const { data, error } = await supabase
    .from('time_entries')
    .insert({
      client_id: t.client_id,
      entry_date: t.date,
      start_time: t.start_time.slice(0, 5),
      end_time: t.end_time.slice(0, 5),
      minutes: terminDauer(t),
      note: t.note,
      signature: unterschrift,
    })
    .select('id')
    .single()
  if (error || !data) return { error: error ?? new Error('Kein Eintrag') }
  const verknuepfung = await supabase.from('appointments').update({ time_entry_id: data.id }).eq('id', t.id)
  return { error: verknuepfung.error, id: data.id as string }
}
