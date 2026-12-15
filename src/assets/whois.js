// Stan warsztatu „otwarte / zamknięte” na stronie głównej.
// Czyta /kalendarz.ics (ten sam plik, który dostają kalendarze) i liczy stan w czasie warszawskim.
// Bez JavaScriptu zostaje zwykły tekst z linkiem do kalendarza (<noscript> w home.njk).
import { parseCalendar } from "/assets/js/ics.js";

const TZ = "Europe/Warsaw";
const HOUR = 3600e3;
const DAY = 24 * HOUR;
const box = document.querySelector("[data-whois]");

const timeFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const dateFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });

// „dziś o 18:00”, „jutro o 18:00”, „środa, 6 stycznia o 18:00”
function when(ts, now) {
  const hm = timeFmt.format(ts);
  const k = dayKey.format(ts);
  if (k === dayKey.format(now)) return `dziś o ${hm}`;
  if (k === dayKey.format(now + DAY)) return `jutro o ${hm}`;
  return `${dateFmt.format(ts)} o ${hm}`;
}

// Stan na chwilę `now` (ms) z listy terminów.
export function stateAt(list, now) {
  const open = list.find((e) => e.start <= now && now < e.end);
  if (open) return { open: true, label: "Otwarte teraz", sub: `do ${timeFmt.format(open.end)} · ${open.title}` };
  const next = list.find((e) => e.start > now);
  if (!next) return { open: false, label: "Zamknięte", sub: "brak zaplanowanych terminów" };
  return { open: false, label: "Zamknięte", sub: `następne otwarcie: ${when(next.start, now)} (${next.title})` };
}

let events = null;
let loadedAt = 0;

async function load(url) {
  // Kalendarz odświeżamy co pół godziny; sam stan liczymy co minutę z już pobranych danych.
  if (events && Date.now() - loadedAt < 30 * 60e3) return events;
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const now = Date.now();
  events = parseCalendar(await res.text(), { from: now - 12 * HOUR, to: now + 30 * DAY });
  loadedAt = now;
  return events;
}

function render(state, stateEl) {
  stateEl.dataset.state = state.open ? "open" : "closed";
  stateEl.querySelector("[data-whois-label]").textContent = state.label;
  stateEl.querySelector("[data-whois-sub]").textContent = state.sub;
}

async function init(root) {
  const stateEl = root.querySelector(".whois-state");
  const url = root.dataset.ics || "/kalendarz.ics";
  try {
    await load(url);
  } catch {
    stateEl.dataset.state = "unknown";
    stateEl.querySelector("[data-whois-label]").textContent = "Nie udało się sprawdzić stanu";
    stateEl.querySelector("[data-whois-sub]").textContent = "terminy są w kalendarzu .ics";
    return;
  }
  const tick = () => render(stateAt(events, Date.now()), stateEl);
  tick();
  setInterval(async () => {
    try { await load(url); } catch { /* zostają poprzednie dane */ }
    tick();
  }, 60e3);
}

if (box) init(box);
