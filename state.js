// state.js: Daten, Persistenz und Migration. Kein DOM-Zugriff.

const STORAGE_KEY = "sessions";

const uid = (prefix) => `${prefix}${crypto.randomUUID()}`;

let sessions = [];
let currentSessionId = null;
let currentExerciseId = null;

// --- Lesen ---------------------------------------------------------------

export function getSessions() {
    return sessions;
}

// Für die Anzeige: neueste zuerst. Kopie sortieren, Original bleibt unberührt.
export function getSessionsSorted() {
    return [...sessions].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getSessionById(id) {
    return sessions.find((session) => session.id === id) ?? null;
}

export function getCurrentSession() {
    return getSessionById(currentSessionId);
}

export function getCurrentExercise() {
    const session = getCurrentSession();
    return session?.exercises.find((ex) => ex.id === currentExerciseId) ?? null;
}

export function countSets(session) {
    return session.exercises.reduce((sum, ex) => sum + ex.sets.length, 0);
}

// Alle Übungsnamen aus der Historie, dedupliziert (case-insensitiv), alphabetisch.
export function getAllExerciseNames() {
    const byKey = new Map();
    for (const session of sessions) {
        for (const exercise of session.exercises) {
            const key = exercise.name.trim().toLowerCase();
            if (key && !byKey.has(key)) byKey.set(key, exercise.name.trim());
        }
    }
    return [...byKey.values()].sort((a, b) => a.localeCompare(b, "de"));
}

// Letzter Satz dieser Übung aus der jüngsten früheren Session, für den
// "Letztes Mal: 80 kg × 10"-Hinweis. Die aktuelle Session zählt nicht.
export function getLastSetFor(name, excludeSessionId) {
    const wanted = name.trim().toLowerCase();
    for (const session of getSessionsSorted()) {
        if (session.id === excludeSessionId) continue;
        for (const exercise of session.exercises) {
            if (exercise.name.trim().toLowerCase() === wanted && exercise.sets.length > 0) {
                return exercise.sets[exercise.sets.length - 1];
            }
        }
    }
    return null;
}

// --- Auswahl -------------------------------------------------------------

export function selectSession(id) {
    currentSessionId = id;
    // Die Übungs-Auswahl gehört zur alten Session und wäre sonst verwaist.
    currentExerciseId = null;
}

export function selectExercise(id) {
    currentExerciseId = id;
}

// --- Ändern --------------------------------------------------------------

export function addSession(type) {
    const now = new Date();
    const session = {
        id: uid("s"),
        type,
        date: now.toLocaleDateString("de-DE"),
        createdAt: now.toISOString(),
        exercises: [],
    };
    sessions.push(session);
    save();
    return session;
}

export function deleteSession(id) {
    sessions = sessions.filter((session) => session.id !== id);
    if (id === currentSessionId) selectSession(null);
    save();
}

export function addExercise(name) {
    const session = getCurrentSession();
    if (!session) return null;
    const exercise = { id: uid("ex"), name, sets: [] };
    session.exercises.push(exercise);
    save();
    return exercise;
}

export function deleteExercise(id) {
    const session = getCurrentSession();
    if (!session) return;
    session.exercises = session.exercises.filter((ex) => ex.id !== id);
    if (id === currentExerciseId) currentExerciseId = null;
    save();
}

export function addSet(weight, reps) {
    const exercise = getCurrentExercise();
    if (!exercise) return;
    exercise.sets.push({ id: uid("set"), weight, reps });
    save();
}

export function deleteSet(id) {
    const exercise = getCurrentExercise();
    if (!exercise) return;
    exercise.sets = exercise.sets.filter((set) => set.id !== id);
    save();
}

// --- Persistenz & Migration ----------------------------------------------

export function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
}

export function load() {
    let raw;
    try {
        raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
    } catch {
        // Kaputte Daten nicht überschreiben, mit leerer Liste starten,
        // dann kann man sie notfalls noch von Hand aus dem Storage retten.
        console.warn("Gespeicherte Workout-Daten sind kein gültiges JSON, starte leer.");
        return;
    }
    if (!Array.isArray(raw)) return;
    sessions = raw.map(migrateSession);
    save(); // migrierte Felder (z. B. createdAt) direkt persistieren
}

// Ältere Daten haben nur ein Locale-Datum ("6.8.2026") und kein createdAt.
// Läuft bei jedem Start und ist idempotent: vollständige Sessions bleiben unverändert.
function migrateSession(raw) {
    return {
        ...raw,
        id: raw.id ?? uid("s"),
        type: raw.type ?? "push",
        createdAt: raw.createdAt ?? parseGermanDate(raw.date) ?? new Date().toISOString(),
        exercises: Array.isArray(raw.exercises) ? raw.exercises.map(migrateExercise) : [],
    };
}

function migrateExercise(raw) {
    return {
        ...raw,
        id: raw.id ?? uid("ex"),
        name: String(raw.name ?? "Unbenannt"),
        sets: Array.isArray(raw.sets) ? raw.sets.map(migrateSet) : [],
    };
}

function migrateSet(raw) {
    return {
        ...raw,
        id: raw.id ?? uid("set"),
        weight: Number(raw.weight) || 0,
        reps: Number(raw.reps) || 0,
    };
}

// "6.8.2026" oder "06.08.2026" → ISO-String, alles andere → null.
function parseGermanDate(text) {
    const match = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text ?? "");
    if (!match) return null;
    const [, day, month, year] = match.map(Number);
    // 12 Uhr mittags statt Mitternacht: so kippt das Datum beim Umrechnen
    // in UTC (toISOString) in keiner Zeitzone auf den Vortag.
    const date = new Date(year, month - 1, day, 12);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
