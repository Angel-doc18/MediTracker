// ─────────────────────────────────────────
//  MediTrack — app.js
//  Pure vanilla JavaScript. No frameworks.
//  Everything stored in localStorage.
// ─────────────────────────────────────────

// ── STATE ─────────────────────────────────
let medications = [];  // Array of medication objects
let doseLog = [];      // Array of { id, medId, medName, time, color }
let selectedColor = "#00d4a0";
let selectedFreq = "daily";

// ── STORAGE ───────────────────────────────
function save() {
  localStorage.setItem("meditrack_meds", JSON.stringify(medications));
  localStorage.setItem("meditrack_log",  JSON.stringify(doseLog));
}

function load() {
  try {
    medications = JSON.parse(localStorage.getItem("meditrack_meds")) || [];
    doseLog     = JSON.parse(localStorage.getItem("meditrack_log"))  || [];
  } catch {
    medications = [];
    doseLog = [];
  }
}

// ── HELPERS ───────────────────────────────
function todayKey() {
  return new Date().toISOString().slice(0, 10); // "YYYY-MM-DD"
}

function formatTime12(time24) {
  if (!time24) return "—";
  const [h, m] = time24.split(":").map(Number);
  const ampm = h >= 12 ? "PM" : "AM";
  const h12  = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

function nowMinutes() {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

function timeToMinutes(time24) {
  const [h, m] = time24.split(":").map(Number);
  return h * 60 + m;
}

function getMedIcon(name) {
  const n = name.toLowerCase();
  if (/vitamin|supplement|omega|fish/.test(n)) return "🧪";
  if (/aspirin|pain|ibuprofen|paracet/.test(n)) return "💊";
  if (/insulin|blood|pressure/.test(n)) return "🩺";
  if (/eye|drop/.test(n)) return "👁️";
  if (/iron|zinc|calcium|magnesium/.test(n)) return "⚗️";
  return "💊";
}

// ── TOAST ─────────────────────────────────
function showToast(msg, duration = 2500) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(t._timeout);
  t._timeout = setTimeout(() => t.classList.remove("show"), duration);
}

// ── ALARM ENGINE ──────────────────────────
// Uses Web Audio API to generate alarm sound
// in-browser — no sound files needed.
// The alarm overlay is fully in-page so it
// works in every browser without permissions.

let audioCtx = null;
let alarmSoundInterval = null;
let alarmMedId = null;       // which med is currently alarming
let snoozeTimeouts = {};     // medId -> snoozeTimeout

function getAudioCtx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
}

// Generate a single beep burst using the Web Audio API
function playBeep(frequency = 880, duration = 0.18, volume = 0.6, delay = 0) {
  try {
    const ctx = getAudioCtx();
    const osc  = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.type = "sine";
    osc.frequency.setValueAtTime(frequency, ctx.currentTime + delay);

    gain.gain.setValueAtTime(0, ctx.currentTime + delay);
    gain.gain.linearRampToValueAtTime(volume, ctx.currentTime + delay + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + duration);

    osc.start(ctx.currentTime + delay);
    osc.stop(ctx.currentTime + delay + duration + 0.05);
  } catch (e) {
    console.warn("Audio not available:", e);
  }
}

// Play a 3-beep alarm pattern
function playAlarmPattern() {
  playBeep(880, 0.15, 0.7, 0.0);
  playBeep(880, 0.15, 0.7, 0.2);
  playBeep(1100, 0.3, 0.8, 0.4);
}

function startAlarmSound() {
  stopAlarmSound();
  playAlarmPattern();
  // Repeat the pattern every 2.5 seconds
  alarmSoundInterval = setInterval(playAlarmPattern, 2500);
}

function stopAlarmSound() {
  clearInterval(alarmSoundInterval);
  alarmSoundInterval = null;
}

