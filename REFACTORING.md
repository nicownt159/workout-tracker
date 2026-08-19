# REFACTORING.md: Was sich geändert hat und warum

Dieses Dokument erklärt die wichtigsten Änderungen am Workout-Tracker.
Reihenfolge: die größten Konzepte zuerst.

---

## 1. Event Delegation statt Listener pro Element

**Vorher:** Für jedes `<li>` und jeden X-Button wurde bei **jedem** `render()` ein
eigener `addEventListener` registriert:

```js
sessions.forEach(session => {
    const sessionItem = document.createElement("li");
    sessionItem.addEventListener("click", () => { ... });
    const deleteSessionBtn = document.createElement("button");
    deleteSessionBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        ...
    });
});
```

**Nachher:** Genau **ein** Listener pro Liste, registriert beim Start. Die Einträge
tragen `data-action` und `data-id`, der Listener schaut nach, was geklickt wurde:

```js
sessionList.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    const { action, id } = target.dataset;
    if (action === "select-session") { selectSession(id); render(); }
    else if (action === "delete-session") { askDeleteSession(id); }
});
```

**Warum das besser ist:** Klicks "bubbeln" im DOM nach oben, ein Klick auf ein `<li>`
kommt auch beim `<ul>` an. Das nutzt man aus: Der Listener sitzt auf dem Container, der
nie neu erzeugt wird, und funktioniert automatisch auch für Einträge, die erst später
gerendert werden. `closest("[data-action]")` sucht vom geklickten Element aus nach oben
das nächste Element mit diesem Attribut.

Netter Nebeneffekt: Das `event.stopPropagation()` beim Delete-Button ist überflüssig
geworden. Der Klick auf ✕ findet per `closest()` zuerst den Button mit
`data-action="delete-session"`, der Code für "select" läuft gar nicht erst.

---

## 2. Formulare stehen im HTML, `render()` baut nur noch Listen

**Vorher:** `render()` hat die Inputs für Übungen und Sätze bei jedem Aufruf per
`document.createElement` **neu erzeugt**. Folge: Nach jedem Klick irgendwo in der App
waren halb getippte Eingaben und der Fokus weg, die alten Inputs wurden ja
weggeworfen und durch frische ersetzt.

**Nachher:** Die Formulare stehen einmal in `index.html`. Sichtbar/unsichtbar werden
ganze Bereiche über das `hidden`-Attribut:

```js
exerciseContent.hidden = !session;       // Formular + Liste
exercisePlaceholder.hidden = Boolean(session); // "Wähle eine Session aus"
```

**Warum das besser ist:** Faustregel: **Statisches gehört ins HTML, nur Dynamisches
wird gerendert.** Die Inputs behalten ihren Zustand (Wert, Fokus, Cursor-Position),
das HTML dokumentiert die Struktur der Seite, und `render()` schrumpft auf das, was
sich wirklich ändert: die drei Listen.

In `style.css` steht dazu `[hidden] { display: none !important; }`, ein
Sicherheitsnetz, denn eigenes CSS wie `display: flex` würde das `hidden`-Attribut
sonst stillschweigend aushebeln.

---

## 3. Der versteckte Crash-Bug, und warum Zustands-Regeln in state.js gehören

**Vorher:** Session A auswählen → Übung auswählen → Session B anklicken → Crash.
`currentExercise` zeigte noch auf die Übung aus Session A. `render()` suchte sie in
Session B, `find()` lieferte `undefined`, und `exercise.name` warf einen Fehler.

**Nachher:** Die Regel "Session wechseln setzt die Übungs-Auswahl zurück" steht
**einmal** in `state.js`, nicht verstreut in der UI:

```js
export function selectSession(id) {
    currentSessionId = id;
    currentExerciseId = null; // die alte Übungs-Auswahl wäre sonst verwaist
}
```

**Warum das besser ist:** Solche Regeln nennt man **Invarianten**: Bedingungen, die
immer gelten müssen ("die ausgewählte Übung gehört zur ausgewählten Session"). Wenn
die Funktion, die den Zustand ändert, die Invariante selbst durchsetzt, kann kein
Aufrufer sie vergessen. Zusätzlich sind die Getter defensiv:

