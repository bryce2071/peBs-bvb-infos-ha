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
const youtubeIdTest = (u) => { const m = /(?:v=|youtu\.be\/|\/embed\/|\/shorts\/)([A-Za-z0-9_-]{11})/.exec(u || ""); return m ? m[1] : ""; };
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
    'data-aktion="spiel-waehlen" data-key="2026-12-06|schalke"', 'data-aktion="video-neu" data-ort="letztes"', "Frühere Spiele",
    "Hinzugefügt Sa 12.12.2026, 19:45 Uhr", "Hinzugefügt und NEU"],
  spielplan: ["Kommende Spiele", "Letzte Ergebnisse"],
  tabellen: ["bvb-zeile", "Champions League"],
  torjaeger: ["Kane"],
  kader: ["Emre Can", "verletzt", "Kreuzbandriss", "Niko Kovač"],
  transfers: ["Beispiel Spieler", "Gerücht", "ca. 20 Mio. €", "Anderer Spieler"],
  news: ["Wichtige Meldung", "Kovač vor Augsburg"],
  einstellungen: ["Womit kannst du Fußball schauen?", "Datenquellen", "Claude-Aufgabe", "pebs_bvb.anweisung", "Sofort-Start der Claude-Aufgabe", "Sofort-Start einrichten", "Aus",
    "Protokoll der Claude-Läufe", "zuletzt Sa 12.12.2026, 19:45 Uhr", "Sa 12.12.2026, 19:45 Uhr</b><span>· Nachbereitung + Tägliche Recherche", "tag: Kader 2, 2 Transfers, CL-Tabelle",
    "Gespeichert: Trikot, Spielbericht, Kader, Transfers, Tabellen, Torjäger, News", "Nicht geklappt: Scorerliste nur bis Platz 10", "ohne Abschluss", "Gespeichert: YouTube-Kanäle",
    '<details class="protokoll" data-offen="protokoll"><summary>'],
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
// Zähler: gleiche Zahl am Reiter, an der Quelle und als Summe; Öffnen gilt sofort als gelesen; Abhaken über den Dienst
{
  const z = new Karte();
  z.setConfig({}); z._hass = hass; z._uhr = karte._uhr; z._d = JSON.parse(JSON.stringify(ansicht));
  for (const n of [...z._d.news, ...z._d.news_highlights]) n.ungelesen = true;
  for (const s of z._d.letzte_spiele) s.ungelesen = [];
  z._d.letzte_spiele[0].ungelesen = [z._d.letztes.video.gid, z._d.letztes.teil_ids.noten];
  const n = z._d.news.length + z._d.news_highlights.length;
  assert.ok(z._tabsHtml().includes(`title="${n} neu">${n}</span></button>`) && z._tabsHtml().includes('title="2 neu">2</span></button>'), "Zahl an den Reitern");
  z._tab = "news";
  assert.ok(html(z._inhalt()).includes(`data-neu="${z._d.news[0].gid}"`) && z._newsLeiste().includes("neue Meldungen"));
  const vorher = html([["", z._newsListe()]]);
  z.shadowRoot.contains = () => true;
  const tipp = (daten) => { const el = new welt.HTMLElement(); el.dataset = daten; z._aufKlick({ composedPath: () => [el] }); };
  z._laden = async () => {};
  tipp({ aktion: "lesen", gid: z._d.news[0].gid });
  assert.equal(z._neuNews(), n - 1);
  assert.equal(z._newsListe(), vorher, "Liste bleibt beim Abhaken gleich");
  z._tab = "letztes";
  const l = html(z._inhalt());
  assert.ok(l.includes("neu bei den letzten Spielen") && l.includes(`data-neu="${z._d.letztes.teil_ids.noten}"`) && !l.includes("undefined"));
  tipp({ aktion: "gelesen-alle", bereich: "letztes" });
  await new Promise((r) => setTimeout(r, 20));
  const d = aufrufe.filter((m) => m.service === "gelesen").map((m) => JSON.stringify(m.service_data));
  assert.ok(d.includes(JSON.stringify({ eintraege: [z._d.news[0].gid] })) && d.includes('{"alle":"letztes"}'), "Dienst gelesen");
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
// Hinzugefügt und NEU: NEU nur bis neu_bis (höchstens 7 Tage), die Hinzufügezeit bleibt immer stehen
const nk = new Karte();
nk.setConfig({}); nk._hass = hass; nk._uhr = karte._uhr; nk._d = JSON.parse(JSON.stringify(ansicht)); nk._tab = "letztes";
const morgen = new Date(Date.now() + 86400000).toISOString();
nk._d.letztes.video = { ...nk._d.letztes.video, neu: true, neu_bis: morgen };
t = html(nk._inhalt());
assert.ok(t.includes('<span class="neu-marke" title="Zuletzt hinzugefügtes Video">NEU</span><ha-icon icon="mdi:calendar-plus"></ha-icon><span>Hinzugefügt Sa 12.12.2026, 19:45 Uhr</span>'), "NEU über der Zusammenfassung");
assert.equal(t.split('class="neu-marke"').length - 1, 1, "NEU nur beim neuesten Video");
assert.ok(t.indexOf("neu-marke") < t.indexOf("youtube-nocookie.com/embed/BBBBBBBBBBB"), "NEU steht über dem Video");
nk._d.letztes.video.neu_bis = new Date(Date.now() - 60000).toISOString();
t = html(nk._inhalt());
assert.ok(!t.includes('class="neu-marke"') && t.includes("Hinzugefügt Sa 12.12.2026, 19:45 Uhr"), "NEU nach 7 Tagen weg, Zeit bleibt");
nk._d.letztes.clips = nk._d.letztes.clips.map((c, i) => ({ ...c, neu: i === 0, neu_bis: i === 0 ? morgen : "" }));
nk._spielt = "";
t = html(nk._inhalt());
assert.equal(t.split('class="neu-marke"').length - 1, 1, "NEU auch bei weiteren Videos, nur einmal");
nk._spielt = `yt:${youtubeIdTest(nk._d.letztes.clips[0].url)}`;
t = html(nk._inhalt());
assert.ok(t.includes('<div class="clip offen"><div class="video-zeit"><span class="neu-marke"'), "NEU über dem laufenden Video");
nk._d.letztes.clips = nk._d.letztes.clips.map((c) => ({ ...c, hinzugefuegt: "", neu: false }));
nk._d.letztes.video = { ...nk._d.letztes.video, hinzugefuegt: "", neu: false };
t = html(nk._inhalt());
assert.ok(!t.includes('<span>Hinzugefügt ') && !t.includes("undefined"), "ohne bekannte Zeit keine Zeile");
// Protokoll: zugeklappt, Auf bleibt beim Neuzeichnen, läuft gerade, Läufe ohne Aufgabe, leer
nk._tab = "einstellungen";
nk._offen.add("protokoll");
assert.ok(html(nk._inhalt()).includes('<details class="protokoll" data-offen="protokoll" open>'), "Protokoll bleibt offen");
nk._d.recherche.protokoll = [
  { zeit: new Date().toISOString(), beginn: new Date().toISOString(), aufgaben: ["nachbereitung"], offen: ["Spiel gegen RB Leipzig nachbereiten: noten, video"], teile: ["spielbericht"], probleme: [], text: "", fehler: "", abschluss: false, laeuft: true },
  { leer: true, beginn: "2026-12-20T06:41:00+00:00", zeit: "2026-12-20T10:41:00+00:00", anzahl: 3 },
  { leer: true, beginn: "2026-12-19T06:41:00+00:00", zeit: "2026-12-19T06:41:00+00:00", anzahl: 1 },
];
t = html(nk._inhalt());
assert.ok(t.includes("läuft gerade") && t.includes("Noch nicht fertig.") && t.includes("Offen war: Spiel gegen RB Leipzig nachbereiten: noten, video") && t.includes("Gespeichert: Spielbericht"), "Protokoll: läuft gerade");
assert.ok(t.includes("So 20.12.2026, 07:41 bis So 20.12.2026, 11:41 Uhr") && t.includes("3 Läufe ohne offene Aufgabe – sofort beendet.") && t.includes("Lauf ohne offene Aufgabe – sofort beendet."), "Protokoll: Läufe ohne Aufgabe");
assert.ok(!t.includes("undefined") && !t.includes("[object Object]"), "Protokoll ohne undefined");
nk._d.recherche.protokoll = [];
t = html(nk._inhalt());
assert.ok(t.includes("Noch kein Lauf im Protokoll") && t.includes("noch kein Lauf"), "Protokoll leer");
// Auf- und Zuklappen merken (toggle-Ereignis)
nk._offen.clear();
nk._teile["t:protokoll"] = "alt";
nk._aufToggle({ target: { tagName: "DETAILS", open: true, dataset: { offen: "protokoll" } } });
assert.ok(nk._offen.has("protokoll") && nk._teile["t:protokoll"].includes(" open>"), "Aufklappen gemerkt");
nk._aufToggle({ target: { tagName: "DETAILS", open: false, dataset: { offen: "protokoll" } } });
assert.ok(!nk._offen.has("protokoll") && !nk._teile["t:protokoll"].includes(" open>"), "Zuklappen gemerkt");
nk._aufToggle({ target: { tagName: "DETAILS", open: true, dataset: {} } });
assert.ok(!nk._offen.size, "andere Bereiche zählen nicht");
console.log("Karte: alle Reiter ok");

// Fragezeichen und Zahnrad (ab 1.13.0): „Einstellungen“ ist kein Reiter mehr, Erklärungen stehen nicht mehr im Reiter
{
  const k = new Karte();
  k.setConfig({}); k._hass = hass; k._uhr = karte._uhr; k._d = JSON.parse(JSON.stringify(ansicht));
  assert.ok(!k._tabsHtml().includes('data-tab="einstellungen"'), "kein Reiter Einstellungen");
  assert.ok(quelle.includes("class PebsLeiste") && quelle.includes("class PebsKlappen"), "Bausteine da");
  assert.equal(typeof k.pebsEinstellungenPlatz, "function");
  assert.equal(k.pebsEinstellungenPlatz(), null, "Bereich zu: kein Platz für Menü-Zahlen");
  assert.ok(k._erklAllgemein().includes("Fragezeichen und Zahnrad"), "Erklärung zur neuen Zeile");
  k.setConfig({ tab: "einstellungen" });
  assert.equal(k._tab, "spiel", "tab: einstellungen öffnet den Bereich, der Reiter bleibt");
}
console.log("Fragezeichen und Zahnrad: ok");
