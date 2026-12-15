// Testy logiki wydarzeń: `npm test` (node --test).
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCalendar } from "../api/_lib/ics.js";
import {
  parseLocal, localToUtc, eventEnd, eventsOf, icsDocument, eventsJsonLd, timelineOf, DEFAULT_HOURS,
} from "./events.mjs";

// „Teraz” w testach: 10 grudnia 2026, 12:00 czasu warszawskiego (CET = UTC+1).
const NOW = Date.UTC(2026, 11, 10, 11, 0);
const HOUR = 3600e3;

const post = (slug, url, title, events, extra = {}) => ({
  fileSlug: slug,
  url,
  date: new Date(extra.date || "2026-11-25T12:00:00Z"),
  data: { title, events, ...extra },
});

test("parseLocal: poprawny format i błąd dla złego", () => {
  assert.deepEqual(parseLocal("2026-12-16 18:00"), { y: 2026, mo: 12, d: 16, h: 18, mi: 0 });
  assert.throws(() => parseLocal("16.12.2026 18:00"), /Zła data/);
  assert.throws(() => parseLocal("2026-12-16"), /Zła data/);
});

test("localToUtc: zima (CET) i lato (CEST)", () => {
  assert.equal(localToUtc("2026-12-16 18:00"), Date.UTC(2026, 11, 16, 17, 0));
  assert.equal(localToUtc("2026-07-01 18:00"), Date.UTC(2026, 6, 1, 16, 0));
});

test("eventEnd: bez końca to DEFAULT_HOURS po starcie, z końcem to ten sam dzień", () => {
  const start = localToUtc("2026-12-16 18:00");
  assert.equal(eventEnd({ start: "2026-12-16 18:00" }), start + DEFAULT_HOURS * HOUR);
  assert.equal(eventEnd({ start: "2026-12-16 18:00", end: "21:00" }), start + 3 * HOUR);
});

test("eventsOf: bierze wydarzenia z aktualności, pomija wersje robocze", () => {
  const pages = [
    post("a", "/aktualnosci/a/", "A", [{ title: "E1", start: "2026-12-16 18:00" }]),
    post("b", "/aktualnosci/b/", "B", [{ title: "E2", start: "2026-12-17 18:00" }], { draft: true }),
  ];
  const list = eventsOf(pages);
  assert.equal(list.length, 1);
  assert.equal(list[0].title, "E1");
  assert.equal(list[0].path, "/aktualnosci/a/");
  assert.equal(list[0].hasPost, true);
});

test("timelineOf: nadchodzące wydarzenie z postu pojawia się i wskazuje na post", () => {
  const posts = [post("sw", "/aktualnosci/swiateczne/", "Świąteczne", [{ title: "Spotkanie świąteczne", start: "2026-12-16 18:00" }])];
  const t = timelineOf(posts, [], NOW);
  const ev = t.find((x) => x.event);
  assert.ok(ev, "wydarzenie jest na osi");
  assert.equal(ev.upcoming, true);
  assert.equal(ev.url, "/aktualnosci/swiateczne/");
  assert.equal(ev.data.title, "Spotkanie świąteczne");
  assert.equal(ev.localDate, "2026-12-16");
  assert.equal(ev.day, "16");
  assert.equal(ev.month, "gru");
});

test("timelineOf: minione wydarzenie z postu znika z osi (post już je opisuje)", () => {
  const posts = [
    post("dz", "/aktualnosci/dzien-otwarty/", "Dzień otwarty", [{ title: "Dzień otwarty", start: "2026-12-02 18:00", end: "21:00" }]),
  ];
  const t = timelineOf(posts, [], NOW);
  assert.equal(t.filter((x) => x.event).length, 0);
  assert.equal(t.length, 1, "sam post zostaje");
});

test("timelineOf: minione wydarzenie bez posta (z _data) pojawia się jako zwykły wpis", () => {
  const data = [{ title: "Otwarty warsztat", start: "2026-12-09 18:00", end: "21:00", area: "warsztat" }];
  const t = timelineOf([], data, NOW);
  assert.equal(t.length, 1);
  assert.equal(t[0].event, true);
  assert.equal(t[0].upcoming, false);
  assert.equal(t[0].url, "");
});

test("timelineOf: _data z adresem posta znika po minięciu, nadchodzące zostaje z linkiem", () => {
  const data = [
    { title: "Stare", start: "2026-12-02 18:00", url: "/aktualnosci/stare/" },
    { title: "Nowe", start: "2026-12-16 18:00", url: "/aktualnosci/nowe/" },
  ];
  const t = timelineOf([], data, NOW);
  assert.deepEqual(t.map((x) => x.data.title), ["Nowe"]);
  assert.equal(t[0].url, "/aktualnosci/nowe/");
});

test("timelineOf: wydarzenia cykliczne nie wchodzą na oś", () => {
  const posts = [post("w", "/aktualnosci/w/", "W", [{ title: "Warsztat", start: "2026-12-02 18:00", rrule: "FREQ=WEEKLY;BYDAY=WE" }])];
  const t = timelineOf(posts, [], NOW);
  assert.equal(t.filter((x) => x.event).length, 0);
});

test("timelineOf: posty i wydarzenia są od najnowszych", () => {
  const posts = [
    post("p1", "/aktualnosci/p1/", "P1", [], { date: "2026-11-20T12:00:00Z" }),
    post("p2", "/aktualnosci/p2/", "P2", [], { date: "2026-12-05T12:00:00Z" }),
  ];
  const data = [{ title: "Data", start: "2026-12-09 18:00" }, { title: "Stara", start: "2026-12-01 18:00" }];
  const t = timelineOf(posts, data, NOW);
  const dates = t.map((x) => x.date.getTime());
  assert.deepEqual(dates, [...dates].sort((a, b) => b - a));
  assert.deepEqual(t.map((x) => x.data.title), ["Data", "P2", "Stara", "P1"]);
});

