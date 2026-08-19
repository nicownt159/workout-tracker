// app.js: Event-Handling (Delegation) und Rendering.

import {
    load, getSessions, getSessionsSorted, getSessionById,
    getCurrentSession, getCurrentExercise, countSets,
    getAllExerciseNames, getLastSetFor,
    selectSession, selectExercise,
    addSession, deleteSession, addExercise, deleteExercise, addSet, deleteSet,
} from "./state.js";
import { initTimer, startRestTimer } from "./timer.js";

const $ = (id) => document.getElementById(id);

const sessionForm = $("session-form");
const typeSelect = $("type-select");
const sessionList = $("session-list");
const sessionEmpty = $("session-empty");

const exerciseTitle = $("exercise-title");
const exerciseContent = $("exercise-content");
const exercisePlaceholder = $("exercise-placeholder");
const exerciseForm = $("exercise-form");
const exerciseInput = $("exercise-input");
const exerciseDatalist = $("exercise-names");
const exerciseList = $("exercise-list");
const exerciseEmpty = $("exercise-empty");

const setTitle = $("set-title");
const setContent = $("set-content");
const setPlaceholder = $("set-placeholder");
const setForm = $("set-form");
const weightInput = $("weight-input");
const repsInput = $("reps-input");
const lastSetHint = $("last-set-hint");
const setList = $("set-list");
const setEmpty = $("set-empty");

const exportBtn = $("export-btn");
const confirmDialog = $("confirm-dialog");
const confirmText = $("confirm-text");

const TYPE_LABELS = { push: "Push", pull: "Pull", legs: "Legs", arms: "Arms" };
const typeLabel = (type) => TYPE_LABELS[type] ?? type;

const formatDate = (iso) =>
    new Date(iso).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });

const pluralize = (count, singular, plural) => `${count} ${count === 1 ? singular : plural}`;

// Übungsnamen sind Nutzereingaben, vor dem Einsetzen in HTML-Strings escapen.
function escapeHtml(text) {
    return String(text)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");
}

// --- Sessions ------------------------------------------------------------

sessionForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const session = addSession(typeSelect.value);
    selectSession(session.id); // direkt reinspringen: als Nächstes kommen die Übungen
    render();
});

sessionList.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    const { action, id } = target.dataset;
    if (action === "select-session") {
        selectSession(id);
        render();
    } else if (action === "delete-session") {
        askDeleteSession(id);
    }
});

let pendingDeleteId = null;

function askDeleteSession(id) {
    const session = getSessionById(id);
    if (!session) return;
    pendingDeleteId = id;
    confirmText.textContent =
        `Session „${typeLabel(session.type)} – ${formatDate(session.createdAt)}“ wirklich löschen?`;
    confirmDialog.returnValue = "";
    confirmDialog.showModal();
}

confirmDialog.addEventListener("close", () => {
    if (confirmDialog.returnValue === "confirm" && pendingDeleteId) {
        deleteSession(pendingDeleteId);
        render();
    }
    pendingDeleteId = null;
});

// --- Übungen -------------------------------------------------------------

exerciseForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = exerciseInput.value.trim();
    if (!name) return; // required fängt das schon ab, doppelt hält besser
    const exercise = addExercise(name);
    if (exercise) selectExercise(exercise.id);
    exerciseInput.value = "";
    render();
});

exerciseList.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    const { action, id } = target.dataset;
    if (action === "select-exercise") {
        selectExercise(id);
        render();
    } else if (action === "delete-exercise") {
        deleteExercise(id);
        render();
    }
});

// --- Sätze ---------------------------------------------------------------

setForm.addEventListener("submit", (event) => {
    event.preventDefault();
    addSet(weightInput.valueAsNumber, repsInput.valueAsNumber);
    weightInput.value = "";
    repsInput.value = "";
    startRestTimer(); // Feature: Pause startet automatisch nach jedem Satz
    render();
});

