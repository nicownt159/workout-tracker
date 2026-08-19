# Workout-Tracker

Ein Trainings-Tagebuch als reine Browser-App: **Sessions → Übungen → Sätze**,
gespeichert im `localStorage`. Kein Framework, kein npm, kein Build-Step:
Vanilla JavaScript mit ES Modules, HTML und CSS.

Das Projekt ist ein Lernprojekt. Wie der Code von Anfänger-Mustern auf
Mid-Level-Qualität refactored wurde, ist ausführlich in
[REFACTORING.md](REFACTORING.md) dokumentiert (Event Delegation, Zustands-
Invarianten, Datenmigration, Web Audio u. v. m.).

---

## Starten

ES Modules laden nicht über `file://`, die App braucht einen lokalen
Webserver. Am einfachsten:

```bash
cd workout-tracker
python3 -m http.server
```

Dann <http://localhost:8000> im Browser öffnen. Jeder andere statische
Server (z. B. `npx serve`, VS-Code-Extension „Live Server“) funktioniert genauso.

---

## Features

### Tracking
- **Sessions anlegen** nach Trainingstyp (Push / Pull / Legs / Arms),
  neueste Session steht immer oben.
- **Übungen pro Session**, mit **Autocomplete** aus allen bisher verwendeten
  Übungsnamen (`<datalist>`, dedupliziert, alphabetisch).
- **Sätze pro Übung** mit Gewicht (kg) und Wiederholungen.
- **Session-Statistik** direkt in der Liste: „3 Übungen · 12 Sätze“.
- **„Letztes Mal“-Hinweis:** Beim Eintragen einer Übung, die schon in einer
  früheren Session vorkam, zeigen die Eingabefelder die letzten Werte als
  Platzhalter, darunter z. B. „Letztes Mal: 80 kg × 10“. Der Vergleich ist
  case-insensitiv, die aktuelle Session zählt nicht mit.

### Satzpausen-Timer (Sticky Footer)
- **Autostart:** Nach jedem eingetragenen Satz startet die Pause automatisch.
- **Dauer wählbar:** 90 / 120 / 180 Sekunden; die zuletzt gewählte Dauer wird
  gemerkt (Standard 90 s). Klick auf eine Dauer startet den Timer direkt.
- **SVG-Fortschrittsring** plus große Restzeit-Anzeige.
- **Ende-Signal:** dreifacher Beep (Web Audio API, kein Audio-File),
  Vibration wo verfügbar (Android) und roter, pulsierender Footer bis zum
  nächsten Klick. Der Farbwechsel ist der Kanal, der auch bei
  iPhone-Stummschalter immer funktioniert.
- **Driftfrei:** Der Timer rechnet mit einer Endzeit (`Date.now()`-Basis)
  statt einen Zähler herunterzuzählen und bleibt auch korrekt, wenn der
  Browser den Tab im Hintergrund drosselt.

### Bedienung & UI
- **Dark Theme, Mobile-first:** einspaltig auf dem Handy, ab 900 px Breite
  drei Spalten (Sessions | Übungen | Sätze). Touch-Ziele ≥ 44 px,
  Zahlen-Tastatur auf dem Handy (`inputmode`), kein iOS-Auto-Zoom,
  Safe-Area-Padding für iPhone.
- **Lösch-Bestätigung** für Sessions per nativem `<dialog>` (Übungen und
  Sätze sind direkt löschbar, geringer Schaden).
- **Inline-Validierung** über HTML-Constraints (`required`, `min`) statt
  `alert()`; Enter im Feld funktioniert.
- **Leere Zustände** mit Hinweistexten in jedem Panel.
- **JSON-Export:** Button im Header lädt alle Daten als
  `workout-tracker-JJJJ-MM-TT.json` herunter (Blob + `<a download>`,
  kein Server nötig).

---

## Dateistruktur

```
workout-tracker/
├── index.html      Statisches Grundgerüst: Panels, Formulare, Timer-Footer,
│                   <dialog> für Lösch-Bestätigung, <datalist> fürs Autocomplete
├── style.css       Dark Theme, Mobile-first, 3-Spalten-Grid ab Desktop
├── app.js          Einstiegspunkt: Event-Handling (Delegation) + Rendering
├── state.js        Daten, Persistenz, Migration, Abfrage-Helfer, kein DOM-Zugriff
├── timer.js        Satzpausen-Timer: Fortschrittsring, Web-Audio-Beep, Vibration
├── README.md       Diese Datei
└── REFACTORING.md  Lern-Dokument: Vorher → Nachher → Warum, pro Thema
```