```js
export function getCurrentExercise() {
    const session = getCurrentSession();
    return session?.exercises.find((ex) => ex.id === currentExerciseId) ?? null;
}
```

`?.` (Optional Chaining) bricht ab, wenn `session` null ist; `?? null` (Nullish
Coalescing) macht aus `undefined` ein sauberes `null`. Selbst wenn irgendwo ein
ungültiger Zustand entsteht, gibt es `null` statt eines Crashs.

---

## 4. Zustand ist jetzt privat: Zugriff über Funktionen

**Vorher:** `state.js` exportierte `let sessions`, `let currentSession` usw. direkt.
Das funktioniert (ES-Module-Bindings sind "live"), ist aber fragil: Jedes Modul kann
den Zustand lesen, aber die Regeln (siehe Invarianten oben) lassen sich nicht
erzwingen, und `sessions = ...` von außen würde still kaputtgehen.

**Nachher:** Die Variablen sind modul-privat (nicht exportiert). Nach außen gibt es
nur Funktionen: `getSessions()`, `getCurrentSession()`, `selectSession(id)`, …

**Warum das besser ist:** Das ist **Kapselung** ohne Klassen: Ein Modul mit privaten
Variablen und exportierten Funktionen ist das idiomatische Vanilla-JS-Muster dafür.
Jede Zustandsänderung läuft durch eine Funktion, die speichern (`save()`) und
Invarianten einhalten kann. Nebenbei wurden die APIs einfacher: `addSet(weight, reps)`
statt `addSet(exerciseId, weight, reps)`, die Funktion holt sich die aktuelle Übung
selbst, der Aufrufer musste die ID vorher auch schon aus demselben Zustand fischen.

---

## 5. Rendering: kleine Funktionen + Template-Strings + Escaping

**Vorher:** Ein `render()` mit ~120 Zeilen, drei Verschachtelungsebenen und langen
`createElement`/`appendChild`-Ketten.

**Nachher:** `renderSessions()`, `renderExercises()`, `renderSets()`, jede Funktion
eine Aufgabe. Die Listen werden als HTML-Strings gebaut:

```js
sessionList.innerHTML = sorted.map((session) => `
    <li class="item${session.id === current?.id ? " is-selected" : ""}">
        ...
    </li>`).join("");
```

**Warum das besser ist:** Man **sieht** die HTML-Struktur im Code, statt sie aus
`appendChild`-Aufrufen zu rekonstruieren. Möglich ist das gefahrlos nur mit einer
Regel: **Alles, was der Nutzer eingegeben hat, wird escaped**, bevor es in den
String kommt:

```js
function escapeHtml(text) {
    return String(text)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        ...
}
```

Ohne das wäre ein Übungsname wie `<img src=x onerror=alert(1)>` ausführbarer Code,
das nennt sich **XSS (Cross-Site Scripting)**. Bei einer lokalen App ist das Risiko
klein, aber die Gewohnheit ist Gold wert: Nutzereingaben nie ungefiltert in
`innerHTML`.

**Guard Clauses** ersetzen die Verschachtelung: statt `if (session) { ...100
Zeilen... }` steht am Anfang `if (!session) return;`, der "Sonderfall raus, dann
der Normalfall in Ruhe"-Stil hält Funktionen flach und lesbar.

---

## 6. Timer: Zeitstempel statt Zähler

**Vorher:** `restZeit -= 1` in einem `setInterval(..., 1000)`.

**Nachher:** Beim Start wird die **Endzeit** gemerkt, jeder Tick rechnet die Restzeit
frisch aus:

```js
endTime = Date.now() + seconds * 1000;
// im Tick:
const remainingMs = Math.max(0, endTime - Date.now());
```

**Warum das besser ist:** `setInterval` verspricht keine exakten 1000 ms, und
Browser drosseln Intervalle in Hintergrund-Tabs massiv (auf 1× pro Sekunde oder
weniger). Ein Zähler zählt dann zu langsam und der "90-Sekunden-Timer" dauert real
zwei Minuten. Mit der Endzeit-Rechnung ist die Anzeige nach jedem Tick korrekt, egal
wie unpünktlich er kam. Der Tick läuft mit 250 ms, damit sich die Anzeige nach einem
Tab-Wechsel schnell wieder fängt.