setList.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action='delete-set']");
    if (!target) return;
    deleteSet(target.dataset.id);
    render();
});

// --- Export --------------------------------------------------------------

exportBtn.addEventListener("click", () => {
    const json = JSON.stringify(getSessions(), null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `workout-tracker-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
});

// --- Rendering -----------------------------------------------------------

function render() {
    renderSessions();
    renderExercises();
    renderSets();
    renderExerciseNameOptions();
}

function renderSessions() {
    const sorted = getSessionsSorted();
    const current = getCurrentSession();
    sessionEmpty.hidden = sorted.length > 0;

    sessionList.innerHTML = sorted.map((session) => `
        <li class="item${session.id === current?.id ? " is-selected" : ""}">
            <button type="button" class="item__select" data-action="select-session" data-id="${session.id}">
                <span class="item__title">${escapeHtml(typeLabel(session.type))}</span>
                <span class="item__meta">${formatDate(session.createdAt)} ·
                    ${pluralize(session.exercises.length, "Übung", "Übungen")} ·
                    ${pluralize(countSets(session), "Satz", "Sätze")}</span>
            </button>
            <button type="button" class="icon-btn" data-action="delete-session" data-id="${session.id}"
                aria-label="Session löschen">✕</button>
        </li>`).join("");
}

function renderExercises() {
    const session = getCurrentSession();
    exerciseContent.hidden = !session;
    exercisePlaceholder.hidden = Boolean(session);
    if (!session) {
        exerciseTitle.textContent = "Übungen";
        return;
    }

    exerciseTitle.textContent = `${typeLabel(session.type)} – ${formatDate(session.createdAt)}`;
    exerciseEmpty.hidden = session.exercises.length > 0;

    const currentExercise = getCurrentExercise();
    exerciseList.innerHTML = session.exercises.map((exercise) => `
        <li class="item${exercise.id === currentExercise?.id ? " is-selected" : ""}">
            <button type="button" class="item__select" data-action="select-exercise" data-id="${exercise.id}">
                <span class="item__title">${escapeHtml(exercise.name)}</span>
                <span class="item__meta">${pluralize(exercise.sets.length, "Satz", "Sätze")}</span>
            </button>
            <button type="button" class="icon-btn" data-action="delete-exercise" data-id="${exercise.id}"
                aria-label="Übung löschen">✕</button>
        </li>`).join("");
}

function renderSets() {
    const exercise = getCurrentExercise();
    setContent.hidden = !exercise;
    setPlaceholder.hidden = Boolean(exercise);
    if (!exercise) {
        setTitle.textContent = "Sätze";
        return;
    }

    setTitle.textContent = exercise.name;
    setEmpty.hidden = exercise.sets.length > 0;

    // Feature: letzte Werte dieser Übung aus einer früheren Session vorschlagen
    const lastSet = getLastSetFor(exercise.name, getCurrentSession().id);
    weightInput.placeholder = lastSet ? String(lastSet.weight) : "kg";
    repsInput.placeholder = lastSet ? String(lastSet.reps) : "Wdh.";
    lastSetHint.hidden = !lastSet;
    if (lastSet) {
        lastSetHint.textContent = `Letztes Mal: ${lastSet.weight} kg × ${lastSet.reps}`;
    }

    setList.innerHTML = exercise.sets.map((set, index) => `
        <li class="item">
            <div class="item__select">
                <span class="item__title">Satz ${index + 1}</span>
                <span class="item__meta">${set.weight} kg × ${set.reps}</span>
            </div>
            <button type="button" class="icon-btn" data-action="delete-set" data-id="${set.id}"
                aria-label="Satz löschen">✕</button>
        </li>`).join("");
}

function renderExerciseNameOptions() {
    exerciseDatalist.innerHTML = getAllExerciseNames()
        .map((name) => `<option value="${escapeHtml(name)}"></option>`)
        .join("");
}

// --- Start ---------------------------------------------------------------

load();
initTimer();
render();