// ── SHOW / HIDE ALARM ─────────────────────
function showAlarm(med) {
  alarmMedId = med.id;

  document.getElementById("alarmMedName").textContent   = med.name;
  document.getElementById("alarmTime").textContent      = formatTime12(med.time);

  const detail = [med.dose, med.notes].filter(Boolean).join(" · ");
  document.getElementById("alarmMedDetail").textContent = detail || "";

  // Colour the icon to match the med
  const iconWrap = document.getElementById("alarmIconWrap");
  iconWrap.style.background   = `color-mix(in srgb, ${med.color} 15%, transparent)`;
  iconWrap.style.borderColor  = med.color;
  iconWrap.style.boxShadow    = `0 0 0 0 ${med.color}80`;

  document.getElementById("alarmOverlay").classList.add("ringing");
  startAlarmSound();

  // Also try browser notification as a bonus (if permitted)
  sendNotification(med);
}

function hideAlarm() {
  document.getElementById("alarmOverlay").classList.remove("ringing");
  stopAlarmSound();
  alarmMedId = null;
}

// ── NOTIFICATIONS (bonus, not primary) ────
function setupNotifications() {
  const btn = document.getElementById("notifyBtn");
  const lbl = document.getElementById("notifyLabel");

  if (!("Notification" in window)) {
    btn.style.display = "none";
    return;
  }

  function updateState() {
    if (Notification.permission === "granted") {
      btn.classList.add("granted");
      lbl.textContent = "Reminders on ✓";
    } else {
      btn.classList.remove("granted");
      lbl.textContent = "Enable reminders";
    }
  }

  updateState();

  btn.addEventListener("click", () => {
    if (Notification.permission === "granted") {
      showToast("Reminders are already enabled ✓");
      return;
    }
    Notification.requestPermission().then(updateState);
  });
}

function sendNotification(med) {
  if (Notification.permission !== "granted") return;
  new Notification("MediTrack Reminder 💊", {
    body: `Time to take ${med.name}${med.dose ? " — " + med.dose : ""}`,
    icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>💊</text></svg>"
  });
}

// ── REMINDER LOOP ─────────────────────────
// Checks every 30 seconds if it's time for a dose.
// The in-page alarm fires regardless of browser
// notification permissions.

let reminderInterval = null;
const firedAlarms = new Set(); // tracks "medId-YYYY-MM-DD-HH:MM" to avoid re-firing

function startReminderLoop() {
  clearInterval(reminderInterval);
  reminderInterval = setInterval(checkReminders, 30000);
  checkReminders();
}

function checkReminders() {
  const now     = new Date();
  const today   = todayKey();
  const hh      = String(now.getHours()).padStart(2, "0");
  const mm      = String(now.getMinutes()).padStart(2, "0");
  const nowStr  = `${hh}:${mm}`;

  medications.forEach(med => {
    const alarmKey = `${med.id}-${today}-${med.time}`;

    // Already fired this exact minute? Skip.
    if (firedAlarms.has(alarmKey)) return;

    // Already snoozed and not yet due? Skip.
    if (snoozeTimeouts[med.id]) return;

    // Is it time? Match within a 1-minute window
    const medMins = timeToMinutes(med.time);
    const nowMins = nowMinutes();
    if (Math.abs(nowMins - medMins) > 1) return;

    // Already taken today? Skip.
    const taken = doseLog.some(l => l.medId === med.id && l.date === today);
    if (taken) return;

    // FIRE THE ALARM
    firedAlarms.add(alarmKey);
    showAlarm(med);
  });
}

// ── SNOOZE ────────────────────────────────
function snoozeMed(medId) {
  hideAlarm();
  showToast("⏱ Snoozed for 10 minutes");

  // Re-fire alarm after 10 minutes
  snoozeTimeouts[medId] = setTimeout(() => {
    delete snoozeTimeouts[medId];
    const med = medications.find(m => m.id === medId);
    if (!med) return;
    // Only re-fire if still not taken
    const taken = doseLog.some(l => l.medId === medId && l.date === todayKey());
    if (!taken) showAlarm(med);
  }, 10 * 60 * 1000);
}