*Ehrliche Grenze:* Wenn Mobile-Safari den Tab komplett einfriert, feuert auch kein
Tick, der Beep kommt dann erst, wenn du zurück in den Tab wechselst (die Restzeit
stimmt aber sofort wieder). Dagegen helfen nur Push-Notifications, das wäre hier
Overkill.

---

## 7. Beep per Web Audio API

Kein Audio-File nötig, der Browser kann Töne selbst erzeugen:

```js
const osc = audioContext.createOscillator();  // erzeugt eine Schwingung
const gain = audioContext.createGain();        // regelt die Lautstärke
osc.frequency.value = 880;                     // Ton "A5"
osc.connect(gain).connect(audioContext.destination);
osc.start(); osc.stop(t + 0.2);
```

Zwei Stolperfallen, die der Code behandelt:

1. **Autoplay-Policy:** Browser erlauben Audio erst nach einer Nutzer-Interaktion.
   Deshalb wird der `AudioContext` in `startRestTimer()` erzeugt/aufgeweckt. Der
   Aufruf kommt immer aus einem Klick ("+ Satz" oder ein Dauer-Button), das zählt
   als Geste. Wenn der Beep 90 Sekunden später feuert, ist der Kontext längst aktiv.
2. **Knacken:** Eine Schwingung abrupt zu starten/stoppen erzeugt ein hörbares
   Knacksen. Die `gain.gain.exponentialRampToValueAtTime(...)`-Rampen blenden den
   Ton in 20 ms ein und wieder aus.

Zusätzlich `navigator.vibrate?.(...)` für Vibration, wo unterstützt (Android; iOS
kann das nicht). Das `?.` sorgt dafür, dass es auf iOS einfach nichts tut statt zu
crashen. Weil iPhones mit Stummschalter auch den Beep schlucken können, ist der
**Farbwechsel** des Footers (rot + Pulsieren) der Kanal, der immer funktioniert.

---

## 8. Defensives Laden + Datenmigration

**Vorher:** `sessions = JSON.parse(raw)`. Ein einziger kaputter Eintrag im
localStorage (manuell editiert, anderes Programm, Bug) und die App startet nie wieder.

**Nachher:** `load()` fängt Parse-Fehler ab (`try/catch`), prüft mit
`Array.isArray`, und **normalisiert** jede Session:

```js
function migrateSession(raw) {
    return {
        ...raw,
        id: raw.id ?? uid("s"),
        createdAt: raw.createdAt ?? parseGermanDate(raw.date) ?? new Date().toISOString(),
        exercises: Array.isArray(raw.exercises) ? raw.exercises.map(migrateExercise) : [],
    };
}
```

**Warum:** Die alten Daten hatten nur `date: "6.8.2026"`, ein für Menschen
formatierter String, den man **nicht sortieren** kann ("10.1." < "2.1." als Text!).
Neu ist `createdAt` als **ISO-String** (`"2026-08-06T10:30:00.000Z"`). Der hat zwei
schöne Eigenschaften: `new Date(iso)` parst ihn zuverlässig, und ISO-Strings sortieren
**als Text** korrekt chronologisch, deshalb reicht für "neueste zuerst" ein
`sort((a, b) => b.createdAt.localeCompare(a.createdAt))`.

Die Migration ist **idempotent** (mehrfaches Ausführen ändert nichts mehr): Felder
werden nur ergänzt, wenn sie fehlen (`??`). Alte Daten laden also weiter, bekommen
beim ersten Start einmal `createdAt` verpasst und werden gespeichert, fertig.

Detail am Rande: Beim Umrechnen des alten Datums wird 12:00 Uhr mittags angesetzt
statt Mitternacht, damit das Datum beim Umwandeln in UTC in keiner Zeitzone auf den
Vortag rutscht.

---

## 9. `alert()`/`confirm()` raus, native HTML-Features rein

Drei Browser-Features ersetzen selbstgebaute (oder blockierende) Lösungen:

