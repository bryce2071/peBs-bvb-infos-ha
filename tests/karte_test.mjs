// Karte ohne Browser durchspielen: alle Reiter mit der Beispiel-Ansicht aus tests/test_kern.py zeichnen und prüfen,
// dass nichts abstürzt und das Wichtigste drinsteht. Aufruf: node tests/karte_test.mjs (nach python -m pytest tests).
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const quelle = fs.readFileSync(new URL("../custom_components/pebs_bvb/frontend/pebs-bvb-karte.js", import.meta.url), "utf8");
const ansicht = JSON.parse(fs.readFileSync(new URL("./beispiele/ansicht.json", import.meta.url), "utf8"));

class Element {
  constructor(tag = "div") {
    this.tagName = tag.toUpperCase();
    this.dataset = {};
    this.attributes = [];
    this._html = "";
    this._teile = {};
    this.style = {};
    this.classList = { add() {}, remove() {}, contains: () => false, toggle() {} };
  }
  set innerHTML(h) { this._html = String(h); this._teile = {}; }
  get innerHTML() { return this._html; }
  querySelector(sel) {
    const m = /\[data-teil="([^"]+)"\]/.exec(sel);
    if (m) return (this._teile[m[1]] ||= new Element());
    return null;
  }
  querySelectorAll() { return []; }
  getElementById() { return null; }
  addEventListener() {}
  removeEventListener() {}
  contains() { return false; }
  closest() { return null; }
  appendChild(c) { return c; }
  setAttribute() {}
  getAttribute() { return null; }
  remove() {}
}

class ShadowRoot extends Element {
  constructor() { super("#shadow"); this.adoptedStyleSheets = []; this.activeElement = null; this.ids = {}; }
  set innerHTML(h) { this._html = String(h); this.ids = { kopf: new Element(), live: new Element(), tabs: new Element(), inhalt: new Element() }; }
  get innerHTML() { return this._html; }
  getElementById(id) { return this.ids[id] || null; }
  querySelector(sel) {
    const m = /#inhalt \[data-teil="([^"]+)"\]/.exec(sel);
    return m ? this.ids.inhalt?.querySelector(`[data-teil="${m[1]}"]`) : null;
  }
  getSelection() { return { rangeCount: 0, isCollapsed: true, toString: () => "" }; }
}

let Karte = null;
const welt = {
  console, setTimeout, clearTimeout, setInterval: () => 1, clearInterval() {}, Promise, Date, Intl, JSON, Math, Number, String, Array, Object, Set, Map, WeakMap, RegExp, Error, encodeURIComponent, decodeURIComponent, isNaN, parseFloat, parseInt,
  HTMLElement: class { attachShadow() { this.shadowRoot = new ShadowRoot(); return this.shadowRoot; } },
  customElements: { define(name, k) { if (name === "pebs-bvb-karte") Karte = k; }, get: () => undefined },
  CSSStyleSheet: class { replaceSync() {} },
  navigator: { userAgent: "node", clipboard: { writeText: async () => {} } },
  location: { pathname: "/", search: "", origin: "http://ha.test" },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  document: { createElement: (t) => new Element(t), addEventListener() {}, getSelection: () => ({ rangeCount: 0, isCollapsed: true, removeAllRanges() {} }), body: new Element("body") },
};
welt.window = welt;
welt.window.addEventListener = () => {};
welt.window.customCards = [];
vm.createContext(welt);
vm.runInContext(quelle, welt, { filename: "pebs-bvb-karte.js" });
assert.ok(Karte, "Karte nicht angemeldet");
assert.equal(welt.window.customCards[0].name, "peBs BVB-Infos");

const aufrufe = [];
const hass = {
  config: { time_zone: "Europe/Berlin" },
  themes: { darkMode: false },
  services: { pebs_assistent: { frage: {} } },
  connection: { subscribeMessage: async () => () => {} },
  callWS: async (msg) => { aufrufe.push(msg); return msg.type === "pebs_bvb/daten" ? ansicht : {}; },
};

const karte = new Karte();
karte.setConfig({});
karte.hass = hass;
await new Promise((r) => setTimeout(r, 20));
assert.ok(karte._d, "Daten nicht geladen");

