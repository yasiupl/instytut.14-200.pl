// /kalendarz.ics – terminy z aktualności (front matter `events`), zapisane jako iCalendar.
// Generowane przy każdym buildzie; logika w scripts/events.mjs.
// Te same wydarzenia co oś czasu na /aktualnosci: z aktualności i z src/_data/wydarzenia.js.
import { dataEventsOf, eventsOf, icsDocument } from "../scripts/events.mjs";

export default class {
  data() {
    return {
      permalink: "/kalendarz.ics",
      eleventyExcludeFromCollections: true,
    };
  }

  render({ collections, wydarzenia }) {
    return icsDocument([...eventsOf(collections.news || []), ...dataEventsOf(wydarzenia || [])]);
  }
}