// ── TAKE DOSE ─────────────────────────────
function takeDose(medId) {
  const med = medications.find(m => m.id === medId);
  if (!med) return;

  const today = todayKey();
  const alreadyTaken = doseLog.some(l => l.medId === medId && l.date === today);
  if (alreadyTaken) {
    showToast("Already logged for today ✓");
    return;
  }

  const entry = {
    id:      Date.now(),
    medId,
    medName: med.name,
    color:   med.color,
    date:    today,
    time:    new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  };

  doseLog.unshift(entry);
  save();
  showToast(`✓ ${med.name} logged!`);
  render();
}

// ── ADD MEDICATION ─────────────────────────
function addMedication() {
  const name = document.getElementById("medName").value.trim();
  const dose = document.getElementById("medDose").value.trim();
  const time = document.getElementById("medTime").value;
  const notes = document.getElementById("medNotes").value.trim();

  if (!name) { showToast("Please enter a medication name"); return; }
  if (!time)  { showToast("Please set a reminder time"); return; }

  const med = {
    id:    Date.now(),
    name,
    dose,
    time,
    notes,
    color: selectedColor,
    freq:  selectedFreq
  };

  medications.push(med);
  save();
  closeModal();
  showToast(`${name} added!`);
  render();
}

// ── DELETE MEDICATION ──────────────────────
function deleteMed(medId) {
  medications = medications.filter(m => m.id !== medId);
  doseLog     = doseLog.filter(l => l.medId !== medId);
  save();
  render();
  showToast("Medication removed");
}

// ── STATS ─────────────────────────────────
function calcAdherence() {
  if (medications.length === 0) return 0;
  const today = todayKey();
  const taken = medications.filter(med =>
    doseLog.some(l => l.medId === med.id && l.date === today)
  ).length;
  return Math.round((taken / medications.length) * 100);
}

function calcStreak() {
  if (medications.length === 0) return 0;
  let streak = 0;
  const today = new Date();

  for (let i = 0; i < 365; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    // Count as perfect if at least 1 dose logged (hackathon simplification)
    const hadDose = doseLog.some(l => l.date === key);
    if (hadDose) {
      streak++;
    } else if (i > 0) {
      break; // Gap — streak ends
    }
  }
  return streak;
}

function getNextDose() {
  if (medications.length === 0) return null;
  const today = todayKey();
  const currentMins = nowMinutes();

  // Find medications NOT yet taken today, sorted by time
  const upcoming = medications
    .filter(med => !doseLog.some(l => l.medId === med.id && l.date === today))
    .sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));

  // Prefer ones still coming today
  const future = upcoming.filter(m => timeToMinutes(m.time) >= currentMins);
  return future[0] || upcoming[0] || null;
}

function isTakenToday(medId) {
  return doseLog.some(l => l.medId === medId && l.date === todayKey());
}

function isOverdue(med) {
  if (isTakenToday(med.id)) return false;
  return timeToMinutes(med.time) < nowMinutes();
}

// ── RENDER STATS ──────────────────────────
function renderStats() {
  const pct  = calcAdherence();
  const str  = calcStreak();
  const next = getNextDose();
  const circumference = 2 * Math.PI * 50; // r=50

  // Adherence ring
  const ring = document.getElementById("adherenceRing");
  const offset = circumference - (pct / 100) * circumference;
  ring.style.strokeDasharray  = circumference;
  ring.style.strokeDashoffset = offset;
  document.getElementById("adherencePct").textContent  = pct + "%";

  const taken = medications.filter(m => isTakenToday(m.id)).length;
  document.getElementById("adherenceText").textContent =
    medications.length === 0
      ? "No medications added yet."
      : `${taken} of ${medications.length} doses taken today.`;

  // Streak
  document.getElementById("streakNum").textContent = str;
  document.getElementById("streakSub").textContent =
    str === 0 ? "Start your streak today" :
    str === 1 ? "Great start! Keep going." :
    `${str} days in a row!`;

  // Next dose
  if (next) {
    document.getElementById("nextTime").textContent = formatTime12(next.time);
    document.getElementById("nextName").textContent = next.name;
  } else {
    document.getElementById("nextTime").textContent = "—";
    document.getElementById("nextName").textContent = medications.length
      ? "All done for today! 🎉"
      : "No upcoming doses";
  }

  // Total meds
  document.getElementById("totalMeds").textContent = medications.length;
  // Animate fill bar — max at 10 meds for visual
  const fillPct = Math.min(medications.length / 10, 1) * 100;
  document.getElementById("totalFill").style.width = fillPct + "%";
}