- **Constraint Validation:** Die Inputs haben `required`, `min`, `step`. Der
  Browser blockiert ungültige Submits selbst und zeigt eine Meldung am Feld. Die
  `alert("Please enter valid values!")`-Checks sind ersatzlos gestrichen. Wichtig
  dafür: Die Buttons sind jetzt `type="submit"` in einem echten `<form>`, der Code
  hängt am `submit`-Event (+ `event.preventDefault()`, sonst lädt die Seite neu).
  Bonus: Enter-Drücken im Feld funktioniert damit automatisch.
- **`<dialog>`:** Die Lösch-Bestätigung ist ein natives Dialog-Element.
  `dialog.showModal()` öffnet es modal (mit abgedunkeltem Hintergrund, Esc schließt),
  ein `<form method="dialog">` darin schließt es per Button und setzt
  `dialog.returnValue` auf den `value` des geklickten Buttons, daran erkennt der
  `close`-Handler, ob "Löschen" oder "Abbrechen" gedrückt wurde. Anders als
  `confirm()` friert es die Seite nicht ein und lässt sich stylen.
- **`<datalist>`:** Autocomplete für Übungsnamen ohne eigene Dropdown-Logik. Das
  Input bekommt `list="exercise-names"`, die `<option>`-Einträge werden aus der
  Historie generiert, der Browser übernimmt Filtern und Anzeigen.

---

## 10. JSON-Export per Blob

```js
const blob = new Blob([json], { type: "application/json" });
const url = URL.createObjectURL(blob);   // temporäre URL auf die Daten im Speicher
link.download = "workout-tracker-2026-08-06.json";
link.click();
URL.revokeObjectURL(url);                // Speicher wieder freigeben
```

Ein `Blob` ist ein Datei-Objekt im Speicher. `URL.createObjectURL` macht daraus eine
URL, die ein `<a download>`-Link herunterladen kann, der Standard-Trick für
"Datei erzeugen ohne Server". `revokeObjectURL` nicht vergessen, sonst hält der
Browser die Daten im Speicher fest.

---

## 11. Kleinere Dinge, die aufgefallen wären

- **IDs wie `90timer` → `data-duration="90"`:** CSS-Selektoren dürfen nicht mit
  einer Ziffer beginnen (`#90timer` ist ungültig). Außerdem sind die drei Buttons
  jetzt Daten (`data-duration`) statt drei fast identischer Codeblöcke.
- **`data-*`-Attribute:** Der Standard-Weg, eigene Daten (IDs, Aktionen) an
  DOM-Elemente zu hängen. In JS über `element.dataset.duration` lesbar.
- **Buttons in Listen sind echte `<button>`s:** Vorher war das ganze `<li>`
  klickbar, per Tastatur nicht erreichbar. Jetzt ist der Auswahl-Bereich ein
  Button und der ✕ ein zweiter, mit `aria-label`, weil "✕" für Screenreader
  nichts bedeutet.
- **Auswahl-Markierung per CSS-Klasse** (`is-selected`) statt
  `element.style.fontWeight = "bold"`: Styling gehört ins CSS, JS schaltet nur
  Klassen um.
- **`inputmode="decimal"` / `"numeric"`:** Öffnet auf dem Handy direkt die
  Zahlen-Tastatur.
- **`font-size: 16px` auf Inputs:** Darunter zoomt iOS beim Fokussieren automatisch
  in die Seite, nervig, leicht zu vermeiden.
- **`font-variant-numeric: tabular-nums`** auf der Timer-Anzeige: Alle Ziffern
  gleich breit, die Zahl "zappelt" beim Runterzählen nicht.
- **Ungenutztes entfernt:** `currentSet` wurde nie gelesen, weg damit. Toter Code
  kostet beim Lesen Zeit und suggeriert Funktionalität, die es nicht gibt.

---

## Die Datenstruktur (unverändert im Kern, erweitert)

```
sessions[] → { id, type, date, createdAt*, exercises[] }
                exercises[] → { id, name, sets[] }
                                sets[] → { id, weight, reps }
```

`*` = neu. `date` (alter Anzeige-String) bleibt erhalten, angezeigt wird aber
immer aus `createdAt` formatiert (`toLocaleDateString("de-DE")`), **eine** Quelle
der Wahrheit fürs Datum, der Rest ist Darstellung.