test("eventsJsonLd: minione bez eventStatus, nadchodzące ze statusem", () => {
  const past = { title: "Stare", start: "2026-12-02 18:00", end: "21:00", upcoming: false };
  const up = { title: "Nowe", start: "2026-12-16 18:00", upcoming: true };
  const a = JSON.parse(eventsJsonLd([past], "Instytut", "https://instytut.ilawa.pl"));
  assert.equal(a.eventStatus, undefined);
  assert.equal(a.eventAttendanceMode, undefined);
  const b = JSON.parse(eventsJsonLd([up], "Instytut", "https://instytut.ilawa.pl"));
  assert.equal(b.eventStatus, "https://schema.org/EventScheduled");
  assert.equal(b.startDate, new Date(localToUtc("2026-12-16 18:00")).toISOString());
});

test("eventsJsonLd: cykl tygodniowy dostaje eventSchedule z dniem tygodnia", () => {
  const weekly = { title: "Warsztat", start: "2026-12-02 18:00", rrule: "FREQ=WEEKLY;BYDAY=WE", upcoming: true };
  const j = JSON.parse(eventsJsonLd([weekly], "Instytut", "https://instytut.ilawa.pl"));
  assert.equal(j.eventSchedule["@type"], "Schedule");
  assert.equal(j.eventSchedule.repeatFrequency, "P1W");
  assert.equal(j.eventSchedule.byDay, "https://schema.org/Wednesday");
  assert.equal(j.eventSchedule.startTime, "18:00:00");
  assert.equal(j.eventSchedule.scheduleTimezone, "Europe/Warsaw");
});

test("eventsJsonLd: tekst nie może zamknąć znacznika <script>", () => {
  const e = { title: "</script><b>x", start: "2026-12-16 18:00", upcoming: true };
  const s = eventsJsonLd([e], "Instytut", "https://instytut.ilawa.pl");
  assert.equal(s.includes("</script"), false);
  assert.equal(JSON.parse(s).name, "</script><b>x");
});

test("icsDocument → parseCalendar: EXDATE jest respektowany", () => {
  const ev = {
    title: "Otwarty warsztat", start: "2026-12-02 18:00", end: "21:00", rrule: "FREQ=WEEKLY;BYDAY=WE",
    exdate: ["2026-12-16 18:00"], uid: "w@test", pageTitle: "", url: "",
  };
  const text = icsDocument([ev], NOW);
  const occ = parseCalendar(text, { from: Date.UTC(2026, 11, 1), to: Date.UTC(2027, 0, 31) });
  const days = occ.map((o) => new Date(o.start).toISOString().slice(0, 16));
  assert.ok(days.includes("2026-12-02T17:00"));
  assert.ok(days.includes("2026-12-23T17:00"));
  assert.equal(days.includes("2026-12-16T17:00"), false, "wyjątek EXDATE nie występuje");
  assert.equal(occ[0].end - occ[0].start, 3 * HOUR, "koniec 21:00 od 18:00");
});

test("icsDocument: bez URL i opisu nie ma tych linii, a odczyt daje puste pola", () => {
  const text = icsDocument([{ title: "Krótkie", start: "2026-12-16 18:00", uid: "k@test", pageTitle: "", url: "" }], NOW);
  assert.equal(/^URL:/m.test(text), false);
  assert.equal(/^DESCRIPTION:/m.test(text), false);
  const [o] = parseCalendar(text, { from: Date.UTC(2026, 11, 1), to: Date.UTC(2027, 0, 1) });
  assert.equal(o.url, "");
  assert.equal(o.description, "");
});

test("icsDocument: przecinki, średniki i ukośniki są poprawnie escapowane", () => {
  const title = "Warsztat, 3D; C\\D";
  const text = icsDocument([{ title, start: "2026-12-16 18:00", uid: "e@test", pageTitle: "", url: "" }], NOW);
  const [o] = parseCalendar(text, { from: Date.UTC(2026, 11, 1), to: Date.UTC(2027, 0, 1) });
  assert.equal(o.title, title);
});

test("icsDocument: długie linie są składane do 75 oktetów", () => {
  const title = "Zażółć gęślą jaźń ".repeat(12);
  const text = icsDocument([{ title, start: "2026-12-16 18:00", uid: "d@test", pageTitle: "", url: "" }], NOW);
  for (const line of text.split("\r\n")) {
    assert.ok(Buffer.byteLength(line, "utf8") <= 75, `za długa linia: ${line.slice(0, 30)}…`);
  }
  const [o] = parseCalendar(text, { from: Date.UTC(2026, 11, 1), to: Date.UTC(2027, 0, 1) });
  assert.equal(o.title, title.trim()); // czytnik przycina spacje na końcu wartości
});

test("icsDocument: wydarzenie z aktualności ma URL posta w .ics", () => {
  const pages = [post("sw", "/aktualnosci/swiateczne/", "Świąteczne", [{ title: "Spotkanie", start: "2026-12-16 18:00" }])];
  const text = icsDocument(eventsOf(pages), NOW);
  const [o] = parseCalendar(text, { from: Date.UTC(2026, 11, 1), to: Date.UTC(2027, 0, 1) });
  assert.equal(o.url, "https://instytut.ilawa.pl/aktualnosci/swiateczne/");
});