// ── RENDER CALENDAR ───────────────────────
function renderCalendar() {
  const grid = document.getElementById("calendarGrid");
  const today = new Date();
  const days  = [];

  // Last 14 days + today
  for (let i = 13; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    days.push(d);
  }

  grid.innerHTML = days.map(d => {
    const key   = d.toISOString().slice(0, 10);
    const isToday = key === todayKey();
    const isFuture = d > today;
    const dayLabel = d.toLocaleDateString("en", { weekday: "short" }).slice(0, 2);
    const dayNum   = d.getDate();

    let cls = "";
    let emoji = dayNum;

    if (isFuture) {
      cls = "future";
    } else if (medications.length === 0) {
      cls = isToday ? "today" : "";
    } else {
      const takenCount = medications.filter(m =>
        doseLog.some(l => l.medId === m.id && l.date === key)
      ).length;
      const total = medications.length;

      if (takenCount === 0) {
        cls = isToday ? "today" : "missed";
        emoji = isToday ? dayNum : "✗";
      } else if (takenCount < total) {
        cls = "partial";
        emoji = "~";
      } else {
        cls = "perfect";
        emoji = "✓";
      }
    }

    return `
      <div class="cal-day" title="${key}">
        <div class="cal-dot ${cls}">${emoji}</div>
        <div class="cal-label">${dayLabel}</div>
      </div>
    `;
  }).join("");
}

// ── RENDER MED LIST ───────────────────────
function renderMedList() {
  const list  = document.getElementById("medList");
  const empty = document.getElementById("emptyState");

  if (medications.length === 0) {
    list.innerHTML = "";
    empty.classList.add("visible");
    return;
  }
  empty.classList.remove("visible");

  // Sort: overdue first, then by time
  const sorted = [...medications].sort((a, b) => {
    const aOver = isOverdue(a) ? 0 : 1;
    const bOver = isOverdue(b) ? 0 : 1;
    if (aOver !== bOver) return aOver - bOver;
    return timeToMinutes(a.time) - timeToMinutes(b.time);
  });

  list.innerHTML = sorted.map((med, i) => {
    const taken   = isTakenToday(med.id);
    const overdue = isOverdue(med);

    return `
      <div class="med-card ${taken ? "taken" : ""} ${overdue ? "overdue" : ""}"
           style="--med-color: ${med.color}; animation-delay: ${i * 0.05}s">
        <div class="med-icon">${getMedIcon(med.name)}</div>
        <div class="med-info">
          <div class="med-name">${med.name}</div>
          <div class="med-meta">
            ${med.dose  ? `<span class="med-dose">${med.dose}</span>` : ""}
            ${med.notes ? `<span class="med-notes">${med.notes}</span>` : ""}
            <span class="med-dose" style="background:color-mix(in srgb,${med.color} 12%,transparent);
              color:${med.color}">${med.freq || "daily"}</span>
          </div>
        </div>
        <div class="med-time">${formatTime12(med.time)}</div>
        <div class="med-actions">
          <button class="take-btn ${taken ? "done" : "pending"}"
            onclick="${taken ? "" : `takeDose(${med.id})`}"
            ${taken ? "disabled" : ""}>
            ${taken ? "✓ Taken" : overdue ? "⚠ Take now" : "Take"}
          </button>
          <button class="delete-btn" onclick="deleteMed(${med.id})" title="Remove">✕</button>
        </div>
      </div>
    `;
  }).join("");
}