const html = (teile) => teile.map(([, h]) => h).join("\n");
const erwartet = {
  spiel: ["Kann ich das Spiel sehen?", "RB Leipzig", "Wo läuft das Spiel?", "So funktioniert"],
  letztes: ["Ausblenden", "youtube-nocookie.com/embed/BBBBBBBBBBB", "Bester BVB-Spieler", "Noten und Bewertungen", "Serhou Guirassy",
    "Spielzusammenfassung / Highlights", "Interviews vom Spiel", "Pressekonferenz nach dem Spiel", "Pressekonferenz vor dem Spiel",
    'data-aktion="video-abspielen" data-sch="yt:DDDDDDDDDDD"', "i.ytimg.com/vi/DDDDDDDDDDD/mqdefault.jpg", 'data-url="https://www.youtube.com/watch?v=CCCCCCCCCCC"',
    'data-aktion="spiel-waehlen" data-key="2026-12-06|schalke"', 'data-aktion="video-neu" data-ort="letztes"', "Frühere Spiele"],
  spielplan: ["Kommende Spiele", "Letzte Ergebnisse"],
  tabellen: ["bvb-zeile", "Champions League"],
  torjaeger: ["Kane"],
  kader: ["Emre Can", "verletzt", "Kreuzbandriss", "Niko Kovač"],
  transfers: ["Beispiel Spieler", "Gerücht", "ca. 20 Mio. €", "Anderer Spieler"],
  news: ["Wichtige Meldung", "Kovač vor Augsburg"],
  einstellungen: ["Womit kannst du Fußball schauen?", "Datenquellen", "Claude-Aufgabe", "pebs_bvb.anweisung", "Sofort-Start der Claude-Aufgabe", "Sofort-Start einrichten", "Aus"],
};
for (const [tab, worte] of Object.entries(erwartet)) {
  karte._tab = tab;
  const teile = karte._inhalt();
  assert.ok(Array.isArray(teile) && teile.length, `Reiter ${tab}: keine Teile`);
  const text = html(teile);
  for (const w of worte) assert.ok(text.includes(w), `Reiter ${tab}: „${w}“ fehlt`);
  assert.ok(!text.includes("undefined"), `Reiter ${tab}: „undefined“ im HTML`);
  assert.ok(!text.includes("[object Object]"), `Reiter ${tab}: Objekt im HTML`);
  karte._render();
}
// Unterauswahlen
for (const w of ["bl_scorer", "bvb_tore", "bvb_scorer"]) {
  karte._torjaeger = w;
  karte._tab = "torjaeger";
  assert.ok(!html(karte._inhalt()).includes("undefined"), `Torjäger ${w}`);
}
karte._tabelle = "champions_league"; karte._tab = "tabellen";
assert.ok(html(karte._inhalt()).includes("Achtelfinale"));
karte._kaderSort = "tore"; karte._kaderFilter = "ausfall"; karte._tab = "kader";
assert.ok(html(karte._inhalt()).includes("Emre Can") && !karte._kaderListe().includes("Serhou Guirassy"));
karte._auf.add(ansicht.spiele[0].key); karte._tab = "spielplan";
assert.ok(html(karte._inhalt()).includes("Kopieren"));
// Kopf mit Trikot und bestem Spieler, Link zu bvb.de
const kopf = karte._kopf();
assert.ok(kopf.includes("GUIRASSY") && kopf.includes(">9<") && kopf.includes("https://www.bvb.de") && kopf.includes("shop.test/heim.jpg"), "Trikot/Link im Kopf");
// Ohne Daten und mit Fehler
const leer = new Karte();
leer.setConfig({ tab: "letztes" });
leer._hass = hass; leer._uhr = karte._uhr;
leer._d = { ...ansicht, naechstes: null, letztes: null, spiele: [], kader: null, transfers: null, news: [], news_highlights: [], trikot: {} };
for (const [tab] of Object.entries(erwartet)) { leer._tab = tab; assert.ok(!html(leer._inhalt()).includes("undefined"), `leer ${tab}`); }
assert.ok(!leer._kopf().includes("undefined"));
// Sofort-Start: Letztes Spiel ohne Video und Noten → „Jetzt suchen“ bis 3 Tage danach, danach Hinweis
const ohne = new Karte();
ohne.setConfig({}); ohne._hass = hass; ohne._uhr = karte._uhr;
const bald = new Date(Date.now() + 86400000).toISOString();
ohne._d = { ...ansicht, letztes: { ...ansicht.letztes, video: null, bericht: null, suche_bis: bald } };
ohne._tab = "letztes";
let t = html(ohne._inhalt());
assert.ok(t.includes('data-aktion="aktualisieren" data-ort="letztes"') && t.includes("Gesucht wird bis") && t.includes("Noch keine Noten"), "Jetzt suchen");
ohne._d.letztes.suche_bis = new Date(Date.now() - 60000).toISOString();
t = html(ohne._inhalt());
assert.ok(t.includes("Kein offizielles, kostenloses Video") && !t.includes('data-aktion="aktualisieren" data-ort="letztes"'), "Suche vorbei");
// Rückmeldung oben nach dem Drücken und Stand „An“ in den Einstellungen
ohne._claudeMeldung = { text: "Claude-Recherche gestartet – das Ergebnis erscheint in ein paar Minuten.", grund: "gestartet", link: "https://claude.ai/code/s1", zeit: Date.now() };
assert.ok(ohne._kopf().includes("Claude-Recherche gestartet") && ohne._kopf().includes("Sitzung ansehen"), "Rückmeldung");
ohne._claudeMeldung = { text: "Sofort-Start der Claude-Aufgabe ist nicht eingerichtet (Einstellungen).", grund: "aus", link: "", zeit: Date.now() };
assert.ok(ohne._kopf().includes("Einrichten"), "Einrichten-Knopf");
ohne._claudeMeldung = null;
ohne._d.sofort = { ...ansicht.sofort, aktiv: true, token: true, url: "https://api.anthropic.com/v1/claude_code/routines/trig_01AbCdEfGh/fire", gesetzt: new Date().toISOString(), letzter_start: new Date(Date.now() - 120000).toISOString(), session_url: "https://claude.ai/code/s1", letzte_aufgaben: ["nachbereitung"] };
assert.ok(ohne._kopf().includes("Claude-Recherche vor 2 Min. gestartet"), "läuft-Zeile");
ohne._tab = "einstellungen";
t = html(ohne._inhalt());
assert.ok(t.includes("<b>An</b>") && t.includes("Token entfernen") && t.includes("nachbereitung") && !t.includes("undefined"), "Sofort an");
// Videos je Spiel: Abspielen, nur auf YouTube, Vorschaubild statt Einbettung, Auswahl früherer Spiele, Video hinzufügen
const vk = new Karte();
vk.setConfig({}); vk._hass = hass; vk._uhr = karte._uhr; vk._d = JSON.parse(JSON.stringify(ansicht)); vk._tab = "letztes";
vk._spielt = "yt:DDDDDDDDDDD";
t = html(vk._inhalt());
assert.ok(t.includes("embed/DDDDDDDDDDD?rel=0&autoplay=1") && !t.includes("embed/CCCCCCCCCCC"), "Video abspielen");
vk._d.letztes.clips.find((c) => c.art === "interview").einbettbar = false;
vk._d.letztes.video.einbettbar = false;
t = html(vk._inhalt());
assert.ok(t.includes("läuft nur auf YouTube") && t.includes('href="https://www.youtube.com/watch?v=DDDDDDDDDDD"') && !t.includes("autoplay=1"), "nur auf YouTube");
assert.ok(t.includes("i.ytimg.com/vi/BBBBBBBBBBB/hqdefault.jpg") && t.includes("Auf YouTube ansehen") && !t.includes("embed/BBBBBBBBBBB"), "Zusammenfassung ohne Einbettung");
vk._d.letztes.clips.push({ art: "interview", url: "https://www.zdf.de/sport/stimmen-100.html", titel: "Stimmen", quelle: "ZDF", einbettbar: false, herkunft: "manuell" });
t = html(vk._inhalt());
assert.ok(t.includes("öffnet die Videoseite") && t.includes("von dir eingetragen"), "Videoseite als Link");
vk._spielWahl = "2026-12-06|schalke";
t = html(vk._inhalt());
assert.ok(t.includes('class="chip aktiv" data-aktion="spiel-waehlen" data-key="2026-12-06|schalke"') && t.includes("Schalke") && !t.includes("undefined"), "früheres Spiel");
assert.ok(!t.includes('data-aktion="aktualisieren" data-ort="letztes"') && !t.includes("Interviews vom Spiel</h4>"), "früheres Spiel: keine Suche, keine Videos");
vk._spielWahl = "";
vk._videoEingabe = { letztes: { url: "https://youtu.be/xyz" } };
t = html(vk._inhalt());
assert.ok(t.includes('data-feld="video-url" data-ort="letztes" value="https://youtu.be/xyz"') && t.includes('class="chip aktiv" data-aktion="video-art" data-ort="letztes" data-wert="interview"') && t.includes('data-art="interview"'), "Formular Video hinzufügen");
// Klicks: Spiel wählen, Abspielen, Formular, Rubrik, Hinzufügen
vk.shadowRoot.contains = () => true;
const klick = (daten) => { const el = new welt.HTMLElement(); el.dataset = daten; vk._aufKlick({ composedPath: () => [el] }); return el; };
klick({ aktion: "spiel-waehlen", key: "2026-12-06|schalke" });
assert.equal(vk._gewaehltesSpiel().key, "2026-12-06|schalke");
klick({ aktion: "spiel-waehlen", key: ansicht.letztes.key });
klick({ aktion: "video-abspielen", sch: "yt:CCCCCCCCCCC" });
assert.equal(vk._spielt, "yt:CCCCCCCCCCC");
klick({ aktion: "video-neu-zu", ort: "letztes" });
assert.ok(!vk._videoEingabe.letztes);
klick({ aktion: "video-neu", ort: "letztes" });
klick({ aktion: "video-art", ort: "letztes", wert: "pk_nach" });
assert.equal(vk._videoEingabe.letztes.art, "pk_nach");
vk._videoEingabe.letztes.url = "https://youtu.be/DYg1Iuxww5c?si=x";
vk._videoEingabe.letztes.titel = "  ";
klick({ aktion: "video-hinzufuegen", ort: "letztes", key: ansicht.letztes.key, art: "pk_nach" });
await new Promise((r) => setTimeout(r, 20));
const neu = aufrufe.find((m) => m.service === "video_hinzufuegen");
assert.equal(JSON.stringify(neu.service_data), JSON.stringify({ url: "https://youtu.be/DYg1Iuxww5c?si=x", art: "pk_nach", key: ansicht.letztes.key }), "Dienst video_hinzufuegen");
assert.equal(vk._videoEingabe.letztes.url, "");
assert.ok(vk._videoMeldung.letztes.text.includes("Pressekonferenz nach dem Spiel"), "Meldung nach dem Hinzufügen");
// Nächstes Spiel: Pressekonferenz vor dem Spiel (ab 4 Tagen vorher)
vk._tab = "spiel";
vk._d.naechstes = { ...ansicht.naechstes, anpfiff: new Date(Date.now() + 2 * 86400000).toISOString(), clips: [] };
t = html(vk._inhalt());
assert.ok(t.includes("Pressekonferenz vor dem Spiel") && t.includes("Noch kein Video") && t.includes('data-ort="naechstes"'), "PK vor dem Spiel: Hinweis");
vk._d.naechstes.clips = [{ art: "pk_vor", url: "https://www.youtube.com/watch?v=EEEEEEEEEEE", titel: "PK vor Leipzig", quelle: "Borussia Dortmund", einbettbar: true, herkunft: "youtube" }];
vk._videoEingabe = { naechstes: { url: "" } };
t = html(vk._inhalt());
assert.ok(t.includes("PK vor Leipzig") && t.includes('data-sch="yt:EEEEEEEEEEE"') && t.includes('data-art="pk_vor"') && !t.includes('data-aktion="video-art"') && !t.includes("undefined"), "PK vor dem Spiel: Video und Formular");
vk._d.naechstes = { ...ansicht.naechstes, anpfiff: new Date(Date.now() + 9 * 86400000).toISOString(), clips: [] };
assert.ok(!html(vk._inhalt()).includes("Pressekonferenz vor dem Spiel</h4>"), "PK vor dem Spiel: erst ab 4 Tagen vorher");
console.log("Karte: alle Reiter ok");
