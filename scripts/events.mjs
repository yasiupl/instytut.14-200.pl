// Wydarzenia → kalendarz .ics (/kalendarz.ics), oś czasu /aktualnosci (w jednej linii z postami),
// dane strukturalne schema.org Event. Stan „otwarte / zamknięte” liczy src/assets/whois.js z tego samego .ics.
//
// Wydarzenie to front matter aktualności `events` albo wpis w src/_data/wydarzenia.js:
//   title:   „Spotkanie świąteczne”
//   start:   „2026-12-16 18:00”       czas warszawski, zawsze RRRR-MM-DD GG:MM
//   end:     „21:00”                  (opcjonalnie) koniec tego samego dnia
//   rrule:   „FREQ=WEEKLY;BYDAY=WE”   (opcjonalnie) powtarzanie, zasada iCalendar
//   exdate:  [„2026-12-23 18:00”]     (opcjonalnie) terminy wypadające z serii
//   place:   „…”                      (opcjonalnie) domyślnie adres warsztatu
//   summary: „…”                      (opcjonalnie) opis do .ics
//   url:     „/aktualnosci/…/”        (tylko wpisy w _data) post o tym wydarzeniu, jeśli istnieje
// Bez `end` przyjmujemy DEFAULT_HOURS po starcie.
import { zonedToUtc } from "../api/_lib/ics.js";

export const TZ = "Europe/Warsaw";
export const DEFAULT_HOURS = 3; // do potwierdzenia: godziny końca nie są podane w aktualnościach
const PLACE = "ul. Królowej Jadwigi 18B, 14-200 Iława";
const SITE = "https://instytut.ilawa.pl";
const HOUR = 3600e3;

// "2026-12-16 18:00" → { y, mo, d, h, mi }
export function parseLocal(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(String(s).trim());
  if (!m) throw new Error(`Zła data wydarzenia: "${s}", oczekiwano „RRRR-MM-DD GG:MM”`);
  return { y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5] };
}

// Czas warszawski → UTC (ms).
export function localToUtc(s) {
  const p = parseLocal(s);
  return zonedToUtc(Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi), TZ);
}

// Koniec pojedynczego terminu (ms).
export function eventEnd(e) {
  const start = localToUtc(e.start);
  return e.end ? localToUtc(`${e.start.slice(0, 10)} ${e.end}`) : start + DEFAULT_HOURS * HOUR;
}

const pad = (n) => String(n).padStart(2, "0");
const icsLocal = (s) => {
  const p = parseLocal(s);
  return `${p.y}${pad(p.mo)}${pad(p.d)}T${pad(p.h)}${pad(p.mi)}00`;
};

// Wydarzenia z front matter aktualności (kolekcja `news`). Każde ma adres posta.
export function eventsOf(pages = []) {
  return pages
    .filter((p) => !p.data.draft && Array.isArray(p.data.events))
    .flatMap((p) =>
      p.data.events.map((e, i) => ({
        ...e,
        pageTitle: p.data.title,
        area: p.data.area || "",
        path: p.url,
        url: `${SITE}${p.url}`,
        uid: `${p.fileSlug}-${i}@instytut.ilawa.pl`,
        hasPost: true,
      }))
    );
}

// Wydarzenia z src/_data/wydarzenia.js: bez posta albo z adresem posta podanym w `url`.
export function dataEventsOf(list = []) {
  return list.map((e, i) => ({
    ...e,
    pageTitle: "",
    area: e.area || "",
    path: e.url || "",
    url: e.url ? (/^https?:/.test(e.url) ? e.url : `${SITE}${e.url}`) : "",
    uid: `wydarzenie-${i}-${e.start.replace(/\D/g, "")}@instytut.ilawa.pl`,
    hasPost: !!e.url,
  }));
}

// --- iCalendar -------------------------------------------------------------

const icsEscape = (s) =>
  String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

// Linie w .ics mają najwyżej 75 oktetów (RFC 5545, §3.1); kontynuacja zaczyna się spacją.
function fold(line) {
  const enc = new TextEncoder();
  const out = [];
  let cur = "", len = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (len + b > 75) { out.push(cur); cur = " "; len = 1; }
    cur += ch; len += b;
  }
  out.push(cur);
  return out.join("\r\n");
}

const utcStamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export function icsDocument(list, now = Date.now()) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Iławski Instytut Idei//aktualnosci//PL",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Iławski Instytut Idei",
    `X-WR-TIMEZONE:${TZ}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
    "X-PUBLISHED-TTL:PT6H",
  ];
  for (const e of list) {
    const desc = [e.summary || e.pageTitle, e.url && `Więcej: ${e.url}`].filter(Boolean).join(". ");
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${e.uid}`);
    lines.push(`DTSTAMP:${utcStamp(now)}`);
    lines.push(`DTSTART;TZID=${TZ}:${icsLocal(e.start)}`);
    if (e.end) lines.push(`DTEND;TZID=${TZ}:${icsLocal(`${e.start.slice(0, 10)} ${e.end}`)}`);
    else lines.push(`DURATION:PT${DEFAULT_HOURS}H`);
    if (e.rrule) lines.push(`RRULE:${e.rrule}`);
    for (const x of e.exdate || []) lines.push(`EXDATE;TZID=${TZ}:${icsLocal(x)}`);
    lines.push(`SUMMARY:${icsEscape(e.title)}`);
    if (desc) lines.push(`DESCRIPTION:${icsEscape(desc)}`);
    lines.push(`LOCATION:${icsEscape(e.place || PLACE)}`);
    if (e.url) lines.push(`URL:${e.url}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

// --- schema.org Event (JSON-LD) ------------------------------------------

const WEEKDAY = { MO: "Monday", TU: "Tuesday", WE: "Wednesday", TH: "Thursday", FR: "Friday", SA: "Saturday", SU: "Sunday" };

// `upcoming: false` (wydarzenie minione) → bez eventStatus, bo schema.org nie ma statusu „odbyło się”.
export function eventsJsonLd(events = [], siteTitle, siteUrl) {
  const place = {
    "@type": "Place",
    name: siteTitle,
    address: { "@type": "PostalAddress", streetAddress: "ul. Królowej Jadwigi 18B", postalCode: "14-200", addressLocality: "Iława", addressCountry: "PL" },
  };
  const organizer = { "@type": "Organization", name: siteTitle, url: siteUrl };
  const items = events.map((e) => {
    const start = localToUtc(e.start);
    const end = eventEnd(e);
    const status = e.upcoming === false ? {} : {
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    };
    const base = { "@context": "https://schema.org", "@type": "Event", name: e.title, location: place, organizer, ...status };
    const wd = /BYDAY=([A-Z]{2})/.exec(e.rrule || "");
    if (e.rrule && /FREQ=WEEKLY/.test(e.rrule) && wd && WEEKDAY[wd[1]]) {
      const hm = (ms) => new Date(ms).toLocaleTimeString("pl-PL", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
      return { ...base, startDate: new Date(start).toISOString(), eventSchedule: {
        "@type": "Schedule", repeatFrequency: "P1W", byDay: `https://schema.org/${WEEKDAY[wd[1]]}`,
        startTime: hm(start) + ":00", endTime: hm(end) + ":00", scheduleTimezone: TZ,
        startDate: e.start.slice(0, 10),
      } };
    }
    return { ...base, startDate: new Date(start).toISOString(), endDate: new Date(end).toISOString() };
  });
  // "<" zapisane jako \u003c, żeby tekst nie mógł zamknąć znacznika <script>.
  return JSON.stringify(items.length === 1 ? items[0] : items, null, 1).replace(/</g, "\\u003c");
}

// Krótka etykieta terminu (czas warszawski), np. „środa, 16 grudnia 2026, 18:00”.
export function eventLabel(e) {
  const d = new Date(localToUtc(e.start));
  const hm = d.toLocaleTimeString("pl-PL", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
  if (e.rrule && /FREQ=WEEKLY/.test(e.rrule)) {
    const wd = /BYDAY=([A-Z]{2})/.exec(e.rrule);
    const name = { MO: "poniedziałki", TU: "wtorki", WE: "środy", TH: "czwartki", FR: "piątki", SA: "soboty", SU: "niedziele" }[wd?.[1]] || "cyklicznie";
    return `${name}, ${hm}`;
  }
  const day = d.toLocaleDateString("pl-PL", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return `${day}, ${hm}`;
}

// --- oś czasu /aktualnosci --------------------------------------------------

const MONTHS_SHORT = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];

// Posty i wydarzenia w jednej chronologii, od najnowszych.
// - wydarzenie z aktualności: pojawia się, dopóki jest przed nami (potem jest już w swoim poście);
// - wydarzenie z _data bez posta: pojawia się zawsze, także minione;
// - wydarzenie z _data z adresem posta: pojawia się, dopóki jest przed nami;
// - cykliczne (rrule) nie wchodzą na oś: są w .ics i w widżecie „otwarte / zamknięte”.
// Wydarzenie ma `event: true`, `upcoming` (jeszcze przed nami, także trwające) i `date` jak wpis.
export function timelineOf(posts = [], dataEvents = [], now = Date.now()) {
  const events = [...eventsOf(posts), ...dataEventsOf(dataEvents)]
    .filter((e) => !e.rrule)
    .map((e) => ({ e, upcoming: eventEnd(e) >= now }))
    .filter(({ e, upcoming }) => upcoming || !e.hasPost)
    .map(({ e, upcoming }) => {
      const p = parseLocal(e.start);
      return {
        ...e,
        event: true,
        upcoming,
        date: new Date(localToUtc(e.start)),
        localDate: e.start.slice(0, 10),
        day: String(p.d),
        month: MONTHS_SHORT[p.mo - 1],
        url: e.path, // względny adres do linku na liście
        data: { title: e.title, area: e.area, summary: eventLabel(e) },
      };
    });
  return [...posts, ...events].sort((a, b) => b.date - a.date);
}
