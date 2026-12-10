# Amica Zeiterfassung

Zeiterfassung für die Senioren-Alltagshilfe Becker.
Aktueller Stand: **Login** — die App hat nur einen Benutzer, deshalb wird beim
Anmelden ausschließlich das Passwort abgefragt.

## Technik

- Vite + React + TypeScript
- Supabase Auth (`signInWithPassword`), Session bleibt im Browser gespeichert
- Supabase-Projekt: `Amica Zeiterfassung` (Org: Amica Alltagshilfe Becker)

## Einrichtung

```bash
npm install
npm run dev
```

Die Supabase-Projekt-URL und der öffentliche Publishable Key sind fest im
Code hinterlegt (`src/lib/supabase.ts`) — beides ist laut Supabase für den
Browser gedacht und nicht geheim, der Zugriffsschutz läuft über Row Level
Security. Für einen abweichenden Zugang lässt sich optional eine `.env`
(siehe `.env.example`) anlegen, die diese Werte überschreibt.

## Bereitstellung auf GitHub Pages

Ein Workflow (`.github/workflows/deploy-pages.yml`) baut die App bei jedem
Push auf `main` und veröffentlicht sie automatisch auf GitHub Pages.
Einmalig einzurichten: **Settings → Pages → Build and deployment → Source**
auf **GitHub Actions** stellen.

Wichtig: GitHub Pages liefert nur statische Dateien aus. Der Quellcode
(`src/`) läuft im Browser nicht direkt — es muss immer der **Build**
(`dist/`, per Workflow oder `npm run build`) veröffentlicht werden, nicht
der Rohcode.

## Benutzer anlegen (einmalig)

Im Supabase-Dashboard unter **Authentication → Users → Add user**:

1. E-Mail exakt so eintragen wie in `VITE_APP_USER_EMAIL` (Standard: `alltagshilfe@amica.local`)
2. Passwort vergeben — das ist das Passwort für den Login
3. **Auto Confirm User** aktivieren

Danach reicht auf der Login-Seite das Passwort.

Empfehlung: In den Auth-Einstellungen die Selbstregistrierung
(*Allow new users to sign up*) deaktivieren, damit wirklich nur dieses eine
Konto existiert.

## Funktionen

**Startseite — Klienten**
- Übersicht aller Klienten mit Foto, Name und wichtigen Informationen
- Klienten anlegen (Name, Freitext-Informationen, optionales Foto)
- Klienten löschen; die erfassten Zeiten werden dabei mitgelöscht

**Klientenseite — Zeiten**
- Zeiterfassung je Klient: Datum, Von/Bis, die Dauer wird berechnet
- Freitextfeld für eine kurze Information zum Einsatz
- Unterschriftenfeld: öffnet ein Fenster, in dem der Kunde mit dem Finger
  unterschreibt (Pointer Events, funktioniert mit Finger, Stift und Maus)
- Einträge sind nach Monat gruppiert, je Monat mit Stundensumme

**Planung — Kalender für Termine**
- Wochen- und Tagesansicht wie in einem Kalender, jeder Klient in seiner
  eigenen Farbe (Farbe wird beim Klienten gewählt)
- Freie Stelle antippen → neuer Termin; Termin gedrückt halten und ziehen
  verschiebt ihn (auch auf einen anderen Tag), unten am Termin ziehen ändert
  die Dauer; „Rückgängig“ in der Meldung
- Wiederkehrende Termine (jede Woche, alle 2 oder 4 Wochen); Änderungen und
  Löschen wahlweise nur für einen oder für alle folgenden Termine
- Zwischen zwei Terminen steht direkt im Kalender, wie viel Zeit frei ist
  (z. B. „1 Std. 15 Min. frei“); eine Überschneidung wird rot markiert
- Beim Anlegen zeigt das Fenster sofort den Zwischenraum zum Termin davor
  und danach
- „Wo passt ein neuer Termin?“ schlägt für einen Klienten oder eine neue
  Anfrage (nur Adresse) Plätze mit geringem Umweg vor und rechnet dafür
  die Fahrzeit grob mit
- Kennzahlen je Woche/Tag: Stunden, voraussichtlicher Umsatz, Zwischenraum
- Vergangene Termine lassen sich mit einem Tipp (mit oder ohne Unterschrift)
  als Zeit erfassen und landen so in der nächsten Rechnung; in der
  Zeiterfassung erscheint ein heute geplanter Termin zum Übernehmen

Nur die Platzsuche schätzt Wegzeiten: Adressen werden einmalig über
OpenStreetMap (Nominatim) in Koordinaten umgewandelt und auf dem Gerät
gemerkt — gesendet wird nur Straße, PLZ und Ort, kein Name. Gerechnet wird
fürs **Fahrrad**: Luftlinie × 1,3 bei ca. 15 km/h plus 2 Minuten zum
Abschließen, aufgerundet auf 5 Minuten. Angezeigt wird immer „ca.“.
Startpunkt ist die Firmenadresse aus `src/lib/firma.ts`.

**Einrichtung:** einmalig `supabase/migrations/20261209_planung.sql` im
SQL-Editor von Supabase ausführen. Bis dahin zeigt der Reiter „Planung“ einen
Hinweis, alles andere funktioniert unverändert.

## Datenmodell

| Tabelle | Zweck |
| --- | --- |
| `clients` | Klienten: Name, Informationen, Pfad zum Foto |
| `time_entries` | Zeiteinträge je Klient inkl. Notiz und Unterschrift |
| `appointments` | Geplante Termine, optional als Serie, verknüpft mit dem erfassten Zeiteintrag |

Beide Tabellen haben Row Level Security: nur angemeldete Zugriffe sind
erlaubt, anonyme sehen nichts.

Klientenfotos liegen im **privaten** Storage-Bucket `client-photos` und
werden nur über kurzlebige signierte Links ausgeliefert — es handelt sich um
Personendaten, die nicht öffentlich abrufbar sein sollen. Unterschriften
werden als PNG direkt am Zeiteintrag gespeichert.

## Nächste Schritte

- Zeiteinträge nachträglich bearbeiten
- Monatsauswertung als PDF- oder Excel-Export
