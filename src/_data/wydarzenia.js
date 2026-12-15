// Wydarzenia bez własnego posta (albo z adresem posta w `url`), widoczne na /aktualnosci w linii z postami
// i w /kalendarz.ics. Format jak w scripts/events.mjs:
//   { title, start: "RRRR-MM-DD GG:MM", end: "GG:MM", place, summary, url }
// Pola `rrule` i `exdate` działają tak samo jak w `events` w aktualnościach,
// ale cykliczne wydarzenia nie wchodzą na oś czasu (są tylko w .ics).
export default [];