// ── RENDER LOG ────────────────────────────
function renderLog() {
  const el = document.getElementById("logList");
  if (doseLog.length === 0) {
    el.innerHTML = `<div class="log-empty">No doses logged yet.</div>`;
    return;
  }

  el.innerHTML = doseLog.slice(0, 30).map(entry => `
    <div class="log-entry">
      <div class="log-dot" style="background:${entry.color}"></div>
      <div class="log-time">${entry.time}</div>
      <div class="log-text"><strong>${entry.medName}</strong> — logged on ${entry.date}</div>
    </div>
  `).join("");
}

// ── RENDER ALL ────────────────────────────
function render() {
  document.getElementById("todayDate").textContent =
    new Date().toLocaleDateString("en", { weekday: "long", day: "numeric", month: "long" });

  renderStats();
  renderCalendar();
  renderMedList();
  renderLog();
}

// ── MODAL ─────────────────────────────────
function openModal() {
  document.getElementById("modalOverlay").classList.add("open");
  document.getElementById("medName").value  = "";
  document.getElementById("medDose").value  = "";
  document.getElementById("medTime").value  = "08:00";
  document.getElementById("medNotes").value = "";
  setTimeout(() => document.getElementById("medName").focus(), 200);
}

function closeModal() {
  document.getElementById("modalOverlay").classList.remove("open");
}

// ── WIRE UP UI ────────────────────────────
function attachListeners() {
  // Modal open/close
  document.getElementById("openModal").addEventListener("click", openModal);
  document.getElementById("closeModal").addEventListener("click", closeModal);
  document.getElementById("modalOverlay").addEventListener("click", e => {
    if (e.target === document.getElementById("modalOverlay")) closeModal();
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeModal(); });

  // Save medication
  document.getElementById("saveMed").addEventListener("click", addMedication);
  document.getElementById("medName").addEventListener("keydown", e => {
    if (e.key === "Enter") addMedication();
  });

  // Color picker
  document.getElementById("colorPicker").addEventListener("click", e => {
    const swatch = e.target.closest(".color-swatch");
    if (!swatch) return;
    document.querySelectorAll(".color-swatch").forEach(s => s.classList.remove("active"));
    swatch.classList.add("active");
    selectedColor = swatch.dataset.color;
  });

  // Frequency picker
  document.getElementById("freqPicker").addEventListener("click", e => {
    const btn = e.target.closest(".freq-btn");
    if (!btn) return;
    document.querySelectorAll(".freq-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    selectedFreq = btn.dataset.freq;
  });

  // Clear log
  document.getElementById("clearLog").addEventListener("click", () => {
    if (doseLog.length === 0) return;
    doseLog = [];
    save();
    render();
    showToast("Log cleared");
  });

  // ── ALARM BUTTONS ──
  // "I took it" — log the dose and close alarm
  document.getElementById("alarmTake").addEventListener("click", () => {
    if (alarmMedId !== null) {
      takeDose(alarmMedId);
    }
    hideAlarm();
  });

  // "Snooze 10 min" — hide alarm, re-fire in 10 minutes
  document.getElementById("alarmSnooze").addEventListener("click", () => {
    const id = alarmMedId;
    if (id !== null) snoozeMed(id);
  });

  // "Dismiss without logging" — just close it
  document.getElementById("alarmDismiss").addEventListener("click", () => {
    hideAlarm();
    showToast("Alarm dismissed");
  });
}

// ── BOOT ──────────────────────────────────
function init() {
  load();
  attachListeners();
  setupNotifications();
  render();
  startReminderLoop();

  // Test alarm button — fires a demo alarm immediately so you can see it
  document.getElementById("testAlarm").addEventListener("click", () => {
    const demoMed = medications[0] || {
      id: "demo",
      name: "Vitamin D",
      dose: "1000 IU",
      time: new Date().toTimeString().slice(0, 5),
      notes: "Take with food",
      color: "#00d4a0"
    };
    showAlarm(demoMed);
  });

  // Re-render every minute to update overdue states + next dose countdown
  setInterval(render, 60000);
}

// Make globally accessible for inline onclick handlers
window.takeDose  = takeDose;
window.deleteMed = deleteMed;

init();
