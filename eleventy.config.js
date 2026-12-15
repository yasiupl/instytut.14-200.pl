import rssPlugin from "@11ty/eleventy-plugin-rss";
import { createHash } from "node:crypto";
import { access, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { OG, makeOgImage } from "./scripts/og-image.mjs";
import { eventsJsonLd, eventLabel, timelineOf } from "./scripts/events.mjs";
import webmentionsHtml from "./scripts/webmention-html.mjs";
import site from "./src/_data/site.js";

const escapeAttr = (s = "") =>
  String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

// Entrance to the building (south side of 18B); the same point is in src/assets/map/dojazd.geojson.
const ENTRANCE = { lat: 53.592988, lon: 19.565722 };

export default function (eleventyConfig) {
  eleventyConfig.addPassthroughCopy({ "src/assets": "assets" });
  eleventyConfig.addPassthroughCopy({ "src/static": "/" });
  // The same .ics reader the API uses, for the open/closed widget on the home page (assets/whois.js).
  eleventyConfig.addPassthroughCopy({ "api/_lib/ics.js": "assets/js/ics.js" });
  // src/static is copied as is (e.g. the CMS in /admin/), never rendered as a template.
  eleventyConfig.ignores.add("src/static/**");

  // Date filters for the Atom feed (src/feed-xml.njk). The feed is a normal template, not the
  // plugin's virtual one, so each entry can carry the AI notice that is outside its e-content.
  eleventyConfig.addPlugin(rssPlugin);

  // Privacy-friendly YouTube embed (no cookies until played), with a plain link fallback.
  // Optional `caption` (HTML) follows the video link, e.g. a source or author.
  eleventyConfig.addShortcode("youtube", (id, title = "Wideo YouTube", caption = "") => {
    const t = escapeAttr(title);
    return `<figure class="embed video">
<iframe src="https://www.youtube-nocookie.com/embed/${id}" title="${t}" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
<figcaption>▶ <a href="https://www.youtube.com/watch?v=${id}">${t}</a>${caption ? " · " + caption : ""}</figcaption>
</figure>`;
  });

  // Google Forms are linked instead of embedded: lighter, and accessible without third-party iframes.
  // Optional `goal`: name of a Plausible custom event sent on click (spaces become "+", as Plausible requires).
  eleventyConfig.addShortcode("form", (url, title = "Formularz", goal = "") => {
    const goalClass = goal ? ` plausible-event-name=${escapeAttr(String(goal).trim().replace(/\s+/g, "+"))}` : "";
    return `<p class="cta"><a class="button${goalClass}" href="${escapeAttr(url)}">→ ${escapeAttr(title || "Otwórz formularz")}</a></p>`;
  });

  // Walking-directions map for the contact page (Leaflet + OSM, data in assets/map/dojazd.geojson).
  eleventyConfig.addShortcode("mapaDojazdu", () => `<figure class="map-figure">
<div id="map" class="map" data-src="/assets/map/dojazd.geojson" role="region" aria-label="Mapa dojścia do Iławskiego Instytutu Idei"></div>
<figcaption>
<span class="legend"><span class="swatch lab" aria-hidden="true"></span>od ul. Królowej Jadwigi (220–260 m)</span>
<span class="legend"><span class="swatch workshop" aria-hidden="true"></span>od ul. Sobieskiego (ok. 140 m, dwa wejścia)</span>
<span class="legend"><span class="swatch entrance" aria-hidden="true"></span>wejście</span>
</figcaption>
<p class="map-links">
<a class="button" href="geo:${ENTRANCE.lat},${ENTRANCE.lon}?q=${ENTRANCE.lat},${ENTRANCE.lon}(${encodeURIComponent(site.title)})">Otwórz w aplikacji map</a>
<a href="https://www.openstreetmap.org/?mlat=${ENTRANCE.lat}&amp;mlon=${ENTRANCE.lon}#map=19/${ENTRANCE.lat}/${ENTRANCE.lon}" target="_blank" rel="noopener">OpenStreetMap w przeglądarce</a>
</p>
</figure>`);

  // AI use labels (see site.ai and /polityka-ai/). The notice is metadata about the text, not the text:
  // page.njk shows it outside e-content, so microformats parsers (Webmention receivers) do not quote it.
  // The feeds (feed-xml.njk, feed-json.njk) put it before the content, so feed readers show it too.
  eleventyConfig.addFilter("aiNotice", (level, note) => {
    if (!level) return "";
    const l = site.ai.levels[level];
    if (!l) throw new Error(`Unknown ai level "${level}", expected one of: ${Object.keys(site.ai.levels).join(", ")}`);
    return `<aside class="ai-note" aria-label="Wykorzystanie AI"><p><strong>${l.label}.</strong> ${escapeAttr(note || l.text)}
<a href="${site.url}${site.ai.policy}">Jak korzystamy z AI</a></p></aside>\n`;
  });
  // A single AI-assisted fragment inside a human-written text. Blank lines keep the inner Markdown rendered.
  eleventyConfig.addPairedShortcode("ai", (content, note = "") => `<div class="ai-content">
<p class="ai-label">Fragment przygotowany z pomocą AI${note ? ": " + escapeAttr(note) : ""}</p>

${content.trim()}

</div>`);

  eleventyConfig.addFilter("isoDate", (d) => new Date(d).toISOString());
  // Events of a news post (front matter `events`, see scripts/events.mjs): schema.org JSON-LD and a visible label.
  eleventyConfig.addFilter("eventsLd", (list = []) => eventsJsonLd(list, site.title, site.url));
  eleventyConfig.addFilter("eventLabel", (e) => eventLabel(e));
  // /aktualnosci: posty i wydarzenia w jednej chronologii (scripts/events.mjs, timelineOf).
  eleventyConfig.addFilter("timeline", (posts = [], events = []) => timelineOf(posts, events, Date.now()));
  // JSON-LD dla wydarzeń z listy (pusty napis, gdy nie ma żadnego).
  eleventyConfig.addFilter("eventsLdOf", (list = []) => {
    const ev = list.filter((e) => e.event);
    return ev.length ? eventsJsonLd(ev, site.title, site.url) : "";
  });
  eleventyConfig.addFilter("plDate", (d) =>
    new Date(d).toLocaleDateString("pl-PL", { year: "numeric", month: "long", day: "numeric" })
  );
  // Drafts (front matter `draft: true`) have their own address but are left out of lists, feeds and the sitemap.
  eleventyConfig.addFilter("published", (arr = []) => arr.filter((p) => !p.data.draft));
  eleventyConfig.addFilter("head", (arr = [], n) => arr.slice(0, n));
  // Fediverse accounts of the hackerspaces (src/_data/spejsy.js) for /assets/spejsy.js.
  eleventyConfig.addFilter("fediAccounts", (list = []) =>
    list.filter((s) => s.fediverse).map((s) => ({ name: s.name, host: s.fediverse.host, user: s.fediverse.user }))
  );
  eleventyConfig.addFilter("pluck", (arr = [], key) => arr.map((o) => o[key]));
  // Link previews (og:image): a 1200×630 JPEG per page, made after the build (scripts/og-image.mjs).
  // Photo: front matter `image`, else the first local image in the page content, else none (plain background).
  // The page title is written over the photo. Pages without their own title (home) get the photo only,
  // or `site.ogImage` when they have no photo either.
  const OG_VERSION = 5; // change it when the look changes, to make all images again
  const ogQueue = new Map();
  const firstImage = (html = "") =>
    (String(html).match(/<img\b[^>]*\bsrc="(\/assets\/[^"]+\.(?:webp|jpe?g|png))"/i) || [])[1];
  eleventyConfig.addFilter("ogImage", function (image, title, html) {
    const src = image || firstImage(html) || (title ? "" : site.ogImage);
    const slug = (this.page?.url || "/").replace(/^\/|\/$/g, "").replace(/[^a-z0-9]+/gi, "-") || "index";
    const hash = createHash("sha1").update(JSON.stringify([OG_VERSION, src, title])).digest("hex").slice(0, 8);
    const out = `/og/${slug}-${hash}.jpg`;
    ogQueue.set(out, { src: src && path.join("src", src), title });
    return out;
  });
  eleventyConfig.addGlobalData("og", OG);
  eleventyConfig.on("eleventy.after", async ({ dir }) => {
    await mkdir(path.join(dir.output, "og"), { recursive: true });
    await Promise.all([...ogQueue].map(async ([out, { src, title }]) => {
      const file = path.join(dir.output, out);
      const done = await stat(file).catch(() => null);
      if (done && (!src || done.mtimeMs >= (await stat(src)).mtimeMs)) return;
      if (src) await access(src); // a missing photo fails the build instead of making a broken preview
      await makeOgImage({ src, title, label: title && site.title, out: file });
    }));
  });

  // Webmentions saved by scripts/webmentions.mjs (monthly GitHub Action), rendered into the page.
  eleventyConfig.addFilter("webmentionsHtml", (list) => webmentionsHtml(list));
  eleventyConfig.addFilter("absUrl", (p) => new URL(p || "/", site.url).href);

  // Every old Google Sites path (front matter `redirect_from`) gets a redirect to its new URL.
  // Short links (front matter `short_links: [{ from, to }]`) point to any address, e.g. a PDF.
  // They use 302, so the target can change later without browsers keeping the old one.
  eleventyConfig.addCollection("redirects", (api) =>
    api.getAll().flatMap((page) => [
      ...(page.data.redirect_from || []).map((from) => ({ from, to: page.url, title: page.data.title })),
      ...(page.data.short_links || []).map(({ from, to }) => ({ from, to, title: page.data.title, status: 302 })),
    ])
  );

  // Make Markdown images lazy and give empty-alt images an explicit decorative role.
  eleventyConfig.amendLibrary("md", (md) => {
    const img = md.renderer.rules.image;
    md.renderer.rules.image = (tokens, idx, options, env, self) => {
      tokens[idx].attrSet("loading", "lazy");
      tokens[idx].attrSet("decoding", "async");
      return img(tokens, idx, options, env, self);
    };
    const link = md.renderer.rules.link_open || ((t, i, o, e, s) => s.renderToken(t, i, o));
    md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
      const href = tokens[idx].attrGet("href") || "";
      if (/^https?:\/\//.test(href) && !href.startsWith(site.url)) tokens[idx].attrSet("rel", "noopener");
      // Pages with `linksNewTab: true` (e.g. Kontakt) open every link in a new tab, except in-page anchors.
      if (env.linksNewTab && !href.startsWith("#")) {
        tokens[idx].attrSet("target", "_blank");
        tokens[idx].attrSet("rel", "noopener");
      }
      return link(tokens, idx, options, env, self);
    };
  });

  return {
    dir: { input: "src", includes: "_includes", data: "_data", output: "_site" },
    markdownTemplateEngine: "njk",
    htmlTemplateEngine: "njk",
  };
}
