// timer.js: Satzpausen-Timer mit Fortschrittsring, Beep (Web Audio) und Vibration.

const DEFAULT_DURATION = 90; // Sekunden
const DURATION_KEY = "restDuration";

const footer = document.getElementById("timer");
const display = document.getElementById("timer-display");
const label = document.getElementById("timer-label");
const ring = document.getElementById("timer-ring");

// Muss zum r="54" des Kreises in index.html passen.
const RING_CIRCUMFERENCE = 2 * Math.PI * 54;

let tickIntervalId = null;
let endTime = null; // Zeitstempel (ms), zu dem der Timer abläuft
let totalSeconds = DEFAULT_DURATION;
let audioContext = null;

export function initTimer() {
    ring.style.strokeDasharray = RING_CIRCUMFERENCE;

    footer.addEventListener("click", (event) => {
        const presetBtn = event.target.closest("[data-duration]");
        if (presetBtn) {
            setRestDuration(Number(presetBtn.dataset.duration));
            startRestTimer();
            return;
        }
        if (event.target.closest("[data-action='stop-timer']")) {
            stopRestTimer();
        }
    });

    updatePresetButtons();
    stopRestTimer(); // Anfangszustand: volle Dauer und voller Ring
}

export function startRestTimer(seconds = getRestDuration()) {
    // Der Aufruf kommt immer aus einem Klick, also der User-Geste, die der
    // Browser für Audio verlangt (Autoplay-Policy). Hier den Kontext anlegen.
    ensureAudioContext();
    clearInterval(tickIntervalId);

    totalSeconds = seconds;
    endTime = Date.now() + seconds * 1000;
    footer.classList.remove("timer--done");
    footer.classList.add("timer--running");
    label.textContent = "Satzpause";

    tick(); // sofort anzeigen, nicht erst nach dem ersten Intervall
    // 4× pro Sekunde: die Anzeige fängt sich schnell wieder, wenn der
    // Browser Intervalle im Hintergrund gedrosselt hat.
    tickIntervalId = setInterval(tick, 250);
}

export function stopRestTimer() {
    clearInterval(tickIntervalId);
    endTime = null;
    footer.classList.remove("timer--running", "timer--done");
    label.textContent = "Satzpause";
    display.textContent = formatTime(getRestDuration());
    ring.style.strokeDashoffset = 0;
}

export function getRestDuration() {
    const stored = Number(localStorage.getItem(DURATION_KEY));
    return stored > 0 ? stored : DEFAULT_DURATION;
}

function setRestDuration(seconds) {
    localStorage.setItem(DURATION_KEY, String(seconds));
    updatePresetButtons();
}

function updatePresetButtons() {
    const current = getRestDuration();
    footer.querySelectorAll("[data-duration]").forEach((btn) => {
        btn.classList.toggle("is-active", Number(btn.dataset.duration) === current);
    });
}

function tick() {
    // Restzeit aus der Endzeit berechnen statt einen Zähler runterzuzählen:
    // setInterval driftet, besonders wenn der Tab in den Hintergrund geht.
    const remainingMs = Math.max(0, endTime - Date.now());
    display.textContent = formatTime(Math.ceil(remainingMs / 1000));
    const remainingFraction = remainingMs / (totalSeconds * 1000);
    ring.style.strokeDashoffset = RING_CIRCUMFERENCE * (1 - remainingFraction);
    if (remainingMs <= 0) finish();
}

function finish() {
    clearInterval(tickIntervalId);
    endTime = null;
    footer.classList.remove("timer--running");
    footer.classList.add("timer--done");
    label.textContent = "Pause vorbei!";
    display.textContent = "0:00";
    beep();
    navigator.vibrate?.([200, 100, 200]);
}

function formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
}

// --- Audio ---------------------------------------------------------------

function ensureAudioContext() {
    if (!audioContext && window.AudioContext) {
        audioContext = new AudioContext();
    }
    if (audioContext?.state === "suspended") {
        audioContext.resume();
    }
}

// Drei kurze Piep-Töne. Die Gain-Rampe sorgt für weiches Ein-/Ausblenden,
// sonst knackt der abrupte Start/Stopp der Schwingung hörbar.
function beep() {
    if (!audioContext || audioContext.state !== "running") return;
    const start = audioContext.currentTime;
    [0, 0.25, 0.5].forEach((offset) => {
        const osc = audioContext.createOscillator();
        const gain = audioContext.createGain();
        osc.type = "sine";
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.001, start + offset);
        gain.gain.exponentialRampToValueAtTime(0.4, start + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + offset + 0.18);
        osc.connect(gain).connect(audioContext.destination);
        osc.start(start + offset);
        osc.stop(start + offset + 0.2);
    });
}
