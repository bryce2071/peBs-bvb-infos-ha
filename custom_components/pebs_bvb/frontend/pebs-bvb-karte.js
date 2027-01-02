/* peBs BVB-Infos – Karte
 * Wird von der Integration ausgeliefert und auf allen Dashboards geladen: type: custom:pebs-bvb-karte
 * Reiter: Nächstes Spiel (Kann ich es sehen? Sender, Sendebeginn, Ort, Land, direkter Vergleich, Live während des
 * Spiels), Letztes Spiel (Ergebnis, Tore, Statistik, Noten und Bewertungen, bester Spieler, offizielles Video),
 * Spielplan, Tabellen (Bundesliga, Champions League), Torjäger (Liga und nur BVB, Tore und Scorer), Kader (mit
 * Gesundheitszustand), Transfers (fix und Gerüchte), News (BVB offiziell, kicker, alle Medien), Einstellungen (Abos,
 * Quellen, Claude-Aufgabe mit zugeklapptem Protokoll der Läufe). Über jedem Video steht, wann es hinzukam; das zuletzt
 * hinzugefügte trägt bis zu 7 Tage „NEU“. Oben rechts das aktuelle Trikot mit Name und Nummer des besten BVB-Spielers
 * im letzten Spiel, daneben der Link zu bvb.de.
 * Daten über den Websocket-Befehl pebs_bvb/daten, Änderungen über pebs_bvb/abonnieren, Aktionen über die Dienste
 * aktualisieren und einstellungen. Jeder Reiter hat unten zugeklappte Erklärungen.
 * Optionen: tab (spiel | letztes | spielplan | tabellen | torjaeger | kader | transfers | news | einstellungen), titel.
 */
const VERSION = "1.15.1";
const DOMAIN = "pebs_bvb";
const HERKUNFT = "peBs BVB-Infos";
const TABS = [
  ["spiel", "Nächstes Spiel", "mdi:calendar-star"],
  ["letztes", "Letztes Spiel", "mdi:history"],
  ["spielplan", "Spielplan", "mdi:calendar-month-outline"],
  ["tabellen", "Tabellen", "mdi:format-list-numbered"],
  ["torjaeger", "Torjäger", "mdi:soccer"],
  ["kader", "Kader", "mdi:account-group-outline"],
  ["transfers", "Transfers", "mdi:swap-horizontal"],
  ["news", "News", "mdi:newspaper-variant-outline"],
];
// ab 1.13.0: „Einstellungen“ ist kein Reiter mehr – sie stehen hinter dem Zahnrad über der Karte (Baustein PebsLeiste)
const TV_ART = {
  free: ["Free-TV", "mdi:television-classic"], prime: ["Prime Video", "mdi:play-box-outline"], sky: ["Sky-Abo", "mdi:satellite-variant"],
  dazn: ["DAZN-Abo", "mdi:play-network-outline"], magenta: ["MagentaTV-Abo", "mdi:television-box"], rtlplus: ["RTL+-Abo", "mdi:play-box-multiple-outline"],
  pay: ["Bezahl-TV", "mdi:currency-eur"], unklar: ["noch offen", "mdi:help-circle-outline"], highlights: ["Zusammenfassung, gratis", "mdi:movie-open-outline"],
  audio: ["Radio, gratis", "mdi:radio"],
};
const ABO_ARTEN = { free_tv: ["free"], prime: ["prime"], sky: ["sky"], dazn: ["dazn"], magenta: ["magenta"], rtlplus: ["rtlplus"] };
const SEHBAR = {
  ja: ["Ja, du kannst es live sehen", "mdi:check-circle", "gut"],
  vielleicht: ["Vielleicht – noch nicht bestätigt", "mdi:help-circle", "warnung"],
  nein: ["Nein, nicht mit deinen Abos", "mdi:close-circle", "fehler"],
  unbekannt: ["Noch unklar, wo es läuft", "mdi:help-circle-outline", "info"],
};
const STATUS = {
  fit: ["fit", "mdi:check-circle-outline", "gut"], angeschlagen: ["angeschlagen", "mdi:bandage", "warnung"],
  verletzt: ["verletzt", "mdi:hospital-box-outline", "fehler"], gesperrt: ["gesperrt", "mdi:card-outline", "fehler"],
  krank: ["krank", "mdi:thermometer", "warnung"], fraglich: ["fraglich", "mdi:help-circle-outline", "warnung"],
  abwesend: ["abwesend", "mdi:airplane", "info"], aufbau: ["Aufbautraining", "mdi:run", "warnung"],
};
const TRANSFER_STATUS = { fix: "fix", verlaengert: "verlängert", leihe: "Leihe", kaufoption: "Kaufoption", geruecht: "Gerücht", verhandlung: "in Verhandlung" };
const POSITIONEN = ["Tor", "Abwehr", "Mittelfeld", "Sturm"];
const QUELLEN_NAMEN = {
  openliga: "OpenLigaDB (Bundesliga-Spiele, Tabelle, Torschützen)", openliga_vergleich: "OpenLigaDB (direkter Vergleich)",
  espn: "ESPN (Live-Daten, Statistik)", news: "News (Google News, kicker)", youtube: "YouTube (offizielle Videos)",
  recherche: "Claude-Recherche (Sender, Kader, Transfers, Noten …)",
};

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/* Groß ansehen, zoomen und drucken in der gemeinsamen Ansicht des peBs Assistenten (ab dessen 1.122.0; gleich in allen
   peBs-Karten): Merkmal für einen Link, Knopf oder ein Bild, den Tipp fängt der Assistent ab. Ohne ihn bleibt ein Link ein
   gewöhnlicher Link. */
const pebsAnsehen = (o) => ` data-pebs-ansehen="${esc(JSON.stringify(o))}"`;
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const komma = (z, stellen = 1) => (z === null || z === undefined || z === "" ? "" : Number(z).toLocaleString("de-DE", { minimumFractionDigits: stellen, maximumFractionDigits: stellen }));
const zahl = (z) => (z === null || z === undefined || z === "" ? "–" : String(z));
const linkOk = (u) => typeof u === "string" && /^https?:\/\//i.test(u);
const youtubeId = (u) => { const m = /(?:v=|youtu\.be\/|\/embed\/|\/shorts\/)([A-Za-z0-9_-]{11})/.exec(u || ""); return m ? m[1] : ""; };
const istBvb = (name) => /dortmund|\bbvb\b/i.test(String(name || ""));
// Videos je Spiel: Rubrik → [Überschrift, Symbol]
const VIDEO_ARTEN = {
  zusammenfassung: ["Spielzusammenfassung / Highlights", "mdi:youtube"],
  interview: ["Interviews vom Spiel", "mdi:microphone-outline"],
  pk_nach: ["Pressekonferenz nach dem Spiel", "mdi:account-voice"],
  pk_vor: ["Pressekonferenz vor dem Spiel", "mdi:account-voice"],
};
// Protokoll der Claude-Läufe: Aufgaben und gespeicherte Teile in Worten
const PROTOKOLL_AUFGABEN = { tag: "Tägliche Recherche", tv: "Sender prüfen", nachbereitung: "Nachbereitung", alles: "Alles neu" };
const PROTOKOLL_TEILE = {
  kader_status: "Verletzte und Gesperrte",
  spiele: "Spiele", vergleich: "Vergleich", kader: "Kader", transfers: "Transfers", tabellen: "Tabellen", torjaeger: "Torjäger",
  trikot: "Trikot", youtube_kanaele: "YouTube-Kanäle", news_highlights: "News", clips: "Videos", spielbericht: "Spielbericht",
};
const kurzName = (name) => String(name || "").replace(/^(1\.\s*)?(FC|SC|SV|VfB|VfL|TSG|FSV|RB|BV|SpVgg|FK|AC|AS)\s+/i, "").replace(/\s+(04|05|07|09|1899|1846)$/, "");

/* Zeiten immer in der Zeitzone von Home Assistant anzeigen */
class Uhr {
  constructor(zone) { this.zone = zone || undefined; this.f = {}; }
  _fmt(name, opt) {
    if (!this.f[name]) { try { this.f[name] = new Intl.DateTimeFormat("de-DE", { ...opt, timeZone: this.zone }); } catch (e) { this.f[name] = new Intl.DateTimeFormat("de-DE", opt); } }
    return this.f[name];
  }
  teile(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return null;
    const t = {};
    for (const p of this._fmt("teile", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(d)) t[p.type] = p.value;
    return t;
  }
  tag(iso) { const t = this.teile(iso); return t ? `${t.year}-${t.month}-${t.day}` : ""; }
  uhrzeit(iso) { const t = this.teile(iso); return t ? `${t.hour}:${t.minute}` : ""; }
  kurz(iso) { const t = this.teile(iso); return t ? `${t.weekday.replace(".", "")} ${t.day}.${t.month}.` : ""; }
  kurzJahr(iso) { const t = this.teile(iso); return t ? `${t.day}.${t.month}.${t.year}` : ""; }
  /* „So 20.12.2026, 13:41“ – fester Zeitpunkt (ändert sich beim Neuzeichnen nicht, Videos laufen weiter) */
  datumZeit(iso) { const t = this.teile(iso); return t ? `${t.weekday.replace(".", "")} ${t.day}.${t.month}.${t.year}, ${t.hour}:${t.minute}` : ""; }
  lang(iso) {
    const d = new Date(iso);
    return isNaN(d) ? "" : this._fmt("lang", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(d);
  }
  /* „heute“, „morgen“, „Sa 12.12.“ */
  relativTag(iso) {
    const heute = this.tag(new Date().toISOString());
    const morgen = this.tag(new Date(Date.now() + 86400000).toISOString());
    const gestern = this.tag(new Date(Date.now() - 86400000).toISOString());
    const tag = this.tag(iso);
    return tag === heute ? "heute" : tag === morgen ? "morgen" : tag === gestern ? "gestern" : this.kurz(iso);
  }
  /* „in 2 Tagen“, „in 3 Std. 20 Min.“, „vor 5 Min.“ */
  abstand(iso) {
    const ms = new Date(iso) - Date.now();
    if (isNaN(ms)) return "";
    const ab = Math.abs(ms), min = Math.round(ab / 60000), std = Math.floor(min / 60), tage = Math.floor(std / 24);
    const text = tage >= 2 ? `${tage} Tagen` : tage === 1 ? `1 Tag ${std - 24} Std.` : std >= 1 ? `${std} Std. ${min % 60} Min.` : `${min} Min.`;
    return ms >= 0 ? `in ${text}` : `vor ${text}`;
  }
  vor(iso) {
    const ms = Date.now() - new Date(iso);
    if (isNaN(ms)) return "";
    const min = Math.round(ms / 60000);
    if (min < 1) return "gerade eben";
    if (min < 60) return `vor ${min} Min.`;
    const std = Math.round(min / 60);
    if (std < 24) return `vor ${std} Std.`;
    return this.kurzJahr(iso);
  }
}

// ------------------------------------------------------------------ Position halten (gleich in allen peBs-Karten)
// Was man antippt, bleibt beim Neuzeichnen der Karte genau an seiner Stelle auf dem Bildschirm – auch wenn sie kurz
// nachlädt (solange hält die Karte ihre Höhe). Verschwindet es (z. B. ein erledigter Eintrag), rückt das Nächste an
// seine Stelle. Zeichnet die Karte ohne Tippen neu (neue Daten), bleibt stehen, was oben im Bild ist. Rollt man selbst
// (Wischen, Mausrad, Tasten), tippt man außerhalb der Karte oder ändert sich die Größe des Bildes (Tastatur auf dem
// Handy), hält der Baustein nichts mehr fest; Elemente in einem Fenster über der Seite hält er nie. Von selbst rollt
// eine Karte nie mehr ganz nach oben: PebsPosition.zeigen(el) bringt Aufgeklapptes nur so weit ins Bild, dass sein
// Anfang zu sehen ist ({ ganz: true }: das ganze Element, wenn es passt); nur Sprünge aus einer anderen Karte dürfen
// mit { oben: true } an den oberen Rand. Erkannt werden Elemente am Merkmal (data-…, id, name, for, href; sonst Tag und
// Klassen) und ihrer Nummer darunter – so übersteht der Halt das Neuzeichnen (innerHTML).
// „Weitere zeigen“ (Attribut data-pebs-weiter am Knopf, bei Umschaltern nur im zugeklappten Zustand): gehalten wird,
// was über dem Knopf steht, nicht der Knopf oder das Nächste – neue Zeilen wachsen nach unten, die Ansicht bleibt stehen.
// Einbinden: PebsPosition.anbinden(this.shadowRoot) direkt nach attachShadow; mehrfaches Anbinden schadet nicht.
class PebsPosition {
  static anbinden(wurzel) {
    if (!wurzel || typeof MutationObserver === "undefined" || typeof wurzel.addEventListener !== "function") return null;
    let p = PebsPosition.gebunden.get(wurzel);
    if (!p) {
      try {
        p = new PebsPosition(wurzel);
      } catch (_e) {
        return null; // Tests ohne echtes DOM: ohne Halt
      }
      PebsPosition.gebunden.set(wurzel, p);
    }
    return p;
  }

  // Element ins Bild bringen, ohne zu springen: nur wenn sein Anfang nicht zu sehen ist, und nur so weit wie nötig.
  static zeigen(el, { oben = false, ganz = false, glatt = true } = {}) {
    if (!el?.isConnected || typeof el.getBoundingClientRect !== "function") return;
    for (const w of [el.shadowRoot, el.getRootNode?.()]) {
      const p = w && PebsPosition.gebunden.get(w);
      if (!p) continue;
      p.loslassen(); // die Karte will selbst dorthin – nichts mehr festhalten …
      p.frei = Date.now() + 1200; // … auch nicht beim gleich folgenden Neuzeichnen
    }
    const r = el.getBoundingClientRect();
    if (!r.height && !r.width) return;
    const kopf = PebsPosition.kopf(el);
    const hoehe = window.innerHeight || document.documentElement.clientHeight || 0;
    let dy = 0;
    if (oben || r.top < kopf) dy = r.top - kopf - 8;
    else {
      // so viel vom Anfang soll zu sehen sein: ein Drittel des Bildes – mit ganz das ganze Element, wenn es passt
      const passt = ganz && r.height <= hoehe - kopf - 16;
      const anfang = passt ? r.height : Math.min(r.height, Math.max(80, (hoehe - kopf) * 0.33));
      if (r.top + anfang > hoehe) dy = Math.min(r.top + anfang - hoehe + 8, r.top - kopf - 8);
    }
    if (Math.abs(dy) >= 1) PebsPosition.rollen(el, dy, glatt);
  }

  // Unterkante der Kopfleiste von Home Assistant (Titel und Tabs) – darunter beginnt das Sichtbare
  static kopf(start) {
    let n = start;
    for (let i = 0; i < 40 && n; i += 1) {
      const host = n.getRootNode?.()?.host;
      if (!host) break;
      if (host.localName === "hui-root") {
        const r = host.shadowRoot?.querySelector(".header")?.getBoundingClientRect();
        if (r) return r.height > 0 ? Math.max(0, r.bottom) : 0;
        break;
      }
      n = host;
    }
    try {
      const h = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-height"));
      return Number.isFinite(h) && h > 0 ? h : 56;
    } catch (_e) {
      return 56;
    }
  }

  // Der Bereich, in dem die Karte rollt (in Home Assistant meist die ganze Seite)
  static rollbar(start) {
    for (let n = start; n;) {
      n = n.assignedSlot || n.parentElement || n.parentNode?.host || null;
      if (!n || n === document.body || n === document.documentElement) break;
      let oy = "";
      try {
        oy = getComputedStyle(n).overflowY;
      } catch (_e) {
        oy = "";
      }
      if (["auto", "scroll", "overlay"].includes(oy) && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return document.scrollingElement || document.documentElement;
  }

  // Rollen; gibt den Bereich zurück und wie weit er sich (sofort) bewegt hat
  static rollen(start, dy, glatt = false) {
    const s = PebsPosition.rollbar(start);
    const vorher = s.scrollTop;
    let ruhig = false;
    try {
      ruhig = matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (_e) {
      ruhig = false;
    }
    try {
      s.scrollBy({ top: dy, behavior: glatt && !ruhig ? "smooth" : "instant" });
    } catch (_e) {
      s.scrollTop += dy;
    }
    return { s, bewegt: s.scrollTop - vorher };
  }

  // Merkmal eines Elements, das das Neuzeichnen übersteht (leer: keins)
  static merkmal(el) {
    if (!el || el.nodeType !== 1 || !el.attributes) return "";
    const teile = [];
    for (const a of el.attributes) {
      const stark = (a.name.startsWith("data-") && !a.name.startsWith("data-pebs")) ||
        ["id", "name", "for", "href"].includes(a.name);
      if (stark && a.value.length <= 300) teile.push(`[${a.name}="${window.CSS.escape(a.value)}"]`);
    }
    if (teile.length) return el.localName + teile.join("");
    const klassen = [...(el.classList || [])].filter((k) => !/^(auf|zu|offen|aktiv|an|aus|busy|laeuft|neu|gewaehlt|markiert)$/.test(k));
    return klassen.length ? el.localName + klassen.map((k) => `.${window.CSS.escape(k)}`).join("") : "";
  }

  static global() {
    if (PebsPosition.angemeldet) return;
    PebsPosition.angemeldet = true;
    const nutzer = () => {
      const t = Date.now();
      for (const p of PebsPosition.alle) {
        if (!p.wurzel.host?.isConnected) PebsPosition.alle.delete(p); // kommt beim nächsten Tippen wieder dazu
        p.bewegt = t;
        p.loslassen();
      }
    };
    let startY = null;
    window.addEventListener("wheel", nutzer, { passive: true, capture: true });
    window.addEventListener("touchstart", (ev) => { startY = ev.touches?.[0]?.clientY ?? null; }, { passive: true, capture: true });
    window.addEventListener("touchmove", (ev) => {
      const y = ev.touches?.[0]?.clientY;
      if (startY === null || y === undefined || Math.abs(y - startY) > 10) nutzer(); // kleines Zittern beim Tippen zählt nicht
    }, { passive: true, capture: true });
    window.addEventListener("keydown", (ev) => {
      const t = ev.composedPath?.()[0];
      if (t && (t.isContentEditable || ["input", "textarea", "select"].includes(t.localName))) return;
      if (["PageDown", "PageUp", "ArrowDown", "ArrowUp", "Home", "End", " "].includes(ev.key)) nutzer();
    }, true);
    // Ein Tipp außerhalb einer Karte (auch auf die Bildlaufleiste) beendet ihren Halt
    window.addEventListener("pointerdown", (ev) => {
      const pfad = ev.composedPath?.() || [];
      for (const p of PebsPosition.alle) if (!pfad.includes(p.wurzel)) p.loslassen();
    }, { passive: true, capture: true });
    // Tastatur auf dem Handy, Drehen, anderes Fenster: das Bild ändert sich – der Browser rollt dann selbst
    window.addEventListener("resize", nutzer, { passive: true });
    window.visualViewport?.addEventListener("resize", nutzer, { passive: true });
  }

  constructor(wurzel) {
    this.wurzel = wurzel;
    this.halt = null; // nach dem Tippen: { kette, seit, ende, max, hoehe }
    this.oben = null; // ohne Tippen: was oben im Bild ist
    this.bewegt = 0;
    this.gerollt = 0;
    this.min = null;
    this.box = null;
    this.uhr = null;
    this.bild = 0;
    this.frei = 0; // bis dahin hält der Baustein nichts fest (die Karte rollt selbst, zeigen)
    const merken = (ev) => this.tippen(ev);
    wurzel.addEventListener("pointerdown", merken, true);
    wurzel.addEventListener("click", merken, true);
    wurzel.addEventListener("change", merken, true);
    wurzel.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") merken(ev); }, true);
    PebsPosition.global();
    this.zeichnenAbfangen();
    this.beob = new MutationObserver(() => this.neu());
    this.beob.observe(wurzel, { childList: true, subtree: true });
  }

  // Zeichnet die Karte alles neu (wurzel.innerHTML = …), ist die neue ha-card einen Moment lang leer. Der Browser
  // rollte dann ganz nach oben. Deshalb vorher die Höhe festhalten; neu() gibt sie wieder frei.
  zeichnenAbfangen() {
    const art = typeof ShadowRoot === "undefined" ? null : Object.getOwnPropertyDescriptor(ShadowRoot.prototype, "innerHTML")
      || Object.getOwnPropertyDescriptor(window.Element?.prototype || {}, "innerHTML");
    if (!art?.set || !(this.wurzel instanceof ShadowRoot)) return;
    const p = this;
    Object.defineProperty(this.wurzel, "innerHTML", {
      configurable: true,
      get() { return art.get.call(this); },
      set(html) {
        const host = this.host;
        if (!p.min && host?.isConnected && host.style) {
          const h = host.getBoundingClientRect().height;
          if (h && PebsPosition.rollbar(host).scrollTop >= 1) {
            p.min = { alt: host.style.minHeight };
            host.style.minHeight = `${Math.round(h)}px`;
          }
        }
        art.set.call(this, html);
      },
    });
  }

  // Die neue ha-card, solange sie ihren Inhalt noch nicht zeigt (Lit zeichnet erst im nächsten Schritt)
  unfertig() {
    const k = this.wurzel.querySelector("ha-card");
    return k?.shadowRoot && !k.shadowRoot.querySelector("slot") ? k : null;
  }

  tippen(ev) {
    const jetzt = Date.now();
    if (ev.type !== "pointerdown" && this.halt && jetzt - this.halt.seit < 800) return; // schon gemerkt
    const host = this.wurzel.host;
    if (!host?.isConnected) return;
    const pfad = ev.composedPath?.() || [];
    const ziel = pfad.find((n) => n?.nodeType === 1 && n.getRootNode?.() === this.wurzel);
    const kette = [];
    for (let el = ziel; el && kette.length < 8; el = el.parentElement) {
      const k = this.eintrag(el);
      if (k) kette.push(k);
    }
    // Eindeutige Merkmale (data-…, id) zuerst: Klassen allein treffen nach dem Aufklappen leicht die nächste Zeile
    kette.sort((a, b) => b.sel.includes("[") - a.sel.includes("["));
    const oben = this.obenFinden();
    if (oben) kette.push(oben); // zur Not: was oben im Bild ist
    const weiter = pfad.find((n) => n?.nodeType === 1 && n.hasAttribute?.("data-pebs-weiter"));
    const fest = weiter ? this.darueber(weiter) : null;
    if (fest) kette.splice(0, kette.length, fest);
    if (!kette.length) return;
    PebsPosition.alle.add(this);
    this.anschliessen();
    this.mindestEnde();
    this.halt = { kette, seit: jetzt, ende: jetzt + PebsPosition.FENSTER, max: jetzt + PebsPosition.MAX,
      hoehe: host.getBoundingClientRect().height || 0 };
    this.wecker();
  }

  // Was über einem Knopf „Weitere zeigen“ steht (am Knopf hochsteigen, bis davor etwas mit Merkmal kommt)
  darueber(knopf) {
    for (let n = knopf; n && n.getRootNode?.() === this.wurzel; n = n.parentElement) {
      const oben = n.getBoundingClientRect().top;
      for (let v = n.previousElementSibling; v; v = v.previousElementSibling) {
        const k = v.getBoundingClientRect().bottom <= oben + 1 ? this.eintrag(v) : null;
        if (k) return { ...k, danach: null, davor: null };
      }
    }
    return null;
  }

  eintrag(el) {
    const sel = PebsPosition.merkmal(el);
    if (!sel) return null;
    const r = el.getBoundingClientRect();
    if (!r.height && !r.width) return null;
    return { sel, nr: this.nummer(el, sel), top: r.top, danach: this.nachbar(el, "nextElementSibling"),
      davor: this.nachbar(el, "previousElementSibling") };
  }

  nachbar(el, richtung) {
    let n = el[richtung];
    for (let i = 0; n && i < 6; i += 1, n = n[richtung]) {
      const sel = PebsPosition.merkmal(n);
      const r = n.getBoundingClientRect();
      if (sel && (r.height || r.width)) return { sel, nr: this.nummer(n, sel), top: r.top };
    }
    return null;
  }

  nummer(el, sel) {
    try {
      return Math.max(0, [...this.wurzel.querySelectorAll(sel)].indexOf(el));
    } catch (_e) {
      return 0;
    }
  }

  finden(sel, nr) {
    try {
      return this.wurzel.querySelectorAll(sel)[nr] || null;
    } catch (_e) {
      return null;
    }
  }

  // Nach dem Neuzeichnen (MutationObserver – noch vor dem nächsten Bild)
  neu(versuch = 0) {
    const jetzt = Date.now();
    if (this.halt && jetzt > this.halt.ende) this.loslassen(false);
    const host = this.wurzel.host;
    if (!host?.isConnected) {
      this.mindestEnde();
      return;
    }
    const karte = versuch < 5 ? this.unfertig() : null;
    if (karte) { // erst messen, wenn die ha-card fertig ist – noch vor dem nächsten Bild, notfalls im nächsten
      const weiter = () => this.neu(versuch + 1);
      if (versuch < 4) Promise.resolve(karte.updateComplete).then(weiter, weiter);
      else requestAnimationFrame(weiter);
      return;
    }
    PebsPosition.alle.add(this);
    this.anschliessen(); // ab jetzt merkt sich der Baustein beim Rollen, was oben im Bild ist
    if (jetzt < this.frei) {
      // die Karte rollt gerade selbst (zeigen) – nichts festhalten
    } else if (this.halt) {
      this.halt.ende = Math.min(this.halt.max, Math.max(this.halt.ende, jetzt + PebsPosition.NACHLAUF));
      this.mindestHalten(); // erst die Höhe halten, dann messen – sonst rollt der Browser schon nach oben
      if (this.halten(this.halt.kette, true)) this.mindestEnde();
      this.wecker();
    } else if (this.oben && jetzt - this.bewegt > 400 && jetzt - this.gerollt > 200) {
      this.halten([this.oben], false); // nicht, während die Seite noch rollt (Schwung nach dem Wischen)
    }
    if (!this.halt) this.mindestEnde();
    this.oben = this.obenFinden();
  }

  halten(kette, tipp) {
    for (const k of kette) {
      let el = this.finden(k.sel, k.nr);
      let soll = k.top;
      if (!el && k.danach) el = this.finden(k.danach.sel, k.danach.nr); // das Nächste rückt an die Stelle
      if (!el && k.davor) {
        el = this.finden(k.davor.sel, k.davor.nr);
        soll = k.davor.top;
      }
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (!r.height && !r.width) continue;
      const dy = r.top - soll;
      if (Math.abs(dy) < 1) return true;
      const { s, bewegt } = PebsPosition.rollen(this.wurzel.host, dy, false);
      if (Math.abs(bewegt) >= 1 && Math.abs(el.getBoundingClientRect().top - r.top) < 0.5) {
        // bleibt beim Rollen stehen (z. B. in einem Fenster über der Seite): zurück, das Nächste versuchen
        try {
          s.scrollBy({ top: -bewegt, behavior: "instant" });
        } catch (_e) {
          s.scrollTop -= bewegt;
        }
        continue;
      }
      return true;
    }
    return !tipp;
  }

  // Was oben im Bild ist (nur wenn die Karte oben aus dem Bild ragt)
  obenFinden() {
    const host = this.wurzel.host;
    if (!host?.isConnected || typeof this.wurzel.elementFromPoint !== "function") return null;
    const kopf = PebsPosition.kopf(host);
    const h = host.getBoundingClientRect();
    if (h.top >= kopf || h.bottom <= kopf + 20) return null;
    const x = Math.min(Math.max(h.left + h.width / 2, 1), (window.innerWidth || 1) - 1);
    let el = this.wurzel.elementFromPoint(x, kopf + 12);
    for (; el && el.getRootNode?.() === this.wurzel; el = el.parentElement) {
      const k = this.eintrag(el);
      if (k) return k;
    }
    return null;
  }

  anschliessen() {
    const s = PebsPosition.rollbar(this.wurzel.host);
    if (s === this.box) return;
    const auf = s === document.scrollingElement || s === document.documentElement ? window : s;
    if (this.box) (this.box === document.scrollingElement || this.box === document.documentElement ? window : this.box)
      .removeEventListener("scroll", this.beimRollen);
    this.beimRollen = this.beimRollen || (() => {
      this.gerollt = Date.now();
      if (this.bild) return;
      this.bild = requestAnimationFrame(() => {
        this.bild = 0;
        if (!this.halt) this.oben = this.obenFinden();
      });
    });
    auf.addEventListener("scroll", this.beimRollen, { passive: true });
    this.box = s;
  }

  mindestHalten() {
    const host = this.wurzel.host;
    if (this.min || !host?.style || !this.halt?.hoehe) return;
    this.min = { alt: host.style.minHeight };
    host.style.minHeight = `${Math.round(this.halt.hoehe)}px`;
  }

  mindestEnde() {
    const host = this.wurzel.host;
    if (!this.min) return;
    if (host?.style) host.style.minHeight = this.min.alt;
    this.min = null;
  }

  wecker() {
    clearTimeout(this.uhr);
    const h = this.halt;
    if (!h) return;
    this.uhr = setTimeout(() => {
      if (this.halt === h && Date.now() >= h.ende) this.loslassen();
      else if (this.halt === h) this.wecker();
    }, Math.max(50, h.ende - Date.now() + 20));
  }

  loslassen(freigeben = true) {
    this.halt = null;
    clearTimeout(this.uhr);
    if (freigeben) this.mindestEnde();
  }
}
PebsPosition.gebunden = new WeakMap();
PebsPosition.alle = new Set();
PebsPosition.angemeldet = false;
PebsPosition.FENSTER = 2500; // so lange nach dem Tippen hält der Baustein fest …
PebsPosition.NACHLAUF = 1500; // … und nach jedem Neuzeichnen noch so lange (die Antwort des Diensts kommt später) …
PebsPosition.MAX = 10000; // … höchstens aber so lange

// ------------------------------------------------------------------ Rückmeldung beim Speichern (gleich in allen peBs-Karten)
// Der gedrückte Knopf blinkt „Wird gespeichert …“, danach steht dort „✓ Gespeichert“ oder „✗ Nicht gespeichert“ mit dem
// Grund darunter. Der Zustand hängt am Merkmal des Knopfs (Aktion, Formular, Kennung, Beschriftung) und übersteht so
// das Neuzeichnen der Karte. arbeit() meldet: false = nicht gespeichert, Text = nicht gespeichert mit Grund,
// Fehler werfen = nicht gespeichert mit Fehlertext, null = abgebrochen bzw. Rückfrage (keine Anzeige),
// alles andere = gespeichert.
class PebsSpeichern {
  constructor(wurzel) {
    this.wurzel = wurzel;
    this.stand = null;
    this.geaendert = new Set();
    try {
      const blatt = new CSSStyleSheet();
      blatt.replaceSync(PebsSpeichern.STIL);
      wurzel.adoptedStyleSheets = [...wurzel.adoptedStyleSheets, blatt];
    } catch (e) {
      /* ohne eigenen Stil: nur der Text am Knopf wechselt */
    }
    this.beobachter = typeof MutationObserver === "undefined" ? null : new MutationObserver(() => this.anwenden());
  }

  static merkmal(knopf) {
    const attr = (el) => [...el.attributes]
      .filter((a) => /^(data-|id$|name$|value$|type$)/.test(a.name))
      .map((a) => `${a.name}=${a.value}`).join(",");
    const teile = [`${knopf.tagName}[${attr(knopf)}]`];
    const form = knopf.closest("form");
    if (form) {
      teile.push(`form[${attr(form)}]`);
      form.querySelectorAll('input[type="hidden"]').forEach((i) => teile.push(`${i.name}=${i.value}`));
    }
    for (let el = knopf.parentElement; el; el = el.parentElement) {
      const d = el.dataset || {};
      if (el !== form && (d.id || d.key || d.uid)) {
        teile.push(`${el.tagName}[${d.id || ""},${d.key || ""},${d.uid || ""}]`);
        break;
      }
    }
    teile.push(knopf._pebsSp ? knopf._pebsSp.text : (knopf.textContent || "").trim());
    return teile.join("|");
  }

  // arbeit ausführen und den Stand am Knopf zeigen; texte: {laeuft, ok, fehler} ersetzt die Standardtexte
  async speichern(knopf, arbeit, texte = {}) {
    if (!knopf || !knopf.isConnected) return arbeit();
    const merkmal = PebsSpeichern.merkmal(knopf);
    if (this.stand && this.stand.merkmal === merkmal && this.stand.phase === "laeuft") return undefined; // läuft schon
    this.beenden();
    const s = {
      merkmal, phase: "laeuft", grund: "",
      texte: { laeuft: "Wird gespeichert …", ok: "✓ Gespeichert", fehler: "✗ Nicht gespeichert", ...texte },
    };
    this.stand = s;
    this.anwenden();
    const beginn = Date.now();
    let ergebnis;
    let grund = "";
    try {
      ergebnis = await arbeit();
    } catch (e) {
      ergebnis = false;
      grund = String(e?.message || e || "");
    }
    if (ergebnis === null && !grund) {
      if (this.stand === s) this.beenden();
      return null;
    }
    if (typeof ergebnis === "string") grund = ergebnis;
    const ok = ergebnis !== false && typeof ergebnis !== "string" && !grund;
    const rest = 450 - (Date.now() - beginn); // „Wird gespeichert …“ kurz sichtbar lassen
    if (rest > 0) await new Promise((fertig) => setTimeout(fertig, rest));
    if (this.stand !== s) return ergebnis;
    s.phase = ok ? "ok" : "fehler";
    s.grund = ok ? "" : grund;
    this.anwenden();
    clearTimeout(this.uhr);
    this.uhr = setTimeout(() => {
      if (this.stand === s) this.beenden();
    }, ok ? 2500 : 6000);
    return ergebnis;
  }

  anwenden() {
    const s = this.stand;
    if (!s || !this.wurzel) return;
    this.beobachter?.disconnect();
    try {
      for (const k of this.wurzel.querySelectorAll("button")) {
        const merk = k._pebsSp ? k._pebsSp.merkmal : PebsSpeichern.merkmal(k);
        if (merk === s.merkmal) this.zeigen(k, s);
      }
    } finally {
      this.beobachter?.observe(this.wurzel, { childList: true, subtree: true });
    }
  }

  zeigen(k, s) {
    if (!k._pebsSp) {
      k._pebsSp = { merkmal: s.merkmal, html: k.innerHTML, text: (k.textContent || "").trim(), phase: "" };
      this.geaendert.add(k);
    }
    if (k._pebsSp.phase === s.phase) return;
    k._pebsSp.phase = s.phase;
    k.classList.remove("pebs-sp-laeuft", "pebs-sp-ok", "pebs-sp-fehler");
    k.classList.add(`pebs-sp-${s.phase}`);
    k.textContent = s.texte[s.phase];
    if (s.phase === "laeuft") k.setAttribute("aria-busy", "true");
    else k.removeAttribute("aria-busy");
    // Liegt der Knopf nach dem Neuzeichnen in einem zugeklappten Bereich, steht der Stand an dessen Überschrift
    let zu = null;
    for (let el = k.parentElement; el && el !== this.wurzel; el = el.parentElement) {
      if (el.tagName === "DETAILS" && !el.open) zu = el;
    }
    const ueberschrift = zu && zu.querySelector(":scope > summary");
    k._pebsSpMarke?.remove();
    k._pebsSpMarke = null;
    if (ueberschrift) {
      const m = document.createElement("span");
      m.className = `pebs-sp-marke pebs-sp-${s.phase}`;
      m.textContent = s.texte[s.phase];
      ueberschrift.appendChild(m);
      k._pebsSpMarke = m;
    }
    k._pebsSpGrund?.remove();
    if (s.phase === "fehler" && s.grund) {
      const g = document.createElement("span");
      g.className = "pebs-sp-grund";
      g.setAttribute("role", "alert");
      g.textContent = s.grund;
      if (k.parentElement) k.parentElement.appendChild(g); // unter die Knopfreihe, nicht zwischen die Knöpfe
      else k.insertAdjacentElement("afterend", g);
      k._pebsSpGrund = g;
    }
  }

  beenden() {
    clearTimeout(this.uhr);
    this.stand = null;
    this.beobachter?.disconnect();
    for (const k of this.geaendert) {
      k._pebsSpGrund?.remove();
      k._pebsSpMarke?.remove();
      if (k.isConnected && k._pebsSp) {
        k.innerHTML = k._pebsSp.html;
        k.classList.remove("pebs-sp-laeuft", "pebs-sp-ok", "pebs-sp-fehler");
        k.removeAttribute("aria-busy");
      }
      delete k._pebsSp;
      delete k._pebsSpGrund;
      delete k._pebsSpMarke;
    }
    this.geaendert.clear();
  }
}
PebsSpeichern.STIL = `
  .pebs-sp-laeuft { pointer-events:none; cursor:progress; animation:pebs-sp-blinken .9s ease-in-out infinite; }
  .pebs-sp-ok { background:var(--success-color, #43a047) !important; border-color:var(--success-color, #43a047) !important; color:#fff !important; }
  .pebs-sp-fehler { background:var(--error-color, #db4437) !important; border-color:var(--error-color, #db4437) !important; color:#fff !important; }
  .pebs-sp-marke { display:inline-block; margin-left:8px; padding:1px 8px; border-radius:10px; font-size:.78rem; font-weight:600; vertical-align:middle; }
  .pebs-sp-grund { display:block; flex-basis:100%; margin-top:4px; color:var(--error-color, #db4437); font-size:.8rem; line-height:1.3; }
  @keyframes pebs-sp-blinken { 50% { opacity:.35; } }
  @media (prefers-reduced-motion: reduce) { .pebs-sp-laeuft { animation:none; opacity:.6; } }
`;

// ------------------------------------------------------------------ Animierter Aktualisieren-Knopf (gleich in allen peBs-Karten)
// Knöpfe, die Daten neu holen, tragen data-pebs-ak. Gedrückt dreht sich das ⟳, ein Lichtstreifen läuft über den Knopf und
// dort steht „Wird aktualisiert …“; danach steht kurz „Aktualisiert“ mit ✓ (grün) oder „Nicht aktualisiert“ (rot, Grund
// darunter). Läuft eine Aktualisierung im Hintergrund (Zeitplan, anderes Gerät), setzt die Karte data-pebs-ak="laeuft" –
// dann dreht sich der Knopf ebenso (ohne ✓ am Ende). Der Zustand hängt am Merkmal des Knopfs (Aktion,
// Kennung, Beschriftung) und übersteht das Neuzeichnen der Karte; die Drehung läuft dabei ohne Sprung weiter. Eigene
// Texte: data-pebs-ak-text="Wird eingelesen …|Eingelesen|Nicht eingelesen" am Knopf oder optionen beim Drücken.
// Einbinden: PebsAktualisieren.anbinden(shadowRoot) – auch für Fenster mit eigener Wurzel; mehrfaches Anbinden schadet nicht.
// Drücken: PebsAktualisieren.anbinden(wurzel).aktualisieren(knopf, arbeit, optionen). arbeit() meldet: false = nicht
// aktualisiert, Text = nicht aktualisiert mit Grund, Fehler werfen = nicht aktualisiert mit Fehlertext, null = abgebrochen
// (keine Anzeige), alles andere = aktualisiert. optionen: { laeuft, ok, fehler } ersetzt die Texte; warten (ms, Standard
// 15 s): so lange weiterdrehen, wie die Karte den Knopf danach noch als laufend zeigt.
class PebsAktualisieren {
  static anbinden(wurzel) {
    if (!wurzel) return null;
    let a = PebsAktualisieren.gebunden.get(wurzel);
    if (!a) {
      a = new PebsAktualisieren(wurzel);
      PebsAktualisieren.gebunden.set(wurzel, a);
    }
    return a;
  }

  constructor(wurzel) {
    this.wurzel = wurzel;
    this.staende = new Map(); // Merkmal → { phase, beginn, texte, grund }
    this.extern = new Map(); // Merkmal → Beginn einer Aktualisierung, die die Karte als laufend zeigt
    this.geaendert = new Set();
    try {
      const blatt = new CSSStyleSheet();
      blatt.replaceSync(PebsAktualisieren.STIL);
      wurzel.adoptedStyleSheets = [...wurzel.adoptedStyleSheets, blatt];
    } catch (e) {
      /* ohne eigenen Stil: nur Symbol und Text wechseln */
    }
    this.beobachter = typeof MutationObserver === "undefined" ? null : new MutationObserver(() => this.anwenden());
    this.anwenden();
  }

  static merkmal(knopf) {
    if (knopf._pebsAk) return knopf._pebsAk.merkmal;
    const attr = (el) => [...el.attributes]
      .filter((a) => /^(data-|id$|name$|value$|type$)/.test(a.name) && !a.name.startsWith("data-pebs-"))
      .map((a) => `${a.name}=${a.value}`).join(",");
    const teile = [`${knopf.tagName}[${attr(knopf)}]`];
    for (let el = knopf.parentElement; el; el = el.parentElement) {
      const d = el.dataset || {};
      if (d.id || d.key || d.uid) {
        teile.push(`${el.tagName}[${d.id || ""},${d.key || ""},${d.uid || ""}]`);
        break;
      }
    }
    teile.push((knopf.textContent || "").trim());
    return teile.join("|");
  }

  static texte(knopf, s) {
    const [laeuft, ok, fehler] = String(knopf.getAttribute("data-pebs-ak-text") || "").split("|");
    const eigen = Object.fromEntries(Object.entries({ laeuft, ok, fehler }).filter(([, t]) => t));
    return { ...PebsAktualisieren.TEXTE, ...eigen, ...(s ? s.texte : {}) };
  }

  // Zeigt die Karte den Knopf (nach dem Neuzeichnen) als laufend?
  laeuftExtern(merkmal) {
    if (typeof this.wurzel.querySelectorAll !== "function") return false;
    return [...this.wurzel.querySelectorAll('[data-pebs-ak="laeuft"]')].some((k) => PebsAktualisieren.merkmal(k) === merkmal);
  }

  // arbeit ausführen und den Stand am Knopf zeigen
  async aktualisieren(knopf, arbeit, optionen = {}) {
    if (!knopf || !knopf.isConnected) return arbeit();
    if (!knopf.hasAttribute("data-pebs-ak")) knopf.setAttribute("data-pebs-ak", "");
    const merkmal = PebsAktualisieren.merkmal(knopf);
    const alt = this.staende.get(merkmal);
    if (alt && alt.phase === "laeuft") return undefined; // läuft schon
    clearTimeout(alt?.uhr);
    const { warten = 15000, ...texte } = optionen || {};
    const s = { merkmal, phase: "laeuft", beginn: this.extern.get(merkmal) ?? Date.now(), grund: "", texte };
    this.staende.set(merkmal, s);
    this.anwenden();
    const start = Date.now();
    let ergebnis;
    let grund = "";
    try {
      ergebnis = await arbeit();
    } catch (e) {
      ergebnis = false;
      grund = String(e?.message || e || "");
    }
    if (ergebnis === null && !grund) {
      if (this.staende.get(merkmal) === s) this.loesen(merkmal);
      return null;
    }
    if (typeof ergebnis === "string") grund = ergebnis;
    const ok = ergebnis !== false && typeof ergebnis !== "string" && !grund;
    const rest = 1000 - (Date.now() - start); // mindestens eine Umdrehung – man sieht, dass der Druck ankam
    if (rest > 0) await new Promise((fertig) => setTimeout(fertig, rest));
    // Zeigt die Karte noch „läuft“ (Arbeit im Hintergrund), weiterdrehen, bis sie fertig meldet
    const bis = Date.now() + warten;
    while (ok && this.staende.get(merkmal) === s && Date.now() < bis && this.laeuftExtern(merkmal)) {
      await new Promise((fertig) => setTimeout(fertig, 250));
    }
    if (this.staende.get(merkmal) !== s) return ergebnis;
    this.extern.delete(merkmal); // das ✓ kommt von hier, nicht noch einmal vom Ende im Hintergrund
    s.phase = ok ? "ok" : "fehler";
    s.grund = ok ? "" : grund;
    this.anwenden();
    s.uhr = setTimeout(() => {
      if (this.staende.get(merkmal) === s) this.loesen(merkmal);
    }, ok ? 2200 : 6000);
    return ergebnis;
  }

  loesen(merkmal) {
    clearTimeout(this.staende.get(merkmal)?.uhr);
    this.staende.delete(merkmal);
    this.anwenden();
  }

  anwenden() {
    if (!this.wurzel || typeof this.wurzel.querySelectorAll !== "function") return;
    this.beobachter?.disconnect();
    try {
      const jetzt = Date.now();
      const knoepfe = [...this.wurzel.querySelectorAll("[data-pebs-ak]")];
      const gesehen = new Map(); // Merkmal → läuft laut Karte
      for (const k of knoepfe) {
        const m = PebsAktualisieren.merkmal(k);
        gesehen.set(m, gesehen.get(m) || k.getAttribute("data-pebs-ak") === "laeuft");
      }
      // Lauf im Hintergrund zu Ende (oder Knopf nicht mehr zu sehen): einfach wieder normal – das ✓ gibt es nur nach dem Drücken
      for (const m of this.extern.keys()) {
        if (!gesehen.get(m)) this.extern.delete(m);
      }
      for (const [m, laeuft] of gesehen) {
        if (laeuft && !this.extern.has(m)) this.extern.set(m, this.staende.get(m)?.beginn ?? jetzt);
      }
      for (const k of this.geaendert) {
        if (!k.isConnected) {
          k._pebsAkGrund?.remove();
          this.geaendert.delete(k);
        }
      }
      for (const k of knoepfe) {
        const m = PebsAktualisieren.merkmal(k);
        const s = this.staende.get(m);
        const phase = s ? s.phase : this.extern.has(m) ? "laeuft" : "";
        this.zeigen(k, phase, s, s?.beginn ?? this.extern.get(m) ?? jetzt);
      }
    } finally {
      this.beobachter?.observe(this.wurzel, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-pebs-ak"] });
    }
  }

  zeigen(k, phase, s, beginn) {
    if (!phase) {
      if (k._pebsAk) this.zuruecksetzen(k);
      return;
    }
    const grund = phase === "fehler" && s ? s.grund : "";
    if (!k._pebsAk) {
      k._pebsAk = {
        merkmal: PebsAktualisieren.merkmal(k), html: k.innerHTML, phase: "", grund: "",
        titel: k.getAttribute("title"), aria: k.getAttribute("aria-label"),
      };
      this.geaendert.add(k);
    }
    if (k._pebsAk.phase === phase && k._pebsAk.grund === grund) return;
    if (phase === "laeuft" && k._pebsAk.phase !== "laeuft") {
      k.style.setProperty("--pebs-ak-phase", `-${(Date.now() - beginn) % 1000}ms`); // Drehung ohne Sprung fortsetzen
    }
    k._pebsAk.phase = phase;
    k._pebsAk.grund = grund;
    const texte = PebsAktualisieren.texte(k, s);
    const vorlage = document.createElement("template");
    vorlage.innerHTML = k._pebsAk.html;
    const inhalt = vorlage.content;
    const symbol = { laeuft: "mdi:refresh", ok: "mdi:check", fehler: "mdi:alert-circle-outline" }[phase];
    let ikon = inhalt.querySelector("ha-icon");
    if (!ikon) {
      ikon = document.createElement("ha-icon");
      const anderes = inhalt.querySelector("ha-svg-icon, svg");
      if (anderes) anderes.replaceWith(ikon);
      else inhalt.prepend(ikon);
    }
    ikon.setAttribute("icon", symbol);
    ikon.classList.add("pebs-ak-ikon");
    // Beschriftung: der erste Text außerhalb des Symbols bekommt den neuen Text (Leerzeichen davor und danach bleiben),
    // weitere Texte werden leer
    let beschriftet = false;
    const gang = document.createTreeWalker(inhalt, NodeFilter.SHOW_TEXT);
    for (let t = gang.nextNode(); t; t = gang.nextNode()) {
      if (ikon.contains(t) || !t.nodeValue.trim()) continue;
      const [, vor, , nach] = t.nodeValue.match(/^(\s*)([\s\S]*?)(\s*)$/);
      t.nodeValue = beschriftet ? "" : vor + texte[phase] + nach;
      beschriftet = true;
    }
    k.replaceChildren(inhalt);
    k.classList.remove("pebs-ak-laeuft", "pebs-ak-ok", "pebs-ak-fehler");
    k.classList.add(`pebs-ak-${phase}`);
    k.classList.toggle("pebs-ak-rund", !beschriftet);
    if (phase === "laeuft") k.setAttribute("aria-busy", "true");
    else k.removeAttribute("aria-busy");
    const titel = grund ? `${texte[phase]}: ${grund}` : texte[phase];
    k.setAttribute("title", titel);
    if (!beschriftet) k.setAttribute("aria-label", titel);
    k._pebsAkGrund?.remove();
    k._pebsAkGrund = null;
    if (grund && beschriftet) {
      const g = document.createElement("span");
      g.className = "pebs-ak-grund";
      g.setAttribute("role", "alert");
      g.textContent = grund;
      if (k.parentElement) k.parentElement.appendChild(g); // unter die Knopfreihe, nicht zwischen die Knöpfe
      else k.insertAdjacentElement("afterend", g);
      k._pebsAkGrund = g;
    }
  }

  zuruecksetzen(k) {
    const a = k._pebsAk;
    k._pebsAkGrund?.remove();
    k.innerHTML = a.html;
    k.classList.remove("pebs-ak-laeuft", "pebs-ak-ok", "pebs-ak-fehler", "pebs-ak-rund");
    k.removeAttribute("aria-busy");
    k.style.removeProperty("--pebs-ak-phase");
    if (a.titel === null) k.removeAttribute("title");
    else k.setAttribute("title", a.titel);
    if (a.aria === null) k.removeAttribute("aria-label");
    else k.setAttribute("aria-label", a.aria);
    delete k._pebsAk;
    delete k._pebsAkGrund;
    this.geaendert.delete(k);
  }
}
PebsAktualisieren.gebunden = new WeakMap();
PebsAktualisieren.TEXTE = { laeuft: "Wird aktualisiert …", ok: "Aktualisiert", fehler: "Nicht aktualisiert" };
PebsAktualisieren.STIL = `
  [data-pebs-ak] { transition:transform .12s ease, background-color .25s ease, border-color .25s ease, color .25s ease; }
  [data-pebs-ak]:active { transform:scale(.94); }
  [data-pebs-ak] ha-icon { display:inline-flex; transition:transform .45s ease; }
  @media (hover: hover) {
    [data-pebs-ak]:not(.pebs-ak-laeuft, .pebs-ak-ok, .pebs-ak-fehler, :disabled):hover ha-icon { transform:rotate(180deg); }
  }
  .pebs-ak-laeuft, .pebs-ak-ok, .pebs-ak-fehler { position:relative; overflow:hidden; opacity:1 !important; }
  .pebs-ak-laeuft { pointer-events:none; cursor:progress; }
  .pebs-ak-laeuft .pebs-ak-ikon { animation:pebs-ak-drehen 1s linear infinite; animation-delay:var(--pebs-ak-phase, 0ms); }
  .pebs-ak-laeuft:not(.pebs-ak-rund)::after {
    content:""; position:absolute; inset:0; border-radius:inherit; pointer-events:none;
    background:linear-gradient(105deg, transparent 30%, rgba(255,255,255,.5) 50%, transparent 70%) no-repeat;
    background:linear-gradient(105deg, transparent 30%, color-mix(in srgb, currentColor 40%, transparent) 50%, transparent 70%) no-repeat;
    background-size:250% 100%; animation:pebs-ak-streifen 1.4s ease-in-out infinite;
  }
  .pebs-ak-laeuft.pebs-ak-rund { color:var(--primary-color, #03a9f4) !important; animation:pebs-ak-puls 1.2s ease-out infinite; }
  .pebs-ak-ok { background:var(--success-color, #43a047) !important; border-color:var(--success-color, #43a047) !important; color:#fff !important; }
  .pebs-ak-fehler { background:var(--error-color, #db4437) !important; border-color:var(--error-color, #db4437) !important; color:#fff !important;
    animation:pebs-ak-wackeln .45s ease-in-out; }
  .pebs-ak-ok .pebs-ak-ikon { animation:pebs-ak-hupf .5s cubic-bezier(.3, 1.6, .5, 1) both; }
  .pebs-ak-grund { display:block; flex-basis:100%; margin-top:4px; color:var(--error-color, #db4437); font-size:.8rem; line-height:1.3; }
  @keyframes pebs-ak-drehen { to { transform:rotate(360deg); } }
  @keyframes pebs-ak-streifen { from { background-position:130% 0; } to { background-position:-30% 0; } }
  @keyframes pebs-ak-puls {
    from { box-shadow:0 0 0 0 rgba(3, 169, 244, .45); box-shadow:0 0 0 0 color-mix(in srgb, var(--primary-color, #03a9f4) 45%, transparent); }
    to { box-shadow:0 0 0 10px rgba(3, 169, 244, 0); box-shadow:0 0 0 10px color-mix(in srgb, var(--primary-color, #03a9f4) 0%, transparent); }
  }
  @keyframes pebs-ak-hupf { from { transform:scale(.2) rotate(-120deg); opacity:0; } to { transform:none; opacity:1; } }
  @keyframes pebs-ak-wackeln { 20%, 60% { transform:translateX(-3px); } 40%, 80% { transform:translateX(3px); } }
  @media (prefers-reduced-motion: reduce) {
    .pebs-ak-laeuft .pebs-ak-ikon { animation-duration:2.5s; }
    .pebs-ak-laeuft::after, .pebs-ak-laeuft.pebs-ak-rund, .pebs-ak-ok .pebs-ak-ikon, .pebs-ak-fehler { animation:none; }
  }
`;

// ------------------------------------------------------------------ Zeile „Zuletzt aktualisiert“ (gleich in allen peBs-Karten)
// Steht neben jedem Aktualisieren-Knopf: immer mit Datum und Uhrzeit, z. B. „Zuletzt aktualisiert: 27.12.2026, 17:13 Uhr“.
// zeit: ISO-Text, Millisekunden oder leer (dann „noch nie“). Reiner Text ohne HTML.
const pebsStand = (zeit) => {
  const d = new Date(typeof zeit === "string" ? zeit.trim().replace(/^(\d{4}-\d{2}-\d{2}) (?=\d)/, "$1T") : zeit || NaN);
  if (Number.isNaN(d.getTime())) return "Zuletzt aktualisiert: noch nie";
  const z = (n) => String(n).padStart(2, "0");
  return `Zuletzt aktualisiert: ${z(d.getDate())}.${z(d.getMonth() + 1)}.${d.getFullYear()}, ${z(d.getHours())}:${z(d.getMinutes())} Uhr`;
};
// ------------------------------------------------------------------ Ende „Animierter Aktualisieren-Knopf“

// ------------------------------------------------------------------ ✕ zum Leeren (gleich in allen peBs-Karten)
// Jedes Eingabe- und Suchfeld (Text, Zahl, Suche, E-Mail, Telefon, Passwort, mehrzeilig) zeigt rechts ein ✕, sobald etwas
// drinsteht: in Suchfeldern immer, in den anderen Feldern, solange man darin schreibt (am Rechner auch beim Darüberfahren).
// Ein Tipp aufs ✕ leert das Feld und meldet das der Karte wie getippt: „input“ sofort, „change“ beim Verlassen des Felds –
// oder sofort, wenn das Feld nicht ausgewählt war. Ein Suchfeld, das nicht ausgewählt war, wird dabei nicht ausgewählt
// (am Handy geht keine Tastatur auf). Strg+Z direkt danach holt den Text zurück. Am Aufbau der Karte ändert sich nichts:
// Das ✕ ist ein Hintergrundbild im Feld, ein Tipp in seinen Bereich wird abgefangen. Ohne ✕ bleiben Datum und Uhrzeit,
// schreibgeschützte Felder und Felder mit data-pebs-x="aus" (z. B. mit eigenem Knopf zum Leeren).
// Einbinden: PebsLeeren.anbinden(shadowRoot) – auch für Fenster mit eigener Wurzel; mehrfaches Anbinden schadet nicht.
class PebsLeeren {
  static anbinden(wurzel) {
    if (!wurzel) return null;
    let l = PebsLeeren.gebunden.get(wurzel);
    if (!l) {
      l = new PebsLeeren(wurzel);
      PebsLeeren.gebunden.set(wurzel, l);
    }
    return l;
  }

  constructor(wurzel) {
    this.wurzel = wurzel;
    this.treffer = null;
    this.ueber = null;
    try {
      const blatt = new CSSStyleSheet();
      blatt.replaceSync(PebsLeeren.stil());
      wurzel.adoptedStyleSheets = [...(wurzel.adoptedStyleSheets || []), blatt];
    } catch (e) {
      return; // ältere Browser oder Tests ohne echtes DOM: ohne ✕
    }
    if (typeof wurzel.addEventListener !== "function") return;
    this.markieren(wurzel);
    if (typeof MutationObserver !== "undefined") {
      new MutationObserver((liste) => {
        for (const m of liste) for (const n of m.addedNodes) if (n.nodeType === 1) this.markieren(n);
      }).observe(wurzel, { childList: true, subtree: true });
    }
    const an = (art, f) => wurzel.addEventListener(art, f, true);
    an("pointerdown", (e) => this.runter(e));
    an("mousedown", (e) => {
      // Ohne frisches pointerdown hier prüfen: Am Handy schluckt der Griff zum Vergrößern niedriger Textfelder (unten rechts,
      // für Finger größer) die Berührung, nur mousedown und click kommen an (seit 28.12.2026).
      const t = this.treffer;
      if (!t || t.el !== e.target || Date.now() - t.zeit > 2500) this.runter(e);
      if (this.treffer && this.treffer.el === e.target) e.preventDefault(); // Fokus und Einfügemarke bleiben, wo sie sind
    });
    an("click", (e) => this.klick(e));
    an("pointerover", (e) => {
      if (e.pointerType === "mouse") this.breite(e.target);
    });
    an("pointermove", (e) => this.zeiger(e));
    an("pointerout", (e) => {
      if (e.target === this.ueber) this.zeiger(null);
    });
    an("focusin", (e) => this.breite(e.target));
    an("focusout", (e) => this.verlassen(e.target));
    an("input", (e) => {
      if (e.isTrusted && e.target) delete e.target._pebsLeerAlt; // danach selbst getippt: Strg+Z wie gewohnt
      if (e.target && e.target.localName === "textarea") this.breite(e.target); // Rollbalken kann dazukommen
    });
    an("change", (e) => {
      if (e.target) delete e.target._pebsLeerOffen;
    });
    an("keydown", (e) => this.taste(e));
  }

  static feld(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.localName === "textarea") return true;
    return el.localName === "input" && PebsLeeren.TYPEN.includes(el.type);
  }

  static suche(el) {
    if (el.type === "search" || el.getAttribute("role") === "searchbox") return true;
    const d = el.dataset ? Object.values(el.dataset) : [];
    const text = [el.name, el.getAttribute("class"), el.getAttribute("aria-label"), el.getAttribute("placeholder"), ...d].join(" ");
    return /such|search|filter/i.test(text);
  }

  // Felder kennzeichnen; ohne Platzhalter bekommen sie einen leeren, damit :placeholder-shown „leer“ anzeigt
  markieren(knoten) {
    const liste = PebsLeeren.feld(knoten) ? [knoten] : knoten.querySelectorAll ? knoten.querySelectorAll("input, textarea") : [];
    for (const el of liste) {
      if (!PebsLeeren.feld(el) || el.hasAttribute("data-pebs-x")) continue;
      const suche = PebsLeeren.suche(el);
      el.setAttribute("data-pebs-x", suche ? "suche" : "");
      if (!(el.getAttribute("placeholder") || "").trim()) el.setAttribute("placeholder", " ");
      if (suche && el.isConnected) this.breite(el);
    }
  }

  aktiv(el) {
    const a = el && el.getAttribute("data-pebs-x");
    return a !== null && a !== undefined && a !== "aus";
  }

  // Schmale Felder bekommen ein kleineres ✕; in mehrzeiligen Feldern rückt es links neben den Rollbalken
  breite(el) {
    if (!PebsLeeren.feld(el) || !this.aktiv(el)) return;
    if (el.localName === "textarea") {
      const st = getComputedStyle(el);
      const rb = el.offsetWidth - el.clientWidth - (parseFloat(st.borderLeftWidth) || 0) - (parseFloat(st.borderRightWidth) || 0);
      const neu = rb > 0 ? `${rb}px` : "";
      if (el.style.getPropertyValue("--pebs-x-rb") !== neu) {
        if (neu) el.style.setProperty("--pebs-x-rb", neu);
        else el.style.removeProperty("--pebs-x-rb");
      }
      return;
    }
    const w = el.offsetWidth;
    if (w) el.toggleAttribute("data-pebs-x-eng", w < 110);
  }

  leer(el) {
    try {
      return el.matches(":placeholder-shown");
    } catch (e) {
      return !el.value;
    }
  }

  // Ist das ✕ gerade zu sehen?
  sichtbar(el, e) {
    if (!this.aktiv(el) || el.readOnly || el.disabled || this.leer(el)) return false;
    if (el.getAttribute("data-pebs-x") === "suche" || this.wurzel.activeElement === el) return true;
    if (!e || e.pointerType !== "mouse") return false;
    try {
      return matchMedia("(any-hover: hover)").matches;
    } catch (x) {
      return true;
    }
  }

  // Liegt der Zeiger auf dem ✕? Rechts im Feld, bei mehrzeiligen Feldern oben rechts
  imX(el, e) {
    const r = el.getBoundingClientRect();
    if (!r.width) return false;
    const st = getComputedStyle(el);
    const rechts = el.localName === "textarea" // mehrzeilig: links vom Rollbalken
      ? r.left + (parseFloat(st.borderLeftWidth) || 0) + el.clientWidth
      : r.right - (parseFloat(st.borderRightWidth) || 0);
    const breite = el.hasAttribute("data-pebs-x-eng") ? 26 : 34;
    if (e.clientX < rechts - breite || e.clientX > rechts + 1) return false;
    if (el.localName === "textarea") return e.clientY <= r.top + (parseFloat(st.borderTopWidth) || 0) + 34;
    return true;
  }

  runter(e) {
    this.treffer = null;
    const el = e.target;
    if (e.button || !PebsLeeren.feld(el) || !this.sichtbar(el, e) || !this.imX(el, e)) return;
    this.treffer = { el, fokus: this.wurzel.activeElement === el, zeit: Date.now() };
  }

  klick(e) {
    const t = this.treffer;
    this.treffer = null;
    if (!t || t.el !== e.target || e.button || Date.now() - t.zeit > 2500 || !this.imX(t.el, e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.leeren(t.el, t.fokus);
  }

  leeren(el, fokus) {
    el._pebsLeerAlt = el.value;
    el.value = "";
    this.melden(el, fokus);
    if (fokus && !el.isConnected) this.wiederfinden(el); // die Karte hat das Feld neu gezeichnet: dort weiterschreiben
  }

  // input sofort; change beim Verlassen des Felds wie beim Tippen – oder sofort, wenn es nicht ausgewählt ist
  melden(el, fokus) {
    let ereignis;
    try {
      ereignis = new InputEvent("input", { bubbles: true, composed: true, inputType: "deleteContentBackward" });
    } catch (x) {
      ereignis = new Event("input", { bubbles: true, composed: true });
    }
    el.dispatchEvent(ereignis);
    if (fokus && el.isConnected && this.wurzel.activeElement === el) el._pebsLeerOffen = true;
    else el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  verlassen(el) {
    if (!el || !el._pebsLeerOffen) return;
    delete el._pebsLeerOffen;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  wiederfinden(alt) {
    const merkmal = (el) => [el.localName, el.type, el.name, el.getAttribute("class"),
      ...[...el.attributes].filter((a) => a.name.startsWith("data-") && !a.name.startsWith("data-pebs-x")).map((a) => `${a.name}=${a.value}`)].join("|");
    const m = merkmal(alt);
    const gleich = [...this.wurzel.querySelectorAll("input, textarea")].filter((el) => merkmal(el) === m);
    if (gleich.length === 1) {
      try {
        gleich[0].focus({ preventScroll: true });
      } catch (x) {
        /* nichts */
      }
    }
  }

  // Strg+Z gleich nach dem Leeren holt den Text zurück
  taste(e) {
    const el = e.target;
    if (!el || el._pebsLeerAlt === undefined || el.value !== "") return;
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || String(e.key).toLowerCase() !== "z") return;
    e.preventDefault();
    const alt = el._pebsLeerAlt;
    delete el._pebsLeerAlt;
    el.value = alt;
    const offen = el._pebsLeerOffen;
    delete el._pebsLeerOffen;
    el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    if (!offen) el.dispatchEvent(new Event("change", { bubbles: true })); // war das Leeren schon gemeldet, auch das Zurückholen
  }

  // Maus über dem ✕: Hand als Zeiger, ✕ dunkler
  zeiger(e) {
    const el = e && e.pointerType === "mouse" && PebsLeeren.feld(e.target) && this.sichtbar(e.target, e) && this.imX(e.target, e)
      ? e.target : null;
    if (el === this.ueber) return;
    if (this.ueber) this.ueber.removeAttribute("data-pebs-x-ueber");
    this.ueber = el;
    if (el) el.setAttribute("data-pebs-x-ueber", "");
  }

  static stil() {
    const bild = (deckung) => `url("data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><circle cx='12' cy='12' r='10' fill='#7a7a7a' fill-opacity='${deckung}'/>`
      + "<path d='M8.2 8.2l7.6 7.6M15.8 8.2l-7.6 7.6' stroke='#fff' stroke-width='2.2' stroke-linecap='round'/></svg>")}")`;
    const v = '[data-pebs-x]:not([data-pebs-x="aus"]):not(:placeholder-shown):read-write';
    const zu = (z) => [`${v}:is(:focus, [data-pebs-x="suche"])${z}`];
    const ueber = (z) => [`${v}:hover${z}`];
    const regel = (sel, inhalt) => `${sel.join(", ")} { ${inhalt} }`;
    const an = `padding-right:30px !important; background-image:${bild(0.6)} !important; background-repeat:no-repeat !important;
      background-size:18px 18px !important; background-position:right 7px center !important; background-origin:padding-box !important;`;
    const eng = "padding-right:24px !important; background-size:15px 15px !important; background-position:right 5px center !important;";
    const oben = "background-position:right calc(7px + var(--pebs-x-rb, 0px)) top 7px !important;";
    const ohneDreher = "-webkit-appearance:none; appearance:none; margin:0;";
    return `
      ${regel(zu(""), an)}
      ${regel(zu("[data-pebs-x-eng]"), eng)}
      ${regel(zu("").map((s) => `textarea${s}`), oben)}
      ${regel(zu("[data-pebs-x-eng]").map((s) => `input[type="number"]${s}::-webkit-inner-spin-button`), ohneDreher)}
      @media (any-hover: hover) {
        ${regel(ueber(""), an)}
        ${regel(ueber("[data-pebs-x-eng]"), eng)}
        ${regel(ueber("").map((s) => `textarea${s}`), oben)}
        ${regel(ueber("[data-pebs-x-eng]").map((s) => `input[type="number"]${s}::-webkit-inner-spin-button`), ohneDreher)}
        ${v}[data-pebs-x-ueber] { cursor:pointer !important; background-image:${bild(0.9)} !important; }
      }
      textarea[data-pebs-x]:not([data-pebs-x="aus"]):read-write { padding-right:30px !important; }
      input[type="search"][data-pebs-x]:not([data-pebs-x="aus"])::-webkit-search-cancel-button { -webkit-appearance:none; appearance:none; display:none; }
    `;
  }
}
PebsLeeren.TYPEN = ["text", "search", "number", "email", "url", "tel", "password"];
PebsLeeren.gebunden = new WeakMap();
// ------------------------------------------------------------------ Ende „✕ zum Leeren“

// ------------------------------------------------------------------ Markieren und kopieren (gleich in allen peBs-Karten)
// Home Assistant sperrt im Dashboard das Markieren (hui-root: user-select:none). Der Baustein macht Texte und Zahlen der
// Karte wieder markierbar (am Handy lange drücken, am Rechner ziehen oder doppelklicken); Knöpfe, Reiter und Schalter
// bleiben ausgenommen. Solange etwas markiert oder ein Zettel offen ist, hält halten() das Neuzeichnen an und holt es
// danach nach. Der Klick am Ende einer Markierung löst nichts aus. In Diagrammen öffnet ein Tipp auf einen Teil mit
// data-tip (HTML) oder SVG-<title> einen Zettel mit den Werten: Er bleibt stehen, bis woanders getippt wird, lässt sich
// markieren und kopiert mit „Kopieren“ alles. zeigen(html|{text}, ereignis, element[, behaelter]) öffnet ihn auch für eigene Tooltips.
// Optionen: nurIn = nur diese Teile markierbar, tips = eigene Tooltips der Karte (bei offenem Zettel ausgeblendet),
// aktionen = weitere Teile, die selbst etwas tun (dort kein Zettel), titel = auch der Hinweistext (title) von HTML-Teilen.
class PebsMarkieren {
  constructor(wurzel, optionen = {}) {
    this.wurzel = wurzel;
    this.opt = optionen;
    this.wartet = new Map(); // aufgeschobenes Neuzeichnen, je Aufruf nur das letzte
    this.zettelEl = null;
    this.tippsBlatt = null;
    try {
      const blatt = new CSSStyleSheet();
      blatt.replaceSync(PebsMarkieren.stil(optionen));
      const neu = [blatt];
      if (optionen.tips) {
        this.tippsBlatt = new CSSStyleSheet();
        this.tippsBlatt.replaceSync(`${optionen.tips} { visibility:hidden !important; }`);
        this.tippsBlatt.disabled = true;
        neu.push(this.tippsBlatt);
      }
      wurzel.adoptedStyleSheets = [...(wurzel.adoptedStyleSheets || []), ...neu];
    } catch (e) {
      /* ältere Browser: ohne eigenen Stil */
    }
    if (!wurzel || typeof wurzel.addEventListener !== "function") return; // ohne echtes DOM (Tests)
    wurzel.addEventListener("pointerdown", (e) => this._runter(e), true);
    wurzel.addEventListener("click", (e) => this._klickVorher(e), true);
    wurzel.addEventListener("click", (e) => this._klickNachher(e));
    PebsMarkieren.global();
  }

  static stil(o) {
    return `${o.nurIn || ":host"} { -webkit-user-select:text; user-select:text; -webkit-touch-callout:default; }
    ${PebsMarkieren.NICHT_MARKIERBAR} { -webkit-user-select:none; user-select:none; }
    input, textarea, [contenteditable]:not([contenteditable="false"]) { -webkit-user-select:text; user-select:text; }
    .pebs-mk-zettel { position:absolute; z-index:30; box-sizing:border-box; min-width:130px; max-width:min(300px, calc(100% - 8px));
      padding:8px 10px 6px; border-radius:10px; border:1px solid var(--divider-color, #ddd); text-align:left; white-space:normal;
      background:var(--card-background-color, var(--ha-card-background, #fff)); color:var(--primary-text-color, #212121);
      box-shadow:0 4px 14px rgba(0,0,0,.22); font-size:.82rem; line-height:1.4; font-weight:normal; letter-spacing:normal;
      -webkit-user-select:text; user-select:text; pointer-events:auto; cursor:auto; }
    .pebs-mk-inhalt { overflow-wrap:anywhere; }
    .pebs-mk-inhalt.pebs-mk-text { white-space:pre-line; }
    .pebs-mk-leiste { display:flex; justify-content:flex-end; gap:6px; margin-top:6px; }
    .pebs-mk-zettel button { all:unset; display:inline-flex; align-items:center; box-sizing:border-box; padding:3px 10px; min-height:26px;
      border-radius:13px; border:1px solid var(--divider-color, #ddd); font:inherit; font-size:.78rem; line-height:1.2;
      color:var(--primary-color, #03a9f4); background:transparent; cursor:pointer; -webkit-user-select:none; user-select:none; }
    .pebs-mk-zettel button:focus-visible { outline:2px solid var(--primary-color, #03a9f4); outline-offset:1px; }
    .pebs-mk-zettel button.pebs-mk-zu { color:var(--secondary-text-color, #727272); }`;
  }

  // Markierter Text in dieser Karte?
  markiert() {
    let s = null;
    try {
      s = this.wurzel.getSelection ? this.wurzel.getSelection() : document.getSelection();
    } catch (e) {
      s = null;
    }
    if (!s || s.isCollapsed || !s.rangeCount || !String(s).trim()) return false;
    const drin = (n) => !!n && (n === this.wurzel.host || this.wurzel.contains(n));
    if (drin(s.anchorNode) || drin(s.focusNode)) return true;
    try {
      const r = s.getComposedRanges ? s.getComposedRanges({ shadowRoots: [this.wurzel] })[0] : null;
      return !!r && (drin(r.startContainer) || drin(r.endContainer));
    } catch (e) {
      return false;
    }
  }

  belegt() {
    if (this.zettelEl && !this.zettelEl.isConnected) this.zettelZu(false);
    return !!this.zettelEl || this.markiert();
  }

  // Am Anfang des Neuzeichnens: if (this._mk.halten(() => this._render())) return; – später kommt jeder Aufruf einmal dran
  halten(weiter) {
    if (!this.belegt()) return false;
    const k = String(weiter);
    this.wartet.delete(k);
    this.wartet.set(k, weiter);
    PebsMarkieren.wartende.add(this);
    return true;
  }

  nachholen() {
    if (PebsMarkieren.unten || this.belegt()) return;
    PebsMarkieren.wartende.delete(this);
    const alle = [...this.wartet.values()];
    this.wartet.clear();
    alle.forEach((f) => {
      try {
        f();
      } catch (e) {
        console.error(e);
      }
    });
  }

  // Knopf antippen beendet die Markierung, damit er wirkt; in Text tippen erledigt der Browser selbst
  _runter(e) {
    if (e.button || !this.markiert()) return;
    let weg = !!this.opt.nurIn;
    for (const el of e.composedPath()) {
      if (el === this.wurzel) break;
      if (!el || el.nodeType !== 1) continue;
      if (el.matches(PebsMarkieren.STEUERUNG)) {
        weg = true;
        break;
      }
      const st = getComputedStyle(el);
      const us = st.userSelect || st.webkitUserSelect;
      if (us && us !== "auto") {
        weg = us === "none";
        break;
      }
    }
    if (weg) {
      try {
        document.getSelection().removeAllRanges();
      } catch (e2) {
        /* nichts */
      }
    }
  }

  // Ende einer Markierung (ziehen, doppelt oder dreifach klicken): nicht auf- und zuklappen oder auswählen
  _klickVorher(e) {
    if (e.button || !this.markiert()) return;
    let zusammenfassung = false;
    for (const el of e.composedPath()) {
      if (el === this.wurzel) break;
      if (!el || el.nodeType !== 1) continue;
      if (el.matches(PebsMarkieren.STEUERUNG)) return;
      if (el.localName === "summary") zusammenfassung = true;
    }
    e.stopImmediatePropagation();
    e.stopPropagation();
    if (zusammenfassung) e.preventDefault();
  }

  _klickNachher(e) {
    if (e.button || this.markiert()) return;
    let quelle = null;
    for (const el of e.composedPath()) {
      if (el === this.wurzel) break;
      if (!el || el.nodeType !== 1) continue;
      if (el.classList.contains("pebs-mk-zettel") || el.matches(PebsMarkieren.AKTION)) return;
      if (this.opt.aktionen && el.matches(this.opt.aktionen)) return;
      if (!quelle) quelle = PebsMarkieren.quelle(el, this.opt.titel);
    }
    if (!quelle) return;
    // erst nach den Klick-Handlern der Karte: zeichnet sie dabei neu, war es eine Aktion – dann kein Zettel
    const pfad = e.composedPath();
    const ort = { clientX: e.clientX, clientY: e.clientY, composedPath: () => pfad };
    setTimeout(() => {
      if (quelle.el.isConnected && !this.markiert()) {
        this.zeigen(quelle.html != null ? quelle.html : { text: quelle.text }, ort, quelle.el);
      }
    }, 0);
  }

  static quelle(el, mitTitel) {
    const tip = el.getAttribute("data-tip");
    if (tip && tip.trim()) return { el, html: tip };
    if (typeof SVGElement !== "undefined" && el instanceof SVGElement) {
      const t = [...el.children].find((k) => k.localName === "title");
      const text = t ? t.textContent.trim() : "";
      if (text) return { el, text };
    }
    const titel = mitTitel ? (el.getAttribute("title") || "").trim() : "";
    return titel ? { el, text: titel } : null;
  }

  // Zettel mit den Werten (html: Text mit HTML der Karte, sonst { text }); behaelter: wohin (auch die Wurzel selbst)
  zeigen(inhaltWert, ereignis, el, behaelter) {
    this.zettelZu(false);
    const pfad = ereignis && ereignis.composedPath ? ereignis.composedPath() : [];
    // Kind ohne eigenes Schatten-DOM (dort würde der Zettel nicht gezeigt), sonst die Wurzel selbst
    const ohne = (x) => x && x.nodeType === 1 && !x.shadowRoot && !/^(style|link|script|template)$/.test(x.localName);
    behaelter = behaelter
      || pfad.find((x) => x && x.localName === "ha-card" && this.wurzel.contains(x))
      || (el && el.closest && el.closest("ha-card"))
      || this.wurzel.querySelector("ha-card")
      || [...this.wurzel.children].find(ohne)
      || this.wurzel;
    const mass = behaelter.host || behaelter; // an der Wurzel selbst: an der Karte messen
    const z = document.createElement("div");
    z.className = "pebs-mk-zettel";
    z.setAttribute("role", "dialog");
    z.setAttribute("aria-label", "Werte");
    z.innerHTML = '<div class="pebs-mk-inhalt"></div><div class="pebs-mk-leiste">'
      + '<button type="button" class="pebs-mk-kopieren">Kopieren</button>'
      + '<button type="button" class="pebs-mk-zu" title="Schließen" aria-label="Schließen">✕</button></div>';
    const inhalt = z.firstElementChild;
    if (typeof inhaltWert === "string") inhalt.innerHTML = inhaltWert;
    else {
      inhalt.textContent = (inhaltWert && inhaltWert.text) || "";
      inhalt.classList.add("pebs-mk-text");
    }
    z.querySelector(".pebs-mk-kopieren").addEventListener("click", async (ev) => {
      ev.stopPropagation();
      const k = ev.currentTarget;
      const ok = await PebsMarkieren.kopieren(inhalt.innerText.trim());
      k.textContent = ok ? "✓ Kopiert" : "✗ Nicht kopiert";
      clearTimeout(k._uhr);
      k._uhr = setTimeout(() => { k.textContent = "Kopieren"; }, 1800);
    });
    z.querySelector(".pebs-mk-zu").addEventListener("click", (ev) => {
      ev.stopPropagation();
      this.zettelZu();
    });
    if (getComputedStyle(mass).position === "static") mass.style.position = "relative";
    behaelter.appendChild(z);
    this.zettelEl = z;
    PebsMarkieren.offen.add(this);
    if (this.tippsBlatt) this.tippsBlatt.disabled = false;
    this._legen(z, mass, ereignis, el);
  }

  _legen(z, b, e, el) {
    const er = el && el.getBoundingClientRect ? el.getBoundingClientRect() : b.getBoundingClientRect();
    const x = e && e.clientX ? e.clientX : er.left + er.width / 2;
    const y = e && e.clientY ? e.clientY : er.top + er.height / 2;
    const br = b.getBoundingClientRect();
    const ox = br.left + b.clientLeft;
    const oy = br.top + b.clientTop;
    const zb = z.offsetWidth;
    const zh = z.offsetHeight;
    const bb = b.clientWidth;
    const bh = b.clientHeight;
    const links = Math.max(4, Math.min(x - ox - zb / 2, bb - zb - 4));
    let oben = y - oy + 16;
    if (oben + zh > bh - 4 && y - oy - zh - 16 >= 4) oben = y - oy - zh - 16;
    const st = getComputedStyle(b);
    const schneidet = st.overflowX !== "visible" || st.overflowY !== "visible";
    if (schneidet && (oben + zh > bh - 2 || oben < 2 || zb > bb - 8)) {
      // Karte zu klein und schneidet ab: über allem am Bildschirm festmachen
      z.style.position = "fixed";
      const fl = Math.max(4, Math.min(x - zb / 2, window.innerWidth - zb - 4));
      const fo = y + 16 + zh > window.innerHeight - 4 ? Math.max(4, y - zh - 16) : y + 16;
      z.style.left = `${fl}px`;
      z.style.top = `${fo}px`;
      const ist = z.getBoundingClientRect(); // ein Vorfahr mit transform verschiebt „fixed“ – ausgleichen
      z.style.left = `${2 * fl - ist.left}px`;
      z.style.top = `${2 * fo - ist.top}px`;
      return;
    }
    z.style.left = `${links}px`;
    z.style.top = `${oben}px`;
  }

  zettelZu(nachholen = true) {
    if (this.zettelEl) this.zettelEl.remove();
    this.zettelEl = null;
    PebsMarkieren.offen.delete(this);
    if (this.tippsBlatt) this.tippsBlatt.disabled = true;
    if (nachholen) PebsMarkieren.spaeter();
  }

  static async kopieren(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {
      /* weiter mit dem alten Weg */
    }
    const feld = document.createElement("textarea");
    feld.value = text;
    feld.setAttribute("readonly", "");
    feld.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;";
    document.body.appendChild(feld);
    feld.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (e) {
      ok = false;
    }
    feld.remove();
    return ok;
  }

  static spaeter(ms = 150) {
    clearTimeout(PebsMarkieren.uhr);
    PebsMarkieren.uhr = setTimeout(() => [...PebsMarkieren.wartende].forEach((m) => m.nachholen()), ms);
  }

  static global() {
    if (PebsMarkieren.bereit || typeof document === "undefined" || typeof document.addEventListener !== "function") return;
    PebsMarkieren.bereit = true;
    document.addEventListener("selectionchange", () => PebsMarkieren.spaeter());
    window.addEventListener("pointerdown", (e) => {
      PebsMarkieren.unten = true;
      const pfad = e.composedPath();
      [...PebsMarkieren.offen].forEach((m) => {
        if (!pfad.includes(m.zettelEl)) m.zettelZu();
      });
      // Tipp außerhalb einer wartenden Karte beendet deren Markierung – wo nichts markierbar ist, hebt der Browser
      // sie sonst nicht auf und die Karte bliebe angehalten
      if (!e.button) {
        [...PebsMarkieren.wartende].forEach((m) => {
          if (!pfad.includes(m.wurzel.host) && m.markiert()) {
            try {
              document.getSelection().removeAllRanges();
            } catch (e2) {
              /* nichts */
            }
          }
        });
      }
    }, true);
    const hoch = () => {
      PebsMarkieren.unten = false;
      PebsMarkieren.spaeter(300);
    };
    window.addEventListener("pointerup", hoch, true);
    window.addEventListener("pointercancel", hoch, true);
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") [...PebsMarkieren.offen].forEach((m) => m.zettelZu());
    }, true);
  }
}
PebsMarkieren.wartende = new Set();
PebsMarkieren.offen = new Set();
PebsMarkieren.unten = false;
PebsMarkieren.LEER = { halten: () => false, zeigen() {}, zettelZu() {}, markiert: () => false };
PebsMarkieren.STEUERUNG = "button, a[href], input, select, textarea, label, option, [role=tab], [role=link], [role=menuitem], "
  + "[role=option], [role=checkbox], [role=switch], [role=slider], [contenteditable]:not([contenteditable=false]), ha-icon-button, "
  + "ha-button, mwc-button, ha-switch, ha-checkbox, ha-radio, ha-select, ha-textfield, ha-slider, ha-formfield";
PebsMarkieren.AKTION = `${PebsMarkieren.STEUERUNG}, summary, [role=button], [data-aktion], [data-action], [data-a], [data-tab], [data-pick], [onclick]`;
PebsMarkieren.NICHT_MARKIERBAR = "button, label, select, option, [role=tab], [role=switch], [role=checkbox], [draggable=true], "
  + "ha-icon, ha-svg-icon, ha-state-icon, ha-icon-button, ha-button, mwc-button, ha-switch, ha-checkbox, ha-radio, ha-slider, ha-select";
// ------------------------------------------------------------------ Ende „Markieren und kopieren“

// ------------------------------------------------------------------ Weitergeben (gleich in allen peBs-Karten)
// Unter jeder Einschätzung und jedem Eintrag – Befunden, Hinweisen, Empfehlungen, Fristen, Buchungen, Antworten von
// Claude … – stehen vier Knöpfe: „Kopieren“ legt Titel und Text in die Zwischenablage (auch ohne HTTPS). „Teilen“ schickt
// sie an eine App: in der Android-App von Home Assistant über die Android-Auswahl „Teilen mit …“ (ein intent:-Link, den
// die App an Android weiterreicht), im Browser mit HTTPS über die Teilen-Funktion des Systems, sonst wird kopiert.
// „Als Aufgabe“ öffnet das Formular „Neue Aufgabe“ von peBs Familienaufgaben vorausgefüllt über der Seite (ohne
// Familienaufgaben fehlt der Knopf). „Claude fragen“ schickt eine Frage samt Text des Eintrags an den peBs Assistenten
// (Dienst frage); dieselbe Claude-Aufgabe, die dort die Dokumente auswertet, beantwortet sie. Frage, Stand und Antwort
// stehen danach unter dem Eintrag (Websocket pebs_assistent/fragen) – die Antwort wieder mit Kopieren, Teilen, Als
// Aufgabe. Unter der letzten Antwort steht „Antworten“: Das Feld öffnet sich genau dort, die Antwort geht mit
// antwort_auf als weitere Frage zum selben Eintrag (Assistent ab 1.68.0). Mit erledigen = { domain, ziel, was } – nur
// bei Einträgen, die sich abhaken lassen, z. B. offenen Hinweisen – darf Claude den Eintrag abhaken, wenn die Frage
// sagt, dass er erledigt ist: Der Assistent ruft dann <domain>.eintrag_erledigt auf (ziel, auftrag, grund, antwort →
// ok, text, ziele); das Ergebnis steht unter der Antwort, mit „Rückgängig“ (Dienst auftrag, aktion erledigt_zurueck).
// Angelegte Aufgaben merkt sich peBs Familienaufgaben (ab 1.13.0, Feld „verweis“ = Schlüssel des Eintrags,
// Dienst verweise): Unter dem Eintrag steht dann auf jedem Gerät „Als Aufgabe angelegt: …“ mit Link, erledigte mit
// „erledigt“, gelöschte nicht mehr (bei älteren Fassungen nur auf dem Gerät, das sie angelegt hat).
// Karte: PebsWeitergeben.knoepfe(this, { id, titel, text, quelle, tags, aufgabe, notiz, kopieren, betreff, frist,
// geplant, fragen, dom }[, { klasse, kompakt }]) gibt die Leiste als HTML zurück – id = fester Schlüssel des Eintrags
// (sonst der Titel), quelle = Name der Integration, aufgabe = Titel der Aufgabe (sonst titel), notiz = Notiz der Aufgabe
// (sonst Titel, Text und Herkunft), kopieren = nur dieser Text beim Kopieren, frist bzw. geplant = Frist bzw. Termin der
// Aufgabe (JJJJ-MM-TT; vergangene Daten bleiben leer), fragen: false = ohne „Claude fragen“ (z. B. wo die Karte eigene
// Rückfragen hat), dom: true bzw. ein CSS-Selektor = den Text erst beim Tippen aus dem umgebenden Bereich lesen (was
// dort zu sehen ist, ohne Knöpfe und Eingabefelder) – für Abschnitte, deren Text sich schwer zusammensetzen lässt.
// Klicks und Eingaben fängt der Baustein selbst an this.shadowRoot ab, in der Erfassungsphase – so klappt ein
// umgebender Klick-Bereich nichts auf oder zu. PebsWeitergeben.text(...teile) setzt Zeilen ohne leere Teile zusammen.
class PebsWeitergeben {
  static knoepfe(karte, e, opt = {}) {
    if (!karte || !e || !(e.titel || e.text)) return "";
    const k = PebsWeitergeben.schluessel(e);
    PebsWeitergeben.ablegen(karte, k, e);
    PebsWeitergeben.binden(karte);
    if (!PebsWeitergeben.karten) PebsWeitergeben.karten = new Set();
    PebsWeitergeben.karten.add(karte);
    PebsWeitergeben.verweiseLaden(karte);
    const esc = PebsWeitergeben.esc;
    const knopf = (art, icon, text, hinweis) => `<button type="button" class="pebs-wg-knopf" data-pebs-wg="${art}" data-pebs-wg-k="${k}" title="${esc(hinweis)}"><ha-icon icon="${icon}"></ha-icon><span>${text}</span></button>`;
    const fragen = PebsWeitergeben.fragenDa(karte, e);
    if (fragen) PebsWeitergeben.fragenLaden(karte, e.quelle);
    const klassen = ["pebs-wg", opt.klasse || "", opt.kompakt ? "pebs-wg-kompakt" : ""].filter(Boolean).join(" ");
    return `<div class="${esc(klassen)}" data-pebs-wg-leiste="${k}">`
      + knopf("kopieren", "mdi:content-copy", "Kopieren", "Text in die Zwischenablage kopieren")
      + knopf("teilen", "mdi:share-variant", "Teilen", "An eine App senden, z. B. WhatsApp oder E-Mail")
      + (PebsWeitergeben.aufgabenDa(karte) ? knopf("aufgabe", "mdi:clipboard-plus-outline", "Als Aufgabe", "Als Aufgabe in peBs Familienaufgaben anlegen – das Formular öffnet sich vorausgefüllt") : "")
      + (fragen ? knopf("fragen", "mdi:chat-question-outline", "Claude fragen", "Frage zu diesem Eintrag an Claude – die Antwort erscheint hier") : "")
      + `<div class="pebs-wg-unten" data-pebs-wg-unten="${k}">${PebsWeitergeben.untenHtml(karte, k, e)}</div></div>`;
  }

  // Zeilen zusammensetzen: leere Teile fallen weg, Listen werden aufgelöst
  static text(...teile) {
    return teile.flat(3).map((t) => (t === null || t === undefined || t === false ? "" : String(t).trim())).filter(Boolean).join("\n");
  }

  static schluessel(e) {
    const s = `${e.quelle || ""}|${e.id || e.titel || e.text || ""}`;
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return `w${h.toString(36)}`;
  }

  static ablegen(karte, k, e) {
    if (!karte.__pebsWg) karte.__pebsWg = new Map();
    const m = karte.__pebsWg;
    m.delete(k);
    m.set(k, e);
    if (m.size > 800) [...m.keys()].slice(0, 400).forEach((alt) => m.delete(alt));
  }

  static binden(karte) {
    const w = karte.shadowRoot;
    if (!w || typeof w.addEventListener !== "function") return;
    if (!w.__pebsWgBlatt) {
      try {
        w.__pebsWgBlatt = new CSSStyleSheet();
        w.__pebsWgBlatt.replaceSync(PebsWeitergeben.STIL);
      } catch (x) {
        w.__pebsWgBlatt = "ohne"; // ältere Browser: ohne eigenen Stil
      }
    }
    // Setzt eine Karte ihre Stile später neu, den eigenen wieder dazunehmen
    if (w.__pebsWgBlatt !== "ohne" && Array.isArray(w.adoptedStyleSheets) && !w.adoptedStyleSheets.includes(w.__pebsWgBlatt)) {
      try {
        w.adoptedStyleSheets = [...w.adoptedStyleSheets, w.__pebsWgBlatt];
      } catch (x) {
        /* ohne eigenen Stil */
      }
    }
    if (w.__pebsWgAn) return;
    w.__pebsWgAn = true;
    w.addEventListener("click", (ev) => {
      const el = ev.target && ev.target.closest ? ev.target.closest("[data-pebs-wg]") : null;
      if (el) {
        ev.preventDefault();
        ev.stopPropagation();
        PebsWeitergeben.klick(karte, el);
      } else if (ev.target && ev.target.closest && ev.target.closest(".pebs-wg-form")) {
        ev.stopPropagation(); // Tipp ins Frage-Feld: nichts auf- oder zuklappen
      }
    }, true);
    // Eingaben im Frage-Feld merken (übersteht das Neuzeichnen der Karte) und nicht an die Karte weitergeben
    const eingabe = (ev) => {
      const el = ev.target;
      if (!el || !el.dataset || !el.dataset.pebsWgFeld) return;
      ev.stopPropagation();
      const f = karte.__pebsWgFrage;
      if (f) f[el.dataset.pebsWgFeld] = el.value;
      PebsWeitergeben.schreibmarke(karte, el);
    };
    w.addEventListener("input", eingabe, true);
    w.addEventListener("change", eingabe, true);
    w.addEventListener("keydown", (ev) => {
      if (ev.target && ev.target.dataset && ev.target.dataset.pebsWgFeld) ev.stopPropagation();
    }, true);
    ["focusin", "keyup", "pointerup"].forEach((art) => w.addEventListener(art, (ev) => PebsWeitergeben.schreibmarke(karte, ev.target), true));
    // Verlässt man das Frage-Feld selbst (es ist danach noch da), bleibt es beim Neuzeichnen unausgewählt
    w.addEventListener("focusout", (ev) => {
      const el = ev.target;
      if (!el || !el.dataset || el.dataset.pebsWgFeld !== "text") return;
      setTimeout(() => {
        const f = karte.__pebsWgFrage;
        if (f && el.isConnected && w.activeElement !== el) f.tippt = 0;
      }, 0);
    }, true);
    // Zeichnet die Karte neu, während im Frage-Feld getippt wird: Feld wieder auswählen, Schreibmarke an dieselbe Stelle
    if (!w.__pebsWgBeobachter && typeof MutationObserver === "function") {
      w.__pebsWgBeobachter = new MutationObserver(() => {
        const f = karte.__pebsWgFrage;
        if (!f || !f.tippt || Date.now() - f.tippt > 300000) return;
        const feld = w.querySelector(`[data-pebs-wg-unten="${f.k}"] textarea`);
        if (!feld || w.activeElement === feld || (w.activeElement && w.activeElement !== feld)) return;
        const pos = Math.min(typeof f.pos === "number" ? f.pos : feld.value.length, feld.value.length);
        try {
          feld.focus({ preventScroll: true }); // löst „focusin“ aus und würde die Stelle überschreiben – daher vorher gemerkt
          feld.setSelectionRange(pos, pos);
          f.pos = pos;
        } catch (x) {
          /* Feld nicht auswählbar */
        }
      });
      w.__pebsWgBeobachter.observe(w, { childList: true, subtree: true });
    }
  }

  // Merkt, dass im Frage-Feld getippt wird, und wo die Schreibmarke steht
  static schreibmarke(karte, el) {
    if (!el || !el.dataset || el.dataset.pebsWgFeld !== "text") return;
    const f = karte.__pebsWgFrage;
    if (!f) return;
    f.tippt = Date.now();
    if (typeof el.selectionStart === "number") f.pos = el.selectionStart;
  }

  static async klick(karte, el) {
    const art = el.dataset.pebsWg;
    if (art === "oeffnen") {
      PebsWeitergeben.navigieren(el.getAttribute("href"));
      return;
    }
    if (el.disabled) return;
    const k = el.dataset.pebsWgK;
    const e = karte.__pebsWg && karte.__pebsWg.get(k);
    if (art === "frage-weg") {
      await PebsWeitergeben.frageWeg(karte, el);
      return;
    }
    if (art === "erledigt-zurueck") {
      await PebsWeitergeben.erledigtZurueck(karte, el);
      return;
    }
    if (!e) return;
    if (e.dom) {
      e.text = PebsWeitergeben.bereichText(el, e);
      if (e.text.startsWith(`${e.titel}\n`)) e.text = e.text.slice(e.titel.length + 1);
    }
    if (art === "kopieren") {
      const ok = await PebsWeitergeben.kopieren(PebsWeitergeben.kopierText(e));
      PebsWeitergeben.meldung(karte, el, ok ? "Kopiert" : "Kopieren ging nicht", ok);
    } else if (art === "teilen") {
      await PebsWeitergeben.teilen(karte, el, e);
    } else if (art === "aufgabe") {
      await PebsWeitergeben.alsAufgabe(karte, el, e, k);
    } else if (art === "fragen") {
      PebsWeitergeben.fragenFormular(karte, k);
    } else if (art === "antworten") {
      PebsWeitergeben.fragenFormular(karte, k, el.dataset.pebsWgQ || "");
    } else if (art === "fragen-zu") {
      karte.__pebsWgFrage = null;
      PebsWeitergeben.aktualisieren(karte, k);
    } else if (art === "senden") {
      await PebsWeitergeben.fragenSenden(karte, el, e, k);
    }
  }

  // Sichtbarer Text des Bereichs um die Leiste (ohne Knöpfe, Felder, Symbole und Erklärungen)
  static bereichText(el, e) {
    const leiste = el && el.closest ? el.closest("[data-pebs-wg-leiste]") : null;
    if (!leiste) return e.text || "";
    const wurzel = (typeof e.dom === "string" && leiste.closest(e.dom)) || leiste.parentElement;
    return PebsWeitergeben.domText(wurzel);
  }

  static domText(wurzel) {
    if (!wurzel) return "";
    const BLOCK = /^(DIV|P|LI|TR|H[1-6]|SECTION|TABLE|THEAD|TBODY|UL|OL|DL|DT|DD|DETAILS|SUMMARY|FIGURE|ARTICLE|HEADER|FOOTER|BLOCKQUOTE|PRE|HA-CARD)$/;
    const WEG = /^(BUTTON|SELECT|OPTION|INPUT|TEXTAREA|SCRIPT|STYLE|SVG|HA-ICON|DATALIST|TEMPLATE|CANVAS|IMG)$/;
    // Anzeigeart laut Stil: Ausgeblendetes fällt weg; Kästchen in der Zeile (Chips, Marken) bekommen Abstand
    const anzeige = (n) => {
      try {
        return typeof getComputedStyle === "function" && n.isConnected ? getComputedStyle(n).display || "" : "";
      } catch (_) {
        return "";
      }
    };
    let aus = "";
    const gehe = (n) => {
      if (n.nodeType === 3) {
        aus += n.nodeValue.replace(/\s+/g, " ");
        return;
      }
      if (n.nodeType !== 1) return;
      const t = String(n.tagName).toUpperCase();
      const kl = n.classList;
      if (WEG.test(t) || (kl && (kl.contains("pebs-wg") || kl.contains("pebs-hilfe") || kl.contains("pebs-mk-zettel")))) return;
      if (t === "BR") {
        aus += "\n";
        return;
      }
      const d = n === wurzel ? "" : anzeige(n);
      if (d === "none") return;
      const block = BLOCK.test(t);
      const kaestchen = !block && d !== "" && d !== "inline" && d !== "contents" && !/^table-/.test(d);
      if (block) aus += "\n";
      else if (kaestchen) aus += " ";
      if (t === "DETAILS" && !n.open) {
        const kopf = [...n.children].find((c) => String(c.tagName).toUpperCase() === "SUMMARY");
        if (kopf) gehe(kopf);
        aus += "\n";
        return;
      }
      n.childNodes.forEach(gehe);
      if (t === "TH") aus += ": ";
      else if (t === "TD") aus += "  ";
      if (block) aus += "\n";
      else if (kaestchen) aus += " ";
    };
    gehe(wurzel);
    return aus.split("\n").map((z) => z.replace(/[ \t]+/g, " ").trim()).filter(Boolean).join("\n");
  }

  static kopierText(e) {
    if (e.kopieren !== undefined && e.kopieren !== null) return String(e.kopieren);
    return [e.titel, e.text].map((x) => String(x || "").trim()).filter(Boolean).join("\n\n");
  }

  static teilText(e) {
    const teile = [e.titel, e.text].map((x) => String(x || "").trim()).filter(Boolean);
    if (e.quelle) teile.push(`– aus ${e.quelle} (Home Assistant)`);
    return teile.join("\n\n");
  }

  static kuerzen(t, n) {
    const x = String(t || "").trim();
    return x.length <= n ? x : `${x.slice(0, n - 1).trimEnd()}…`;
  }

  // Zwischenablage – ohne HTTPS (lokale Adresse, VPN) gibt es navigator.clipboard nicht, dann über ein Textfeld
  static async kopieren(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (x) {
      /* weiter mit dem alten Weg */
    }
    const feld = document.createElement("textarea");
    feld.value = text;
    feld.setAttribute("readonly", "");
    feld.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;";
    document.body.appendChild(feld);
    feld.select();
    try {
      feld.setSelectionRange(0, text.length);
    } catch (x) {
      /* nicht überall nötig */
    }
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (x) {
      ok = false;
    }
    feld.remove();
    return ok;
  }

  // Android-App von Home Assistant (WebView mit der Schnittstelle „externalApp“)
  static androidApp() {
    const ua = (typeof navigator !== "undefined" && navigator.userAgent) || "";
    return !!window.externalApp || (/Android/i.test(ua) && /Home ?Assistant\//i.test(ua));
  }

  // Die WebView der Android-App kennt navigator.share nicht – dort öffnet ein intent:-Link die Auswahl „Teilen mit …“
  static async teilen(karte, el, e) {
    const titel = e.betreff || e.titel || "";
    const text = PebsWeitergeben.teilText(e);
    if (PebsWeitergeben.androidApp()) {
      const k = encodeURIComponent;
      window.location.href = `intent:#Intent;action=android.intent.action.SEND;type=text/plain;S.android.intent.extra.SUBJECT=${k(titel)};S.android.intent.extra.TEXT=${k(text)};end`;
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: titel, text });
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return; // Auswahl geschlossen
      }
    }
    const ok = await PebsWeitergeben.kopieren(text);
    PebsWeitergeben.meldung(karte, el, ok ? "Kopiert – in der App einfügen" : "Teilen geht hier nicht", ok);
  }

  static aufgabenDa(karte) {
    const h = karte && karte._hass;
    return !!((h && h.services && h.services.familienaufgaben)
      || (typeof customElements !== "undefined" && customElements.get(PebsWeitergeben.FA_KARTE)));
  }

  // Sprunglink zur Aufgabe auf der Seite mit der Karte von peBs Familienaufgaben (Option „Link“ der Integration)
  static faLink(hass, id) {
    const st = (hass && hass.states) || {};
    let s = st["sensor.familienaufgaben"];
    if (!s) {
      const n = Object.keys(st).find((x) => x.startsWith("sensor.familienaufgaben") && "in_planung" in ((st[x] && st[x].attributes) || {}));
      s = n ? st[n] : null;
    }
    const basis = (s && s.attributes && s.attributes.link) || "/familienaufgaben";
    return `${basis}${basis.includes("?") ? "&" : "?"}aufgabe=${encodeURIComponent(id)}`;
  }

  // Formular von peBs Familienaufgaben vorausgefüllt über dieser Seite (ab Familienaufgaben 1.10.0); ältere Fassungen
  // legen nach Rückfrage direkt an. Abbrechen, Schließen oder die Zurück-Taste legen nichts an.
  static async alsAufgabe(karte, el, e, k) {
    const hass = karte._hass;
    const vorlage = {
      titel: PebsWeitergeben.kuerzen(String(e.aufgabe || e.titel || e.text || "").replace(/\s+/g, " "), 120),
      notiz: PebsWeitergeben.kuerzen(e.notiz || PebsWeitergeben.teilText(e), 5000),
      tags: Array.isArray(e.tags) ? e.tags : e.tags ? [e.tags] : [],
      quelle: e.quelle || "",
      verweis: k,
    };
    const tag = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(String(x || "")) ? String(x) : "");
    if (tag(e.frist)) vorlage.frist = tag(e.frist);
    if (tag(e.geplant)) vorlage.geplant = tag(e.geplant);
    const K = typeof customElements !== "undefined" ? customElements.get(PebsWeitergeben.FA_KARTE) : null;
    let r = null;
    el.disabled = true;
    try {
      if (K && typeof K.neueAufgabe === "function") {
        r = await K.neueAufgabe(hass, vorlage); // null = abgebrochen
      } else if (hass && hass.services && hass.services.familienaufgaben && hass.services.familienaufgaben.speichern) {
        // eslint-disable-next-line no-alert
        if (!confirm(`Aufgabe „${vorlage.titel}“ in peBs Familienaufgaben anlegen?`)) return;
        const aufgabe = { titel: vorlage.titel, notiz: vorlage.notiz, tags: vorlage.tags, verweis: k };
        if (vorlage.frist && vorlage.frist >= PebsWeitergeben.heute()) aufgabe.frist = vorlage.frist;
        if (vorlage.geplant && vorlage.geplant >= PebsWeitergeben.heute()) aufgabe.geplant = vorlage.geplant;
        const w = await hass.callWS({ type: "call_service", domain: "familienaufgaben", service: "speichern", service_data: { aufgabe }, return_response: true });
        const a = (w && w.response) || {};
        if (!a.ok || !a.aufgabe) throw new Error(a.fehler || "Speichern ging nicht.");
        r = { id: a.aufgabe.id, titel: a.aufgabe.titel };
        PebsWeitergeben.meldung(karte, el, "Aufgabe angelegt", true);
      } else {
        PebsWeitergeben.meldung(karte, el, "peBs Familienaufgaben fehlt", false);
      }
    } catch (err) {
      PebsWeitergeben.meldung(karte, el, `Ging nicht: ${(err && err.message) || err}`, false);
    } finally {
      el.disabled = false;
    }
    if (r && r.id) {
      const mitVerweis = !!(hass && hass.services && hass.services.familienaufgaben && hass.services.familienaufgaben.verweise);
      PebsWeitergeben.merken(k, { id: r.id, titel: r.titel || vorlage.titel, link: r.link || PebsWeitergeben.faLink(hass, r.id), verweis: mitVerweis });
      PebsWeitergeben.aktualisieren(karte, k);
      PebsWeitergeben.verweiseLaden(karte, true);
    }
  }

  static heute() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  // Angelegte Aufgaben aus peBs Familienaufgaben (ab 1.13.0): Verweis → { id, titel, status, link } – für alle Karten
  // der Seite zusammen, höchstens einmal je Minute (sofort = nach dem Anlegen); ohne den Dienst bleibt es beim Gerät
  static async verweiseLaden(karte, sofort = false) {
    const hass = karte && karte._hass;
    if (!hass || !hass.services || !hass.services.familienaufgaben || !hass.services.familienaufgaben.verweise) return;
    if (typeof hass.callWS !== "function") return;
    const s = PebsWeitergeben.server || (PebsWeitergeben.server = { zeit: 0, laeuft: null, liste: null });
    if (s.laeuft) {
      if (!sofort) return;
      await s.laeuft;
    }
    if (!sofort && Date.now() - s.zeit < 60000) return;
    const start = Date.now();
    s.zeit = start;
    s.laeuft = (async () => {
      try {
        const w = await hass.callWS({ type: "call_service", domain: "familienaufgaben", service: "verweise", service_data: {}, return_response: true });
        const v = w && w.response && w.response.verweise;
        if (v && typeof v === "object") {
          s.liste = v;
          s.stand = start;
        }
      } catch (x) {
        /* ohne Liste: nur, was dieses Gerät sich gemerkt hat */
      }
    })();
    await s.laeuft;
    s.laeuft = null;
    for (const kk of [...(PebsWeitergeben.karten || [])]) {
      if (!kk.isConnected) PebsWeitergeben.karten.delete(kk);
      else if (kk.shadowRoot && typeof kk.shadowRoot.querySelectorAll === "function") {
        kk.shadowRoot.querySelectorAll("[data-pebs-wg-unten]").forEach((u) => PebsWeitergeben.angelegtZeigen(kk, u.dataset.pebsWgUnten));
      }
    }
  }

  // Aufgabe zu einem Eintrag: aus peBs Familienaufgaben (jedes Gerät), sonst was sich dieses Gerät gemerkt hat
  static angelegt(k) {
    const liste = PebsWeitergeben.server && PebsWeitergeben.server.liste;
    const a = liste && liste[k];
    if (a && a.id) return { id: a.id, titel: a.titel, link: a.link, erledigt: a.status === "erledigt" };
    const g = PebsWeitergeben.gemerkt()[k] || null;
    // mit Verweis angelegt, laut der Liste (geholt nach dem Anlegen) aber nicht mehr da: inzwischen gelöscht
    if (g && (g.verweis || g.server) && liste && (PebsWeitergeben.server.stand || 0) > (g.zeit || 0)) return null;
    return g;
  }

  static angelegtHtml(k) {
    const a = PebsWeitergeben.angelegt(k);
    if (!a || !a.link) return "";
    const esc = PebsWeitergeben.esc;
    return `<span class="pebs-wg-angelegt"><ha-icon icon="mdi:clipboard-check-outline"></ha-icon><span>Als Aufgabe angelegt: <a href="${esc(a.link)}" data-pebs-wg="oeffnen" title="In peBs Familienaufgaben öffnen">${esc(a.titel || "öffnen")}</a>${a.erledigt ? " · erledigt" : ""}</span></span>`;
  }

  // Nur den Hinweis „Als Aufgabe angelegt“ unter einer Leiste erneuern (das Frage-Feld bleibt, wie es ist)
  static angelegtZeigen(karte, k) {
    const w = karte.shadowRoot;
    if (!w || typeof w.querySelectorAll !== "function") return;
    const neu = PebsWeitergeben.angelegtHtml(k);
    w.querySelectorAll(`[data-pebs-wg-unten="${k}"]`).forEach((u) => {
      const alt = u.querySelector(".pebs-wg-angelegt");
      if ((alt ? alt.outerHTML : "") === neu) return;
      if (alt) alt.remove();
      if (neu) u.insertAdjacentHTML("afterbegin", neu);
    });
  }

  // Angelegte Aufgaben je Eintrag auf diesem Gerät (Browser bzw. App) – peBs Familienaufgaben gleicht den Speicher ab,
  // daher nach 20 Sekunden neu lesen
  static gemerkt() {
    if (!PebsWeitergeben.liste || Date.now() - (PebsWeitergeben.listeZeit || 0) > 20000) {
      PebsWeitergeben.listeZeit = Date.now();
      let d = {};
      try {
        d = JSON.parse(window.localStorage.getItem(PebsWeitergeben.SPEICHER) || "{}") || {};
      } catch (x) {
        d = {};
      }
      PebsWeitergeben.liste = d && typeof d === "object" ? d : {};
    }
    return PebsWeitergeben.liste;
  }

  static merken(k, a) {
    PebsWeitergeben.liste = null; // andere Karten haben vielleicht inzwischen etwas gemerkt
    const d = PebsWeitergeben.gemerkt();
    d[k] = { ...a, zeit: Date.now() };
    const alle = Object.entries(d);
    if (alle.length > 300) alle.sort((x, y) => (x[1].zeit || 0) - (y[1].zeit || 0)).slice(0, alle.length - 300).forEach(([n]) => delete d[n]);
    try {
      window.localStorage.setItem(PebsWeitergeben.SPEICHER, JSON.stringify(d));
    } catch (x) {
      /* ohne Speicher nur bis zum Neuladen */
    }
  }

  // Unter den Knöpfen: angelegte Aufgabe, Hinweis nach dem Senden, Frage-Feld, Fragen mit Antworten
  static untenHtml(karte, k, e) {
    const esc = PebsWeitergeben.esc;
    let html = PebsWeitergeben.angelegtHtml(k);
    if (!e || e.fragen === false) return html;
    const h = PebsWeitergeben.hinweise.get(k);
    if (h && Date.now() - h.zeit < 120000) html += `<div class="pebs-wg-klein">${esc(h.text)}</div>`;
    const f = karte.__pebsWgFrage;
    if (f && f.k === k && !f.auf) html += PebsWeitergeben.formularHtml(f, k, e); // „Antworten“: unter der Antwort
    return html + PebsWeitergeben.fragenHtml(karte, k, e);
  }

  // Nach einer Änderung nur die Teile unter den Knöpfen neu zeichnen (die Karte selbst bleibt, wie sie ist)
  static aktualisieren(karte, k) {
    const w = karte.shadowRoot;
    if (!w || typeof w.querySelectorAll !== "function") return;
    const e = karte.__pebsWg && karte.__pebsWg.get(k);
    w.querySelectorAll(`[data-pebs-wg-unten="${k}"]`).forEach((u) => {
      u.innerHTML = PebsWeitergeben.untenHtml(karte, k, e);
    });
  }

  // ---- Claude fragen (über den peBs Assistenten)

  static fragenDa(karte, e) {
    if (!e || e.fragen === false || !e.quelle) return false;
    const h = karte && karte._hass;
    if (!(h && h.services && h.services.pebs_assistent && h.services.pebs_assistent.frage)) return false;
    const c = PebsWeitergeben.fragenCache.get(e.quelle);
    return !(c && c.darf === false);
  }

  static fragenLaden(karte, herkunft, jetzt = false) {
    const hass = karte && karte._hass;
    if (!hass || typeof hass.callWS !== "function") return Promise.resolve();
    let c = PebsWeitergeben.fragenCache.get(herkunft);
    if (!c) {
      c = { zeit: 0, liste: [], darf: true, laedt: null, karten: new Set() };
      PebsWeitergeben.fragenCache.set(herkunft, c);
    }
    c.karten.add(karte);
    if (c.laedt) return c.laedt;
    if (!jetzt && Date.now() - c.zeit < 120000) return Promise.resolve();
    c.laedt = hass.callWS({ type: "pebs_assistent/fragen", herkunft }).then((r) => {
      c.liste = (r && r.fragen) || [];
      c.sofort = !!(r && r.sofort);
      c.naechster = (r && r.naechster_lauf) || "";
      c.darf = true;
    }).catch((err) => {
      if (err && (err.code === "unauthorized" || /unauthori/i.test(String(err.message || err.code || "")))) c.darf = false;
    }).finally(() => {
      c.zeit = Date.now();
      c.laedt = null;
      [...c.karten].forEach((kt) => {
        if (kt.isConnected === false) {
          c.karten.delete(kt);
          return;
        }
        (kt.__pebsWg ? [...kt.__pebsWg.entries()] : []).forEach(([k, e]) => {
          if (e.quelle === herkunft) PebsWeitergeben.aktualisieren(kt, k);
        });
      });
      // Offene Fragen: in einer Minute wieder nachsehen
      clearTimeout(c.uhr);
      if (c.karten.size && c.liste.some((f) => (f.auftraege || []).some((x) => PebsWeitergeben.OFFEN.includes(x.status)))) {
        c.uhr = setTimeout(() => {
          const kt = [...c.karten].find((x) => x.isConnected !== false);
          if (kt) PebsWeitergeben.fragenLaden(kt, herkunft, true);
        }, 60000);
      }
    });
    return c.laedt;
  }

  // auf = Kennung der Antwort von Claude, auf die man antwortet („Antworten“) – das Feld steht dann unter ihr
  static fragenFormular(karte, k, auf = "") {
    const alt = karte.__pebsWgFrage;
    karte.__pebsWgFrage = alt && alt.k === k && (alt.auf || "") === auf ? null : { k, text: "", wann: "sofort", auf };
    if (alt && alt.k !== k) PebsWeitergeben.aktualisieren(karte, alt.k);
    PebsWeitergeben.aktualisieren(karte, k);
    if (karte.__pebsWgFrage) {
      const feld = karte.shadowRoot && karte.shadowRoot.querySelector(`[data-pebs-wg-unten="${k}"] textarea`);
      if (feld) feld.focus();
    }
  }

  static formularHtml(f, k, e) {
    const esc = PebsWeitergeben.esc;
    const c = PebsWeitergeben.fragenCache.get(e.quelle) || {};
    const optionen = [["sofort", c.sofort === false ? "Sofort (ohne Token: beim nächsten Lauf)" : "Sofort"], ["stunden:1", "In 1 Stunde"],
      ["stunden:3", "In 3 Stunden"], ["morgen", "Morgen früh"], ["lauf", "Mit dem nächsten Lauf"]];
    const platz = f.auf ? "Deine Antwort – z. B. „Passt so, ist für mich in Ordnung“"
      : "Frage an Claude zu diesem Eintrag – z. B. „Was ist das?“ oder „Was soll ich tun?“";
    const abhaken = e.erledigen ? " Schreibst du, dass die Sache für dich erledigt oder in Ordnung ist, hakt Claude den Eintrag selbst ab – mit „Rückgängig“ darunter." : "";
    return `<div class="pebs-wg-form${f.auf ? " pebs-wg-antwort" : ""}"><textarea data-pebs-wg-feld="text" rows="2" placeholder="${esc(platz)}">${esc(f.text || "")}</textarea>`
      + `<div class="pebs-wg-zeile"><select data-pebs-wg-feld="wann">${optionen.map(([w, t]) => `<option value="${w}"${w === f.wann ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`
      + `<button type="button" class="pebs-wg-knopf" data-pebs-wg="senden" data-pebs-wg-k="${k}"><ha-icon icon="mdi:send"></ha-icon><span>Senden</span></button>`
      + `<button type="button" class="pebs-wg-knopf pebs-wg-leise" data-pebs-wg="fragen-zu" data-pebs-wg-k="${k}"><span>Abbrechen</span></button></div>`
      + `<div class="pebs-wg-klein">${f.auf ? "Claude sieht dazu seine Antwort darüber und den Text dieses Eintrags." : "Claude bekommt dazu den Text dieses Eintrags (wie bei „Kopieren“) und kann in peBs Kontoauszüge und Paperless nachsehen – nur lesend."}${abhaken} Beantwortet wird über die Claude-Aufgabe des peBs Assistenten.</div></div>`;
  }

  static async fragenSenden(karte, el, e, k) {
    const f = karte.__pebsWgFrage || {};
    const feld = karte.shadowRoot && karte.shadowRoot.querySelector(`[data-pebs-wg-unten="${k}"] textarea`);
    const text = String((feld && feld.value) || f.text || "").trim();
    if (!text) {
      PebsWeitergeben.meldung(karte, el, "Bitte eine Frage eingeben", false);
      return;
    }
    const [wann, stunden] = String(f.wann || "sofort").split(":");
    if (e.dom) e.text = PebsWeitergeben.bereichText(el, e);
    el.disabled = true;
    try {
      const r = await karte._hass.callWS({
        type: "call_service", domain: "pebs_assistent", service: "frage", return_response: true,
        service_data: {
          herkunft: e.quelle, schluessel: k, titel: PebsWeitergeben.kuerzen(e.titel || "", 160),
          kontext: PebsWeitergeben.kuerzen([e.titel, e.text].filter(Boolean).join("\n\n"), 4000), text, wann,
          ...(stunden ? { stunden: Number(stunden) } : {}), pfad: `${window.location.pathname}${window.location.search}`.slice(0, 300),
          ...(f.auf ? { antwort_auf: f.auf } : {}), ...(e.erledigen ? { erledigen: e.erledigen } : {}),
          ...(PebsWeitergeben.reiterVon(karte) ? { reiter: PebsWeitergeben.reiterVon(karte) } : {}),
        },
      });
      const a = (r && r.response) || {};
      if (!a.ok) throw new Error(a.fehler || "Senden ging nicht.");
      karte.__pebsWgFrage = null;
      PebsWeitergeben.hinweise.set(k, { text: a.hinweis || "Gesendet.", zeit: Date.now() });
      PebsWeitergeben.aktualisieren(karte, k);
      await PebsWeitergeben.fragenLaden(karte, e.quelle, true);
    } catch (err) {
      PebsWeitergeben.meldung(karte, el, `Ging nicht: ${(err && err.message) || err}`, false);
    } finally {
      el.disabled = false;
    }
  }

  // ---- Fragen an Claude zählen (orange Zahl am Eintrag, am Bereich und am Reiter)

  static reiterVon(karte) {
    try {
      const r = karte && typeof karte.pebsReiter === "function" ? karte.pebsReiter() : "";
      const t = String(r || "").trim();
      return /^[^\s<>"'`\\/?#&]{1,40}$/.test(t) ? t : "";
    } catch (x) {
      return "";
    }
  }

  static claudeWerte(karte) {
    const h = karte && karte._hass;
    const st = h && h.states && h.states[PebsWeitergeben.CLAUDE_SENSOR];
    return (st && st.attributes) || {};
  }

  static claudeOffen(karte, ...eintraege) {
    const s = PebsWeitergeben.claudeWerte(karte).claude_schluessel;
    if (!s || typeof s !== "object") return 0;
    return eintraege.flat(4).filter(Boolean).reduce((n, e) => {
      const k = typeof e === "string" ? e : PebsWeitergeben.schluessel(e);
      return n + (Number(s[k]) || 0);
    }, 0);
  }

  static claudeAnzahl(karte, quelle, ...ids) {
    return PebsWeitergeben.claudeOffen(karte, ids.flat(4).filter((id) => id !== undefined && id !== null && id !== "").map((id) => ({ id: String(id), quelle })));
  }

  static claudeJeReiter(karte, quelle, reiter = [], rest = reiter[0]) {
    const r = PebsWeitergeben.claudeWerte(karte).claude_reiter;
    const q = r && typeof r === "object" && r[quelle] && typeof r[quelle] === "object" ? r[quelle] : {};
    const aus = {};
    reiter.forEach((x) => { aus[x] = 0; });
    Object.entries(q).forEach(([x, n]) => {
      const ziel = Object.prototype.hasOwnProperty.call(aus, x) ? x : rest;
      if (ziel !== undefined) aus[ziel] = (aus[ziel] || 0) + (Number(n) || 0);
    });
    return aus;
  }

  static claudeReiter(karte, quelle, reiter) {
    const r = PebsWeitergeben.claudeWerte(karte).claude_reiter;
    const q = r && typeof r === "object" ? r[quelle] : null;
    if (!q || typeof q !== "object") return 0;
    if (reiter === undefined || reiter === null) return Object.values(q).reduce((n, x) => n + (Number(x) || 0), 0);
    return Number(q[String(reiter)]) || 0;
  }

  static claudeZahl(karte, n, opt = {}) {
    const z = Number(n) || 0;
    if (z <= 0) return "";
    if (karte) PebsWeitergeben.binden(karte);
    const titel = opt.titel || `${z === 1 ? "1 Frage" : `${z} Fragen`} an Claude – offen oder die Antwort noch nicht gesehen`;
    return `<span class="pebs-claude-zahl" title="${PebsWeitergeben.esc(titel)}"><ha-icon icon="mdi:chat-question-outline"></ha-icon>${z > 99 ? "99+" : z}</span>`;
  }

  static claudeNeu(karte, hass) {
    const st = hass && hass.states && hass.states[PebsWeitergeben.CLAUDE_SENSOR];
    if (!karte || karte.__pebsClaudeObj === st) return false;
    karte.__pebsClaudeObj = st;
    const a = (st && st.attributes) || {};
    const stand = JSON.stringify([a.claude_schluessel || null, a.claude_reiter || null]);
    const erst = karte.__pebsClaudeStand === undefined;
    if (karte.__pebsClaudeStand === stand) return false;
    karte.__pebsClaudeStand = stand;
    return !erst;
  }

  static zeitText(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const heute = new Date();
    const uhr = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    if (d.toDateString() === heute.toDateString()) return `heute ${uhr}`;
    const morgen = new Date(heute.getTime() + 86400000);
    if (d.toDateString() === morgen.toDateString()) return `morgen ${uhr}`;
    return `${d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })} ${uhr}`;
  }

  static fragenHtml(karte, k, e) {
    const c = PebsWeitergeben.fragenCache.get(e.quelle);
    const f = c && (c.liste || []).find((x) => x.schluessel === k);
    if (!f || !(f.auftraege || []).length) return "";
    const esc = PebsWeitergeben.esc;
    const zt = PebsWeitergeben.zeitText;
    const lauf = `beim nächsten Lauf${c.naechster ? ` (${zt(c.naechster)})` : ""}`;
    const liste = f.auftraege.slice(-5);
    const offenesFeld = karte.__pebsWgFrage && karte.__pebsWgFrage.k === k ? karte.__pebsWgFrage : null;
    return liste.map((x, i) => {
      const stand = {
        geplant: `geplant für ${zt(x.faellig)}`,
        faellig: x.wann === "lauf" || !c.sofort ? `kommt ${lauf} dran` : "Claude wird gestartet …",
        laeuft: `Claude arbeitet daran${x.gestartet ? ` (seit ${zt(x.gestartet)})` : ""}`,
        beantwortet: `beantwortet ${zt(x.beantwortet)}`,
        abgebrochen: "abgebrochen",
        fehler: x.fehler || "nicht beantwortet",
      }[x.status] || x.status;
      const neu = x.status === "beantwortet" && (!x.gelesen || PebsWeitergeben.neuGezeigt.has(x.id));
      if (x.status === "beantwortet" && !x.gelesen && !PebsWeitergeben.neuGezeigt.has(x.id)) {
        PebsWeitergeben.neuGezeigt.add(x.id);
        karte._hass.callWS({ type: "call_service", domain: "pebs_assistent", service: "auftrag", service_data: { aktion: "gelesen", auftrag: x.id } }).catch(() => {});
      }
      const offen = PebsWeitergeben.OFFEN.includes(x.status);
      let html = `<div class="pebs-wg-auftrag${neu ? " pebs-wg-neu" : ""}"><div class="pebs-wg-q"><ha-icon icon="mdi:account-question-outline"></ha-icon><div><div class="pebs-wg-text">${esc(x.text)}</div><div class="pebs-wg-klein">${esc(stand)}${neu ? " · <b>neu</b>" : ""}</div></div></div>`;
      if (x.antwort) {
        const quellen = (x.quellen || []).map((q) => q.titel || (q.paperless_id ? `Paperless #${q.paperless_id}` : "")).filter(Boolean);
        const wg = PebsWeitergeben.knoepfe(karte, {
          id: `antwort:${x.id}`, titel: `Antwort von Claude: ${e.titel || ""}`, fragen: false, quelle: e.quelle, tags: e.tags,
          aufgabe: `${e.titel || ""}: ${String(x.text || "").split("\n")[0]}`, kopieren: x.antwort,
          text: [`Frage (${zt(x.erstellt)}):\n${x.text}`, `Antwort von Claude (${zt(x.beantwortet)}):\n${x.antwort}`, x.erledigt && x.erledigt.ok && !x.erledigt.zurueck ? `Von Claude abgehakt: ${x.erledigt.text}` : "", quellen.length ? `Quellen:\n${quellen.map((q) => `• ${q}`).join("\n")}` : "", `Zum Eintrag:\n${e.text || ""}`].filter(Boolean).join("\n\n"),
        }, { kompakt: true });
        html += `<div class="pebs-wg-a"><ha-icon icon="mdi:robot-outline"></ha-icon><div><div class="pebs-wg-text">${esc(x.antwort)}</div>${quellen.length ? `<div class="pebs-wg-klein">Quellen: ${esc(quellen.join(" · "))}</div>` : ""}${PebsWeitergeben.erledigtHtml(k, x)}${wg}</div></div>`;
      }
      // „Antworten“ nur unter der letzten Antwort – das Feld öffnet sich direkt darunter
      const antworten = i === liste.length - 1 && x.status === "beantwortet" ? `<button type="button" class="pebs-wg-knopf" data-pebs-wg="antworten" data-pebs-wg-k="${k}" data-pebs-wg-q="${esc(x.id)}" title="Claude auf diese Antwort antworten – direkt hier"><ha-icon icon="mdi:reply-outline"></ha-icon><span>Antworten</span></button>` : "";
      html += `<div class="pebs-wg-zeile">${antworten}<button type="button" class="pebs-wg-knopf pebs-wg-leise" data-pebs-wg="frage-weg" data-pebs-wg-k="${k}" data-pebs-wg-q="${esc(x.id)}" data-pebs-wg-aktion="${offen ? "abbrechen" : "entfernen"}"><span>${offen ? "Abbrechen" : "Entfernen"}</span></button></div>`;
      if (offenesFeld && offenesFeld.auf === x.id) html += PebsWeitergeben.formularHtml(offenesFeld, k, e);
      return `${html}</div>`;
    }).join("");
  }

  static async frageWeg(karte, el) {
    const k = el.dataset.pebsWgK;
    const e = karte.__pebsWg && karte.__pebsWg.get(k);
    el.disabled = true;
    try {
      await karte._hass.callWS({ type: "call_service", domain: "pebs_assistent", service: "auftrag", return_response: true, service_data: { aktion: el.dataset.pebsWgAktion, auftrag: el.dataset.pebsWgQ } });
    } catch (err) {
      PebsWeitergeben.meldung(karte, el, `Ging nicht: ${(err && err.message) || err}`, false);
    }
    if (e) await PebsWeitergeben.fragenLaden(karte, e.quelle, true);
  }

  // Ab Assistent 1.68.0: Claude hat den Eintrag abgehakt (bzw. es ging nicht, bzw. es ist zurückgenommen)
  static erledigtHtml(k, x) {
    const r = x && x.erledigt;
    if (!r || !r.text) return "";
    const esc = PebsWeitergeben.esc;
    const zt = PebsWeitergeben.zeitText;
    if (r.zurueck) return `<div class="pebs-wg-erl pebs-wg-erl-zurueck"><ha-icon icon="mdi:undo-variant"></ha-icon><span>${esc(r.zurueck_text || "Abhaken zurückgenommen")} · ${esc(zt(r.zurueck))}</span></div>`;
    if (!r.ok) return `<div class="pebs-wg-erl pebs-wg-erl-fehler"><ha-icon icon="mdi:alert-circle-outline"></ha-icon><span>Nicht abgehakt: ${esc(r.text)}</span></div>`;
    return `<div class="pebs-wg-erl"><ha-icon icon="mdi:check-circle-outline"></ha-icon><span>${esc(String(r.text).replace(/\.\s*$/, ""))} – von Claude${r.zeit ? `, ${esc(zt(r.zeit))}` : ""}</span>`
      + `<button type="button" class="pebs-wg-knopf pebs-wg-leise" data-pebs-wg="erledigt-zurueck" data-pebs-wg-k="${k}" data-pebs-wg-q="${esc(x.id)}" title="Den Eintrag wieder öffnen"><ha-icon icon="mdi:undo-variant"></ha-icon><span>Rückgängig</span></button></div>`;
  }

  static async erledigtZurueck(karte, el) {
    const k = el.dataset.pebsWgK;
    const e = karte.__pebsWg && karte.__pebsWg.get(k);
    el.disabled = true;
    try {
      const r = await karte._hass.callWS({ type: "call_service", domain: "pebs_assistent", service: "auftrag", return_response: true, service_data: { aktion: "erledigt_zurueck", auftrag: el.dataset.pebsWgQ } });
      const a = (r && r.response) || {};
      if (!a.ok) throw new Error(a.fehler || "Zurücknehmen ging nicht.");
      PebsWeitergeben.hinweise.set(k, { text: a.text || "Zurückgenommen.", zeit: Date.now() });
    } catch (err) {
      PebsWeitergeben.meldung(karte, el, `Ging nicht: ${(err && err.message) || err}`, false);
    } finally {
      el.disabled = false;
    }
    if (e) await PebsWeitergeben.fragenLaden(karte, e.quelle, true);
  }

  // Kurze Rückmeldung am Knopf (ist er inzwischen neu gezeichnet, am neuen)
  static meldung(karte, el, text, ok = true) {
    const w = karte.shadowRoot;
    if (el && !el.isConnected && w && typeof w.querySelector === "function") {
      el = w.querySelector(`[data-pebs-wg="${el.dataset.pebsWg}"][data-pebs-wg-k="${el.dataset.pebsWgK}"]`) || el;
    }
    if (!el || !el.isConnected) return;
    if (el.__pebsWgVorher === undefined) el.__pebsWgVorher = el.innerHTML;
    el.innerHTML = `<ha-icon icon="${ok ? "mdi:check" : "mdi:alert-circle-outline"}"></ha-icon><span>${PebsWeitergeben.esc(text)}</span>`;
    el.classList.toggle("pebs-wg-ok", !!ok);
    el.classList.toggle("pebs-wg-fehler", !ok);
    clearTimeout(el.__pebsWgUhr);
    el.__pebsWgUhr = setTimeout(() => {
      el.innerHTML = el.__pebsWgVorher;
      el.__pebsWgVorher = undefined;
      el.classList.remove("pebs-wg-ok", "pebs-wg-fehler");
    }, 2500);
  }

  static navigieren(pfad) {
    if (!pfad) return;
    if (/^https?:/i.test(pfad)) {
      window.open(pfad, "_blank", "noopener");
      return;
    }
    window.history.pushState(null, "", pfad);
    window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
  }

  static esc(s) {
    return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
}
PebsWeitergeben.FA_KARTE = "familienaufgaben-karte";
PebsWeitergeben.SPEICHER = "pebs-weitergeben-aufgaben";
PebsWeitergeben.OFFEN = ["geplant", "faellig", "laeuft"];
PebsWeitergeben.liste = null;
PebsWeitergeben.fragenCache = new Map(); // Herkunft → { zeit, liste, darf, sofort, naechster, laedt, karten, uhr }
PebsWeitergeben.hinweise = new Map(); // Schlüssel → Hinweis nach dem Senden
PebsWeitergeben.neuGezeigt = new Set(); // Antworten, die beim Zeigen neu waren (bleiben bis zum Neuladen markiert)
PebsWeitergeben.CLAUDE_SENSOR = "sensor.pebs_assistent_in_arbeit"; // Zahlen der Fragen an Claude (Assistent ab 1.97.0)
PebsWeitergeben.STIL = `.pebs-claude-zahl { display:inline-flex; align-items:center; justify-content:center; gap:2px; box-sizing:border-box;
    min-width:20px; height:20px; padding:0 6px 0 4px; margin-inline-start:6px; border-radius:10px; font-size:12px; font-weight:600; line-height:1;
    letter-spacing:0; vertical-align:middle; flex:none; white-space:nowrap; background:var(--accent-color, #ff9800); color:var(--text-accent-color, #fff); }
  .pebs-claude-zahl ha-icon { --mdc-icon-size:13px; width:13px; height:13px; display:inline-flex; flex:none; margin:0; color:inherit; }
  .pebs-wg { display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin:8px 0 2px; }
  .pebs-wg .pebs-wg-knopf.pebs-wg-knopf { all:unset; box-sizing:border-box; display:inline-flex; align-items:center; gap:5px; min-height:30px;
    padding:4px 12px; margin:0; border-radius:16px; border:1px solid var(--divider-color, #ddd); font:inherit; font-size:.85rem; line-height:1.2;
    white-space:nowrap; color:var(--primary-color, #03a9f4); background:transparent; cursor:pointer; -webkit-user-select:none; user-select:none; }
  .pebs-wg .pebs-wg-knopf.pebs-wg-knopf ha-icon { --mdc-icon-size:18px; width:18px; height:18px; display:inline-flex; flex:none; margin:0; color:inherit; }
  .pebs-wg .pebs-wg-knopf.pebs-wg-knopf:hover { background:rgba(var(--rgb-primary-color, 3, 169, 244), .08); }
  .pebs-wg .pebs-wg-knopf.pebs-wg-knopf:focus-visible { outline:2px solid var(--primary-color, #03a9f4); outline-offset:1px; }
  .pebs-wg .pebs-wg-knopf.pebs-wg-knopf[disabled] { opacity:.55; cursor:progress; }
  .pebs-wg .pebs-wg-knopf.pebs-wg-knopf.pebs-wg-ok { color:var(--success-color, #43a047); border-color:currentColor; }
  .pebs-wg .pebs-wg-knopf.pebs-wg-knopf.pebs-wg-fehler { color:var(--error-color, #db4437); border-color:currentColor; white-space:normal; }
  .pebs-wg .pebs-wg-knopf.pebs-wg-knopf.pebs-wg-leise { color:var(--secondary-text-color, #727272); }
  .pebs-wg.pebs-wg-kompakt { margin:6px 0 0; gap:4px; }
  .pebs-wg.pebs-wg-kompakt .pebs-wg-knopf.pebs-wg-knopf { min-height:26px; padding:2px 9px; font-size:.78rem; }
  .pebs-wg.pebs-wg-kompakt .pebs-wg-knopf.pebs-wg-knopf ha-icon { --mdc-icon-size:16px; width:16px; height:16px; }
  .pebs-wg .pebs-wg-unten { flex-basis:100%; min-width:0; display:flex; flex-direction:column; gap:6px; }
  .pebs-wg .pebs-wg-unten:empty { display:none; }
  .pebs-wg .pebs-wg-angelegt { display:flex; align-items:center; gap:6px; font-size:.82rem; color:var(--secondary-text-color, #727272); }
  .pebs-wg .pebs-wg-angelegt ha-icon { --mdc-icon-size:16px; width:16px; height:16px; display:inline-flex; flex:none; margin:0; color:var(--success-color, #43a047); }
  .pebs-wg .pebs-wg-angelegt a { color:var(--primary-color, #03a9f4); cursor:pointer; text-decoration:none; }
  .pebs-wg .pebs-wg-klein { font-size:.78rem; line-height:1.35; color:var(--secondary-text-color, #727272); }
  .pebs-wg .pebs-wg-form { display:flex; flex-direction:column; gap:6px; padding:8px; border:1px solid var(--divider-color, #ddd); border-radius:10px; }
  .pebs-wg .pebs-wg-form textarea { box-sizing:border-box; width:100%; min-height:54px; resize:vertical; margin:0; font:inherit; font-size:.9rem;
    padding:6px 8px; border-radius:8px; border:1px solid var(--divider-color, #ddd); background:var(--card-background-color, #fff); color:var(--primary-text-color, #212121); }
  .pebs-wg .pebs-wg-form select { box-sizing:border-box; max-width:100%; margin:0; font:inherit; font-size:.85rem; padding:4px 6px; border-radius:8px;
    border:1px solid var(--divider-color, #ddd); background:var(--card-background-color, #fff); color:var(--primary-text-color, #212121); }
  .pebs-wg .pebs-wg-zeile { display:flex; flex-wrap:wrap; align-items:center; gap:6px; }
  .pebs-wg .pebs-wg-auftrag { border:1px solid var(--divider-color, #ddd); border-radius:10px; padding:6px 10px; font-size:.88rem; line-height:1.4; }
  .pebs-wg .pebs-wg-auftrag.pebs-wg-neu { border-color:var(--success-color, #43a047); }
  .pebs-wg .pebs-wg-q, .pebs-wg .pebs-wg-a { display:flex; align-items:flex-start; gap:8px; }
  .pebs-wg .pebs-wg-q > div, .pebs-wg .pebs-wg-a > div { min-width:0; flex:1; }
  .pebs-wg .pebs-wg-a { margin-top:6px; padding-top:6px; border-top:1px dashed var(--divider-color, #ddd); }
  .pebs-wg .pebs-wg-q > ha-icon, .pebs-wg .pebs-wg-a > ha-icon { --mdc-icon-size:18px; width:18px; height:18px; display:inline-flex; flex:none; margin:1px 0 0; color:var(--secondary-text-color, #727272); }
  .pebs-wg .pebs-wg-a > ha-icon { color:var(--primary-color, #03a9f4); }
  .pebs-wg .pebs-wg-text { white-space:pre-line; overflow-wrap:anywhere; }
  .pebs-wg .pebs-wg-auftrag .pebs-wg-zeile { margin-top:4px; }
  .pebs-wg .pebs-wg-auftrag .pebs-wg-form.pebs-wg-antwort { margin-top:6px; }
  .pebs-wg .pebs-wg-erl { display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin-top:6px; padding:4px 8px; border-radius:8px;
    font-size:.85rem; line-height:1.35; background:rgba(67, 160, 71, .1); }
  .pebs-wg .pebs-wg-erl > span { flex:1; min-width:160px; overflow-wrap:anywhere; }
  .pebs-wg .pebs-wg-erl > ha-icon { --mdc-icon-size:18px; width:18px; height:18px; display:inline-flex; flex:none; margin:0; color:var(--success-color, #43a047); }
  .pebs-wg .pebs-wg-erl.pebs-wg-erl-fehler { background:rgba(219, 68, 55, .08); }
  .pebs-wg .pebs-wg-erl.pebs-wg-erl-fehler > ha-icon { color:var(--error-color, #db4437); }
  .pebs-wg .pebs-wg-erl.pebs-wg-erl-zurueck { background:transparent; padding-left:0; color:var(--secondary-text-color, #727272); }
  .pebs-wg .pebs-wg-erl.pebs-wg-erl-zurueck > ha-icon { color:inherit; }
  @media print { .pebs-wg { display:none !important; } }`;
// ------------------------------------------------------------------ Ende „Weitergeben“

// ------------------------------------------------------------------ Video mit zwei Fingern vergrößern (gemeinsamer Baustein)
// Ein eingebettetes Video (iframe) bekommt jede Berührung selbst, die Karte sieht sie nicht. Deshalb gibt es unter dem Video
// „Zoomen“: Solange es an ist, liegt eine durchsichtige Fläche darüber – zwei Finger vergrößern und verkleinern, ein Finger
// verschiebt (am Rechner Mausrad und Ziehen). „Fertig“ nimmt sie weg, die Vergrößerung bleibt, und das Video lässt sich wieder
// bedienen. Das Video läuft dabei weiter. Während der Geste wird es nur gestreckt (transform), danach bekommt der Rahmen des
// Players wirklich die neue Größe (_fest) – dann holt YouTube ein schärferes Bild.
// Einbinden: PebsVideoZoom.anbinden(shadowRoot); im HTML <div class="video"><iframe …></iframe></div> und direkt danach
// PebsVideoZoom.leiste(); im CSS PebsVideoZoom.stil(). .video braucht position: relative und overflow: hidden.
const PebsVideoZoom = {
  MAX: 5,
  leiste: () => `<div class="pebs-vz"><button type="button" class="pebs-vz-k" data-vz="an"><ha-icon icon="mdi:gesture-pinch"></ha-icon><span>Zoomen</span></button><button type="button" class="pebs-vz-k" data-vz="kleiner" title="Kleiner" aria-label="Kleiner"><ha-icon icon="mdi:magnify-minus-outline"></ha-icon></button><span class="pebs-vz-p">100 %</span><button type="button" class="pebs-vz-k" data-vz="groesser" title="Größer" aria-label="Größer"><ha-icon icon="mdi:magnify-plus-outline"></ha-icon></button><button type="button" class="pebs-vz-k" data-vz="weg"><span>Wieder ganz zeigen</span></button><small class="pebs-vz-t">Zwei Finger: größer und kleiner. Ein Finger: verschieben. „Fertig“: Video wieder bedienen.</small></div>`,
  stil: () => `.pebs-vz { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 6px 0 2px; font-size: 13px; }
    .pebs-vz-k { display: inline-flex; align-items: center; gap: 5px; min-height: 36px; padding: 4px 11px; font: inherit; color: inherit; background: none; border: 1px solid var(--divider-color, rgba(127,127,127,.35)); border-radius: 10px; cursor: pointer; } .pebs-vz-k ha-icon { --mdc-icon-size: 19px; }
    .pebs-vz.an [data-vz=an] { background: var(--primary-color, #03a9f4); border-color: transparent; color: var(--text-primary-color, #fff); } .pebs-vz-p { min-width: 46px; text-align: center; }
    .pebs-vz:not(.an) :is([data-vz=kleiner], [data-vz=groesser], .pebs-vz-p, .pebs-vz-t), .pebs-vz:not(.gross) [data-vz=weg] { display: none; } .pebs-vz-t { flex-basis: 100%; color: var(--secondary-text-color, #727272); }
    .pebs-vz-flaeche { position: absolute; inset: 0; touch-action: none; cursor: grab; box-shadow: inset 0 0 0 3px var(--primary-color, #03a9f4); border-radius: inherit; }`,
  _stand(video) { return (video.__vz ||= { z: 1, x: 0, y: 0, fest: 1 }); },
  /* Vergrößerung setzen, der Punkt px/py (im Rahmen) bleibt stehen; nie über den Rand hinaus */
  _setzen(video, z, px, py, dx = 0, dy = 0) {
    const s = PebsVideoZoom._stand(video);
    const [b, h] = [video.clientWidth, video.clientHeight];
    z = Math.max(1, Math.min(PebsVideoZoom.MAX, z));
    // x und y als Anteil des Rahmens gemerkt – so stimmt der Ausschnitt auch nach dem Drehen des Geräts
    s.x = Math.min(0, Math.max(1 - z, (px - (px - s.x * b) * (z / s.z) + dx) / b));
    s.y = Math.min(0, Math.max(1 - z, (py - (py - s.y * h) * (z / s.z) + dy) / h));
    s.z = z;
    const f = video.querySelector("iframe, video");
    if (f) { f.style.transformOrigin = "0 0"; f.style.transform = z > 1.01 || s.fest !== 1 ? `translate(${100 * s.x / s.fest}%, ${100 * s.y / s.fest}%) scale(${z / s.fest})` : ""; }
    const l = video.nextElementSibling;
    if (!l?.classList.contains("pebs-vz")) return;
    l.classList.toggle("gross", z > 1.01);
    l.querySelector(".pebs-vz-p").textContent = `${Math.round(z * 100)} %`;
  },
  _fest(video) {
    const s = PebsVideoZoom._stand(video);
    const f = video.querySelector("iframe, video");
    if (!f || s.fest === s.z) return;
    if (s.z < 1.01) Object.assign(s, { z: 1, x: 0, y: 0 });
    s.fest = s.z;
    f.style.width = f.style.height = s.z > 1 ? `${s.z * 100}%` : "";
    f.style.transform = s.z > 1 ? `translate(${100 * s.x / s.fest}%, ${100 * s.y / s.fest}%)` : "";
  },
  _schalten(video, leiste, an) {
    leiste.classList.toggle("an", an);
    leiste.querySelector("[data-vz=an] span").textContent = an ? "Fertig" : "Zoomen";
    let fl = video.querySelector(".pebs-vz-flaeche");
    if (!an) { fl?.remove(); return; }
    if (fl) return;
    fl = document.createElement("div");
    fl.className = "pebs-vz-flaeche";
    const finger = new Map();
    const lage = () => {
      const q = video.getBoundingClientRect();
      const p = [...finger.values()];
      const m = { x: p.reduce((a, f) => a + f.x, 0) / p.length - q.left, y: p.reduce((a, f) => a + f.y, 0) / p.length - q.top };
      return { ...m, weit: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1 : 0 };
    };
    let vor = null;
    fl.addEventListener("pointerdown", (ev) => {
      if (finger.size > 1) return;
      ev.preventDefault();
      try { fl.setPointerCapture(ev.pointerId); } catch (_err) { /* ohne geht es auch */ }
      finger.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      vor = lage();
    });
    fl.addEventListener("pointermove", (ev) => {
      if (!finger.has(ev.pointerId)) return;
      finger.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      const jetzt = lage();
      const z = PebsVideoZoom._stand(video).z * (vor.weit && jetzt.weit ? jetzt.weit / vor.weit : 1);
      PebsVideoZoom._setzen(video, z, vor.x, vor.y, jetzt.x - vor.x, jetzt.y - vor.y);
      vor = jetzt;
    });
    const los = (ev) => { finger.delete(ev.pointerId); vor = finger.size ? lage() : null; if (!finger.size) PebsVideoZoom._fest(video); };
    fl.addEventListener("pointerup", los);
    fl.addEventListener("pointercancel", los);
    let ruhe = 0;
    fl.addEventListener("wheel", (ev) => {
      ev.preventDefault();
      clearTimeout(ruhe);
      ruhe = setTimeout(() => PebsVideoZoom._fest(video), 250);
      const q = video.getBoundingClientRect();
      PebsVideoZoom._setzen(video, PebsVideoZoom._stand(video).z * Math.exp(-Math.max(-60, Math.min(60, ev.deltaY)) / 300), ev.clientX - q.left, ev.clientY - q.top);
    }, { passive: false });
    video.appendChild(fl);
  },
  anbinden(wurzel) {
    if (!wurzel || wurzel.__pebsVideoZoom) return;
    wurzel.__pebsVideoZoom = true;
    wurzel.addEventListener("click", (ev) => {
      const k = ev.target.closest?.("[data-vz]");
      const leiste = k?.parentNode;
      const video = leiste?.previousElementSibling;
      if (!video?.classList.contains("video")) return;
      ev.stopPropagation();
      const mitte = [video.clientWidth / 2, video.clientHeight / 2];
      const z = PebsVideoZoom._stand(video).z;
      if (k.dataset.vz === "an") PebsVideoZoom._schalten(video, leiste, !leiste.classList.contains("an"));
      else if (k.dataset.vz === "weg") { PebsVideoZoom._setzen(video, 1, 0, 0); PebsVideoZoom._schalten(video, leiste, false); } else PebsVideoZoom._setzen(video, z * (k.dataset.vz === "groesser" ? 1.5 : 1 / 1.5), ...mitte);
      PebsVideoZoom._fest(video);
    });
  },
};

// ------------------------------------------------------------------ Auf- und Zuklappen (gleich in allen peBs-Karten)
// Jeder aufklappbare Bereich (<details>) zeigt rechts in seiner Überschrift einen Doppelpfeil als Markierung: nach unten =
// lässt sich aufklappen, nach oben = ist offen. Die ganze Zeile der Überschrift reagiert auf Tipp und Klick, ein Tipp auf
// eine offene Überschrift klappt den Bereich wieder zu. Ist ein Bereich offen, steht an seinem Ende die Zeile „Zuklappen“
// mit Doppelpfeil nach oben – auch sie reagiert auf ganzer Breite. Danach rollt die Überschrift wieder ins Bild, falls sie
// nach oben hinausgeschoben war. Am Aufbau der Karte ändert sich nichts: Pfeil und Zeile unten sind reine Gestaltung
// (::after), der Tipp auf die Zeile unten wird an der Wurzel abgefangen; die Karte erfährt das Zuklappen wie gewohnt über
// „toggle“. Ausnehmen: <details data-pebs-klapp="aus"> (z. B. Menüs, die nur wie ein Aufklapp-Bereich gebaut sind).
// Bereiche mit eigenem Verfahren (die Karte merkt sich selbst, was offen ist, und zeichnet neu; ab 02.01.2027): In die Zeile
// oben kommt ${PebsKlappen.kopf(offen)} – Doppelpfeil rechts, mit kopf(offen, true) steht davor „aufklappen“ bzw.
// „zuklappen“, mit kopf(offen, false, true) sitzt der Pfeil oben (der aufgeklappte Inhalt steckt in derselben Zeile). Ans
// Ende des offenen Bereichs kommt ${PebsKlappen.fuss(`data-aktion="…"`)} mit genau den data-Angaben der Zeile oben: eine
// Zeile über die ganze Breite, die dasselbe auslöst; danach rollt die Zeile oben wieder ins Bild. Ein kleiner Knopf oder Link,
// der darunter etwas aufklappt, bekommt ${PebsKlappen.kopfKlein(offen)}: kleiner Doppelpfeil hinter dem Text.
// Einbinden: PebsKlappen.anbinden(shadowRoot) – auch für Fenster mit eigener Wurzel; mehrfaches Anbinden schadet nicht.
class PebsKlappen {
  static anbinden(wurzel) {
    if (!wurzel) return null;
    let k = PebsKlappen.gebunden.get(wurzel);
    if (!k) {
      k = new PebsKlappen(wurzel);
      PebsKlappen.gebunden.set(wurzel, k);
    }
    return k;
  }

  constructor(wurzel) {
    this.wurzel = wurzel;
    try {
      const blatt = new CSSStyleSheet();
      blatt.replaceSync(PebsKlappen.stil());
      wurzel.adoptedStyleSheets = [...(wurzel.adoptedStyleSheets || []), blatt];
    } catch (e) {
      return; // ältere Browser oder Tests ohne echtes DOM: ohne Pfeil und ohne Zeile unten
    }
    if (typeof wurzel.addEventListener !== "function") return;
    wurzel.addEventListener("click", (e) => this.klick(e));
    wurzel.addEventListener("click", (e) => this.fussKlick(e), true);
    wurzel.addEventListener("keydown", (e) => {
      if (e.defaultPrevented || (e.key !== "Enter" && e.key !== " ") || !e.target?.classList?.contains("pebs-klapp-fuss")) return;
      e.preventDefault();
      e.target.click();
    });
  }

  // Angaben für die Zeile oben eines Bereichs mit eigenem Verfahren
  static kopf(auf, wort = false, innen = false) {
    return ` data-pebs-kopf="${auf ? "auf" : "zu"}"${wort ? " data-pebs-wort" : ""}${innen ? " data-pebs-innen" : ""}`;
  }

  // kleiner Doppelpfeil hinter einem Knopf oder Link, der darunter etwas aufklappt
  static kopfKlein(auf) {
    return ` data-pebs-auf="${auf ? "auf" : "zu"}"`;
  }

  // Zeile „Zuklappen“ unten; angaben = dieselben data-Angaben wie in der Zeile oben
  static fuss(angaben, text = "Zuklappen") {
    return `<div class="pebs-klapp-fuss" role="button" tabindex="0" ${angaben}>${text}</div>`;
  }

  // Tipp auf „Zuklappen“ unten: Die Karte klappt selbst zu (gleiche data-Angaben) – hier rollt nur die Zeile oben ins Bild
  fussKlick(e) {
    const f = e.target?.closest?.(".pebs-klapp-fuss");
    if (!f || typeof requestAnimationFrame !== "function") return;
    const daten = [...f.attributes].filter((a) => a.name.startsWith("data-") && !/^data-pebs-(kopf|auf|wort|innen|weiter)$/.test(a.name));
    if (!daten.length) return;
    const passt = (el) => daten.every((a) => el.getAttribute(a.name) === a.value);
    const wahl = daten.map((a) => `[${a.name}]`).join("");
    const zeigen = (rest) => {
      const kopf = [...this.wurzel.querySelectorAll(`[data-pebs-kopf]${wahl}, [data-pebs-auf]${wahl}`)].find(passt);
      if (kopf && (kopf.getAttribute("data-pebs-kopf") || kopf.getAttribute("data-pebs-auf")) === "zu") {
        if (typeof PebsPosition !== "undefined" && PebsPosition.zeigen) return PebsPosition.zeigen(kopf);
        const r = kopf.getBoundingClientRect();
        const hoehe = window.innerHeight || document.documentElement.clientHeight;
        if (r.top < 64 || r.top > hoehe - 40) kopf.scrollIntoView({ block: "center", behavior: "auto" });
      } else if (rest) setTimeout(() => zeigen(rest - 1), 120);
    };
    requestAnimationFrame(() => requestAnimationFrame(() => zeigen(5)));
  }

  // Ein Klick, der den Bereich selbst trifft (nicht seinen Inhalt), und zwar in der Zeile ganz unten
  klick(e) {
    const d = e.target;
    if (!d || d.localName !== "details" || !d.open || d.getAttribute("data-pebs-klapp") === "aus") return;
    if (!PebsKlappen.inZeileUnten(d, e.clientY)) return;
    e.preventDefault();
    d.open = false;
    const kopf = d.querySelector(":scope > summary") || d;
    const zeigen = () => {
      const r = kopf.getBoundingClientRect();
      const hoehe = window.innerHeight || document.documentElement.clientHeight;
      if (r.top < 64 || r.bottom > hoehe) kopf.scrollIntoView({ block: "center", behavior: "auto" });
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(zeigen);
    else zeigen();
  }

  static inZeileUnten(d, y) {
    const r = d.getBoundingClientRect();
    let hoehe = 40, rand = 0;
    try {
      const zeile = getComputedStyle(d, "::after"), eigen = getComputedStyle(d);
      const px = (v) => parseFloat(v) || 0;
      hoehe = (px(zeile.height) || 20) + px(zeile.paddingTop) + px(zeile.paddingBottom) + px(zeile.borderTopWidth);
      rand = px(eigen.paddingBottom) + px(eigen.borderBottomWidth);
    } catch (e) {
      /* dann mit den üblichen Maßen */
    }
    return y >= r.bottom - rand - hoehe - 1 && y <= r.bottom;
  }

  static pfeil(pfad) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#8a8a8a" d="${pfad}"/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }

  static stil() {
    const K = `details:not([data-pebs-klapp="aus"])`;
    const runter = PebsKlappen.pfeil("M16.59,5.59L18,7L12,13L6,7L7.41,5.59L12,10.17L16.59,5.59M16.59,11.59L18,13L12,19L6,13L7.41,11.59L12,16.17L16.59,11.59Z");
    const hoch = PebsKlappen.pfeil("M7.41,18.41L6,17L12,11L18,17L16.59,18.41L12,13.83L7.41,18.41M7.41,12.41L6,11L12,5L18,11L16.59,12.41L12,7.83L7.41,12.41Z");
    return `
      ${K} > summary { cursor: pointer; list-style: none; position: relative; box-sizing: border-box; padding-right: 30px;
        min-height: 28px; -webkit-tap-highlight-color: transparent; }
      ${K} > summary::-webkit-details-marker { display: none; }
      ${K} > summary::marker { content: ""; }
      ${K} > summary::after { content: ""; position: absolute; right: 4px; top: 50%; width: 22px; height: 22px;
        margin: -11px 0 0; padding: 0; border: 0; transform: none; background: ${runter} center / 22px 22px no-repeat; }
      ${K}[open] > summary::after { background-image: ${hoch}; }
      ${K}[open]::after { content: "Zuklappen"; display: block; box-sizing: content-box; height: 20px; line-height: 20px;
        margin: 8px 0 0; padding: 10px 30px 10px 4px; border-top: 1px solid var(--divider-color, rgba(127, 127, 127, 0.3));
        color: var(--secondary-text-color, #727272); font-size: 13px; font-weight: 400; text-align: left; cursor: pointer;
        background: ${hoch} right 4px center / 22px 22px no-repeat; -webkit-tap-highlight-color: transparent; }
      [data-pebs-kopf] { position: relative; box-sizing: border-box; cursor: pointer; padding-right: 34px !important;
        -webkit-tap-highlight-color: transparent; }
      [data-pebs-kopf][data-pebs-innen] { padding-right: 0 !important; }
      [data-pebs-kopf]::after { content: ""; position: absolute; right: 6px; top: 50%; width: 22px; height: 22px; margin: -11px 0 0;
        padding: 0; border: 0; transform: none; background: #8a8a8a; pointer-events: none;
        -webkit-mask: ${runter} center / 22px 22px no-repeat; mask: ${runter} center / 22px 22px no-repeat; }
      [data-pebs-kopf="auf"]::after { -webkit-mask-image: ${hoch}; mask-image: ${hoch}; }
      [data-pebs-kopf][data-pebs-innen]::after { top: 10px; margin: 0; }
      [data-pebs-kopf][data-pebs-wort] { padding-right: 112px !important; }
      [data-pebs-kopf][data-pebs-wort]::before { content: "aufklappen"; position: absolute; right: 31px; top: 50%; height: 20px;
        margin: -10px 0 0; line-height: 20px; font-size: 12px; font-weight: 600; color: var(--primary-color, #03a9f4);
        white-space: nowrap; pointer-events: none; }
      [data-pebs-kopf="auf"][data-pebs-wort]::before { content: "zuklappen"; }
      [data-pebs-kopf][data-pebs-wort]::after { background: var(--primary-color, #03a9f4); }
      [data-pebs-auf]::after { content: ""; display: inline-block; flex: none; width: 16px; height: 16px; margin: 0 -2px 0 4px; padding: 0;
        border: 0; vertical-align: -3px; background: currentColor; -webkit-mask: ${runter} center / 16px 16px no-repeat;
        mask: ${runter} center / 16px 16px no-repeat; }
      [data-pebs-auf="auf"]::after { -webkit-mask-image: ${hoch}; mask-image: ${hoch}; }
      :is(.kpi, .kachel)[data-pebs-auf] { position: relative; }
      :is(.kpi, .kachel)[data-pebs-auf]::after { position: absolute; top: 7px; right: 8px; margin: 0; background: #8a8a8a; }
      .pebs-klapp-fuss { display: block; box-sizing: border-box; width: 100%; margin: 8px 0 2px; padding: 8px 34px 8px 10px;
        min-height: 36px; line-height: 20px; border: 0; border-radius: 8px; font-size: 13px; font-weight: 600; text-align: left;
        color: var(--secondary-text-color, #727272); cursor: pointer; user-select: none; -webkit-user-select: none;
        background: ${hoch} right 6px center / 22px 22px no-repeat rgba(127, 127, 127, 0.14);
        -webkit-tap-highlight-color: transparent; }
      @media (max-width: 480px) {
        [data-pebs-kopf][data-pebs-wort] { padding-right: 34px !important; }
        [data-pebs-kopf][data-pebs-wort]::before { display: none; }
      }
    `;
  }
}
PebsKlappen.gebunden = new WeakMap();
// ------------------------------------------------------------------ Ende „Auf- und Zuklappen“

// ------------------------------------------------------------------ Fragezeichen und Zahnrad (gleich in allen peBs-Karten)
// Über der Karte steht rechts außen eine schmale Zeile mit zwei Zeichen: Fragezeichen = Erklärungen (grün umrandet),
// Zahnrad = Einstellungen (blau umrandet). Nur die Zeichen öffnen (nicht die Zeile, kein Pfeil nach unten); der Bereich
// geht direkt darunter auf und schiebt die Karte nach unten. Oben und unten hat er je eine Zeile in der Rahmenfarbe mit
// Pfeil nach oben, die auf ganzer Breite schließt. Die Erklärungen sind nach Abschnitten gegliedert (Balken über die
// ganze Breite): „Zu den Einstellungen“ (nur solange sie offen sind), „Zum Reiter …“ (nur der gerade offene), „Allgemein“.
// Muster: peBs FRITZ!Box-Infos 1.14.0 (Wünsche des Nutzers vom 30.12.2026); Stand des Bausteins: 30.12.2026.
//
// Einbinden (Karten, die alles neu zeichnen – shadowRoot.innerHTML = …):
//   direkt nach dem Zeichnen, vor dem Anbinden der Klicks:
//     PebsLeiste.zeichnen(this, { hilfe: () => [[titel, html], …], einst: () => html, geaendert: bool, neu: () => this._render() });
//   hilfe  – Abschnitte der Erklärungen; leere fallen weg. Fehlt hilfe, gibt es kein Fragezeichen.
//   einst  – eigene Einstellungen der Karte als HTML (wird in den blauen Bereich gesetzt). Fehlt einst, zeigt die Karte
//            das Zahnrad nur, wenn „peBs Menü-Zahlen“ Schalter für sie hat (es fragt dann pebsEinstellungenPlatz() ab).
//   einstHilfe – Erklärung zu den Einstellungen (HTML), steht bei offenen Einstellungen als erster Abschnitt.
//   geaendert – oranger Punkt am Zahnrad (nicht gespeicherte Änderungen).
//   schonen – true: Erklärungen und Einstellungen nur bei Änderung neu setzen, die Einstellungen nie, während darin
//            getippt wird (für Karten, die nur Teile neu zeichnen und ihre Klicks an der Wurzel abfangen).
//   neu    – zeichnet die Karte neu, wenn ein Bereich auf- oder zugeht. Fehlt neu (Karten, die ihr Gerüst nur einmal bauen),
//            zeichnet nur der Baustein seine Zeile und Bereiche neu.
//   In der Karte außerdem: pebsEinstellungenPlatz() { return PebsLeiste.platz(this); }
// Der Baustein hält seine Zeile und die beiden Bereiche in einem eigenen Knoten und setzt ihn nach jedem Zeichnen wieder
// an den Anfang – so überleben die Schalter von „peBs Menü-Zahlen“ das Neuzeichnen. Offen/zu merkt er sich selbst:
// PebsLeiste.offen(karte, "einst" | "hilfe") und PebsLeiste.oeffnen(karte, name, auf = true, zeichnen = true).
class PebsLeiste {
  static stand(karte) {
    return (karte._pl ||= { hilfe: false, einst: false, mz: 0, knoten: null, opt: {}, gebunden: false });
  }

  static offen(karte, name) { return !!PebsLeiste.stand(karte)[name === "hilfe" ? "hilfe" : "einst"]; }

  static oeffnen(karte, name, auf = true, zeichnen = true) {
    const p = PebsLeiste.stand(karte), n = name === "hilfe" ? "hilfe" : "einst";
    if (p[n] === !!auf) return;
    p[n] = !!auf;
    if (!zeichnen) return;
    if (typeof p.opt.neu === "function") p.opt.neu(); else PebsLeiste.zeichnen(karte, p.opt); // ohne „neu“ zeichnet nur der Baustein neu
  }

  // Für „peBs Menü-Zahlen“ (ab 2.14.0): Platz für seine Schalter, solange die Einstellungen offen sind
  static platz(karte) {
    const p = PebsLeiste.stand(karte), neu = !PebsLeiste.mzDa(p);
    p.mz = Date.now();
    if (neu && p.knoten) PebsLeiste.leiste(karte); // jetzt ist bekannt, dass es Schalter gibt: Zahnrad zeigen
    return p.einst && p.knoten ? p.knoten.querySelector("#pl-mz") : null;
  }

  static mzDa(p) { return Date.now() - p.mz < 20000; }

  static esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  static bauen(karte) {
    const p = PebsLeiste.stand(karte);
    if (p.knoten) return p.knoten;
    const k = p.knoten = document.createElement("div");
    k.id = "pl";
    const zu = (name, icon, text) => `<div id="pl-${name}" class="pl pl-${name}" hidden><button type="button" class="pl-zu" data-pl="${name}-zu" title="${text} schließen"><ha-icon icon="${icon}"></ha-icon><span>${text}</span><i class="pl-version"></i><b>▴</b></button><div id="pl-${name}-inhalt" class="pl-inhalt"></div>${name === "einst" ? `<div id="pl-mz" class="pl-inhalt pl-mz"></div>` : ""}<button type="button" class="pl-zu unten" data-pl="${name}-zu" data-unten="1" title="${text} schließen"><b>▴</b>${text} schließen</button></div>`;
    k.innerHTML = `<style>${PebsLeiste.stil()}</style><div id="pl-leiste"></div>${zu("hilfe", "mdi:help-circle-outline", "Erklärungen")}${zu("einst", "mdi:cog-outline", "Einstellungen")}`;
    return k;
  }

  static binden(karte) {
    const p = PebsLeiste.stand(karte), w = karte.shadowRoot;
    if (p.gebunden || !w || typeof w.addEventListener !== "function") return;
    p.gebunden = true;
    w.addEventListener("click", (ev) => {
      const el = (ev.composedPath?.() || []).find((x) => x?.dataset?.pl);
      if (!el || !p.knoten?.contains(el)) return;
      ev.stopPropagation();
      const a = el.dataset.pl;
      if (a === "hilfe") PebsLeiste.oeffnen(karte, "hilfe", !p.hilfe);
      else if (a === "einst") PebsLeiste.oeffnen(karte, "einst", !p.einst);
      else if (a === "hilfe-zu" || a === "einst-zu") {
        PebsLeiste.oeffnen(karte, a.startsWith("hilfe") ? "hilfe" : "einst", false);
        // unten geschlossen: die Zeile mit den Zeichen wieder ins Bild holen (nur so weit wie nötig)
        if (el.dataset.unten) {
          const z = p.knoten.querySelector("#pl-leiste");
          if (typeof PebsPosition !== "undefined" && PebsPosition.zeigen) PebsPosition.zeigen(z);
        }
      }
    }, true);
  }

  static leiste(karte) {
    const p = PebsLeiste.stand(karte), o = p.opt, ziel = p.knoten.querySelector("#pl-leiste");
    const mitHilfe = typeof o.hilfe === "function", mitEinst = typeof o.einst === "function" || PebsLeiste.mzDa(p);
    if (!mitEinst && p.einst) p.einst = false;
    const html = !mitHilfe && !mitEinst ? "" : `<div class="pl-leiste">${mitHilfe ? `<button type="button" class="pl-knopf pl-k-hilfe${p.hilfe ? " an" : ""}" data-pl="hilfe" aria-expanded="${p.hilfe}" aria-label="Erklärungen" title="Erklärungen zu dem, was gerade offen ist"><ha-icon icon="mdi:help-circle-outline"></ha-icon></button>` : ""}${mitEinst ? `<button type="button" class="pl-knopf pl-k-einst${p.einst ? " an" : ""}" data-pl="einst" aria-expanded="${p.einst}" aria-label="Einstellungen" title="Einstellungen${o.geaendert ? " – nicht gespeicherte Änderungen" : ""}"><ha-icon icon="mdi:cog-outline"></ha-icon>${o.geaendert ? `<span class="pl-punkt">•</span>` : ""}</button>` : ""}</div>`;
    if (p.leisteHtml !== html) { ziel.innerHTML = html; p.leisteHtml = html; }
  }

  static zeichnen(karte, opt = {}) {
    const w = karte.shadowRoot;
    if (!w || typeof document === "undefined" || typeof w.insertBefore !== "function") return; // Tests ohne echtes DOM: ohne Zeile
    const p = PebsLeiste.stand(karte);
    p.opt = opt;
    const k = PebsLeiste.bauen(karte);
    PebsLeiste.binden(karte);
    if (w.firstChild !== k) w.insertBefore(k, w.firstChild);
    // Versionsnummer der Karte rechts in der Kopfzeile beider Bereiche (opt.version), statt unten in den Erklärungen
    k.querySelectorAll(".pl-version").forEach((v) => { const nr = opt.version || karte.pebsVersion; const s = nr ? `Version ${nr}` : ""; if (v.textContent !== s) v.textContent = s; });
    PebsLeiste.leiste(karte);
    const teil = (titel, html) => (html ? `<div class="pl-teil"><div class="pl-titel">${titel}</div>${html}</div>` : "");
    const hilfe = k.querySelector("#pl-hilfe"), einst = k.querySelector("#pl-einst");
    // zuerst die Einstellungen: Ihre Erklärung („Zu den Einstellungen“) kann dabei erst entstehen
    einst.hidden = !p.einst;
    const eigen = p.einst && typeof opt.einst === "function" ? opt.einst() || "" : "";
    const ziel = k.querySelector("#pl-einst-inhalt");
    // schonen: Bereich nur bei Änderung neu setzen und nie, während darin getippt wird (Karten, die nur Teile neu zeichnen)
    const aktiv = w.activeElement, tippt = opt.schonen && aktiv && ziel.contains(aktiv) && /^(INPUT|TEXTAREA|SELECT)$/.test(aktiv.tagName);
    if (!(opt.schonen && (tippt || p.einstHtml === eigen))) { ziel.innerHTML = eigen; p.einstHtml = eigen; }
    ziel.hidden = !eigen;
    const hilfeAuf = p.hilfe && typeof opt.hilfe === "function";
    hilfe.hidden = !hilfeAuf;
    const hilfeHtml = hilfeAuf
      ? (p.einst && opt.einstHilfe ? teil("Zu den Einstellungen", typeof opt.einstHilfe === "function" ? opt.einstHilfe() : opt.einstHilfe) : "")
        + (opt.hilfe() || []).filter(Boolean).map(([t, h]) => teil(t, h)).join("")
      : "";
    // schonen: Aufgeklapptes bleibt offen, solange sich der Text nicht ändert
    if (!(opt.schonen && p.hilfeHtml === hilfeHtml)) { k.querySelector("#pl-hilfe-inhalt").innerHTML = hilfeHtml; p.hilfeHtml = hilfeHtml; }
  }

  static stil() {
    const grund = "var(--card-background-color, var(--ha-card-background, #fff))";
    return `
      #pl { display: block; color: var(--primary-text-color); font-size: 14px; }
      .pl-leiste { display: flex; justify-content: flex-end; align-items: center; gap: 2px; min-height: 32px; padding: 0 8px; }
      .pl-knopf { position: relative; flex: none; display: flex; align-items: center; justify-content: center; width: 40px; height: 32px; padding: 0; border: 0; border-radius: 8px; background: none; color: var(--secondary-text-color); cursor: pointer; --mdc-icon-size: 20px; }
      .pl-knopf:hover, .pl-knopf:focus-visible { color: var(--primary-color); background: color-mix(in srgb, var(--primary-color) 10%, transparent); outline: none; }
      .pl-knopf.pl-k-einst.an { color: #1976d2; } .pl-knopf.pl-k-hilfe.an { color: var(--success-color, #43a047); }
      .pl-punkt { position: absolute; top: -2px; right: 4px; font-size: 20px; line-height: 1; color: var(--accent-color, #ff9800); }
      .pl { --pl-farbe: #1976d2; --pl-grund: color-mix(in srgb, var(--primary-text-color) 7%, ${grund}); --pl-kopf: color-mix(in srgb, var(--primary-text-color) 28%, ${grund});
        margin: 0 8px 8px; border: 2px solid var(--pl-farbe); border-radius: 12px; overflow: hidden; background: var(--pl-grund); color: var(--primary-text-color); }
      .pl[hidden], .pl-inhalt[hidden] { display: none; }
      .pl-hilfe { --pl-farbe: var(--success-color, #43a047); --pl-grund: color-mix(in srgb, var(--success-color, #43a047) 9%, ${grund}); --pl-kopf: color-mix(in srgb, var(--success-color, #43a047) 46%, ${grund}); }
      .pl-zu { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 26px; margin: 0; padding: 2px 12px; border: 0; border-radius: 0; background: var(--pl-farbe); font: inherit; font-size: 13px; font-weight: 600; color: #fff; cursor: pointer; text-align: left; --mdc-icon-size: 16px; }
      .pl-zu span { flex: 1; min-width: 0; } .pl-zu .pl-version { flex: none; font-style: normal; font-weight: 400; font-size: 12px; opacity: .9; } .pl-zu b { flex: none; font-size: 13px; padding: 0 6px; }
      .pl-zu.unten { justify-content: center; font-weight: 500; } .pl-zu.unten b { padding: 0 6px 0 0; }
      .pl-inhalt { padding: 6px 12px 8px; } .pl-mz:empty { display: none; } .pl-inhalt:not([hidden]) + .pl-mz { border-top: 1px solid var(--divider-color); }
      .pl-titel { margin: 10px -12px 4px; padding: 6px 12px; background: var(--pl-kopf); font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--primary-text-color); }
      .pl-hilfe .pl-inhalt { padding-top: 0; } .pl-hilfe .pl-teil:first-child > .pl-titel { margin-top: 0; }
      .pl-einst #pl-einst-inhalt h3, .pl-einst #pl-einst-inhalt h4 { margin: 14px -12px 8px; padding: 6px 12px; background: var(--pl-kopf); font-size: 13.5px; font-weight: 700; display: flex; align-items: center; gap: 6px; }
      .pl-einst #pl-einst-inhalt > :first-child > h4:first-child, .pl-einst #pl-einst-inhalt > h4:first-child { margin-top: -6px; }
      /* Einstellungen, die die Karte bisher als eigenen Kasten (.einst) in sich zeigte: ohne dessen Rahmen */
      #pl .pl-einst .einst { border: 0; border-radius: 0; padding: 0; margin: 0; background: none; }
      /* Einstellungen, die die Karte bisher als Fenster (.dialog) zeigte: hier ohne Kasten, Schatten und feste Breite */
      #pl .pl-einst .dialog { position: static; width: auto; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; border-radius: 0; box-shadow: none; background: none; overflow: visible; transform: none; animation: none; }
      /* … oder als Kasten in der Kopfzeile (.panel.settings mit eigener Überschrift .p-title) */
      #pl .pl-einst .panel { max-width: none; margin: 0; padding: 0; border: 0; border-radius: 0; box-shadow: none; background: none; }
      #pl .pl-einst .panel > .p-title:first-child { display: none; }
      /* Erklärungen als Zeilen – gleich, wie die Karte ihre zugeklappten Erklärungen baut (details.pebs-hilfe, .hilfe, .erkl …) */
      #pl .pl-hilfe details { margin: 0; padding: 0; border: 0; border-radius: 0; background: none; box-shadow: none; }
      #pl .pl-hilfe details + details { border-top: 1px solid color-mix(in srgb, var(--pl-farbe) 18%, transparent); }
      #pl .pl-hilfe details > summary { display: flex; align-items: center; gap: 6px; margin: 0; padding: 8px 0; font-size: 14px; font-weight: 400; color: var(--primary-text-color); cursor: pointer; list-style: none; }
      #pl .pl-hilfe details > summary::-webkit-details-marker { display: none; }
      #pl .pl-hilfe details > summary ha-icon { --mdc-icon-size: 18px; flex: none; color: var(--secondary-text-color); transform: none; }
      #pl .pl-hilfe details > summary .pebs-hilfe-pfeil, #pl .pl-hilfe details > summary .pfeil, #pl .pl-hilfe details > summary ha-icon[icon^="mdi:chevron"] { display: none; }
      #pl .pl-hilfe details > :not(summary) { font-size: 13.5px; line-height: 1.45; color: var(--primary-text-color); }
      #pl .pl-hilfe details ul { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 5px; }
      #pl .pl-hilfe details p { margin: 6px 0 0; }
      /* Aufklappbare Zeilen hinterlegt: zugeklappt grau, aufgeklappt oben und unten in der Farbe des Bereichs (hellgrün bzw. hellblau) */
      .pl { --pl-zeile: color-mix(in srgb, var(--primary-text-color) 9%, var(--pl-grund)); --pl-zeile-offen: color-mix(in srgb, var(--pl-farbe) 26%, var(--pl-grund)); }
      #pl .pl details > summary { background-color: var(--pl-zeile); }
      #pl .pl details[open] > summary, #pl .pl details[open]::after { background-color: var(--pl-zeile-offen); }
      #pl .pl details[open]::after { border-top: 0; color: var(--primary-text-color); }
      #pl .pl-hilfe details > summary { margin: 0 -12px; padding: 4px 42px 4px 12px; min-height: 0; }
      #pl .pl-hilfe details > summary::after { right: 12px; }
      #pl .pl-hilfe details[open]::after { margin: 10px -12px 0; padding: 2px 42px 2px 12px; background-position: right 12px center; }
      #pl .pl-einst details[open]::after { padding-top: 2px; padding-bottom: 2px; }
      /* Keine feinen Trennlinien zwischen den Abschnitten der Einstellungen: Die Überschriften-Balken trennen schon */
      #pl .pl-einst #pl-einst-inhalt section { border-top: 0; border-bottom: 0; margin: 0; padding: 0; }
      /* Kein Leerraum vor den Überschriften-Balken: oben direkt unter der Kopfzeile, dazwischen nur 6 px Luft zum Inhalt davor */
      #pl .pl-einst .pl-inhalt { padding-top: 0; }
      #pl .pl-einst #pl-einst-inhalt h3, #pl .pl-einst #pl-einst-inhalt h4 { margin-top: 6px; }
      #pl .pl-einst #pl-einst-inhalt > :first-child > h3:first-child, #pl .pl-einst #pl-einst-inhalt > :first-child > h4:first-child, #pl .pl-einst #pl-einst-inhalt > h3:first-child, #pl .pl-einst #pl-einst-inhalt > h4:first-child { margin-top: 0; }
      #pl .pl-einst #pl-einst-inhalt section > :last-child { margin-bottom: 0; }
      #pl .pl-einst #pl-einst-inhalt hr { display: none; }
      #pl .pl-hilfe details > :not(summary) { margin-top: 8px; }
      @media print { #pl { display: none; } }
    `;
  }
}
// ------------------------------------------------------------------ Ende „Fragezeichen und Zahnrad“

class PebsBvbKarte extends HTMLElement {
  // Rückmeldung beim Speichern (Knopf blinkt, dann ✓ oder ✗)
  get _sp() {
    if (!this.__sp) this.__sp = new PebsSpeichern(this.shadowRoot);
    return this.__sp;
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    PebsPosition.anbinden(this.shadowRoot);
    PebsKlappen.anbinden(this.shadowRoot);
    PebsVideoZoom.anbinden(this.shadowRoot);
    this._mk = new PebsMarkieren(this.shadowRoot);
    PebsLeeren.anbinden(this.shadowRoot); // ✕ zum Leeren in allen Eingabe- und Suchfeldern
    PebsAktualisieren.anbinden(this.shadowRoot); // animierte Aktualisieren-Knöpfe
    this._tab = "spiel";
    this._d = null;
    this._fehler = null;
    this._tabelle = "bundesliga";
    this._torjaeger = "bl_tore";
    this._kaderSuche = "";
    this._kaderSort = "position";
    this._kaderFilter = "alle";
    this._transferStatus = "alle";
    this._transferRichtung = "alle";
    this._newsFilter = "alle";
    this._newsSuche = "";
    this._newsAnzahl = 30;
    this._eben = new Set(); // eben Angetipptes gilt sofort als gelesen, bis der Lesestand vom Server da ist
    this._auf = new Set();
    this._offen = new Set(); // aufgeklappte Bereiche mit data-offen (z. B. das Protokoll) bleiben beim Neuzeichnen offen
    this._abos = null;
    this._teile = {};
    this._gebaut = false;
    this.shadowRoot.addEventListener("toggle", (e) => this._aufToggle(e), true); // „toggle“ steigt nicht auf
    this.shadowRoot.addEventListener("click", (e) => this._aufKlick(e));
    this.shadowRoot.addEventListener("input", (e) => this._aufEingabe(e));
    this.shadowRoot.addEventListener("change", (e) => this._aufEingabe(e));
  }

  static getStubConfig() { return {}; }

  setConfig(config) {
    this._config = config || {};
    if (this._config.tab && TABS.some((t) => t[0] === this._config.tab)) this._tab = this._config.tab;
    if (this._config.tab === "einstellungen") PebsLeiste.oeffnen(this, "einst", true, false); // ab 1.13.0 kein Reiter mehr
  }

  getCardSize() { return 12; }

  getGridOptions() { return { columns: "full", min_columns: 6 }; }

  // ab 1.9.0: Reiter für die Fragen an Claude (Baustein „Weitergeben“ schickt ihn mit)
  pebsReiter() { return this._tab; }

  // ab 1.13.0: Platz für die Schalter von „peBs Menü-Zahlen“ im Einstellungsbereich hinter dem Zahnrad
  pebsEinstellungenPlatz() { return PebsLeiste.platz(this); }
  get pebsVersion() { return VERSION; } // steht rechts in der Kopfzeile des grünen und des blauen Bereichs

  set hass(hass) {
    const erst = !this._hass;
    this._hass = hass;
    if (PebsWeitergeben.claudeNeu(this, hass) && !erst && this._d) { this._gebaut = false; this._render(); }
    if (!this._uhr || this._uhr.zone !== hass.config?.time_zone) this._uhr = new Uhr(hass.config?.time_zone);
    const dunkel = !!hass.themes?.darkMode;
    if (dunkel !== this._dunkel) { this._dunkel = dunkel; this._gebaut = false; if (this._d) this._render(); }
    if (erst) { this._laden(); this._abonnieren(); }
  }

  connectedCallback() {
    if (this._hass && !this._abo) this._abonnieren();
    if (!this._ticker) this._ticker = setInterval(() => this._render(), 30000);
  }

  disconnectedCallback() {
    if (this._abo) { Promise.resolve(this._abo).then((ab) => ab && ab()).catch(() => {}); this._abo = null; }
    if (this._ticker) { clearInterval(this._ticker); this._ticker = null; }
  }

  async _laden() {
    if (!this._hass) return;
    try {
      this._d = await this._hass.callWS({ type: `${DOMAIN}/daten` });
      this._fehler = null;
      const offen = this._offeneIds(true);
      for (const id of this._eben) if (!offen.has(id)) this._eben.delete(id);
    } catch (err) {
      this._fehler = (err && err.message) || String(err);
    }
    this._render();
  }

  _abonnieren() {
    if (!this._hass?.connection || this._abo) return;
    this._abo = this._hass.connection.subscribeMessage(() => {
      clearTimeout(this._neuTimer);
      this._neuTimer = setTimeout(() => this._laden(), 400);
    }, { type: `${DOMAIN}/abonnieren` }).catch(() => { this._abo = null; });
  }

  // ------------------------------------------------------------ Zeichnen

  _render() {
    if (!this._hass) return;
    if (this._mk.halten(() => this._render())) return;
    const wurzel = this.shadowRoot;
    if (!this._gebaut) {
      wurzel.innerHTML = `<style>${this._css()}</style><ha-card><div id="kopf"></div><div id="live"></div><nav id="tabs" class="tabs"></nav><div id="inhalt" class="inhalt"></div></ha-card>`;
      this._teile = {};
      this._gebaut = true;
    }
    this._setzen(wurzel.getElementById("kopf"), "kopf", this._kopf());
    this._setzen(wurzel.getElementById("live"), "live", this._liveBanner());
    this._setzen(wurzel.getElementById("tabs"), "tabs", this._tabsHtml());
    const inhalt = wurzel.getElementById("inhalt");
    const teile = this._fehler && !this._d ? [["fehler", this._fehlerHtml()]] : !this._d ? [["laden", `<div class="leer"><ha-icon icon="mdi:progress-clock"></ha-icon><div>Lade BVB-Infos …</div></div>`]] : this._inhalt().filter(([id]) => id !== "erkl"); // ab 1.13.0: Erklärungen stehen hinter dem Fragezeichen
    const kennung = `${this._tab}|${teile.map((t) => t[0]).join(",")}`;
    if (this._teile.__kennung !== kennung) {
      inhalt.innerHTML = teile.map(([id]) => `<div data-teil="${id}"></div>`).join("");
      this._teile = { __kennung: kennung, kopf: this._teile.kopf, live: this._teile.live, tabs: this._teile.tabs };
    }
    for (const [id, html] of teile) this._setzen(inhalt.querySelector(`[data-teil="${id}"]`), `t:${id}`, html);
    this._neuZeigen();
    this._bilderPruefen();
    this._plZeichnen();
  }

  /* Zeile mit Fragezeichen und Zahnrad über der Karte (Baustein PebsLeiste) */
  _plZeichnen() {
    const erkl = (teile) => (teile.find(([id]) => id === "erkl") || [])[1] || "";
    PebsLeiste.zeichnen(this, this._d ? {
      hilfe: () => [
        [`Zum Reiter „${esc((TABS.find((x) => x[0] === this._tab) || TABS[0])[1])}“`, erkl(this._inhalt())],
        ["Allgemein", this._erklAllgemein()],
      ],
      einst: () => this._tabEinstellungen().filter(([id]) => id !== "erkl").map((x) => x[1]).join(""),
      einstHilfe: () => erkl(this._tabEinstellungen()),
      schonen: true,
      neu: () => this._render(),
    } : {});
  }

  _erklAllgemein() {
    return this._erkl("Fragezeichen und Zahnrad (neu in 1.13)", `<ul>
      <li>Alle Erklärungen stehen jetzt hinter dem <b>Fragezeichen</b> rechts über der Karte – immer nur die zum Reiter, der gerade offen ist, und darunter „Allgemein“.</li>
      <li>Den Reiter „Einstellungen“ gibt es nicht mehr: Das <b>Zahnrad</b> daneben öffnet die Einstellungen direkt unter der Zeile, der offene Reiter bleibt darunter stehen. Dort stehen auch die Schalter „Im Menü mitzählen“.</li>
      <li>Nur die beiden Zeichen öffnen. Der Bereich ist grün (Erklärungen) bzw. blau (Einstellungen) umrandet und lässt sich oben und unten über die Zeile mit dem Pfeil schließen.</li>
      <li>Jede aufklappbare Zeile zeigt rechts einen Doppelpfeil und reagiert auf ganzer Breite; offen steht an ihrem Ende „Zuklappen“. Neu in 1.13.1: Aufklappbare Zeilen sind hinterlegt (zugeklappt grau, offen hellgrün bzw. in den Einstellungen hellblau) und schmaler, in den Einstellungen gibt es keine Trennlinien und Leerräume mehr vor den Überschriften, und die Versionsnummer steht rechts in der Kopfzeile neben dem Pfeil.</li>
      <li><b>Trikot groß ansehen und drucken (neu in 1.14):</b> Ein Tipp auf das Bild des Trikots öffnet es groß – mit Plus und Minus, zwei Fingern zum Zoomen und „Drucken“ direkt auf dem Drucker zu Hause. Das Kreuz oder die Zurück-Taste schließt es. Der Text darunter führt weiter zur Webseite. Braucht den peBs Assistenten (ab 1.122).</li>
      <li><b>Logos und Vorschaubilder groß ansehen (neu in 1.15):</b> Zwei Finger auf einem Vereinslogo oder dem Vorschaubild eines Videos auseinanderziehen – es öffnet groß, mit Zoom und „Drucken“. Ein einzelner Tipp macht weiter dasselbe wie immer. Am Rechner: Strg halten und am Mausrad drehen. Braucht den peBs Assistenten (ab 1.124).</li>
      <li><b>Video vergrößern (neu in 1.15):</b> Unter jedem Video, das hier läuft, steht „Zoomen“. Antippen, dann mit zwei Fingern vergrößern und mit einem Finger verschieben; das Video läuft weiter. „Fertig“ gibt dir die Knöpfe des Videos zurück, die Vergrößerung bleibt. „Wieder ganz zeigen“ stellt zurück. Warum ein Knopf? Solange er aus ist, gehört jede Berührung dem YouTube-Player, die Karte bekommt davon nichts mit.</li></ul>`);
  }

  // ------------------------------------------------------------ Lesestand (gleiche Zahlen an Reiter, Bereich, Eintrag)

  /* Kennungen (gid) von allem, was noch neu ist */
  _offeneIds(vomServer = false) {
    const d = this._d || {};
    const ids = [...(d.news || []), ...(d.news_highlights || [])].filter((n) => n.ungelesen).map((n) => n.gid);
    for (const s of d.letzte_spiele || []) ids.push(...(s.ungelesen || []));
    return new Set(vomServer ? ids : ids.filter((id) => !this._eben.has(id)));
  }

  _neuNews() { const offen = this._offeneIds(); return [...((this._d || {}).news || []), ...((this._d || {}).news_highlights || [])].filter((n) => offen.has(n.gid)).length; }

  _neuSpiel(s) { return ((s && s.ungelesen) || []).filter((id) => !this._eben.has(id)).length; }

  _neuSpiele() { return ((this._d || {}).letzte_spiele || []).reduce((n, s) => n + this._neuSpiel(s), 0); }

  _neuZahl(n, titel = "neu") { return n ? ` <span class="zahl neu" title="${n} ${titel}">${n}</span>` : ""; }

  /* Markierung am Eintrag: steht immer im HTML und wird nur ein- oder ausgeblendet (_neuZeigen) – so bleibt das HTML
     der Bereiche gleich, und laufende Videos starten beim Abhaken nicht neu */
  _neuKnopf(gid, text = "Gesehen") {
    return gid ? `<button type="button" class="neu-knopf" data-neu="${esc(gid)}" data-aktion="gelesen" title="Neu – antippen, dann zählt es nicht mehr mit"><span class="neu-punkt"></span>Neu<ha-icon icon="mdi:check"></ha-icon>${text}</button>` : "";
  }

  _neuZeigen() {
    const offen = this._offeneIds();
    this.shadowRoot.querySelectorAll("[data-neu]").forEach((el) => el.classList.toggle("da", offen.has(el.dataset.neu)));
  }

  _rueckKnopf() {
    const bis = Date.parse(((this._d || {}).neu || {}).rueck_bis || "");
    return !isNaN(bis) && Date.now() < bis ? `<button type="button" class="knopf flach klein" data-aktion="gelesen-rueck" title="Das letzte Abhaken zurücknehmen (10 Minuten lang)"><ha-icon icon="mdi:undo"></ha-icon><span>Rückgängig</span></button>` : "";
  }

  _neuLeiste(n, bereich, text, knopf) {
    const rueck = this._rueckKnopf();
    if (!n && !rueck) return "";
    return `<div class="neu-leiste">${n ? `<span>${this._neuZahl(n)} ${text}</span><button type="button" class="knopf flach klein" data-aktion="gelesen-alle" data-bereich="${bereich}"><ha-icon icon="mdi:check-all"></ha-icon><span>${knopf}</span></button>` : ""}${rueck}</div>`;
  }

  async _gelesen(daten) {
    await this._hass.callWS({ type: "call_service", domain: DOMAIN, service: "gelesen", service_data: daten, return_response: true });
    await this._laden();
    return true;
  }

  /* Beim Öffnen oder Abspielen: gilt sofort als gelesen, gespeichert wird im Hintergrund */
  _ebenGelesen(gid) {
    if (!gid || !this._offeneIds().has(gid)) return;
    this._eben.add(gid);
    this._gelesen({ eintraege: [gid] }).catch(() => { this._eben.delete(gid); this._render(); });
  }

  /* Bereich nur neu setzen, wenn sich sein HTML geändert hat und niemand gerade darin tippt (Videos laufen weiter) */
  _setzen(el, schluessel, html) {
    if (!el || this._teile[schluessel] === html) return;
    const aktiv = this.shadowRoot.activeElement;
    if (aktiv && el.contains(aktiv) && /^(INPUT|TEXTAREA|SELECT)$/.test(aktiv.tagName)) return;
    el.innerHTML = html;
    this._teile[schluessel] = html;
  }

  _bilderPruefen() {
    this.shadowRoot.querySelectorAll("img[data-ersatz]").forEach((img) => {
      if (img._pebsErsatz) return;
      img._pebsErsatz = true;
      const fehlt = () => img.closest(img.dataset.ersatz)?.classList.add("ohne");
      img.addEventListener("error", fehlt);
      if (img.complete && img.naturalWidth === 0 && img.getAttribute("src")) fehlt();
    });
    // Vereinswappen, die nicht laden (fremde Server), ausblenden statt ein kaputtes Bild zu zeigen
    this.shadowRoot.querySelectorAll("img.logo").forEach((img) => {
      if (img._pebsWeg) return;
      img._pebsWeg = true;
      const weg = () => { img.style.display = "none"; };
      img.addEventListener("error", weg);
      if (img.complete && img.naturalWidth === 0 && img.getAttribute("src")) weg();
    });
  }

  _fehlerHtml() {
    return `<div class="hinweis-box fehler"><ha-icon icon="mdi:alert-circle-outline"></ha-icon><div><b>peBs BVB-Infos antwortet nicht.</b><br>${esc(this._fehler)}<br><small>Ist die Integration eingerichtet (Einstellungen → Geräte & Dienste)?</small></div></div>`;
  }

  /* Neuester gelungener Abruf über alle Quellen */
  _abrufZeit() {
    const zeiten = Object.values(this._d?.status || {}).map((s) => Date.parse((s && s.ok) || "")).filter((t) => !Number.isNaN(t));
    return zeiten.length ? Math.max(...zeiten) : null;
  }

  _kopf() {
    const d = this._d || {};
    const titel = this._config?.titel || "peBs BVB-Infos";
    const n = d.naechstes;
    const unter = n ? `Nächstes Spiel ${esc(this._uhr.relativTag(n.anpfiff))} ${esc(this._uhr.uhrzeit(n.anpfiff))} Uhr gegen ${esc(n.gegner)}` : "";
    const webseite = linkOk(d.webseite) ? d.webseite : "https://www.bvb.de";
    return `<div class="kopf"><div class="kopf-links"><div class="titel"><ha-icon icon="mdi:soccer"></ha-icon><span>${esc(titel)}</span></div>
      <div class="unter">${unter}</div>
      ${this._d ? `<div class="unter">${pebsStand(this._abrufZeit())}</div>` : ""}
      <div class="knoepfe"><a class="knopf flach klein" href="${esc(webseite)}" target="_blank" rel="noopener" title="Offizielle Website von Borussia Dortmund"><ha-icon icon="mdi:open-in-new"></ha-icon><span>bvb.de</span></a>
      <button type="button" class="knopf flach klein" data-pebs-ak data-aktion="aktualisieren" title="Spielplan, Tabelle, Live-Daten, News und Videos jetzt abrufen – und die Claude-Recherche sofort starten, wenn etwas offen ist (z. B. Video oder Noten)"><ha-icon class="pebs-ak-ikon" icon="mdi:refresh"></ha-icon><span>Aktualisieren</span></button></div>
      ${this._claudeZeile()}</div>
      ${this._trikot()}</div>`;
  }

  /* Rückmeldung zum Sofort-Start der Claude-Aufgabe unter den Knöpfen: Ergebnis des letzten Drucks (90 s), sonst
     „gestartet vor …“ (20 Min.) oder ein Fehler der letzten Stunden */
  _claudeZeile() {
    const so = (this._d && this._d.sofort) || {};
    const sitzung = (u) => (linkOk(u) ? ` <a href="${esc(u)}" target="_blank" rel="noopener">Sitzung ansehen ↗</a>` : "");
    const m = this._claudeMeldung;
    if (m && Date.now() - m.zeit < 90000) {
      const icon = { gestartet: "mdi:robot-outline", laeuft: "mdi:robot-outline", fehler: "mdi:alert-circle-outline" }[m.grund] || "mdi:information-outline";
      const einrichten = m.grund === "aus" ? ` <button type="button" class="textknopf" data-aktion="tab" data-tab="einstellungen">Einrichten</button>` : "";
      return `<div class="claude-zeile${m.grund === "fehler" ? " fehler" : ""}"><ha-icon icon="${icon}"></ha-icon><span>${esc(m.text)}${sitzung(m.link)}${einrichten}</span></div>`;
    }
    const start = so.letzter_start ? Date.parse(so.letzter_start) : NaN;
    if (!isNaN(start) && Date.now() - start < 20 * 60000) {
      return `<div class="claude-zeile"><ha-icon icon="mdi:robot-outline"></ha-icon><span>Claude-Recherche ${esc(this._uhr.vor(so.letzter_start))} gestartet – die Ergebnisse erscheinen von selbst.${sitzung(so.session_url)}</span></div>`;
    }
    const fehlerZeit = so.fehler_stand ? Date.parse(so.fehler_stand) : NaN;
    if (so.fehler && !isNaN(fehlerZeit) && Date.now() - fehlerZeit < 6 * 3600000) {
      return `<div class="claude-zeile fehler"><ha-icon icon="mdi:alert-circle-outline"></ha-icon><span>Sofort-Start: ${esc(so.fehler)}</span></div>`;
    }
    return "";
  }

  _trikot() {
    const t = (this._d || {}).trikot || {};
    const sp = t.spieler;
    const bild = linkOk(t.bild) ? t.bild : "";
    const seite = linkOk(t.seite) ? t.seite : linkOk(this._d?.webseite) ? this._d.webseite : "https://www.bvb.de";
    const nachname = sp ? String(sp.name || "").trim().split(/\s+/).pop() : "";
    const hinweis = sp ? `Bester BVB-Spieler gegen ${sp.gegner || "den letzten Gegner"}: ${sp.name}${sp.grund ? ` – ${sp.grund}` : ""}` : `Aktuelles Trikot${t.saison ? ` ${t.saison}` : ""}`;
    return `<a class="trikot" href="${esc(seite)}" target="_blank" rel="noopener" title="${esc(hinweis)}">
      <div class="trikot-bild${bild ? "" : " ohne"}"${bild ? pebsAnsehen({ bild, titel: hinweis, link: seite, linkText: "Zur Webseite" }) : ""}>${bild ? `<img src="${esc(bild)}" alt="" referrerpolicy="no-referrer" loading="lazy" data-ersatz=".trikot-bild">` : ""}<ha-icon class="trikot-ersatz" icon="mdi:tshirt-crew"></ha-icon>
      ${sp ? `<div class="flock"><span class="flock-name">${esc(nachname.toUpperCase())}</span><span class="flock-nr">${esc(zahl(sp.nr === null || sp.nr === undefined ? "" : sp.nr)).replace("–", "")}</span></div>` : ""}</div>
      <div class="trikot-text">${sp ? `Bester Spieler<br><b>${esc(sp.name)}</b>` : esc(t.saison ? `Trikot ${t.saison}` : "Trikot")}</div></a>`;
  }

  _liveBanner() {
    const n = this._d?.naechstes;
    const live = n?.live;
    if (!n || !live || !["laeuft", "pause"].includes(live.zustand)) return "";
    const st = live.stand || {};
    const heim = n.heimspiel ? "BVB" : kurzName(n.gegner), gast = n.heimspiel ? kurzName(n.gegner) : "BVB";
    const a = n.heimspiel ? st.bvb : st.gegner, b = n.heimspiel ? st.gegner : st.bvb;
    return `<button type="button" class="live-banner" data-aktion="tab" data-tab="spiel"><span class="punkt"></span><b>LIVE</b> ${esc(live.zustand === "pause" ? "Halbzeit" : live.minute || "")} · ${esc(heim)} <b>${zahl(a)}:${zahl(b)}</b> ${esc(gast)}</button>`;
  }

  _tabsHtml() {
    const d = this._d || {};
    const verletzt = ((d.kader || {}).spieler || []).filter((p) => ["verletzt", "angeschlagen", "gesperrt", "krank", "fraglich", "aufbau"].includes(p.status)).length;
    const zahlen = { kader: verletzt };
    const neu = { letztes: this._neuSpiele(), news: this._neuNews() };
    // ab 1.9.0: Fragen an Claude am Reiter, an dem gefragt wurde (ältere ohne Reiter bei „Nächstes Spiel“)
    const cz = PebsWeitergeben.claudeJeReiter(this, HERKUNFT, TABS.map((t) => t[0]), "spiel");
    return TABS.map(([id, text, icon]) => `<button type="button" class="tab${this._tab === id ? " an" : ""}" data-aktion="tab" data-tab="${id}"><ha-icon icon="${icon}"></ha-icon>${text}${zahlen[id] ? ` <span class="zahl warn" title="verletzt, angeschlagen oder gesperrt">${zahlen[id]}</span>` : ""}${this._neuZahl(neu[id])}${PebsWeitergeben.claudeZahl(this, cz[id])}</button>`).join("");
  }

  _inhalt() {
    switch (this._tab) {
      case "letztes": return this._tabLetztes();
      case "spielplan": return this._tabSpielplan();
      case "tabellen": return this._tabTabellen();
      case "torjaeger": return this._tabTorjaeger();
      case "kader": return this._tabKader();
      case "transfers": return this._tabTransfers();
      case "news": return this._tabNews();
      case "einstellungen": return this._tabEinstellungen(); // kein Reiter mehr (ab 1.13.0) – der Bereich hinter dem Zahnrad zeigt diese Teile
      default: return this._tabSpiel();
    }
  }

  _erkl(titel, html) {
    return `<details class="erkl"><summary><ha-icon icon="mdi:information-outline"></ha-icon><span>${titel}</span></summary><div class="erkl-text">${html}</div></details>`;
  }

  _leer(icon, text) { return `<div class="leer klein"><ha-icon icon="${icon}"></ha-icon><div>${text}</div></div>`; }

  _stand(iso, quelle) {
    const teile = [];
    if (iso) teile.push(`Stand ${esc(this._uhr.vor(iso))}`);
    if (quelle) teile.push(esc(quelle));
    return teile.length ? `<div class="stand">${teile.join(" · ")}</div>` : "";
  }

  // ------------------------------------------------------------ Nächstes Spiel

  _paarung(s, gross = false) {
    const heimBvb = s.heimspiel;
    const logo = linkOk(s.gegner_logo) ? `<img class="logo" src="${esc(s.gegner_logo)}" data-titel="${esc(s.gegner)}" alt="" referrerpolicy="no-referrer" loading="lazy">` : "";
    const gegner = `<span class="team">${heimBvb ? "" : logo}${esc(s.gegner)}${heimBvb ? logo : ""}</span>`;
    const bvb = `<span class="team bvb">Borussia Dortmund</span>`;
    const erg = s.ergebnis && s.ergebnis.bvb !== null && s.ergebnis.bvb !== undefined ? s.ergebnis : null;
    const mitte = erg ? `<span class="stand-gross${erg.status === "laeuft" ? " laeuft" : ""}">${heimBvb ? erg.bvb : erg.gegner}:${heimBvb ? erg.gegner : erg.bvb}</span>` : `<span class="gegen">–</span>`;
    return `<div class="paarung${gross ? " gross" : ""}">${heimBvb ? bvb : gegner}${mitte}${heimBvb ? gegner : bvb}</div>`;
  }

  _ort(s) {
    const teile = [s.stadion, s.ort, s.land].filter(Boolean);
    return teile.length ? `<div class="ort"><ha-icon icon="mdi:stadium-variant"></ha-icon><span>${esc(teile.join(" · "))}${s.heimspiel ? " (Heimspiel)" : " (Auswärtsspiel)"}</span></div>` : "";
  }

  _meineArten() {
    const abos = (this._d?.einstellungen?.abos) || [];
    return new Set(abos.flatMap((a) => ABO_ARTEN[a] || []));
  }

  _tvListe(s) {
    const tv = s.tv || [];
    if (!tv.length) return this._leer("mdi:television-off", "Noch keine Angaben zur Übertragung.");
    const meine = this._meineArten();
    const geschaetzt = s.tv_herkunft === "geschaetzt";
    const zeilen = tv.map((t) => {
      const [art, icon] = TV_ART[t.art] || [t.art, "mdi:television"];
      const meins = meine.has(t.art) || (t.art === "unklar" && (t.moeglich || []).some((m) => meine.has(m)));
      const gratis = ["highlights", "audio"].includes(t.art);
      const beginn = t.beginn ? `${this._uhr.relativTag(t.beginn)} ${this._uhr.uhrzeit(t.beginn)} Uhr` : "";
      const klasse = meins && !gratis ? "meins" : gratis ? "gratis" : "";
      return `<div class="tv ${klasse}"><ha-icon icon="${icon}"></ha-icon><div class="tv-text"><b>${esc(t.sender)}</b>${t.sicher === false ? ' <span class="chip klein-chip">vermutlich</span>' : ""}<br><small>${esc(art)}${t.live === false ? "" : " · live"}${t.hinweis ? ` · ${esc(t.hinweis)}` : ""}</small></div><div class="tv-zeit">${beginn ? `<small>Beginn</small><br>${esc(beginn)}` : ""}</div>${meins && !gratis ? '<ha-icon class="haken" icon="mdi:check-bold" title="mit deinen Abos zu sehen"></ha-icon>' : ""}</div>`;
    }).join("");
    const hinweis = geschaetzt ? `<div class="hinweis"><ha-icon icon="mdi:information-outline"></ha-icon><span>Geschätzt nach den TV-Rechten – die Claude-Recherche prüft die Sender vor dem Spiel.</span></div>` : s.tv_quelle ? `<div class="stand">Quelle: ${esc(s.tv_quelle)}${s.tv_stand ? ` · geprüft ${esc(this._uhr.vor(s.tv_stand))}` : ""}</div>` : "";
    return `<div class="tv-liste">${zeilen}</div>${hinweis}`;
  }

  _sehbarBox(s) {
    const w = (s.sehbar || {}).wert || "unbekannt";
    const [titel, icon, klasse] = SEHBAR[w] || SEHBAR.unbekannt;
    const beginn = s.sendebeginn && w !== "nein" ? `<div class="sb-beginn"><ha-icon icon="mdi:clock-start"></ha-icon>Übertragung ab <b>${esc(this._uhr.uhrzeit(s.sendebeginn))} Uhr</b> · Anpfiff ${esc(this._uhr.uhrzeit(s.anpfiff))} Uhr</div>` : "";
    const gratis = (s.tv || []).filter((t) => ["highlights", "audio"].includes(t.art));
    const alternativen = w !== "ja" && gratis.length ? `<div class="sb-alt">Stattdessen gratis: ${gratis.map((t) => `${esc(t.sender)}${t.beginn && t.art === "highlights" ? ` (ab ${esc(this._uhr.uhrzeit(t.beginn))} Uhr)` : ""}`).join(" · ")}</div>` : "";
    return `<div class="sehbar ${klasse}"><ha-icon icon="${icon}"></ha-icon><div><div class="sb-titel">Kann ich das Spiel sehen? <b>${esc(titel)}</b></div><div>${esc((s.sehbar || {}).text || "")}</div>${beginn}${alternativen}</div></div>`;
  }

  _naechstesSehbar(n) {
    const spiele = (this._d?.spiele || []).filter((s) => s.zustand === "geplant" && s.key !== n.key && (s.sehbar || {}).wert === "ja");
    const s = spiele[0];
    if (!s) return "";
    return `<div class="hinweis-box gut"><ha-icon icon="mdi:television-play"></ha-icon><div><b>Nächstes Spiel, das du live sehen kannst:</b><br>${esc(this._uhr.kurz(s.anpfiff))} ${esc(this._uhr.uhrzeit(s.anpfiff))} Uhr · ${esc(s.heim)} – ${esc(s.gast)} (${esc(s.wettbewerb)}) · <b>${esc((s.sehbar.ueber || []).join(", "))}</b>${s.sendebeginn ? `, Übertragung ab ${esc(this._uhr.uhrzeit(s.sendebeginn))} Uhr` : ""}</div></div>`;
  }

  _tabSpiel() {
    const n = this._d.naechstes;
    if (!n) return [["leer", this._leer("mdi:calendar-blank", "Kein Spiel im Spielplan. Die Daten kommen von OpenLigaDB und der Claude-Recherche.")], ["erkl", this._erklSpiel()]];
    const live = n.live && ["laeuft", "pause", "beendet"].includes(n.live.zustand) && n.zustand !== "geplant" ? n.live : null;
    const kopf = `<div class="karte-spiel"><div class="wettbewerb"><ha-icon icon="mdi:trophy-outline"></ha-icon>${esc(n.wettbewerb)}${n.runde ? ` · ${esc(n.runde)}` : ""}${n.hinweis ? ` · <i>${esc(n.hinweis)}</i>` : ""}</div>
      ${this._paarung(n, true)}
      <div class="wann"><ha-icon icon="mdi:calendar-clock"></ha-icon><span><b>${esc(this._uhr.lang(n.anpfiff))}, ${esc(this._uhr.uhrzeit(n.anpfiff))} Uhr</b>${n.zeit_offen ? ' <span class="chip">Anstoß noch nicht genau angesetzt</span>' : ""} · Anpfiff ${esc(n.zustand === "geplant" ? this._uhr.abstand(n.anpfiff) : "läuft")}</span></div>
      ${this._ort(n)}</div>`;
    const teile = [["kopf", kopf]];
    if (live) teile.push(["live", this._liveBlock(live, n)]);
    teile.push(["sehbar", this._sehbarBox(n) + this._naechstesSehbar(n)]);
    teile.push(["tv", `<h4><ha-icon icon="mdi:television"></ha-icon>Wo läuft das Spiel?</h4>${this._tvListe(n)}`]);
    teile.push(["vergleich", this._vergleich(n)]);
    const pk = this._clipTeile(n, ["pk_vor"]);
    const anpfiff = Date.parse(n.anpfiff);
    const bald = !isNaN(anpfiff) && anpfiff - Date.now() <= 4 * 86400000;
    if (pk.length) teile.push(...pk);
    else if (bald) teile.push(["clips-pk_vor", `<h4><ha-icon icon="${VIDEO_ARTEN.pk_vor[1]}"></ha-icon>${VIDEO_ARTEN.pk_vor[0]}</h4>${this._leer("mdi:account-voice-off", "Noch kein Video. Die Pressekonferenz erscheint meist 1–2 Tage vor dem Spiel – die Integration schaut alle 10 Minuten in die offiziellen YouTube-Kanäle, die Claude-Aufgabe bei der täglichen Recherche.")}`]);
    if (pk.length || bald) teile.push(["video-neu", this._videoNeu(n, "naechstes")]);
    teile.push(["weiter", this._wgSpiel(n)]);
    teile.push(["erkl", this._erklSpiel()]);
    return teile;
  }

  _wgSpiel(s) {
    const tv = (s.tv || []).filter((t) => t.live !== false).map((t) => t.sender).join(", ");
    const text = PebsWeitergeben.text(`${s.wettbewerb}${s.runde ? `, ${s.runde}` : ""}`, `${this._uhr.lang(s.anpfiff)}, ${this._uhr.uhrzeit(s.anpfiff)} Uhr`, [s.stadion, s.ort, s.land].filter(Boolean).join(", "), tv ? `TV: ${tv}` : "", (s.sehbar || {}).text || "");
    return PebsWeitergeben.knoepfe(this, { id: `bvb-spiel-${s.key}`, titel: `${s.heim} – ${s.gast}`, text, quelle: HERKUNFT, aufgabe: `BVB schauen: ${s.heim} – ${s.gast}`, geplant: this._uhr.tag(s.anpfiff) });
  }

  _vergleich(n) {
    const v = n.vergleich || null;
    const ol = n.vergleich_ol || null;
    const quelle = v || ol;
    if (!quelle || !quelle.spiele) return `<h4><ha-icon icon="mdi:sword-cross"></ha-icon>Direkter Vergleich</h4>${this._leer("mdi:magnify", "Noch keine Bilanz gegen diesen Gegner – die Claude-Recherche ergänzt sie.")}`;
    const s = quelle.siege || 0, u = quelle.unentschieden || 0, nl = quelle.niederlagen || 0, ges = quelle.spiele || s + u + nl || 1;
    const balken = `<div class="bilanz-balken"><span class="b-s" style="width:${(s / ges) * 100}%"></span><span class="b-u" style="width:${(u / ges) * 100}%"></span><span class="b-n" style="width:${(nl / ges) * 100}%"></span></div>`;
    const kopf = `<div class="bilanz"><div><b>${ges}</b><small>Spiele</small></div><div class="gruen"><b>${s}</b><small>Siege</small></div><div><b>${u}</b><small>Remis</small></div><div class="rot"><b>${nl}</b><small>Niederlagen</small></div><div><b>${zahl(quelle.tore)}:${zahl(quelle.gegentore)}</b><small>Tore</small></div></div>${balken}`;
    const letzte = (quelle.letzte || []).map((x) => `<tr class="erg-${x.ausgang || ""}"><td>${esc(x.datum ? `${x.datum.slice(8, 10)}.${x.datum.slice(5, 7)}.${x.datum.slice(0, 4)}` : "")}</td><td><small>${esc(x.wettbewerb || "")}</small></td><td>${esc(x.heim)} – ${esc(x.gast)}${x.torschuetzen ? `<br><small>${esc(x.torschuetzen)}</small>` : ""}</td><td class="erg"><b>${esc(x.ergebnis)}</b></td></tr>`).join("");
    return `<h4><ha-icon icon="mdi:sword-cross"></ha-icon>Direkter Vergleich mit ${esc(n.gegner)}${v && v.wettbewerbe ? ` <small>(${esc(v.wettbewerbe)})</small>` : ""}</h4>${kopf}
      ${v && v.text ? `<p class="text">${esc(v.text)}</p>` : ""}
      ${letzte ? `<div class="tabelle-rahmen"><table class="tbl vergleich-tab"><thead><tr><th>Datum</th><th>Wettbewerb</th><th>Spiel</th><th>Erg.</th></tr></thead><tbody>${letzte}</tbody></table></div>` : ""}
      ${this._stand(v ? v.stand : ol && ol.zeit, v ? v.quelle || "Claude-Recherche" : ol && ol.quelle)}`;
  }

  _liveBlock(live, s) {
    const st = live.stand || {};
    const titel = live.zustand === "beendet" ? "Abgepfiffen" : live.zustand === "pause" ? "Halbzeit" : `Live · ${live.minute || ""}`;
    const ereignisse = (live.ereignisse || []).map((e) => {
      const icon = { tor: "mdi:soccer", eigentor: "mdi:soccer", gelb: "mdi:card", rot: "mdi:card", wechsel: "mdi:swap-vertical", elfmeter_verschossen: "mdi:close-circle-outline" }[e.art] || "mdi:circle-small";
      const klasse = `${e.team === "bvb" ? "bvb" : "fremd"} art-${e.art}`;
      const text = e.art === "wechsel" ? (e.spieler || []).join(" ↔ ") : `${(e.spieler || []).join(", ")}${e.elfmeter && e.art === "tor" ? " (Elfmeter)" : ""}${e.art === "eigentor" ? " (Eigentor)" : ""}`;
      return `<div class="ereignis ${klasse}"><span class="min">${esc(e.minute)}</span><ha-icon icon="${icon}"></ha-icon><span>${esc(text || e.text)}</span></div>`;
    }).join("");
    return `<div class="live-block"><div class="live-kopf"><span class="punkt${live.zustand === "beendet" ? " aus" : ""}"></span><b>${esc(titel)}</b><span class="live-stand">BVB ${zahl(st.bvb)} : ${zahl(st.gegner)} ${esc(kurzName(s.gegner))}</span></div>
      ${ereignisse ? `<div class="ereignisse">${ereignisse}</div>` : ""}
      ${this._statistik(live.statistik || [], s)}
      ${this._aufstellung(live.aufstellung || [])}
      <div class="stand">ESPN · ${esc(this._uhr.vor(live.zeit))}${live.zuschauer ? ` · ${Number(live.zuschauer).toLocaleString("de-DE")} Zuschauer` : ""}</div></div>`;
  }

  _statistik(stat, s) {
    if (!stat.length) return "";
    const zeilen = stat.map((x) => {
      const a = parseFloat(String(x.bvb).replace(",", ".")), b = parseFloat(String(x.gegner).replace(",", "."));
      const summe = (isNaN(a) ? 0 : a) + (isNaN(b) ? 0 : b);
      const anteil = summe > 0 && !isNaN(a) ? (a / summe) * 100 : 50;
      const e = x.einheit ? ` ${x.einheit}` : "";
      return `<div class="st-zeile"><div class="st-werte"><b>${esc(x.bvb)}${e}</b><span>${esc(x.name)}</span><b>${esc(x.gegner)}${e}</b></div><div class="st-balken"><span style="width:${anteil}%"></span></div></div>`;
    }).join("");
    return `<div class="statistik"><div class="st-teams"><span>BVB</span><span>${esc(kurzName(s.gegner))}</span></div>${zeilen}</div>`;
  }

  _aufstellung(liste) {
    if (!liste.length) return "";
    const start = liste.filter((p) => p.startelf), bank = liste.filter((p) => !p.startelf && p.eingewechselt);
    const p = (x) => `<span class="spieler-chip">${x.nr !== null && x.nr !== undefined ? `<b>${esc(x.nr)}</b> ` : ""}${esc(x.name)}${x.tore ? ` ${"⚽".repeat(Math.min(x.tore, 4))}` : ""}${x.vorlagen ? " 🅰" : ""}${x.gelb ? ' <span class="karte gelb"></span>' : ""}${x.rot ? ' <span class="karte rot"></span>' : ""}${x.ausgewechselt ? " ↓" : ""}${x.eingewechselt ? " ↑" : ""}</span>`;
    return `<div class="aufstellung"><small>Startelf</small><div class="chips">${start.map(p).join("")}</div>${bank.length ? `<small>Eingewechselt</small><div class="chips">${bank.map(p).join("")}</div>` : ""}</div>`;
  }

  _erklSpiel() {
    return this._erkl("So funktioniert „Nächstes Spiel“", `
      <p><b>Fragen an Claude als orange Zahl (neu in 1.9):</b> Hast du über „Claude fragen“ etwas gefragt, steht eine orange Zahl mit Sprechblase am Reiter, an dem du gefragt hast, am Transfer und am Knopf „Claude fragen“ – genauso links im Menü und oben am Tab. Sie zählt vom Absenden, bis du die Antwort gesehen hast. Grau ist sie, wenn „Fragen an Claude“ im Balken über der Karte nicht mitzählt.</p>
      <p><b>Zuletzt aktualisiert (neu in 1.8):</b> Beim ⟳ steht immer mit Datum und Uhrzeit, wann die Daten zuletzt geholt wurden. Drückst du darauf, dreht es sich, bis es fertig ist – danach steht dort die neue Zeit.</p>
      <p><b>Claude antworten (neu in 1.6):</b> Hast du Claude über „Claude fragen“ zu einem Eintrag gefragt, steht unter der letzten Antwort <b>Antworten</b>. Das Feld öffnet sich genau dort; deine Antwort geht als weitere Frage zum selben Eintrag, und Claude sieht dazu seine Antwort davor.</p>
      <p><b>Kann ich das Spiel sehen?</b> Grün heißt: Es läuft live bei einem Sender, den du hast (in den Einstellungen: Free-TV und Prime Video). Gelb heißt: vielleicht – z. B. weil Prime Video in der Champions League erst kurzfristig ein Dienstagsspiel auswählt oder der Sender nur geschätzt ist. Rot heißt: nur bei Sky, DAZN oder einem anderen Abo. Darunter steht, was du stattdessen gratis sehen oder hören kannst (Sportschau, Radio).</p>
      <p><b>Sender und Sendebeginn</b> recherchiert die Claude-Aufgabe: für die nächsten zwei Spiele täglich, für alle übrigen einmal pro Woche (neu in 1.11), und 36 Stunden vor jedem Spiel noch einmal. Solange das noch fehlt, schätzt die Integration nach den TV-Rechten – das steht dann als „vermutlich“ da. Ein ✓ steht bei allem, was du mit deinen Abos sehen kannst.</p>
      <p><b>Ort und Land</b> kommen aus OpenLigaDB bzw. der Recherche, die Anstoßzeit in der Bundesliga direkt von OpenLigaDB (ändert sich, sobald die DFL ein Spiel neu ansetzt).</p>
      <p><b>Live:</b> Ab 30 Minuten vor dem Anpfiff holt die Integration jede Minute Stand, Tore, Karten, Wechsel, Statistik und Aufstellung (ESPN). Oben erscheint dann auf allen Reitern ein roter LIVE-Streifen.</p>
      <p><b>Direkter Vergleich:</b> Bilanz und letzte Duelle über alle Wettbewerbe aus der Recherche; solange die fehlt, die Bundesliga-Duelle aus OpenLigaDB.</p>
      <p><b>Pressekonferenz vor dem Spiel:</b> Ab 4 Tagen vor dem Spiel sucht die Integration alle 10 Minuten in den offiziellen YouTube-Kanälen danach, die Claude-Aufgabe ab 3 Tagen bei der täglichen Recherche – meist erscheint sie 1–2 Tage vorher. Die deutsche Fassung hat Vorrang (neu in 1.10): Kommt sie dazu, verschwindet eine englische. Aufs Vorschaubild tippen, dann läuft sie hier. Mit <b>Video hinzufügen</b> kannst du einen Link (z. B. aus „Teilen“ in der YouTube-App) selbst eintragen; <b>Ausblenden</b> entfernt ein unpassendes Video für immer. Über jedem Video steht, wann es dazukam; das zuletzt hinzugefügte trägt bis zu 7 Tage lang ein <b>NEU</b>.</p>
      <p>Mit <b>Kopieren, Teilen, Als Aufgabe</b> kannst du das Spiel weitergeben – „Als Aufgabe“ legt in peBs Familienaufgaben einen Termin zum Schauen an.</p>`);
  }

  // ------------------------------------------------------------ Letztes Spiel

  /* Welches beendete Spiel „Letztes Spiel“ zeigt: das gewählte oder das letzte */
  _gewaehltesSpiel() {
    const d = this._d || {};
    if (this._spielWahl && (!d.letztes || this._spielWahl !== d.letztes.key)) {
      const s = (d.letzte_spiele || []).find((x) => x.key === this._spielWahl);
      if (s) return s;
    }
    return d.letztes || (d.letzte_spiele || [])[0] || null;
  }

  _spielChips(aktiv) {
    const liste = (this._d && this._d.letzte_spiele) || [];
    if (liste.length < 2) return "";
    return `<div class="chips spielwahl">${liste.map((s) => {
      const erg = s.ergebnis && s.ergebnis.bvb !== null && s.ergebnis.bvb !== undefined ? s.ergebnis : null;
      const ausgang = erg ? (erg.bvb > erg.gegner ? "S" : erg.bvb < erg.gegner ? "N" : "U") : "";
      const stand = erg ? ` <span class="erg-${ausgang}">${s.heimspiel ? erg.bvb : erg.gegner}:${s.heimspiel ? erg.gegner : erg.bvb}</span>` : "";
      return `<button type="button" class="chip${aktiv && s.key === aktiv.key ? " aktiv" : ""}" data-aktion="spiel-waehlen" data-key="${esc(s.key)}" title="${esc(`${s.heimspiel ? "BVB – " + s.gegner : s.gegner + " – BVB"}, ${s.wettbewerb || ""}`)}">${esc(this._uhr.kurz(s.anpfiff))} ${esc(kurzName(s.gegner))}${stand}${this._neuZahl(this._neuSpiel(s))}</button>`;
    }).join("")}</div>`;
  }

  _tabLetztes() {
    const l = this._gewaehltesSpiel();
    if (!l) return [["leer", this._leer("mdi:history", "Noch kein beendetes Spiel.")], ["erkl", this._erklLetztes()]];
    const b = l.bericht || {};
    const tore = (b.torschuetzen && b.torschuetzen.length ? b.torschuetzen.map((t) => ({ minute: t.minute, name: t.name, team: t.team, zusatz: [t.art, t.vorlage ? `Vorlage ${t.vorlage}` : ""].filter(Boolean).join(", ") }))
      : (l.tore || []).length ? l.tore.map((t) => ({ minute: t.minute, name: t.name, team: t.team, zusatz: [t.elfmeter ? "Elfmeter" : "", t.eigentor ? "Eigentor" : ""].filter(Boolean).join(", ") }))
        : ((l.live || {}).ereignisse || []).filter((e) => ["tor", "eigentor"].includes(e.art)).map((e) => ({ minute: e.minute, name: (e.spieler || [])[0] || "", team: e.team, zusatz: e.elfmeter ? "Elfmeter" : e.art === "eigentor" ? "Eigentor" : "" })));
    const toreHtml = tore.length ? `<div class="tore">${tore.map((t) => `<div class="tor ${t.team === "bvb" ? "bvb" : "fremd"}"><ha-icon icon="mdi:soccer"></ha-icon><span class="min">${esc(String(t.minute ?? "").replace(/'?$/, "'"))}</span><span>${esc(t.name)}${t.zusatz ? ` <small>(${esc(t.zusatz)})</small>` : ""}</span></div>`).join("")}</div>` : "";
    const halb = (l.ergebnis || {}).halbzeit || b.halbzeit;
    const ids = l.teil_ids || {};
    const kopf = `<div class="karte-spiel"><div class="wettbewerb"><ha-icon icon="mdi:trophy-outline"></ha-icon>${esc(l.wettbewerb)}${l.runde ? ` · ${esc(l.runde)}` : ""} · ${esc(this._uhr.lang(l.anpfiff))}${this._neuKnopf(ids.ergebnis)}</div>${this._paarung(l, true)}${halb ? `<div class="halbzeit">Halbzeit ${esc(halb)}</div>` : ""}${this._ort(l)}${toreHtml}</div>`;
    const teile = [["neu-leiste", this._neuLeiste(this._neuSpiele(), "letztes", "neu bei den letzten Spielen", "Alle gesehen")], ["wahl", this._spielChips(l)], ["kopf", kopf], ["video", this._video(l)],
      ...this._clipTeile(l, ["interview", "pk_nach", "pk_vor"]), ["video-neu", this._videoNeu(l, "letztes")]];
    if (l.bester) teile.push(["bester", `<div class="hinweis-box gut"><ha-icon icon="mdi:star-circle"></ha-icon><div><b>Bester BVB-Spieler: ${l.bester.nr !== null && l.bester.nr !== undefined ? `#${esc(l.bester.nr)} ` : ""}${esc(l.bester.name)}</b>${l.bester.grund ? `<br><small>${esc(l.bester.grund)}</small>` : ""}</div></div>`]);
    teile.push(["noten", this._noten(b, l)]);
    const stat = ((l.live || {}).statistik || []).length ? l.live.statistik : b.statistik || [];
    if (stat.length) teile.push(["statistik", `<h4><ha-icon icon="mdi:chart-bar"></ha-icon>Statistik${this._neuKnopf(ids.statistik)}</h4>${this._statistik(stat, l)}${this._stand(null, (l.live || {}).statistik?.length ? "ESPN" : "Claude-Recherche")}`]);
    if ((l.live || {}).aufstellung?.length) teile.push(["aufstellung", `<h4><ha-icon icon="mdi:account-group"></ha-icon>Aufstellung${this._neuKnopf(ids.aufstellung)}</h4>${this._aufstellung(l.live.aufstellung)}`]);
    if (b.bericht) teile.push(["bericht", `<h4><ha-icon icon="mdi:text-box-outline"></ha-icon>Spielbericht${this._neuKnopf(ids.bericht)}</h4><p class="text">${esc(b.bericht)}</p>${(b.quellen || []).length ? `<div class="stand">Quellen: ${esc(b.quellen.join(" · "))}</div>` : ""}`]);
    const erg = l.ergebnis || {};
    teile.push(["weiter", PebsWeitergeben.knoepfe(this, { id: `bvb-letztes-${l.key}`, titel: `${l.heim} – ${l.gast} ${erg.bvb !== undefined ? (l.heimspiel ? `${erg.bvb}:${erg.gegner}` : `${erg.gegner}:${erg.bvb}`) : ""}`.trim(), text: PebsWeitergeben.text(`${l.wettbewerb}, ${this._uhr.lang(l.anpfiff)}`, tore.map((t) => `${t.minute}' ${t.name}`).join(", "), l.bester ? `Bester Spieler: ${l.bester.name}` : "", b.bericht || "", l.video?.url ? `Video: ${l.video.url}` : ""), quelle: HERKUNFT, fragen: true })]);
    teile.push(["erkl", this._erklLetztes()]);
    return teile;
  }

  /* Nach dem letzten Spiel wird bis „suche_bis“ (Abpfiff + 3 Tage) nach Video, Noten und Bericht gesucht */
  _sucheLaeuft(l) {
    if (!l || (this._d && this._d.letztes && l.key !== this._d.letztes.key)) return false; // frühere Spiele: keine Suche mehr
    const bis = l.suche_bis ? Date.parse(l.suche_bis) : NaN;
    return !isNaN(bis) && Date.now() < bis;
  }

  _sucheBis(l) {
    return l && l.suche_bis ? `${this._uhr.relativTag(l.suche_bis)} ${this._uhr.uhrzeit(l.suche_bis)} Uhr` : "";
  }

  _jetztSuchen() {
    return `<div class="knoepfe mitte"><button type="button" class="knopf flach klein" data-pebs-ak data-aktion="aktualisieren" data-ort="letztes" title="Eigene Quellen jetzt abrufen und die Claude-Recherche sofort starten, wenn noch etwas offen ist"><ha-icon class="pebs-ak-ikon" icon="mdi:refresh"></ha-icon><span>Jetzt suchen</span></button></div>`;
  }

  _video(l) {
    const v = l.video;
    const kopf = `<h4><ha-icon icon="${VIDEO_ARTEN.zusammenfassung[1]}"></ha-icon>${VIDEO_ARTEN.zusammenfassung[0]}</h4>`;
    if (!v || !linkOk(v.url)) {
      if (!this._sucheLaeuft(l)) {
        return `${kopf}${this._leer("mdi:movie-off-outline", "Kein offizielles, kostenloses Video zu diesem Spiel gefunden (gesucht bis 3 Tage nach dem Spiel). Unten bei „Video hinzufügen“ kannst du selbst einen Link eintragen.")}`;
      }
      const kanaele = ((this._d && this._d.youtube_kanaele) || []).map((k) => k.name).filter(Boolean).join(", ");
      const wege = [kanaele ? `alle 10 Minuten in den offiziellen YouTube-Kanälen (${esc(kanaele)})` : "",
        "bei jedem Lauf der Claude-Aufgabe auf zdf.de, sportschau.de, bundesliga.com und den YouTube-Kanälen der Sender"].filter(Boolean).join(" und ");
      const bundesliga = l.wettbewerb === "Bundesliga" ? " Frei abrufbare Zusammenfassungen gibt es bei Bundesliga-Spielen meist erst ab Montag (ZDF) bzw. Dienstag (bundesliga.com)." : "";
      return `${kopf}${this._leer("mdi:movie-search-outline", `Noch kein offizielles, kostenloses Video zu diesem Spiel. Gesucht wird bis ${esc(this._sucheBis(l))}: ${wege}.${bundesliga}`)}${this._jetztSuchen()}`;
    }
    const id = youtubeId(v.url);
    const oben = kopf + this._videoZeit(v);
    const titel = `<div class="video-titel"><b>${esc(v.titel || "Zusammenfassung")}</b><br><small>${esc(v.quelle || "")}${v.datum ? ` · ${esc(this._uhr.vor(v.datum))}` : ""} · <a href="${esc(v.url)}" target="_blank" rel="noopener">öffnen ↗</a> · ${this._ausblendenKnopf(l.key, v.url)}</small></div>`;
    if (id && v.einbettbar !== false) {
      return `${oben}<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${id}?rel=0" title="${esc(v.titel || "Zusammenfassung")}" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>${PebsVideoZoom.leiste()}${titel}`;
    }
    if (id) {
      return `${oben}<a class="video vorschau" data-aktion="lesen" data-gid="${esc(v.gid || "")}" href="${esc(v.url)}" target="_blank" rel="noopener"><img src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" data-titel="${esc(v.titel || "Zusammenfassung")}" alt="" loading="lazy" data-ersatz=".vorschau"><span class="vorschau-text"><ha-icon icon="mdi:youtube"></ha-icon>Auf YouTube ansehen – der Kanal erlaubt kein Abspielen in der Karte</span></a>${titel}`;
    }
    return `${oben}<a class="video-link" data-aktion="lesen" data-gid="${esc(v.gid || "")}" href="${esc(v.url)}" target="_blank" rel="noopener"><ha-icon icon="mdi:play-circle-outline"></ha-icon><span>Video ansehen bei ${esc(v.quelle || "der Quelle")}</span></a>${titel}`;
  }

  _ausblendenKnopf(key, url) {
    return `<button type="button" class="textknopf" data-aktion="video-ausblenden" data-key="${esc(key || "")}" data-url="${esc(url || "")}" title="Dieses Video nicht mehr anzeigen und nie wieder vorschlagen (z. B. weil es ein Abo braucht oder nicht passt)">Ausblenden</button>`;
  }

  /* Über jedem Video: wann es hinzukam (Datum und Uhrzeit, bleibt immer stehen) und „NEU“ – nur beim zuletzt
     hinzugefügten Video, höchstens 7 Tage (neu_bis); kommt ein neueres dazu, trägt nur noch das die Markierung */
  _videoZeit(v) {
    if (!v) return "";
    const bis = v.neu_bis ? Date.parse(v.neu_bis) : NaN;
    const neu = !!v.neu && (isNaN(bis) || Date.now() < bis);
    const wann = v.hinzugefuegt ? this._uhr.datumZeit(v.hinzugefuegt) : "";
    if (!neu && !wann && !v.gid) return "";
    return `<div class="video-zeit">${neu ? `<span class="neu-marke" title="Zuletzt hinzugefügtes Video">NEU</span>` : ""}${wann ? `<ha-icon icon="mdi:calendar-plus"></ha-icon><span>Hinzugefügt ${esc(wann)} Uhr</span>` : ""}${this._neuKnopf(v.gid)}</div>`;
  }

  /* Weitere Videos eines Spiels: je Rubrik ein eigener Bereich, damit ein laufendes Video weiterläuft */
  _clipTeile(s, arten) {
    const clips = ((s && s.clips) || []).filter((c) => c && linkOk(c.url));
    return arten.map((art) => [art, clips.filter((c) => c.art === art)]).filter(([, liste]) => liste.length)
      .map(([art, liste]) => [`clips-${art}`, `<h4><ha-icon icon="${VIDEO_ARTEN[art][1]}"></ha-icon>${VIDEO_ARTEN[art][0]}</h4><div class="clips">${liste.map((c) => this._clip(c, s.key)).join("")}</div>`]);
  }

  _clip(c, key) {
    const id = youtubeId(c.url);
    const sch = id ? `yt:${id}` : c.url;
    const titel = esc(c.titel || "Video");
    const unter = [c.quelle ? esc(c.quelle) : "", c.datum ? esc(this._uhr.vor(c.datum)) : "", c.herkunft === "manuell" ? "von dir eingetragen" : ""].filter(Boolean).join(" · ");
    if (id && c.einbettbar !== false && this._spielt === sch) {
      return `<div class="clip offen">${this._videoZeit(c)}<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${id}?rel=0&autoplay=1" title="${titel}" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>${PebsVideoZoom.leiste()}
        <div class="video-titel"><b>${titel}</b><br><small>${unter ? `${unter} · ` : ""}<a href="${esc(c.url)}" target="_blank" rel="noopener">öffnen ↗</a> · ${this._ausblendenKnopf(key, c.url)}</small></div></div>`;
    }
    const nurYoutube = id && c.einbettbar === false;
    const bild = id ? `<span class="clip-bild"><img src="https://i.ytimg.com/vi/${id}/mqdefault.jpg" data-titel="${titel}" alt="" loading="lazy" data-ersatz=".clip-bild"><ha-icon icon="${nurYoutube ? "mdi:open-in-new" : "mdi:play-circle"}"></ha-icon></span>`
      : `<span class="clip-bild ohne"><ha-icon icon="mdi:open-in-new"></ha-icon></span>`;
    const text = `<span class="clip-text"><b>${titel}</b>${unter ? `<small>${unter}</small>` : ""}${nurYoutube ? `<small class="clip-hinweis">läuft nur auf YouTube</small>` : !id ? `<small class="clip-hinweis">öffnet die Videoseite</small>` : ""}</span>`;
    const haupt = id && !nurYoutube
      ? `<button type="button" class="clip-zeile" data-aktion="video-abspielen" data-sch="${esc(sch)}" data-gid="${esc(c.gid || "")}" title="Hier abspielen">${bild}${text}</button>`
      : `<a class="clip-zeile" data-aktion="lesen" data-gid="${esc(c.gid || "")}" href="${esc(c.url)}" target="_blank" rel="noopener" title="Öffnen bei ${esc(c.quelle || "der Quelle")}">${bild}${text}</a>`;
    return `<div class="clip">${this._videoZeit(c)}${haupt}<div class="clip-links"><small>${id && !nurYoutube ? `<a data-aktion="lesen" data-gid="${esc(c.gid || "")}" href="${esc(c.url)}" target="_blank" rel="noopener">auf YouTube ↗</a> · ` : ""}${this._ausblendenKnopf(key, c.url)}</small></div></div>`;
  }

  /* Video von Hand eintragen: Link und Rubrik (beim nächsten Spiel nur die Pressekonferenz vor dem Spiel) */
  _videoNeu(s, ort) {
    const ein = (this._videoEingabe || {})[ort];
    if (!ein) {
      return `<div class="knoepfe"><button type="button" class="knopf flach klein" data-aktion="video-neu" data-ort="${ort}"><ha-icon icon="mdi:video-plus-outline"></ha-icon><span>Video hinzufügen</span></button></div>`;
    }
    const arten = ort === "naechstes" ? ["pk_vor"] : ["zusammenfassung", "interview", "pk_nach", "pk_vor"];
    const art = arten.includes(ein.art) ? ein.art : arten.length === 1 ? arten[0] : s.video ? "interview" : "zusammenfassung";
    const m = (this._videoMeldung || {})[ort];
    const meldung = m && Date.now() - m.zeit < 180000 ? `<div class="hinweis-box gut"><ha-icon icon="mdi:check-circle-outline"></ha-icon><div>${esc(m.text)}</div></div>` : "";
    const spiel = `${s.heimspiel ? "BVB – " + s.gegner : s.gegner + " – BVB"} am ${this._uhr.kurz(s.anpfiff)}`;
    return `<div class="video-neu"><h4><ha-icon icon="mdi:video-plus-outline"></ha-icon>Video hinzufügen</h4>${meldung}
      <label class="feld"><span>Link zum Video</span><input type="url" inputmode="url" data-feld="video-url" data-ort="${ort}" value="${esc(ein.url || "")}" placeholder="https://youtu.be/…" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
      <label class="feld"><span>Titel (optional)</span><input type="text" data-feld="video-titel" data-ort="${ort}" value="${esc(ein.titel || "")}" placeholder="sonst der Titel von YouTube" autocomplete="off"><small>Nur nötig, wenn der Kanal das Einbetten sperrt – dann nennt YouTube keinen Titel.</small></label>
      ${arten.length > 1 ? `<div class="feld"><span>Rubrik</span><div class="chips">${arten.map((a) => `<button type="button" class="chip${a === art ? " aktiv" : ""}" data-aktion="video-art" data-ort="${ort}" data-wert="${a}">${VIDEO_ARTEN[a][0]}</button>`).join("")}</div></div>` : ""}
      <div class="knoepfe"><button type="button" class="knopf" data-aktion="video-hinzufuegen" data-ort="${ort}" data-key="${esc(s.key)}" data-art="${art}"><ha-icon icon="mdi:plus"></ha-icon><span>Hinzufügen</span></button><button type="button" class="knopf flach" data-aktion="video-neu-zu" data-ort="${ort}"><span>Schließen</span></button></div>
      <div class="hinweis"><ha-icon icon="mdi:information-outline"></ha-icon><span>Für ${esc(spiel)} als „${VIDEO_ARTEN[art][0]}“. Nur frei abrufbare Videos ohne Login und Abo: YouTube (auch youtu.be-Links aus „Teilen“), zdf.de, sportschau.de, ardmediathek.de, bundesliga.com.</span></div></div>`;
  }

  _noten(b, l) {
    const noten = (b.noten || []).slice();
    if (!noten.length) {
      const sucht = this._sucheLaeuft(l);
      const text = sucht ? "Noch keine Noten – die Claude-Aufgabe holt sie nach dem Spiel (kicker-Noten erscheinen meist 1–2 Stunden nach Abpfiff)." : "Keine Noten gefunden.";
      return `<h4><ha-icon icon="mdi:star-half-full"></ha-icon>Noten und Bewertungen</h4>${this._leer("mdi:timer-sand", text)}${sucht ? this._jetztSuchen() : ""}`;
    }
    noten.sort((a, b2) => (a.note ?? 9) - (b2.note ?? 9) || (b2.bewertung ?? 0) - (a.bewertung ?? 0));
    const notenKlasse = (n) => (n === null || n === undefined ? "" : n <= 2 ? "gut" : n <= 3.5 ? "mittel" : "schlecht");
    const bewKlasse = (n) => (n === null || n === undefined ? "" : n >= 7.5 ? "gut" : n >= 6.5 ? "mittel" : "schlecht");
    const zeilen = noten.map((n) => `<tr><td class="nr">${esc(zahl(n.nr)).replace("–", "")}</td><td>${esc(n.name)}${n.text ? `<br><small>${esc(n.text)}</small>` : ""}</td><td class="wert"><span class="note ${notenKlasse(n.note)}">${n.note !== null && n.note !== undefined ? komma(n.note) : "–"}</span></td><td class="wert"><span class="note ${bewKlasse(n.bewertung)}">${n.bewertung !== null && n.bewertung !== undefined ? komma(n.bewertung) : "–"}</span></td><td class="wert">${zahl(n.minuten)}</td><td class="wert">${n.tore || ""}</td><td class="wert">${n.vorlagen || ""}</td></tr>`).join("");
    return `<h4><ha-icon icon="mdi:star-half-full"></ha-icon>Noten und Bewertungen${this._neuKnopf((l.teil_ids || {}).noten)}</h4><div class="tabelle-rahmen"><table class="tbl"><thead><tr><th>Nr</th><th>Spieler</th><th title="kicker-Note 1–6">Note</th><th title="Bewertung 0–10">Bew.</th><th>Min</th><th>T</th><th>V</th></tr></thead><tbody>${zeilen}</tbody></table></div>${this._stand(b.stand, b.noten_quelle)}`;
  }

  _erklLetztes() {
    return this._erkl("So funktioniert „Letztes Spiel“", `
      <p><b>Ergebnis und Tore</b> kommen sofort nach Abpfiff (Bundesliga: OpenLigaDB, sonst ESPN), die <b>Statistik</b> (Ballbesitz, Schüsse, Ecken …) und die <b>Aufstellung</b> von ESPN.</p>
      <p><b>Noten und Bewertungen:</b> Nach dem Spiel holt die Claude-Aufgabe die kicker-Noten (1 = sehr gut, 6 = ungenügend; grün bis 2,0) und eine Bewertung von 0 bis 10 (z. B. FotMob; grün ab 7,5). Der <b>beste BVB-Spieler</b> erscheint mit Name und Rückennummer oben rechts auf dem Trikot.</p>
      <p><b>Videos zum Spiel</b> stehen in bis zu vier Rubriken: <b>Spielzusammenfassung / Highlights</b>, <b>Interviews vom Spiel</b>, <b>Pressekonferenz nach dem Spiel</b> und – falls vorhanden – <b>Pressekonferenz vor dem Spiel</b>. Rubriken ohne Video fehlen (außer der Zusammenfassung).</p>
      <p><b>Nur frei abrufbar:</b> offizielle Videos, die in Deutschland <b>ohne Login und ohne Abo</b> laufen – YouTube-Videos aus den Kanälen von Sendern, Vereinen und Redaktionen sowie Videoseiten von zdf.de, sportschau.de, ardmediathek.de und bundesliga.com. Seiten mit Login oder Abo (z. B. sport.sky.de, DAZN, RTL+) und Re-Uploads fremder Kanäle werden nie übernommen. Der offizielle Bundesliga-Kanal auf YouTube sperrt seine Videos in Deutschland, deshalb fehlt er.</p>
      <p><b>Deutsch hat Vorrang (neu in 1.10):</b> Gibt es ein Video auf Deutsch und auf Englisch, zeigt die Karte das deutsche – erkannt am Titel. In jeder Rubrik stehen von dir eingetragene Videos oben, dann deutsche, dann englische. Eine Pressekonferenz gibt es je Spiel nur einmal: Kommt die deutsche Fassung dazu, verschwindet die englische (außer du hast sie selbst eingetragen). Steht als Zusammenfassung nur eine englische da (z. B. von bundesliga.com), sucht die Integration weiter nach einer deutschen; die Claude-Aufgabe sucht bei englischen Interviews und Pressekonferenzen eine deutsche Fassung – bei Auswärtsspielen oft im Kanal des Gastgebers. Was du selbst eingetragen hast, bleibt immer stehen.</p>
      <p><b>Abspielen:</b> Die Zusammenfassung läuft direkt in der Karte. Bei Interviews und Pressekonferenzen aufs Vorschaubild tippen – dann läuft das Video hier (immer nur eines). Steht dort „läuft nur auf YouTube“, hat der Kanal das Einbetten gesperrt (z. B. Sky Sport); ein Tipp öffnet es dann bei YouTube. Ob ein Video eingebettet werden darf, fragt die Integration selbst bei YouTube ab; Videos, die es nicht mehr gibt, verschwinden.</p>
      <p><b>Video hinzufügen:</b> Link einfügen (z. B. aus „Teilen“ in der YouTube-App), Rubrik wählen, „Hinzufügen“. Titel und Kanal holt die Integration von YouTube – sperrt ein Kanal das Einbetten, nennt YouTube keinen Titel; dann den Titel selbst eintragen. Von dir eingetragene Videos stehen in ihrer Rubrik oben; ein Link, der schon in einer anderen Rubrik steht, wandert in die neue.</p>
      <p><b>Hinzugefügt und NEU (neu in 1.5):</b> Über jedem Video stehen Datum und Uhrzeit, wann es hier dazukam – das bleibt immer stehen. Das zuletzt hinzugefügte Video trägt außerdem ein gelbes <b>NEU</b>, höchstens 7 Tage lang. Kommt ein weiteres Video dazu (bei welchem Spiel auch immer), verschwindet das NEU bei allen anderen, und nur das neue trägt es; kommen mehrere im selben Moment dazu, tragen alle das NEU. Wird ein Video nur in eine andere Rubrik verschoben, bleibt seine Zeit. Bei manchen Zusammenfassungen aus der Zeit vor Version 1.5 ist die Zeit nicht bekannt – dort steht nichts.</p>
      <p><b>Zähler für Neues (neu in 1.7):</b> Die orange Zahl am Reiter „Letztes Spiel“ zählt alles, was bei den letzten fünf Spielen dazukam und was du noch nicht abgehakt hast: Ergebnis, jedes Video, Noten, Statistik, Aufstellung und Spielbericht. Kommen zu den Bewertungen später die kicker-Noten dazu, zählen die Noten noch einmal. Oben an den Spielen steht, bei welchem etwas neu ist, und am Eintrag selbst steht „Neu ✓ Gesehen“. Dieselbe Zahl zählt links im Menü bei „BVB“ mit (abschaltbar im schmalen Balken über der Karte).</p>
      <p><b>Abhaken:</b> „Neu ✓ Gesehen“ am Eintrag antippen oder oben „Alle gesehen“. Startest du ein Video übers Vorschaubild oder öffnest es als Link, ist es von selbst abgehakt; bei der großen Zusammenfassung bitte antippen. „Rückgängig“ nimmt das letzte Abhaken 10 Minuten lang zurück. Videos, die du selbst einträgst, zählen nicht. Das gelbe <b>NEU</b> ist etwas anderes: Es zeigt nur, welches Video zuletzt dazukam, auch wenn du es schon gesehen hast.</p>
      <p><b>Ausblenden:</b> Passt ein Video nicht (z. B. doch nur mit Abo), darunter auf „Ausblenden“ tippen. Es wird nie wieder vorgeschlagen, und die Suche läuft weiter, solange das Spiel nachbereitet wird.</p>
      <p><b>Frühere Spiele:</b> Die Knöpfe ganz oben (Datum, Gegner, Ergebnis) zeigen die letzten fünf Spiele mit Noten, Bericht und Videos. Gesucht wird nur für das letzte Spiel – bei früheren kannst du Videos weiterhin selbst hinzufügen.</p>
      <p><b>Wie lange gesucht wird:</b> bis 3 Tage nach dem Spiel oder bis alles da ist. Die Integration schaut alle 10 Minuten in die offiziellen YouTube-Kanäle (Zusammenfassung, Interviews, Pressekonferenzen); die Claude-Aufgabe sucht bei jedem Lauf (laut Zeitplan in den Einstellungen) Video, Noten, besten Spieler und Spielbericht – zusätzlich auf zdf.de, sportschau.de und bundesliga.com. Gibt es zuerst nur Bewertungen, sucht sie noch einen Tag lang nach den kicker-Noten.</p>
      <p><b>Jetzt suchen</b> (oder „Aktualisieren“ oben): ruft die eigenen Quellen sofort ab und startet die Claude-Aufgabe gleich, wenn noch etwas offen ist – sofern der <b>Sofort-Start</b> in den Einstellungen eingerichtet ist. Unter den Knöpfen oben steht, ob gestartet wurde; die Ergebnisse erscheinen nach ein paar Minuten von selbst. Ist nichts mehr offen, wird nichts gestartet.</p>`);
  }

  // ------------------------------------------------------------ Spielplan

  _sehbarIcon(s) {
    const w = (s.sehbar || {}).wert || "unbekannt";
    const [titel, icon, klasse] = SEHBAR[w] || SEHBAR.unbekannt;
    return `<ha-icon class="sb-icon ${klasse}" icon="${icon}" title="${esc(titel)}"></ha-icon>`;
  }

  _tabSpielplan() {
    const spiele = this._d.spiele || [];
    if (!spiele.length) return [["leer", this._leer("mdi:calendar-blank", "Noch kein Spielplan.")], ["erkl", this._erklSpielplan()]];
    const kommend = spiele.filter((s) => s.zustand !== "beendet");
    const vorbei = spiele.filter((s) => s.zustand === "beendet").slice().reverse();
    const zeile = (s) => {
      const auf = this._auf.has(s.key);
      const erg = s.ergebnis && s.ergebnis.bvb !== null && s.ergebnis.bvb !== undefined ? s.ergebnis : null;
      const ausgang = erg ? (erg.bvb > erg.gegner ? "S" : erg.bvb < erg.gegner ? "N" : "U") : "";
      const rechts = erg ? `<span class="erg-chip erg-${ausgang}">${s.heimspiel ? erg.bvb : erg.gegner}:${s.heimspiel ? erg.gegner : erg.bvb}</span>` : this._sehbarIcon(s);
      const tvNamen = !erg ? (s.tv || []).filter((t) => t.live !== false).map((t) => t.sender).join(" · ") : "";
      const tvKurz = tvNamen && s.tv_herkunft === "geschaetzt" ? `${tvNamen} (vermutlich)` : tvNamen;
      return `<div class="sp${auf ? " auf" : ""}"><button type="button" class="sp-zeile" data-aktion="spiel-auf" data-key="${esc(s.key)}">
        <div class="sp-datum"><b>${esc(this._uhr.kurz(s.anpfiff))}</b><small>${esc(this._uhr.uhrzeit(s.anpfiff))}${s.zeit_offen ? "?" : ""}</small></div>
        <div class="sp-text"><div>${s.heimspiel ? "<b>BVB</b> – " + esc(s.gegner) : esc(s.gegner) + " – <b>BVB</b>"}</div><small>${esc(s.wettbewerb)}${s.runde ? ` · ${esc(s.runde)}` : ""}${tvKurz ? ` · ${esc(tvKurz)}` : ""}</small></div>
        <div class="sp-rechts">${rechts}</div></button>
        ${auf ? `<div class="sp-details">${this._ort(s)}${!erg || s.zustand !== "beendet" ? this._sehbarBox(s) + this._tvListe(s) : ""}${this._wgSpiel(s)}</div>` : ""}</div>`;
    };
    return [
      ["kommend", `<h4><ha-icon icon="mdi:calendar-arrow-right"></ha-icon>Kommende Spiele</h4>${kommend.length ? `<div class="spielplan">${kommend.map(zeile).join("")}</div>` : this._leer("mdi:calendar-blank", "Keine kommenden Spiele bekannt.")}`],
      ["vorbei", vorbei.length ? `<h4><ha-icon icon="mdi:calendar-check"></ha-icon>Letzte Ergebnisse</h4><div class="spielplan">${vorbei.map(zeile).join("")}</div>` : ""],
      ["erkl", this._erklSpielplan()],
    ];
  }

  _erklSpielplan() {
    return this._erkl("So funktioniert der Spielplan", `
      <p>Alle Spiele der Profis: Bundesliga direkt von OpenLigaDB (alle 30 Minuten, am Spieltag alle 5 Minuten), Champions League, DFB-Pokal, Supercup und Testspiele aus der Claude-Recherche – die nächsten zwei Spiele täglich, der ganze Spielplan einmal pro Woche (neu in 1.11).</p>
      <p>Rechts siehst du, ob du ein Spiel sehen kannst: <ha-icon class="sb-icon gut" icon="mdi:check-circle"></ha-icon> ja, <ha-icon class="sb-icon warnung" icon="mdi:help-circle"></ha-icon> vielleicht, <ha-icon class="sb-icon fehler" icon="mdi:close-circle"></ha-icon> nein, <ha-icon class="sb-icon info" icon="mdi:help-circle-outline"></ha-icon> noch unklar. Antippen klappt Ort, Sender und Sendebeginn auf. Ein „?“ hinter der Uhrzeit heißt: noch nicht genau angesetzt – bei Bundesligaspielen in mehr als vier Wochen mit Samstag 15:30 Uhr (englische Woche: Dienstag/Mittwoch 20:30 Uhr) ist das meist nur der Platzhalter, bis die DFL den Spieltag zeitgenau ansetzt.</p>
      <p>Sender mit „(vermutlich)“ sind nach den TV-Rechten geschätzt; die Claude-Recherche prüft die Spiele der nächsten 45 Tage und ersetzt die Schätzung durch die echten Sender.</p>`);
  }

  // ------------------------------------------------------------ Tabellen

  _tabTabellen() {
    const t = this._d.tabellen || {};
    const wahl = [["bundesliga", "Bundesliga"], ...(t.champions_league ? [["champions_league", "Champions League"]] : [])];
    if (!wahl.some((w) => w[0] === this._tabelle)) this._tabelle = "bundesliga";
    const chips = `<div class="pchips">${wahl.map(([id, text]) => `<button type="button" class="pchip${this._tabelle === id ? " an" : ""}" data-aktion="tabelle" data-wert="${id}">${text}</button>`).join("")}</div>`;
    const tab = t[this._tabelle] || {};
    const zeilen = tab.zeilen || [];
    if (!zeilen.length) return [["wahl", chips], ["tabelle", this._leer("mdi:table-off", "Noch keine Tabelle.")], ["erkl", this._erklTabellen()]];
    const zone = (p) => {
      if (this._tabelle === "bundesliga") return p <= 4 ? "cl" : p === 5 ? "el" : p === 6 ? "conf" : p === 16 ? "rel" : p >= 17 ? "ab" : "";
      return p <= 8 ? "cl" : p <= 24 ? "el" : "ab";
    };
    const html = zeilen.map((z) => `<tr class="${z.bvb ? "bvb-zeile" : ""} zone-${zone(z.platz)}"><td class="nr">${z.platz}</td><td>${linkOk(z.logo) ? `<img class="logo" src="${esc(z.logo)}" data-titel="${esc(z.team)}" alt="" referrerpolicy="no-referrer" loading="lazy">` : ""}${esc(z.team)}</td><td class="wert">${zahl(z.spiele)}</td><td class="wert schmal">${zahl(z.siege)}</td><td class="wert schmal">${zahl(z.unentschieden)}</td><td class="wert schmal">${zahl(z.niederlagen)}</td><td class="wert">${zahl(z.tore)}:${zahl(z.gegentore)}</td><td class="wert">${z.diff > 0 ? "+" : ""}${zahl(z.diff)}</td><td class="wert"><b>${zahl(z.punkte)}</b></td></tr>`).join("");
    const legende = this._tabelle === "bundesliga" ? `<div class="legende"><span class="zone-cl">Champions League</span><span class="zone-el">Europa League</span><span class="zone-conf">Conference League</span><span class="zone-rel">Relegation</span><span class="zone-ab">Abstieg</span></div>` : `<div class="legende"><span class="zone-cl">Achtelfinale</span><span class="zone-el">Play-offs</span><span class="zone-ab">ausgeschieden</span></div>`;
    const stand = this._tabelle === "bundesliga" ? this._stand(tab.stand, "OpenLigaDB") : this._stand(tab.zeit, tab.stand || "Claude-Recherche");
    return [["wahl", chips], ["tabelle", `<div class="tabelle-rahmen"><table class="tbl liga"><thead><tr><th>Pl</th><th>Verein</th><th>Sp</th><th class="schmal">S</th><th class="schmal">U</th><th class="schmal">N</th><th>Tore</th><th>Diff</th><th>Pkt</th></tr></thead><tbody>${html}</tbody></table></div>${legende}${stand}`], ["erkl", this._erklTabellen()]];
  }

  _erklTabellen() {
    return this._erkl("So funktionieren die Tabellen", `<p>Die <b>Bundesliga-Tabelle</b> kommt direkt von OpenLigaDB und ist am Spieltag nach wenigen Minuten aktuell. Die <b>Champions-League-Tabelle</b> (Ligaphase: Platz 1–8 direkt im Achtelfinale, 9–24 Play-offs) recherchiert die Claude-Aufgabe nach jedem Spieltag, solange der BVB in einer Ligaphase spielt. Die BVB-Zeile ist hervorgehoben.</p>`);
  }

  // ------------------------------------------------------------ Torjäger

  _tabTorjaeger() {
    const t = this._d.torjaeger || {};
    const wahl = [["bl_tore", "Bundesliga: Tore"], ["bl_scorer", "Bundesliga: Scorer"], ["bvb_tore", "BVB: Tore"], ["bvb_scorer", "BVB: Scorer"]];
    const chips = `<div class="pchips">${wahl.map(([id, text]) => `<button type="button" class="pchip${this._torjaeger === id ? " an" : ""}" data-aktion="torjaeger" data-wert="${id}">${text}</button>`).join("")}</div>`;
    let liste = [], scorer = false, intern = false, stand = "";
    const bvb = t.bvb || {};
    if (this._torjaeger === "bl_tore") { liste = t.bundesliga_tore || []; stand = this._stand(this._d.tabellen?.bundesliga?.stand, "OpenLigaDB, ohne Eigentore"); }
    if (this._torjaeger === "bl_scorer") { liste = t.bundesliga_scorer || []; scorer = true; stand = this._stand(t.scorer_stand, t.scorer_quelle || "Claude-Recherche"); }
    if (this._torjaeger === "bvb_tore") { liste = bvb.tore || []; intern = true; stand = this._stand(null, `${bvb.wettbewerb || ""}${bvb.quelle === "openliga" ? " · aus den Bundesliga-Toren (OpenLigaDB)" : " · aus dem Kader der Claude-Recherche"}`); }
    if (this._torjaeger === "bvb_scorer") { liste = bvb.scorer || []; scorer = true; intern = true; stand = this._stand(null, `${bvb.wettbewerb || ""} · aus dem Kader der Claude-Recherche`); }
    if (!liste.length) {
      const text = this._torjaeger === "bvb_scorer" && bvb.quelle === "openliga" ? "Vorlagen kennt erst die Claude-Recherche (Kader mit Toren und Vorlagen)." : "Noch keine Liste.";
      return [["wahl", chips], ["liste", this._leer("mdi:soccer", text)], ["erkl", this._erklTorjaeger()]];
    }
    const zeilen = liste.map((e) => `<tr class="${e.bvb || intern ? "bvb-zeile" : ""}"><td class="nr">${zahl(e.platz)}</td><td>${intern && e.nr !== undefined && e.nr !== null ? `<small>#${esc(e.nr)}</small> ` : ""}${esc(e.name)}${!intern && e.verein ? `<br><small>${esc(e.verein)}</small>` : ""}</td>${scorer ? `<td class="wert"><b>${zahl(e.scorer)}</b></td>` : ""}<td class="wert">${scorer ? zahl(e.tore) : `<b>${zahl(e.tore)}</b>`}</td>${scorer ? `<td class="wert">${zahl(e.vorlagen)}</td>` : e.elfmeter ? `<td class="wert"><small>${e.elfmeter} Elfm.</small></td>` : "<td></td>"}${e.spiele !== undefined && e.spiele !== null ? `<td class="wert"><small>${e.spiele} Sp.</small></td>` : "<td></td>"}</tr>`).join("");
    const kopf = `<tr><th>Pl</th><th>Spieler</th>${scorer ? "<th>Scorer</th>" : ""}<th>Tore</th><th>${scorer ? "Vorl." : ""}</th><th></th></tr>`;
    return [["wahl", chips], ["liste", `<div class="tabelle-rahmen"><table class="tbl"><thead>${kopf}</thead><tbody>${zeilen}</tbody></table></div>${stand}`], ["erkl", this._erklTorjaeger()]];
  }

  _erklTorjaeger() {
    return this._erkl("So funktionieren Torjäger und Scorer", `<p><b>Bundesliga: Tore</b> zählt die Integration selbst aus allen Bundesliga-Spielen (OpenLigaDB, ohne Eigentore, mit Elfmetern). <b>Scorer</b> = Tore + Vorlagen; die Liga-Scorerliste recherchiert die Claude-Aufgabe nach jedem Spieltag.</p><p><b>BVB intern</b> zeigt nur BVB-Spieler – aus dem Kader der Recherche über alle Wettbewerbe. Solange der fehlt, stehen dort die Bundesliga-Tore aus OpenLigaDB.</p>`);
  }

  // ------------------------------------------------------------ Kader

  _tabKader() {
    const k = this._d.kader;
    if (!k || !(k.spieler || []).length) return [["leer", this._leer("mdi:account-group-outline", "Noch kein Kader – die Claude-Aufgabe recherchiert ihn beim nächsten Lauf.")], ["erkl", this._erklKader()]];
    const werkzeug = `<div class="werkzeug"><div class="suchzeile"><ha-icon icon="mdi:magnify"></ha-icon><input type="search" data-feld="kader-suche" placeholder="Spieler, Nation, Position suchen" value="${esc(this._kaderSuche)}"></div>
      <div class="pchips">${[["alle", "Alle"], ["ausfall", "Verletzt & angeschlagen"]].map(([id, t]) => `<button type="button" class="pchip${this._kaderFilter === id ? " an" : ""}" data-aktion="kader-filter" data-wert="${id}">${t}</button>`).join("")}
      <select data-feld="kader-sort" class="auswahl">${[["position", "nach Position"], ["nr", "nach Nummer"], ["tore", "nach Toren"], ["scorer", "nach Scorerpunkten"], ["spiele", "nach Spielen"], ["alter", "nach Alter"], ["status", "nach Status"]].map(([id, t]) => `<option value="${id}"${this._kaderSort === id ? " selected" : ""}>${t}</option>`).join("")}</select></div></div>`;
    return [["werkzeug", werkzeug], ["liste", this._kaderListe()], ["erkl", this._erklKader()]];
  }

  _kaderListe() {
    const k = this._d.kader || {};
    const q = norm(this._kaderSuche.trim());
    let spieler = (k.spieler || []).filter((p) => !q || norm([p.name, p.nation, p.position, p.nr].join(" ")).includes(q));
    if (this._kaderFilter === "ausfall") spieler = spieler.filter((p) => p.status !== "fit");
    const sortieren = {
      nr: (a, b) => (a.nr ?? 999) - (b.nr ?? 999), tore: (a, b) => (b.tore ?? 0) - (a.tore ?? 0) || (b.vorlagen ?? 0) - (a.vorlagen ?? 0),
      scorer: (a, b) => ((b.tore ?? 0) + (b.vorlagen ?? 0)) - ((a.tore ?? 0) + (a.vorlagen ?? 0)), spiele: (a, b) => (b.spiele ?? 0) - (a.spiele ?? 0),
      alter: (a, b) => (a.alter ?? 99) - (b.alter ?? 99), status: (a, b) => Number(a.status === "fit") - Number(b.status === "fit"),
      position: (a, b) => (POSITIONEN.indexOf(a.position) + 1 || 9) - (POSITIONEN.indexOf(b.position) + 1 || 9) || (a.nr ?? 999) - (b.nr ?? 999),
    };
    spieler = spieler.slice().sort(sortieren[this._kaderSort] || sortieren.position);
    if (!spieler.length) return this._leer("mdi:account-search-outline", "Kein Spieler passt.");
    const zeile = (p) => {
      const [st, icon, klasse] = STATUS[p.status] || STATUS.fraglich;
      const status = `<span class="status ${klasse}"><ha-icon icon="${icon}"></ha-icon>${esc(st)}</span>${p.status_text ? `<br><small>${esc(p.status_text)}</small>` : ""}${p.rueckkehr && p.status !== "fit" ? `<br><small>Rückkehr: ${esc(p.rueckkehr)}</small>` : ""}`;
      return `<tr class="${p.status !== "fit" ? "ausfall" : ""}"><td class="nr"><b>${esc(zahl(p.nr)).replace("–", "")}</b></td><td><b>${esc(p.name)}</b>${p.kapitaen ? ' <span class="chip" title="Kapitän">C</span>' : ""}<br><small>${esc([p.position, p.nation, p.vertrag_bis ? `Vertrag bis ${p.vertrag_bis}` : ""].filter(Boolean).join(" · "))}</small></td><td class="wert">${zahl(p.alter)}</td><td class="wert">${zahl(p.spiele)}</td><td class="wert">${zahl(p.tore)}</td><td class="wert">${zahl(p.vorlagen)}</td><td>${status}</td></tr>`;
    };
    const kopf = `<thead><tr><th>Nr</th><th>Spieler</th><th>Alter</th><th>Sp</th><th>T</th><th>V</th><th>Gesundheit</th></tr></thead>`;
    let html;
    if (this._kaderSort === "position") {
      html = POSITIONEN.concat([""]).map((pos) => {
        const gruppe = spieler.filter((p) => (pos ? p.position === pos : !POSITIONEN.includes(p.position)));
        return gruppe.length ? `<tr class="gruppe"><td colspan="7">${esc(pos || "Sonstige")} (${gruppe.length})</td></tr>${gruppe.map(zeile).join("")}` : "";
      }).join("");
    } else html = spieler.map(zeile).join("");
    const ausfaelle = (k.spieler || []).filter((p) => p.status !== "fit").length;
    return `<div class="kader-kopf"><span><b>${(k.spieler || []).length}</b> Spieler${k.trainer ? ` · Trainer: <b>${esc(k.trainer)}</b>` : ""}</span><span class="${ausfaelle ? "orange" : "gruen"}">${ausfaelle ? `${ausfaelle} nicht fit` : "alle fit"}</span></div>
      <div class="tabelle-rahmen"><table class="tbl kader">${kopf}<tbody>${html}</tbody></table></div>${k.status_stand ? this._stand(k.status_stand, "Gesundheit (Claude-Recherche)") : ""}${this._stand(k.stand, `${k.wettbewerb ? `Zahlen: ${k.wettbewerb}` : ""}${k.quelle ? ` · ${k.quelle}` : ""}`)}`;
  }

  _erklKader() {
    return this._erkl("So funktioniert der Kader", `<p>Der komplette Profikader mit Rückennummer, Alter, Einsätzen, Toren und Vorlagen der laufenden Saison und dem <b>Gesundheitszustand</b> (fit, angeschlagen, verletzt mit voraussichtlicher Rückkehr, gesperrt …). <b>Neu in 1.11:</b> Wer verletzt, gesperrt oder wieder fit ist, prüft die Claude-Aufgabe jeden Tag (bvb.de, Pressekonferenz, kicker, LigaInsider). Einsätze, Tore, Vorlagen und Verträge holt sie nur noch nach einem Spiel – dazwischen ändern sie sich kaum. Unter der Liste steht beides mit eigenem Stand. Die Zahl am Reiter zeigt, wie viele Spieler gerade nicht fit sind.</p><p>Suchen, sortieren (Position, Nummer, Tore, Scorer, Spiele, Alter, Status) und mit „Verletzt & angeschlagen“ nur die Ausfälle zeigen. Das ✕ im Suchfeld leert es.</p>`);
  }

  // ------------------------------------------------------------ Transfers

  _tabTransfers() {
    const t = this._d.transfers;
    if (!t || !(t.liste || []).length) return [["leer", this._leer("mdi:swap-horizontal", "Noch keine Transfers – die Claude-Aufgabe recherchiert sie beim nächsten Lauf.")], ["erkl", this._erklTransfers()]];
    const fixe = ["fix", "verlaengert", "leihe", "kaufoption"];
    const chips = `<div class="pchips">${[["alle", "Alle"], ["fix", "Sicher"], ["geruecht", "Gerüchte"]].map(([id, x]) => `<button type="button" class="pchip${this._transferStatus === id ? " an" : ""}" data-aktion="transfer-status" data-wert="${id}">${x}</button>`).join("")}<span class="trenner"></span>${[["alle", "Zu- & Abgänge"], ["zugang", "Zugänge"], ["abgang", "Abgänge"]].map(([id, x]) => `<button type="button" class="pchip${this._transferRichtung === id ? " an" : ""}" data-aktion="transfer-richtung" data-wert="${id}">${x}</button>`).join("")}</div>`;
    const liste = (t.liste || []).filter((e) => (this._transferStatus === "alle" || (this._transferStatus === "fix" ? fixe.includes(e.status) : !fixe.includes(e.status))) && (this._transferRichtung === "alle" || e.richtung === this._transferRichtung));
    const karte = (e) => {
      const sicher = fixe.includes(e.status);
      const zu = e.richtung === "zugang";
      const daten = [["Alter", e.alter], ["Herkunft", e.nation], ["Position", e.position], [zu ? "Kommt von" : "Geht zu", e.verein], ["Ablöse", e.abloese], ["Vertrag bis", e.vertrag_bis], ["Wann", e.zeitpunkt]].filter(([, w]) => w !== null && w !== undefined && w !== "");
      return `<div class="transfer ${sicher ? "sicher" : "geruecht"}"><div class="tr-kopf"><ha-icon icon="${zu ? "mdi:arrow-down-bold-circle" : "mdi:arrow-up-bold-circle"}" class="${zu ? "gruen" : "rot"}"></ha-icon><b>${esc(e.name)}</b>${PebsWeitergeben.claudeZahl(this, PebsWeitergeben.claudeAnzahl(this, HERKUNFT, `bvb-transfer-${norm(e.name).replace(/[^a-z0-9]+/g, "-")}`))}<span class="chip ${sicher ? "gut" : "warnung"}">${esc(TRANSFER_STATUS[e.status] || e.status)}</span>${!sicher && e.wahrscheinlichkeit ? `<span class="chip">Wahrscheinlichkeit: ${esc(e.wahrscheinlichkeit)}</span>` : ""}</div>
        <div class="tr-daten">${daten.map(([k, w]) => `<span><small>${k}</small>${esc(w)}</span>`).join("")}</div>
        ${e.text ? `<div class="text">${esc(e.text)}</div>` : ""}
        <div class="stand">${esc([e.quelle, e.datum ? `${e.datum.slice(8, 10)}.${e.datum.slice(5, 7)}.${e.datum.slice(0, 4)}` : ""].filter(Boolean).join(" · "))}${linkOk(e.link) ? ` · <a href="${esc(e.link)}" target="_blank" rel="noopener">Quelle ↗</a>` : ""}</div>
        ${PebsWeitergeben.knoepfe(this, { id: `bvb-transfer-${norm(e.name).replace(/[^a-z0-9]+/g, "-")}`, titel: `Transfer: ${e.name} (${TRANSFER_STATUS[e.status] || e.status})`, text: PebsWeitergeben.text(daten.map(([k, w]) => `${k}: ${w}`).join(", "), e.text, e.quelle ? `Quelle: ${e.quelle}` : ""), quelle: HERKUNFT }, { kompakt: true })}</div>`;
    };
    const zugaenge = liste.filter((e) => e.richtung === "zugang"), abgaenge = liste.filter((e) => e.richtung === "abgang");
    const block = (titel, icon, l) => (l.length ? `<h4><ha-icon icon="${icon}"></ha-icon>${titel} (${l.length})</h4><div class="liste">${l.map(karte).join("")}</div>` : "");
    return [["wahl", chips], ["liste", (block("Zugänge", "mdi:arrow-down-bold-circle-outline", zugaenge) + block("Abgänge", "mdi:arrow-up-bold-circle-outline", abgaenge)) || this._leer("mdi:filter-off-outline", "Nichts für diese Auswahl.")], ["stand", this._stand(t.stand, "Claude-Recherche")], ["erkl", this._erklTransfers()]];
  }

  _erklTransfers() {
    return this._erkl("So funktionieren die Transfers", `<p><b>Sicher</b> sind offiziell verkündete Wechsel, Leihen und Vertragsverlängerungen. <b>Gerüchte</b> stammen aus seriösen Medien (kicker, Sky Sport, Bild, Ruhr Nachrichten …) mit der dort genannten Ablöse und einer Einschätzung der Wahrscheinlichkeit. Die Claude-Aufgabe aktualisiert die Liste im Januar und von Juni bis August täglich, sonst einmal pro Woche (neu in 1.11); Erledigtes und Dementiertes fällt heraus.</p>`);
  }

  // ------------------------------------------------------------ News

  /* News zur Auswahl (Quelle und Suche) */
  _newsWahl(filter = this._newsFilter, suche = this._newsSuche) {
    const q = norm(suche.trim());
    return ((this._d || {}).news || []).filter((n) => (filter === "alle" || (filter === "bvb" ? n.offiziell : n.feed === filter)) && (!q || norm(`${n.titel} ${n.quelle} ${n.text}`).includes(q)));
  }

  _newsLeiste() {
    const offen = this._offeneIds();
    const ganz = this._newsFilter === "alle" && !this._newsSuche.trim();
    return this._neuLeiste(this._newsWahl().filter((n) => offen.has(n.gid)).length, "liste", ganz ? "neue Meldungen" : "neu in dieser Auswahl", "Alle gelesen");
  }

  _tabNews() {
    const offen = this._offeneIds();
    const neuIn = (liste) => liste.filter((n) => offen.has(n.gid)).length;
    const werkzeug = `<div class="werkzeug"><div class="suchzeile"><ha-icon icon="mdi:magnify"></ha-icon><input type="search" data-feld="news-suche" placeholder="News durchsuchen" value="${esc(this._newsSuche)}"></div>
      <div class="pchips">${[["alle", "Alle"], ["bvb", "BVB offiziell"], ["kicker", "kicker"], ["medien", "Medien"]].map(([id, t]) => `<button type="button" class="pchip${this._newsFilter === id ? " an" : ""}" data-aktion="news-filter" data-wert="${id}">${t}${this._neuZahl(neuIn(this._newsWahl(id, "")))}</button>`).join("")}</div></div>`;
    const hl = this._d.news_highlights || [];
    const highlights = hl.length ? `<h4><ha-icon icon="mdi:star-outline"></ha-icon>Das Wichtigste${this._neuZahl(neuIn(hl))}${neuIn(hl) > 1 ? `<button type="button" class="knopf flach klein rechts" data-aktion="gelesen-alle" data-bereich="wichtig"><ha-icon icon="mdi:check-all"></ha-icon><span>Alle gelesen</span></button>` : ""}</h4><div class="liste">${hl.map((n) => `<div class="news wichtig" data-neu="${esc(n.gid || "")}"><a data-aktion="lesen" data-gid="${esc(n.gid || "")}" href="${esc(linkOk(n.link) ? n.link : "#")}" target="_blank" rel="noopener"><b>${esc(n.titel)}</b></a>${n.text ? `<div class="text">${esc(n.text)}</div>` : ""}<small>${esc(n.quelle || "")}${n.datum ? ` · ${esc(this._uhr.vor(n.datum))}` : ""}</small>${this._neuKnopf(n.gid, "Gelesen")}</div>`).join("")}</div>` : "";
    return [["wichtig", highlights], ["werkzeug", werkzeug], ["neu-leiste", this._newsLeiste()], ["liste", this._newsListe()], ["erkl", this._erklNews()]];
  }

  _newsListe() {
    const alle = this._newsWahl();
    if (!alle.length) return this._leer("mdi:newspaper-remove", "Keine News für diese Auswahl.");
    const liste = alle.slice(0, this._newsAnzahl).map((n) => `<div class="news${n.offiziell ? " offiziell" : ""}" data-neu="${esc(n.gid || "")}">${n.offiziell ? '<span class="chip gut">BVB</span> ' : ""}<a data-aktion="lesen" data-gid="${esc(n.gid || "")}" href="${esc(n.link)}" target="_blank" rel="noopener">${esc(n.titel)}</a><br><small>${esc(n.quelle || "")}${n.datum ? ` · ${esc(this._uhr.vor(n.datum))}` : ""}</small>${this._neuKnopf(n.gid, "Gelesen")}</div>`).join("");
    const mehr = alle.length > this._newsAnzahl ? `<button type="button" class="knopf flach klein" data-aktion="news-mehr" data-pebs-weiter>${alle.length - this._newsAnzahl} weitere zeigen</button>` : "";
    return `<div class="news-liste">${liste}</div>${mehr}${this._stand(this._d.status?.news?.ok, "Google News, kicker")}`;
  }

  _erklNews() {
    return this._erkl("So funktionieren die News", `<p>Alle 30 Minuten holt die Integration die neuesten Meldungen: was der <b>BVB selbst</b> auf bvb.de veröffentlicht (grün markiert), den Team-Feed von <b>kicker</b> und alles, was <b>Medien</b> zum BVB berichten (Google News). Doppelte Meldungen erscheinen nur einmal. Oben stehen die wichtigsten Nachrichten der letzten zwei Tage, kurz zusammengefasst von der Claude-Aufgabe. Ein Tipp auf die Überschrift öffnet den Artikel.</p>
      <p><b>✕ zum Leeren:</b> Steht in einem Such- oder Eingabefeld etwas, zeigt es rechts ein ✕ – in Suchfeldern immer, in den anderen Feldern, während du darin schreibst (am Rechner auch beim Darüberfahren). Ein Tipp darauf leert das Feld; ein Suchfeld leert sich, ohne dass die Tastatur aufgeht. Strg+Z holt den Text gleich danach zurück. Datum und Uhrzeit haben kein ✕.</p>
      <p><b>Zähler für neue Meldungen (neu in 1.7):</b> Die orange Zahl am Reiter „News“ zählt, was du noch nicht gelesen hast – „Das Wichtigste“ und die Liste zusammen. Dieselbe Zahl zählt links im Menü bei „BVB“ mit (abschaltbar im schmalen Balken über der Karte). An den Knöpfen „BVB offiziell“, „kicker“ und „Medien“ steht, wie viel davon dort neu ist.</p>
      <p><b>Als gelesen gilt</b> eine Meldung, wenn du sie öffnest oder daneben auf „Neu ✓ Gelesen“ tippst. „Alle gelesen“ hakt alles ab, was die Liste gerade zeigt (also auch nur eine Quelle oder Suche). „Rückgängig“ nimmt das letzte Abhaken 10 Minuten lang zurück. Der Lesestand gilt für alle, die das Dashboard nutzen. Beim ersten Start zählen nur die Meldungen der letzten 24 Stunden.</p>`);
  }

  // ------------------------------------------------------------ Einstellungen

  _tabEinstellungen() {
    const d = this._d;
    const e = d.einstellungen || {};
    const namen = e.abo_namen || {};
    if (!this._abos) this._abos = new Set(e.abos || []);
    const abos = `<h4><ha-icon icon="mdi:television-guide"></ha-icon>Womit kannst du Fußball schauen?</h4>
      <div class="abos">${Object.entries(namen).map(([id, text]) => `<label class="schalter"><input type="checkbox" data-abo="${id}"${this._abos.has(id) ? " checked" : ""}><span>${esc(text)}</span></label>`).join("")}</div>
      <div class="knoepfe"><button type="button" class="knopf" data-aktion="abos-speichern"><ha-icon icon="mdi:content-save-outline"></ha-icon><span>Speichern</span></button></div>
      <div class="hinweis"><ha-icon icon="mdi:information-outline"></ha-icon><span>Danach richtet sich „Kann ich das Spiel sehen?“ und das ✓ bei den Sendern. Free-TV schließt kostenlose Streams wie Joyn und ran.de ein.</span></div>`;
    const status = Object.entries(QUELLEN_NAMEN).map(([id, name]) => {
      const s = (d.status || {})[id];
      if (!s) return `<tr><td>${esc(name)}</td><td><small>noch nicht abgerufen</small></td></tr>`;
      return `<tr><td>${esc(name)}</td><td>${s.fehler ? `<span class="rot">✗ ${esc(s.fehler)}</span><br><small>${esc(this._uhr.vor(s.fehler_zeit))}${s.ok ? ` · zuletzt ok ${esc(this._uhr.vor(s.ok))}` : ""}</small>` : `<span class="gruen">✓</span> <small>${esc(this._uhr.vor(s.ok))}${s.hinweis ? ` · ${esc(s.hinweis)}` : ""}</small>`}</td></tr>`;
    }).join("");
    const r = d.recherche || {};
    const offen = (r.offen || []).map((a) => `<li>${esc(a.grund)}</li>`).join("");
    const claude = `<h4><ha-icon icon="mdi:robot-outline"></ha-icon>Claude-Aufgabe (Recherche)</h4>
      <div class="hinweis-box"><ha-icon icon="mdi:calendar-sync"></ha-icon><div>${e.claude_plan ? `Läuft ${esc(e.claude_plan)}.` : "Zeitplan unbekannt."} Letzte tägliche Recherche: <b>${r.letzter_tageslauf ? esc(this._uhr.vor(r.letzter_tageslauf)) : "noch nie"}</b>.${offen ? `<br>Beim nächsten Lauf offen:<ul>${offen}</ul>` : "<br>Gerade ist nichts offen – Läufe ohne Aufgabe enden sofort."}</div></div>`;
    const claudeText = `<details class="erkl"><summary><ha-icon icon="mdi:text-box-outline"></ha-icon><span>Kurzer Text für die geplante Claude-Aufgabe</span></summary><div class="erkl-text"><p>Diesen Text braucht die Aufgabe nur einmal – die ausführliche Arbeitsanweisung kommt mit jedem Update der Integration (Dienst pebs_bvb.anweisung).</p><pre class="vorlage">${esc(r.aufgabe_text || "")}</pre><button type="button" class="knopf flach klein" data-aktion="kopieren-aufgabe"><ha-icon icon="mdi:content-copy"></ha-icon><span>Kopieren</span></button></div></details>`;
    const so = d.sofort || {};
    const ein = this._sofortEingabe || {};
    const startInfo = so.letzter_start ? `<br><small>Letzter Sofort-Start ${esc(this._uhr.vor(so.letzter_start))}${(so.letzte_aufgaben || []).length ? ` (${esc(so.letzte_aufgaben.join(", "))})` : ""}${linkOk(so.session_url) ? ` · <a href="${esc(so.session_url)}" target="_blank" rel="noopener">Sitzung ansehen ↗</a>` : ""}</small>` : "";
    const sofortStand = so.aktiv
      ? `<div class="hinweis-box gut"><ha-icon icon="mdi:flash"></ha-icon><div><b>An</b> – „Aktualisieren“ und „Jetzt suchen“ starten die Claude-Aufgabe sofort, wenn etwas offen ist.${so.gesetzt ? `<br><small>Token gespeichert ${esc(this._uhr.vor(so.gesetzt))}</small>` : ""}${startInfo}</div></div>`
      : `<div class="hinweis-box"><ha-icon icon="mdi:flash-off"></ha-icon><div><b>Aus</b> – ${so.token ? "Token gespeichert, es fehlt noch die Adresse der geplanten Aufgabe." : so.url ? "Adresse gespeichert, es fehlt noch der Token." : "„Aktualisieren“ ruft nur die eigenen Quellen ab; die Recherche läuft nach Zeitplan."}</div></div>`;
    const sofortFehler = so.fehler ? `<div class="hinweis-box fehler"><ha-icon icon="mdi:alert-circle-outline"></ha-icon><div>${esc(so.fehler)}${so.fehler_stand ? `<br><small>${esc(this._uhr.vor(so.fehler_stand))}</small>` : ""}</div></div>` : "";
    const sofort = `<h4><ha-icon icon="mdi:flash-outline"></ha-icon>Sofort-Start der Claude-Aufgabe</h4>${sofortStand}${sofortFehler}
      <label class="feld"><span>API-Token der geplanten Aufgabe</span><input type="password" data-feld="sofort-token" value="${esc(ein.token || "")}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${so.token ? "gespeichert – zum Ersetzen neuen Token einfügen" : "sk-ant-oat01-…"}">
        <small>Erzeugen auf <a href="${esc(so.routinen_seite || "https://claude.ai/code/routines")}" target="_blank" rel="noopener">claude.ai/code/routines</a> bei der Aufgabe mit API-Auslöser → Bearbeiten → Token generieren (Schritte unten unter „Sofort-Start einrichten“). Er wird dort nur einmal angezeigt und bleibt nur hier in Home Assistant gespeichert.</small></label>
      <label class="feld"><span>Adresse der geplanten Aufgabe</span><input type="text" data-feld="sofort-url" value="${esc(ein.url !== undefined ? ein.url : so.url || "")}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://api.anthropic.com/v1/claude_code/routines/trig_…/fire">
        <small>Steht beim API-Auslöser derselben Aufgabe (Trigger-URL); die Kennung trig_… allein reicht auch. Token und Adresse müssen zur selben Aufgabe gehören.</small></label>
      <div class="knoepfe"><button type="button" class="knopf" data-aktion="sofort-speichern"><ha-icon icon="mdi:content-save-outline"></ha-icon><span>Speichern</span></button>${so.token ? `<button type="button" class="knopf flach" data-aktion="sofort-token-entfernen"><ha-icon icon="mdi:key-remove"></ha-icon><span>Token entfernen</span></button>` : ""}</div>
      <div class="hinweis"><ha-icon icon="mdi:information-outline"></ha-icon><span>Jeder Sofort-Start zählt zum Claude-Kontingent. Gestartet wird nur, wenn etwas offen ist – höchstens alle ${esc(so.abstand_min || 10)} Minuten und ${esc(so.max_stunde || 6)}-mal pro Stunde.</span></div>`;
    const kanaele = (d.youtube_kanaele || []).length ? `<h4><ha-icon icon="mdi:youtube"></ha-icon>Offizielle Video-Kanäle</h4><div class="chips">${d.youtube_kanaele.map((k) => `<a class="chip" href="https://www.youtube.com/channel/${esc(k.id)}" target="_blank" rel="noopener">${esc(k.name)}</a>`).join("")}</div>` : "";
    return [["abos", abos], ["status", `<h4><ha-icon icon="mdi:database-sync-outline"></ha-icon>Datenquellen</h4><div class="tabelle-rahmen"><table class="tbl"><tbody>${status}</tbody></table></div>`], ["claude", claude], ["protokoll", this._protokoll()], ["claude-text", claudeText], ["sofort", sofort], ["kanaele", kanaele], ["version", `<div class="stand">peBs BVB-Infos ${VERSION}</div>`], ["erkl", this._erklEinstellungen()], ["erkl-sofort", this._erklSofort()]];
  }

  /* Protokoll der Claude-Läufe (zugeklappt): jeder Lauf mit Datum und Uhrzeit, Aufgabe und Ergebnistext, darunter was
     offen war, was gespeichert wurde und was nicht ging – neuester zuerst. Läufe ohne offene Aufgabe stehen
     zusammengefasst als ein Eintrag. Nur feste Zeiten, damit sich das HTML nicht von selbst ändert. */
  _protokoll() {
    const liste = (((this._d || {}).recherche || {}).protokoll || []).filter((e) => e && e.zeit);
    const zeit = (iso) => `${this._uhr.datumZeit(iso)} Uhr`;
    const eintraege = liste.map((e) => {
      if (e.leer) {
        const n = Number(e.anzahl) || 1;
        const wann = n > 1 && e.beginn && e.beginn !== e.zeit ? `${this._uhr.datumZeit(e.beginn)} bis ${zeit(e.zeit)}` : zeit(e.zeit);
        return `<div class="pr-eintrag pr-ruhe"><div class="pr-kopf"><ha-icon icon="mdi:sleep"></ha-icon><b>${esc(wann)}</b></div><div class="pr-text">${n > 1 ? `${n} Läufe` : "Lauf"} ohne offene Aufgabe – sofort beendet.</div></div>`;
      }
      const aufgaben = (e.aufgaben || []).map((a) => PROTOKOLL_AUFGABEN[a] || a).join(" + ") || "Recherche";
      const [icon, klasse, marke, ersatz] = e.laeuft ? ["mdi:robot-outline", "laeuft", `<span class="chip">läuft gerade</span>`, "Noch nicht fertig."]
        : !e.abschluss ? ["mdi:alert-circle-outline", "abbruch", `<span class="chip warn">ohne Abschluss</span>`, "Der Lauf hat sich nicht zurückgemeldet – vermutlich abgebrochen."]
          : ["mdi:check-circle-outline", "fertig", "", ""];
      const fehler = [e.fehler, ...(e.probleme || [])].filter(Boolean);
      const teile = (e.teile || []).map((t) => PROTOKOLL_TEILE[t] || t).join(", ");
      return `<div class="pr-eintrag"><div class="pr-kopf"><ha-icon class="${klasse}" icon="${icon}"></ha-icon><b>${esc(zeit(e.zeit))}</b><span>· ${esc(aufgaben)}</span>${marke}</div>
        ${e.text || ersatz ? `<div class="pr-text">${esc(e.text || ersatz)}</div>` : ""}
        ${(e.offen || []).length ? `<div class="pr-zeile">Offen war: ${esc(e.offen.join(" · "))}</div>` : ""}
        <div class="pr-zeile">Gespeichert: ${esc(teile || "nichts")}</div>
        ${fehler.length ? `<div class="pr-fehler"><ha-icon icon="mdi:alert-outline"></ha-icon><span>Nicht geklappt: ${esc(fehler.join(" · "))}</span></div>` : ""}</div>`;
    }).join("");
    const kurz = liste.length ? `zuletzt ${this._uhr.datumZeit(liste[0].zeit)} Uhr` : "noch kein Lauf";
    return `<details class="protokoll" data-offen="protokoll"${this._offen.has("protokoll") ? " open" : ""}><summary><ha-icon icon="mdi:clipboard-text-outline"></ha-icon><span>Protokoll der Claude-Läufe</span><small>${esc(kurz)}</small></summary>
      <div class="pr-liste">${eintraege || this._leer("mdi:clipboard-outline", "Noch kein Lauf im Protokoll – nach dem nächsten Lauf der Claude-Aufgabe steht hier ihr Ergebnis mit Datum und Uhrzeit.")}</div></details>`;
  }

  _erklEinstellungen() {
    return this._erkl("Woher kommen die Daten?", `<ul>
      <li><b>Nach einem Neustart (neu in 1.9.1):</b> Neu geholt wird erst, wenn Home Assistant fertig gestartet ist – ein paar Minuten danach ist alles aktuell. So hält das Einlesen den Start nicht auf.</li>
      <li><b>OpenLigaDB</b> (kostenlos, ohne Anmeldung): Bundesliga-Spielplan, Ergebnisse, Tabelle, Torschützen, direkter Vergleich in der Liga.</li>
      <li><b>ESPN</b>: Live-Stand, Ereignisse, Statistik und Aufstellung während und nach dem Spiel – in allen Wettbewerben.</li>
      <li><b>Google News und kicker</b>: News, alle 30 Minuten.</li>
      <li><b>YouTube</b> (nur offizielle Kanäle von Sendern und Vereinen): Video-Zusammenfassungen nach dem Spiel.</li>
      <li><b>Claude-Aufgabe</b>: recherchiert nach ihrem Zeitplan (siehe „Claude-Aufgabe“ oben), was es nirgends als Schnittstelle gibt – Sender und Sendebeginn, Champions League, DFB-Pokal, Kader mit Gesundheitszustand, Transfers, Noten, bester Spieler, Video, Trikot. Die tägliche Recherche läuft einmal am Tag – seit 1.11 kürzer: jeden Tag nur die Sender der nächsten zwei Spiele, Verletzte und Gesperrte und die wichtigsten News; einmal pro Woche der ganze Spielplan mit allen Sendern; nach einem Spiel die Zahlen im Kader; Transfers im Januar und von Juni bis August täglich, sonst wöchentlich. Was beim nächsten Lauf dran ist, steht oben unter „Claude-Aufgabe“. Die Nachbereitung eines Spiels bis 3 Tage danach oder bis alles da ist. Läufe ohne offene Aufgabe enden sofort.</li></ul>
      <p>„Aktualisieren“ oben ruft OpenLigaDB, ESPN, News und Videos sofort ab – und startet die Claude-Aufgabe gleich mit, wenn etwas offen ist und der Sofort-Start eingerichtet ist.</p>
      <p><b>Protokoll der Claude-Läufe (neu in 1.5):</b> Unter „Claude-Aufgabe“ steht zugeklappt jeder Lauf mit Datum und Uhrzeit, der Aufgabe und dem Ergebnistext, den die Claude-Aufgabe zum Schluss meldet – darunter, was offen war, was gespeichert wurde und was nicht geklappt hat. Der neueste Lauf steht oben, aufbewahrt werden die letzten 50. Läufe, bei denen nichts offen war (die enden sofort), sind zu einem Eintrag mit Anzahl zusammengefasst. Ein Lauf, der gerade arbeitet, steht oben mit „läuft gerade“; meldet er sich zwei Stunden lang nicht mehr, steht er als „ohne Abschluss“ da. Aufgeklappt bleibt das Protokoll offen, auch wenn neue Einträge kommen.</p>
      <p><b>Volle Breite (neu in 1.12):</b> Die Karte nutzt immer die ganze Breite des Fensters – am Handy, am Tablet und am Rechner. Sie ist nicht mehr auf eine feste Breite begrenzt und steht nicht mehr schmal in der Mitte.</p>
      <p><b>Markieren und kopieren:</b> Texte und Zahlen lange antippen (Handy, Tablet) oder mit der Maus ziehen bzw. doppelt klicken – dann wie gewohnt kopieren. Solange etwas markiert ist, zeichnet sich die Karte nicht neu, damit die Markierung bleibt; danach holt sie es nach.</p>
      <p><b>Ansicht bleibt stehen (neu in 1.4):</b> Was du antippst, bleibt an seiner Stelle auf dem Bildschirm – auch wenn die Karte neu zeichnet oder kurz lädt. Verschwindet es (etwa weil es erledigt ist), rückt das Nächste an seinen Platz. Aufgeklapptes rollt nur so weit ins Bild, dass sein Anfang zu sehen ist – nie mehr von selbst ganz nach oben. Sobald du selbst rollst, hält die Karte nichts mehr fest.</p>`);
  }

  _erklSofort() {
    return this._erkl("Sofort-Start einrichten", `
      <p>Damit „Aktualisieren“ und „Jetzt suchen“ die Claude-Aufgabe sofort starten können, braucht Home Assistant einmal Token und Adresse einer Aufgabe mit <b>API-Auslöser</b>:</p>
      <ol><li><a href="https://claude.ai/code/routines" target="_blank" rel="noopener">claude.ai/code/routines</a> öffnen → „peBs BVB-Infos – Recherche“ → <b>Bearbeiten</b>.</li>
      <li>Gibt es beim Auslöser ein <b>+</b> mit <b>API</b>: auswählen. Gibt es nur den Zeitplan (Aufgaben, die Claude im Chat angelegt hat), eine <b>eigene Sofort-Aufgabe</b> anlegen: <b>Neu</b> → „Manuell einrichten“, derselbe kurze Text wie unter „Claude-Aufgabe“ oben, nur Auslöser <b>API</b>, ein Repository auswählen, als Connector nur ha-mcp. Die Aufgabe nach Zeitplan läuft weiter wie bisher.</li>
      <li><b>Token generieren</b>. Token und Adresse (Trigger-URL) dieser Aufgabe kopieren – der Token wird nur einmal angezeigt.</li>
      <li>Hier bei „Sofort-Start der Claude-Aufgabe“ beides einfügen und <b>Speichern</b>. Steht „An“, ist es fertig.</li></ol>
      <p><b>Token und Adresse gehören zusammen (neu in 1.8.2):</b> Ein Token gilt nur für die Aufgabe, bei der er erzeugt wurde. Wer nur den Token ersetzt, behält die alte Adresse – dann wird jeder Start abgelehnt. Ändert sich der kurze Text der Claude-Aufgabe, ihn in beiden Aufgaben ersetzen.</p>
      <p><b>Sicherheit:</b> Der Token geht nur über die Verbindung der Karte an Home Assistant (nicht über einen Dienst, also nicht in den Ereignisverlauf), wird getrennt von den übrigen Daten gespeichert und nie wieder angezeigt. „Token entfernen“ schaltet den Sofort-Start aus.</p>
      <p><b>Wann gestartet wird:</b> nur, wenn für die Recherche etwas offen ist (z. B. Video oder Noten nach einem Spiel, tägliche Recherche fällig) – sonst meldet die Zeile oben „nichts offen“. Höchstens alle 10 Minuten und 6-mal pro Stunde; Automationen können den Dienst pebs_bvb.aktualisieren mit „claude: true“ aufrufen.</p>`);
  }

  // ------------------------------------------------------------ Bedienung

  /* Auf- und Zuklappen merken (Bereiche mit data-offen), damit sie beim Neuzeichnen so bleiben */
  _aufToggle(e) {
    const el = e.target;
    if (!el || el.tagName !== "DETAILS" || !el.dataset || !el.dataset.offen) return;
    const name = el.dataset.offen;
    if (el.open) this._offen.add(name); else this._offen.delete(name);
    // Das HTML mit dem neuen Zustand gilt als gesetzt – sonst würde der Bereich beim nächsten Zeichnen neu aufgebaut
    if (name === "protokoll" && this._teile["t:protokoll"] !== undefined) this._teile["t:protokoll"] = this._protokoll();
  }

  _aufKlick(e) {
    const el = e.composedPath().find((x) => x instanceof HTMLElement && x.dataset && x.dataset.aktion);
    if (!el || !this.shadowRoot.contains(el)) return;
    const a = el.dataset.aktion;
    if (a === "tab") {
      // „Einstellungen“ ist seit 1.13.0 kein Reiter mehr: Links dorthin öffnen den Bereich hinter dem Zahnrad
      if (el.dataset.tab === "einstellungen") { PebsLeiste.oeffnen(this, "einst", true); return; }
      this._tab = el.dataset.tab; this._render(); return;
    }
    if (a === "aktualisieren") {
      PebsAktualisieren.anbinden(this.shadowRoot).aktualisieren(el, async () => {
        const r = await this._hass.callWS({ type: "call_service", domain: DOMAIN, service: "aktualisieren", service_data: { teil: "alles", claude: true }, return_response: true });
        const c = r && r.response && r.response.claude;
        this._claudeMeldung = c ? { text: c.text || "", grund: c.grund || "", link: c.session_url || "", zeit: Date.now() } : null;
        await this._laden();
        const fehler = Object.values(this._d?.status || {}).filter((s) => s.fehler && s.fehler_zeit && Date.now() - new Date(s.fehler_zeit) < 60000).map((s) => s.fehler);
        return fehler.length ? fehler.join("; ") : true;
      });
      return;
    }
    if (a === "spiel-waehlen") { this._spielWahl = el.dataset.key; this._spielt = ""; this._render(); return; }
    if (a === "lesen") { this._ebenGelesen(el.dataset.gid); setTimeout(() => this._render(), 0); return; } // der Link öffnet sich von selbst
    if (a === "gelesen") { this._sp.speichern(el, () => this._gelesen({ eintraege: [el.dataset.neu] })); return; }
    if (a === "gelesen-alle") {
      const offen = this._offeneIds();
      const liste = el.dataset.bereich === "wichtig" ? this._d.news_highlights || [] : this._newsWahl();
      this._sp.speichern(el, () => this._gelesen(el.dataset.bereich === "letztes" ? { alle: "letztes" } : { eintraege: liste.map((n) => n.gid).filter((id) => offen.has(id)) }));
      return;
    }
    if (a === "gelesen-rueck") { this._sp.speichern(el, async () => { this._eben.clear(); return this._gelesen({ rueckgaengig: true }); }); return; }
    if (a === "video-abspielen") { this._ebenGelesen(el.dataset.gid); this._spielt = el.dataset.sch || ""; this._render(); return; }
    if (a === "video-neu") {
      const ort = el.dataset.ort;
      this._videoEingabe = { ...(this._videoEingabe || {}), [ort]: { url: "" } };
      this._render();
      setTimeout(() => this.shadowRoot.querySelector(`input[data-feld="video-url"][data-ort="${ort}"]`)?.focus(), 0);
      return;
    }
    if (a === "video-neu-zu") {
      const ein = { ...(this._videoEingabe || {}) };
      delete ein[el.dataset.ort];
      this._videoEingabe = ein;
      this._render();
      return;
    }
    if (a === "video-art") {
      const ort = el.dataset.ort;
      this._videoEingabe = { ...(this._videoEingabe || {}), [ort]: { ...((this._videoEingabe || {})[ort] || {}), art: el.dataset.wert } };
      this._render();
      return;
    }
    if (a === "video-hinzufuegen") {
      const ort = el.dataset.ort;
      this._sp.speichern(el, async () => {
        const ein = (this._videoEingabe || {})[ort] || {};
        const url = String(ein.url || "").trim();
        if (!url) return "Bitte einen Link einfügen.";
        const art = el.dataset.art || ein.art || "zusammenfassung";
        const daten = { url, art, key: el.dataset.key };
        if (String(ein.titel || "").trim()) daten.titel = String(ein.titel).trim();
        const r = await this._hass.callWS({ type: "call_service", domain: DOMAIN, service: "video_hinzufuegen", service_data: daten, return_response: true });
        const w = (r && r.response) || {};
        const name = (VIDEO_ARTEN[art] || [art])[0];
        const text = `${w.titel ? `„${w.titel}“` : "Video"}${w.quelle ? ` (${w.quelle})` : ""} steht jetzt bei „${name}“.${w.einbettbar === false ? (youtubeId(url) ? " Der Kanal erlaubt kein Abspielen in der Karte – ein Tipp öffnet es bei YouTube." : " Es öffnet sich als Link.") : ""}`;
        this._videoMeldung = { ...(this._videoMeldung || {}), [ort]: { text, zeit: Date.now() } };
        this._videoEingabe = { ...(this._videoEingabe || {}), [ort]: { url: "", titel: "", art } };
        const aktiv = this.shadowRoot.activeElement;
        if (aktiv && typeof aktiv.blur === "function" && aktiv.tagName === "INPUT") aktiv.blur();
        await this._laden();
        return true;
      }, { laeuft: "Wird geprüft …", ok: "✓ Eingetragen", fehler: "✗ Nicht eingetragen" });
      return;
    }
    if (a === "video-ausblenden") {
      this._sp.speichern(el, async () => {
        if (!window.confirm("Dieses Video nicht mehr anzeigen? Es wird nie wieder vorgeschlagen; die Suche nach einem anderen läuft weiter.")) return null;
        const daten = {};
        if (el.dataset.key) daten.key = el.dataset.key;
        if (el.dataset.url) daten.url = el.dataset.url;
        await this._hass.callWS({ type: "call_service", domain: DOMAIN, service: "video_ausblenden", service_data: daten, return_response: true });
        if (el.dataset.url && this._spielt && this._spielt === (youtubeId(el.dataset.url) ? `yt:${youtubeId(el.dataset.url)}` : el.dataset.url)) this._spielt = "";
        await this._laden();
        return true;
      });
      return;
    }
    if (a === "sofort-speichern") {
      this._sp.speichern(el, async () => {
        const ein = this._sofortEingabe || {};
        const token = String(ein.token || "").trim();
        const url = String(ein.url !== undefined ? ein.url : this._d?.sofort?.url || "").trim();
        if (!token && !url) return "Bitte Token und Adresse eintragen.";
        const nachricht = { type: `${DOMAIN}/sofort` };
        if (token) nachricht.token = token;
        if (url) nachricht.url = url;
        await this._hass.callWS(nachricht);
        this._sofortEingabe = {};
        await this._laden();
        return true;
      });
      return;
    }
    if (a === "sofort-token-entfernen") {
      this._sp.speichern(el, async () => {
        if (!window.confirm("Token entfernen? Der Sofort-Start ist dann aus; für einen neuen muss in claude.ai ein neuer Token erzeugt werden.")) return null;
        await this._hass.callWS({ type: `${DOMAIN}/sofort`, token_entfernen: true });
        this._sofortEingabe = {};
        await this._laden();
        return true;
      });
      return;
    }
    if (a === "spiel-auf") { const k = el.dataset.key; if (this._auf.has(k)) this._auf.delete(k); else this._auf.add(k); this._render(); return; }
    if (a === "tabelle") { this._tabelle = el.dataset.wert; this._render(); return; }
    if (a === "torjaeger") { this._torjaeger = el.dataset.wert; this._render(); return; }
    if (a === "kader-filter") { this._kaderFilter = el.dataset.wert; this._render(); return; }
    if (a === "transfer-status") { this._transferStatus = el.dataset.wert; this._render(); return; }
    if (a === "transfer-richtung") { this._transferRichtung = el.dataset.wert; this._render(); return; }
    if (a === "news-filter") { this._newsFilter = el.dataset.wert; this._newsAnzahl = 30; this._render(); return; }
    if (a === "news-mehr") { this._newsAnzahl += 30; this._render(); return; }
    if (a === "abos-speichern") {
      this._sp.speichern(el, async () => {
        await this._hass.callWS({ type: "call_service", domain: DOMAIN, service: "einstellungen", service_data: { abos: [...this._abos] }, return_response: true });
        await this._laden();
        return true;
      });
      return;
    }
    if (a === "kopieren-aufgabe") {
      PebsWeitergeben.kopieren(this._d?.recherche?.aufgabe_text || "").then((ok) => PebsWeitergeben.meldung(this, el, ok ? "Kopiert" : "Kopieren ging nicht", ok));
    }
  }

  _aufEingabe(e) {
    const el = e.target;
    if (!(el instanceof HTMLElement)) return;
    if (el.dataset.abo !== undefined && e.type === "change") {
      if (!this._abos) this._abos = new Set(this._d?.einstellungen?.abos || []);
      if (el.checked) this._abos.add(el.dataset.abo); else this._abos.delete(el.dataset.abo);
      return;
    }
    const feld = el.dataset.feld;
    if (feld === "sofort-token" || feld === "sofort-url") {
      this._sofortEingabe = { ...(this._sofortEingabe || {}), [feld === "sofort-token" ? "token" : "url"]: el.value };
      return;
    }
    if (feld === "video-url" || feld === "video-titel") {
      const ort = el.dataset.ort;
      this._videoEingabe = { ...(this._videoEingabe || {}), [ort]: { ...((this._videoEingabe || {})[ort] || {}), [feld === "video-url" ? "url" : "titel"]: el.value } };
      return;
    }
    if (feld === "kader-suche") { this._kaderSuche = el.value; this._teilNeu("liste", this._kaderListe()); }
    if (feld === "news-suche") { this._newsSuche = el.value; this._newsAnzahl = 30; this._teilNeu("neu-leiste", this._newsLeiste()); this._teilNeu("liste", this._newsListe()); this._neuZeigen(); }
    if (feld === "kader-sort" && e.type === "change") { this._kaderSort = el.value; this._teilNeu("liste", this._kaderListe()); }
  }

  _teilNeu(id, html) {
    const el = this.shadowRoot.querySelector(`#inhalt [data-teil="${id}"]`);
    if (el && this._teile[`t:${id}`] !== html) { el.innerHTML = html; this._teile[`t:${id}`] = html; }
  }

  // ------------------------------------------------------------ Aussehen

  _css() {
    const dunkel = this._dunkel;
    return `
      :host { display: block; --ink: var(--primary-text-color, ${dunkel ? "#efefef" : "#191919"}); --ink2: var(--secondary-text-color, ${dunkel ? "#9c9c9c" : "#666666"});
        --rand: ${dunkel ? "rgba(255,255,255,.12)" : "rgba(11,11,11,.10)"}; --akzent: var(--primary-color, #257de0); --wash: ${dunkel ? "rgba(255,255,255,.05)" : "rgba(11,11,11,.03)"};
        --rot: ${dunkel ? "#eb6263" : "#c62828"}; --orange: ${dunkel ? "#f2a66f" : "#b35400"}; --gruen: ${dunkel ? "#53c556" : "#1b7f1f"}; --gelb: ${dunkel ? "#e8c34a" : "#8a6d00"};
        --bvb: #fde100; --bvb-schwarz: #0d0d0d; }
      ha-card { padding: 12px 16px 10px; color: var(--ink); box-sizing: border-box; }
      .kopf { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
      .kopf-links { min-width: 0; }
      .titel { font-size: 20px; font-weight: 600; display: flex; align-items: center; gap: 8px; } .titel ha-icon { color: var(--akzent); }
      .unter { color: var(--ink2); font-size: 12px; margin: 2px 0 4px; }
      .rot { color: var(--rot); } .gruen { color: var(--gruen); } .orange { color: var(--orange); }
      .knoepfe { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin: 6px 0; } .knoepfe.mitte { justify-content: center; }
      .claude-zeile { display: flex; gap: 6px; align-items: flex-start; font-size: 12px; color: var(--ink2); margin: 2px 0 4px; } .claude-zeile ha-icon { --mdc-icon-size: 16px; flex: none; color: var(--akzent); }
      .claude-zeile.fehler, .claude-zeile.fehler ha-icon { color: var(--rot); } .claude-zeile a { color: var(--akzent); }
      .textknopf { border: 0; background: none; padding: 0; font: inherit; color: var(--akzent); text-decoration: underline; cursor: pointer; }
      .feld { display: flex; flex-direction: column; gap: 3px; margin: 8px 0; font-size: 13px; } .feld > span { font-weight: 500; }
      .feld input { font: inherit; font-size: 13px; color: var(--ink); background: var(--card-background-color, transparent); border: 1px solid var(--rand); border-radius: 8px; padding: 7px 9px; min-width: 0; }
      .feld small { color: var(--ink2); } .feld small a { color: var(--akzent); }
      .knopf { display: inline-flex; align-items: center; gap: 5px; border: 1px solid var(--akzent); background: var(--akzent); color: var(--text-primary-color, #fff); border-radius: 18px; padding: 6px 14px; font: inherit; font-size: 13px; cursor: pointer; white-space: nowrap; text-decoration: none; }
      .knopf.flach { background: transparent; color: var(--akzent); border-color: var(--rand); }
      .knopf.klein { font-size: 12px; padding: 4px 10px; } .knopf ha-icon { --mdc-icon-size: 18px; } .knopf.klein ha-icon { --mdc-icon-size: 16px; }
      a { color: var(--akzent); text-decoration: none; }
      .trikot { flex: none; width: 104px; text-align: center; color: var(--ink); }
      .trikot-bild { position: relative; width: 104px; height: 104px; border-radius: 12px; background: var(--wash); overflow: hidden; }
      .trikot-bild img { width: 100%; height: 100%; object-fit: contain; display: block; }
      .trikot-ersatz { display: none; --mdc-icon-size: 100px; color: var(--bvb); margin-top: 2px; filter: drop-shadow(0 0 1px rgba(0,0,0,.6)); }
      .trikot-bild.ohne img { display: none; } .trikot-bild.ohne .trikot-ersatz { display: inline-block; }
      .flock { position: absolute; left: 0; right: 0; top: 24%; display: flex; flex-direction: column; align-items: center; line-height: 1; color: var(--bvb-schwarz); pointer-events: none;
        text-shadow: 0 0 2px var(--bvb), 0 0 4px var(--bvb); }
      .flock-name { font-size: 10px; font-weight: 800; letter-spacing: .5px; max-width: 90%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .flock-nr { font-size: 34px; font-weight: 900; margin-top: 1px; }
      .trikot-text { font-size: 11px; color: var(--ink2); margin-top: 3px; line-height: 1.25; } .trikot-text b { color: var(--ink); }
      .live-banner { display: flex; align-items: center; gap: 8px; width: 100%; border: 0; background: color-mix(in srgb, var(--rot) 14%, transparent); color: var(--ink); border-radius: 10px; padding: 7px 12px; margin: 6px 0; font: inherit; font-size: 14px; cursor: pointer; text-align: left; }
      .punkt { width: 10px; height: 10px; border-radius: 50%; background: var(--rot); flex: none; animation: bvb-puls 1.4s ease-in-out infinite; } .punkt.aus { animation: none; background: var(--ink2); }
      @keyframes bvb-puls { 50% { opacity: .3; } }
      @media (prefers-reduced-motion: reduce) { .punkt { animation: none; } }
      .tabs { display: flex; gap: 4px; overflow-x: auto; padding: 2px 0 8px; border-bottom: 1px solid var(--rand); scrollbar-width: thin; }
      .tab { display: inline-flex; align-items: center; gap: 4px; border: 0; background: transparent; color: var(--ink2); padding: 6px 10px; border-radius: 16px; cursor: pointer; white-space: nowrap; font: inherit; font-size: 13px; }
      .tab.an { background: color-mix(in srgb, var(--akzent) 14%, transparent); color: var(--akzent); font-weight: 600; } .tab ha-icon { --mdc-icon-size: 18px; }
      .zahl { background: var(--akzent); color: var(--text-primary-color, #fff); border-radius: 10px; font-size: 11px; padding: 0 6px; font-weight: 600; } .zahl.warn { background: var(--orange); }
      .inhalt { padding-top: 6px; }
      h4 { font-size: 13px; margin: 16px 0 6px; display: flex; align-items: center; gap: 5px; } h4 ha-icon { --mdc-icon-size: 16px; color: var(--ink2); } h4 small { font-weight: 400; color: var(--ink2); }
      .leer { padding: 24px 8px; text-align: center; color: var(--ink2); } .leer ha-icon { --mdc-icon-size: 36px; } .leer.klein { padding: 12px; font-size: 13px; } .leer.klein ha-icon { --mdc-icon-size: 26px; }
      small { font-size: 12px; color: var(--ink2); }
      .stand { font-size: 11px; color: var(--ink2); margin: 4px 0 2px; }
      .text { font-size: 13px; line-height: 1.45; margin: 6px 0; }
      .hinweis { display: flex; gap: 6px; align-items: flex-start; font-size: 12px; color: var(--ink2); background: var(--wash); border-radius: 8px; padding: 6px 10px; margin: 6px 0; } .hinweis ha-icon { --mdc-icon-size: 16px; flex: none; }
      .hinweis-box { display: flex; gap: 10px; border: 1px solid var(--rand); border-left: 4px solid var(--ink2); border-radius: 10px; padding: 8px 10px; margin: 8px 0; font-size: 13px; }
      .hinweis-box > ha-icon { flex: none; --mdc-icon-size: 22px; color: var(--ink2); } .hinweis-box ul { margin: 4px 0 0; padding-left: 18px; }
      .hinweis-box.fehler { border-left-color: var(--rot); } .hinweis-box.fehler > ha-icon { color: var(--rot); }
      .hinweis-box.gut { border-left-color: var(--gruen); } .hinweis-box.gut > ha-icon { color: var(--gruen); }
      .chips { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
      .chip { display: inline-flex; align-items: center; gap: 3px; font-size: 11px; border-radius: 10px; padding: 1px 8px; border: 1px solid var(--rand); color: var(--ink2); white-space: nowrap; }
      .chip.gut { color: var(--gruen); border-color: color-mix(in srgb, var(--gruen) 50%, transparent); } .chip.warnung { color: var(--orange); border-color: color-mix(in srgb, var(--orange) 50%, transparent); }
      .klein-chip { font-size: 10px; padding: 0 6px; }
      .status { display: inline-flex; align-items: center; gap: 3px; font-size: 11px; border-radius: 10px; padding: 1px 8px 1px 5px; border: 1px solid var(--rand); white-space: nowrap; } .status ha-icon { --mdc-icon-size: 13px; }
      .status.gut { color: var(--gruen); } .status.warnung { color: var(--orange); border-color: color-mix(in srgb, var(--orange) 50%, transparent); } .status.fehler { color: var(--rot); border-color: var(--rot); } .status.info { color: var(--akzent); }
      .pchips { display: flex; gap: 6px; flex-wrap: wrap; margin: 6px 0; align-items: center; }
      .pchip { border: 1px solid var(--rand); background: transparent; color: var(--ink); border-radius: 16px; padding: 4px 12px; font: inherit; font-size: 12px; cursor: pointer; }
      .pchip.an { border-color: var(--akzent); background: color-mix(in srgb, var(--akzent) 12%, transparent); font-weight: 600; }
      .trenner { width: 1px; height: 18px; background: var(--rand); margin: 0 2px; }
      .werkzeug { margin: 4px 0; }
      .suchzeile { display: flex; align-items: center; gap: 6px; border: 1px solid var(--rand); border-radius: 20px; padding: 2px 10px; margin: 4px 0; }
      .suchzeile ha-icon { --mdc-icon-size: 18px; color: var(--ink2); } .suchzeile input { border: 0; flex: 1; background: transparent; padding: 7px 2px; outline: none; color: var(--ink); font: inherit; font-size: 13px; min-width: 0; }
      .auswahl { border: 1px solid var(--rand); border-radius: 16px; background: transparent; color: var(--ink); font: inherit; font-size: 12px; padding: 4px 8px; }
      .auswahl option { color: #000; }
      .schalter { display: flex; align-items: center; gap: 8px; font-size: 13px; margin: 6px 0; cursor: pointer; }
      .abos { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 0 12px; }
      .liste { display: flex; flex-direction: column; gap: 8px; }
      .karte-spiel { border: 1px solid var(--rand); border-radius: 14px; padding: 10px 12px; background: var(--wash); }
      .wettbewerb { display: flex; align-items: center; gap: 5px; font-size: 12px; color: var(--ink2); } .wettbewerb ha-icon { --mdc-icon-size: 15px; }
      .paarung { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 10px; margin: 10px 0; font-size: 15px; font-weight: 600; }
      .paarung .team { display: flex; align-items: center; gap: 6px; } .paarung .team:first-child { justify-content: flex-end; text-align: right; }
      .paarung.gross { font-size: 18px; } .paarung .team.bvb { color: var(--ink); }
      .logo { width: 22px; height: 22px; object-fit: contain; vertical-align: middle; } .paarung .logo { width: 28px; height: 28px; }
      .gegen { color: var(--ink2); font-size: 22px; }
      .stand-gross { font-size: 26px; font-weight: 800; padding: 2px 10px; border-radius: 10px; background: color-mix(in srgb, var(--bvb) 35%, transparent); color: var(--ink); }
      .stand-gross.laeuft { background: color-mix(in srgb, var(--rot) 20%, transparent); }
      .wann, .ort { display: flex; gap: 6px; align-items: flex-start; font-size: 13px; margin: 4px 0; } .wann ha-icon, .ort ha-icon { --mdc-icon-size: 17px; color: var(--ink2); flex: none; }
      .halbzeit { text-align: center; font-size: 12px; color: var(--ink2); margin-top: -6px; }
      .sehbar { display: flex; gap: 12px; align-items: flex-start; border-radius: 14px; padding: 12px; margin: 10px 0; font-size: 13px; border: 1px solid var(--rand); }
      .sehbar > ha-icon { --mdc-icon-size: 38px; flex: none; }
      .sehbar.gut { background: color-mix(in srgb, var(--gruen) 12%, transparent); } .sehbar.gut > ha-icon { color: var(--gruen); }
      .sehbar.fehler { background: color-mix(in srgb, var(--rot) 10%, transparent); } .sehbar.fehler > ha-icon { color: var(--rot); }
      .sehbar.warnung { background: color-mix(in srgb, var(--orange) 12%, transparent); } .sehbar.warnung > ha-icon { color: var(--orange); }
      .sehbar.info > ha-icon { color: var(--akzent); }
      .sb-titel { font-size: 15px; margin-bottom: 3px; } .sb-beginn { display: flex; align-items: center; gap: 5px; margin-top: 6px; } .sb-beginn ha-icon { --mdc-icon-size: 16px; }
      .sb-alt { margin-top: 6px; color: var(--ink2); font-size: 12px; }
      .sb-icon { --mdc-icon-size: 22px; } .sb-icon.gut { color: var(--gruen); } .sb-icon.fehler { color: var(--rot); } .sb-icon.warnung { color: var(--orange); } .sb-icon.info { color: var(--ink2); }
      .tv-liste { display: flex; flex-direction: column; gap: 4px; }
      .tv { display: flex; align-items: center; gap: 10px; border: 1px solid var(--rand); border-radius: 10px; padding: 6px 10px; font-size: 13px; }
      .tv > ha-icon { --mdc-icon-size: 22px; color: var(--ink2); flex: none; } .tv-text { flex: 1; min-width: 0; } .tv-zeit { text-align: right; font-size: 12px; white-space: nowrap; }
      .tv.meins { border-color: color-mix(in srgb, var(--gruen) 60%, transparent); background: color-mix(in srgb, var(--gruen) 7%, transparent); } .tv.meins > ha-icon { color: var(--gruen); }
      .tv.gratis { border-style: dashed; } .tv .haken { color: var(--gruen); --mdc-icon-size: 20px; }
      .bilanz { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; text-align: center; } .bilanz b { display: block; font-size: 18px; } .bilanz small { font-size: 11px; }
      .bilanz-balken { display: flex; height: 8px; border-radius: 4px; overflow: hidden; margin: 6px 0 2px; background: var(--wash); }
      .b-s { background: var(--gruen); } .b-u { background: var(--ink2); opacity: .5; } .b-n { background: var(--rot); }
      .tabelle-rahmen { overflow-x: auto; margin: 4px 0; }
      table.tbl { width: 100%; border-collapse: collapse; font-size: 13px; }
      table.tbl th { text-align: left; font-size: 11px; color: var(--ink2); font-weight: 600; padding: 4px 6px; border-bottom: 1px solid var(--rand); white-space: nowrap; }
      table.tbl td { padding: 5px 6px; border-bottom: 1px solid var(--rand); vertical-align: top; }
      table.tbl td.nr { color: var(--ink2); width: 28px; white-space: nowrap; } table.tbl td.wert { text-align: right; white-space: nowrap; } table.tbl th:nth-child(n+3) { text-align: right; }
      table.tbl tr.gruppe td { background: var(--wash); font-weight: 600; font-size: 12px; color: var(--ink2); }
      table.tbl tr.bvb-zeile td { background: color-mix(in srgb, var(--bvb) 22%, transparent); font-weight: 600; }
      table.tbl tr.ausfall td:first-child { box-shadow: inset 3px 0 0 var(--orange); }
      table.liga td .logo { margin-right: 6px; width: 18px; height: 18px; }
      table.liga tr.zone-cl td.nr { box-shadow: inset 3px 0 0 #1e88e5; } table.liga tr.zone-el td.nr { box-shadow: inset 3px 0 0 #fb8c00; }
      table.liga tr.zone-conf td.nr { box-shadow: inset 3px 0 0 #43a047; } table.liga tr.zone-rel td.nr { box-shadow: inset 3px 0 0 #fdd835; } table.liga tr.zone-ab td.nr { box-shadow: inset 3px 0 0 #e53935; }
      .legende { display: flex; flex-wrap: wrap; gap: 10px; font-size: 11px; color: var(--ink2); margin: 4px 0; } .legende span { border-left: 3px solid; padding-left: 5px; }
      .legende .zone-cl { border-color: #1e88e5; } .legende .zone-el { border-color: #fb8c00; } .legende .zone-conf { border-color: #43a047; } .legende .zone-rel { border-color: #fdd835; } .legende .zone-ab { border-color: #e53935; }
      @media (max-width: 520px) { table.tbl .schmal { display: none; } .bilanz b { font-size: 15px; } .paarung.gross { font-size: 15px; } .stand-gross { font-size: 22px; } .trikot { width: 84px; } .trikot-bild { width: 84px; height: 84px; } .trikot-ersatz { --mdc-icon-size: 80px; } .flock-nr { font-size: 26px; } }
      .vergleich-tab tr.erg-S td.erg { color: var(--gruen); } .vergleich-tab tr.erg-N td.erg { color: var(--rot); }
      .erg-chip { font-weight: 700; padding: 2px 8px; border-radius: 8px; background: var(--wash); } .erg-chip.erg-S { color: var(--gruen); } .erg-chip.erg-N { color: var(--rot); }
      .spielplan { display: flex; flex-direction: column; gap: 4px; }
      .sp { border: 1px solid var(--rand); border-radius: 10px; overflow: hidden; } .sp.auf { border-color: var(--akzent); }
      .sp-zeile { display: flex; align-items: center; gap: 10px; width: 100%; border: 0; background: transparent; color: var(--ink); font: inherit; padding: 6px 10px; cursor: pointer; text-align: left; }
      .sp-datum { width: 62px; flex: none; display: flex; flex-direction: column; font-size: 12px; } .sp-text { flex: 1; min-width: 0; font-size: 13px; } .sp-rechts { flex: none; }
      .sp-details { padding: 0 10px 8px; }
      .live-block { border: 1px solid color-mix(in srgb, var(--rot) 40%, transparent); border-radius: 14px; padding: 10px 12px; margin: 10px 0; }
      .live-kopf { display: flex; align-items: center; gap: 8px; font-size: 14px; } .live-stand { margin-left: auto; font-weight: 700; font-size: 16px; }
      .ereignisse { display: flex; flex-direction: column; gap: 2px; margin: 8px 0; }
      .ereignis, .tor { display: flex; align-items: center; gap: 6px; font-size: 13px; } .ereignis ha-icon, .tor ha-icon { --mdc-icon-size: 16px; }
      .ereignis .min, .tor .min { width: 40px; color: var(--ink2); font-variant-numeric: tabular-nums; }
      .ereignis.fremd, .tor.fremd { color: var(--ink2); } .art-gelb ha-icon { color: #f9a825; } .art-rot ha-icon { color: var(--rot); } .art-tor.bvb ha-icon, .tor.bvb ha-icon { color: var(--gruen); }
      .tore { display: flex; flex-direction: column; gap: 2px; margin-top: 6px; }
      .statistik { margin: 8px 0; } .st-teams { display: flex; justify-content: space-between; font-size: 11px; color: var(--ink2); font-weight: 600; }
      .st-zeile { margin: 5px 0; } .st-werte { display: flex; justify-content: space-between; font-size: 12px; } .st-werte span { color: var(--ink2); }
      .st-balken { height: 6px; border-radius: 3px; background: color-mix(in srgb, var(--ink2) 30%, transparent); overflow: hidden; } .st-balken span { display: block; height: 100%; background: var(--bvb); }
      .aufstellung { margin: 6px 0; } .aufstellung .chips { margin: 3px 0 6px; }
      .spieler-chip { font-size: 12px; border: 1px solid var(--rand); border-radius: 10px; padding: 1px 7px; }
      .karte { display: inline-block; width: 8px; height: 11px; border-radius: 1px; vertical-align: -1px; } .karte.gelb { background: #f9a825; } .karte.rot { background: var(--rot); }
      .note { display: inline-block; min-width: 30px; text-align: center; border-radius: 6px; padding: 1px 4px; font-weight: 700; }
      .note.gut { background: color-mix(in srgb, var(--gruen) 20%, transparent); } .note.mittel { background: color-mix(in srgb, var(--gelb) 18%, transparent); } .note.schlecht { background: color-mix(in srgb, var(--rot) 16%, transparent); }
      .video { position: relative; width: 100%; aspect-ratio: 16 / 9; border-radius: 12px; overflow: hidden; background: #000; }
      ${PebsVideoZoom.stil()}
      .video iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
      a.video.vorschau { display: block; color: #fff; text-decoration: none; } .video.vorschau img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: .8; }
      .vorschau-text { position: absolute; left: 0; right: 0; bottom: 0; display: flex; align-items: center; gap: 6px; padding: 8px 10px; font-size: 13px; background: linear-gradient(transparent, rgba(0,0,0,.8)); } .vorschau-text ha-icon { --mdc-icon-size: 22px; color: #ff4e45; flex: none; }
      .video.vorschau.ohne img { display: none; }
      .clips { display: flex; flex-direction: column; gap: 8px; }
      .clip-zeile { display: flex; gap: 10px; align-items: flex-start; width: 100%; text-align: left; font: inherit; color: var(--ink); background: none; border: 0; padding: 0; cursor: pointer; text-decoration: none; }
      .clip-bild { position: relative; flex: none; width: 128px; aspect-ratio: 16 / 9; border-radius: 8px; overflow: hidden; background: #000; display: flex; align-items: center; justify-content: center; }
      .clip-bild img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; } .clip-bild.ohne img { display: none; } .clip-bild.ohne { background: var(--wash); }
      .clip-bild ha-icon { position: relative; --mdc-icon-size: 32px; color: #fff; filter: drop-shadow(0 1px 3px rgba(0,0,0,.6)); } .clip-bild.ohne ha-icon { color: var(--ink2); filter: none; }
      .clip-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; font-size: 13px; } .clip-text b { font-weight: 500; overflow-wrap: anywhere; } .clip-text small { color: var(--ink2); font-size: 11.5px; }
      .clip-hinweis { color: var(--orange) !important; } .clip-links { margin: 2px 0 0 138px; font-size: 12px; color: var(--ink2); } .clip-links a { color: var(--akzent); }
      .clip.offen .video-titel small a { color: var(--akzent); }
      .chips button.chip { font: inherit; font-size: 12px; background: none; cursor: pointer; padding: 3px 10px; border-radius: 12px; }
      .chips .chip.aktiv { background: var(--akzent); border-color: var(--akzent); color: var(--text-primary-color, #fff); } .chips .chip.aktiv span { color: inherit; }
      .spielwahl { margin: 2px 0 8px; } .chip .erg-S { color: var(--gruen); font-weight: 700; } .chip .erg-N { color: var(--rot); font-weight: 700; } .chip .erg-U { font-weight: 700; }
      .video-neu { border: 1px solid var(--rand); border-radius: 12px; padding: 4px 12px 8px; margin: 8px 0; } .video-neu h4 { margin-top: 8px; }
      @media (max-width: 420px) { .clip-bild { width: 112px; } .clip-links { margin-left: 122px; } }
      .video-zeit { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; font-size: 11.5px; color: var(--ink2); margin: 2px 0 5px; } .video-zeit ha-icon { --mdc-icon-size: 14px; }
      .neu-marke { display: inline-block; font-size: 10.5px; font-weight: 700; letter-spacing: .05em; line-height: 1.5; color: var(--bvb-schwarz); background: var(--bvb); border-radius: 6px; padding: 0 6px; margin-right: 3px; }
      details.protokoll { margin: 8px 0; border: 1px solid var(--rand); border-radius: 10px; padding: 6px 10px; }
      details.protokoll summary { cursor: pointer; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 13px; list-style: none; } details.protokoll summary::-webkit-details-marker { display: none; }
      details.protokoll summary ha-icon { --mdc-icon-size: 18px; color: var(--ink2); } details.protokoll summary small { margin-left: auto; }
      .pr-liste { display: flex; flex-direction: column; margin-top: 6px; }
      .pr-eintrag { border-top: 1px solid var(--rand); padding: 7px 0; font-size: 12.5px; } .pr-eintrag.pr-ruhe { color: var(--ink2); }
      .pr-kopf { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; } .pr-kopf ha-icon { --mdc-icon-size: 16px; color: var(--ink2); flex: none; }
      .pr-kopf ha-icon.fertig { color: var(--gruen); } .pr-kopf ha-icon.laeuft { color: var(--akzent); } .pr-kopf ha-icon.abbruch { color: var(--orange); } .pr-kopf .chip.warn { color: var(--orange); border-color: var(--orange); }
      .pr-text { margin: 3px 0 2px 21px; line-height: 1.45; overflow-wrap: anywhere; } .pr-zeile { margin: 2px 0 0 21px; font-size: 11.5px; color: var(--ink2); overflow-wrap: anywhere; }
      .pr-fehler { display: flex; gap: 5px; align-items: flex-start; margin: 4px 0 0 21px; font-size: 11.5px; color: var(--orange); overflow-wrap: anywhere; } .pr-fehler ha-icon { --mdc-icon-size: 14px; flex: none; margin-top: 1px; }
      .video-titel { font-size: 13px; margin: 6px 0; } .video-link { display: flex; align-items: center; gap: 8px; border: 1px solid var(--rand); border-radius: 12px; padding: 12px; } .video-link ha-icon { --mdc-icon-size: 32px; }
      .kader-kopf { display: flex; justify-content: space-between; font-size: 13px; margin: 6px 0; }
      .transfer { border: 1px solid var(--rand); border-radius: 12px; padding: 8px 10px; } .transfer.sicher { border-left: 4px solid var(--gruen); } .transfer.geruecht { border-left: 4px solid var(--orange); }
      .tr-kopf { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 14px; } .tr-kopf ha-icon { --mdc-icon-size: 20px; }
      .tr-daten { display: flex; flex-wrap: wrap; gap: 6px 14px; margin: 6px 0 2px; font-size: 13px; } .tr-daten span { display: flex; flex-direction: column; } .tr-daten small { font-size: 10px; }
      .news { font-size: 13px; padding: 6px 0; border-bottom: 1px solid var(--rand); } .news a { color: var(--ink); font-weight: 500; } .news.offiziell a { color: var(--ink); }
      .news.wichtig { border: 1px solid var(--rand); border-radius: 10px; padding: 8px 10px; }
      .zahl.neu, .chips .chip.aktiv .zahl.neu { background: var(--accent-color, #ff9800); color: var(--text-accent-color, #fff); }
      .pchip .zahl.neu, .chips .chip .zahl.neu, h4 .zahl.neu, .neu-leiste .zahl.neu { background: var(--accent-color, #ff9800) !important; color: var(--text-accent-color, #fff) !important; }
      .neu-knopf { display: none; align-items: center; gap: 4px; border: 1px solid var(--accent-color, #ff9800); background: color-mix(in srgb, var(--accent-color, #ff9800) 12%, transparent); color: var(--ink); border-radius: 14px; padding: 3px 10px; margin: 2px 0 2px auto; font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; } .neu-knopf.da { display: inline-flex; } .neu-knopf ha-icon { --mdc-icon-size: 15px; color: inherit; }
      .neu-punkt { width: 8px; height: 8px; border-radius: 50%; background: var(--accent-color, #ff9800); }
      .news .neu-knopf.da { display: flex; width: fit-content; margin: 4px 0 0; } .news.da { border-left: 3px solid var(--accent-color, #ff9800); padding-left: 9px; } .news.da a { font-weight: 700; }
      .neu-leiste { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 13px; margin: 4px 0 8px; } h4 .rechts { margin-left: auto; }
      .news-liste { display: flex; flex-direction: column; }
      details.erkl { margin: 14px 0 4px; border-top: 1px solid var(--rand); padding-top: 6px; }
      details.erkl summary { cursor: pointer; display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--ink2); list-style: none; } details.erkl summary::-webkit-details-marker { display: none; }
      details.erkl summary ha-icon { --mdc-icon-size: 16px; } details.erkl[open] summary { color: var(--ink); }
      .erkl-text { font-size: 12.5px; line-height: 1.5; color: var(--ink); } .erkl-text p { margin: 6px 0; } .erkl-text ul { padding-left: 18px; margin: 6px 0; }
      .erkl-text .sb-icon { --mdc-icon-size: 16px; vertical-align: -3px; }
      pre.vorlage { white-space: pre-wrap; font-size: 11.5px; background: var(--wash); border-radius: 8px; padding: 8px; max-height: 260px; overflow: auto; }
    `;
  }
}

if (!customElements.get("pebs-bvb-karte")) {
  customElements.define("pebs-bvb-karte", PebsBvbKarte);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: "pebs-bvb-karte", name: "peBs BVB-Infos", description: "Nächstes BVB-Spiel mit „Kann ich es sehen?“, Live, Noten, Video, Spielplan, Tabellen, Torjäger, Kader, Transfers und News", preview: false });
  console.info(`%c peBs BVB-Infos ${VERSION} `, "background:#fde100;color:#000;border-radius:3px");
}