Architektur in einem Satz: `state.js` kapselt den Zustand (private Variablen,
Zugriff nur über Funktionen, jede Änderung speichert selbst und hält die
Invarianten ein), `app.js` übersetzt Klicks in Zustandsänderungen und rendert
die drei Listen neu, `timer.js` ist davon unabhängig.

---

## Datenmodell & Speicherung

Alles liegt im `localStorage` des Browsers:

| Key            | Inhalt                                              |
| -------------- | --------------------------------------------------- |
| `sessions`     | Alle Trainingsdaten als JSON-Array (siehe unten)    |
| `restDuration` | Zuletzt gewählte Pausendauer in Sekunden (z. B. `90`) |

```
sessions[] → { id, type, date, createdAt, exercises[] }
               exercises[] → { id, name, sets[] }
                               sets[] → { id, weight, reps }
```

- `id`: eindeutige ID (`crypto.randomUUID()` mit Präfix `s`/`ex`/`set`)
- `type`: `"push" | "pull" | "legs" | "arms"`
- `createdAt`: ISO-Zeitstempel (`"2026-08-06T12:41:00.000Z"`), die **eine**
  Quelle der Wahrheit fürs Datum; Sortierung und Anzeige leiten sich daraus ab
- `date`: altes Anzeige-Datum (Locale-String), bleibt aus Kompatibilität erhalten
- `weight` / `reps`: Zahlen

### Migration & defensives Laden

`load()` normalisiert beim Start jede Session (idempotent):

- Daten aus der alten App-Version (nur `date: "6.8.2026"`, kein `createdAt`)
  werden automatisch migriert: Datum wird geparst und als `createdAt`
  ergänzt, fehlende IDs und Arrays werden aufgefüllt, danach einmal gespeichert.
- Kaputte Daten crashen die App nicht: Ungültiges JSON → App startet leer
  und lässt den Storage unangetastet (Daten bleiben von Hand rettbar);
  kein Array → wird ignoriert.

**Achtung:** Die Daten leben nur im `localStorage` dieses Browsers.
„Website-Daten löschen“ löscht auch das Training, der JSON-Export ist das
Backup.

---

## Browser-Hinweise

- Getestet gegen moderne Browser (Chrome, Safari, Firefox); benutzt
  `crypto.randomUUID`, `<dialog>`, `color-mix()` und Optional Chaining;
  alte Browser (IE, sehr alte Mobile-Versionen) werden nicht unterstützt.
- **Audio:** Browser erlauben Töne erst nach einer Nutzer-Interaktion
  (Autoplay-Policy). Der `AudioContext` wird deshalb beim Timer-Start
  angelegt. Der kommt immer aus einem Klick, damit ist der Beep am
  Timer-Ende erlaubt. Auf iOS kann der Stummschalter den Beep unterdrücken;
  dafür gibt es den roten Alarm-Zustand des Footers.
- **Vibration:** `navigator.vibrate` gibt es nur auf Android; auf iOS
  passiert an der Stelle einfach nichts.
- **Hintergrund-Tab:** Friert der Browser den Tab komplett ein (v. a.
  Mobile-Safari), kommt der Beep erst beim Zurückwechseln, die angezeigte
  Restzeit stimmt dann aber sofort wieder.

---

## Manuell testen

1. **Durchklicken:** Session anlegen → Übungen eintragen → Sätze eintragen →
   Timer läuft automatisch → Session wechseln (setzt die Übungs-Auswahl
   zurück, das war früher ein Crash) → Session löschen (Dialog) → Export.
2. **Migration:** In der Browser-Konsole Alt-Format-Daten setzen und neu laden:
   ```js
   localStorage.setItem("sessions", JSON.stringify(
       [{ id: "s1", type: "push", date: "6.8.2026", exercises: [] }]
   ));
   ```
   → Session erscheint mit korrektem Datum, `createdAt` wird ergänzt.
3. **Kaputte Daten:** `localStorage.setItem("sessions", "not json")` → App
   startet leer statt zu crashen, Konsole zeigt eine Warnung.
4. **Responsive:** DevTools-Gerätesimulation: iPhone-Breite (einspaltig,
   Timer über dem Home-Indicator) und Desktop ≥ 900 px (drei Spalten).
