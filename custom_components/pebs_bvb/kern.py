"""Kern: Quellen regelmäßig abrufen, Recherche der Claude-Aufgabe übernehmen, Ansicht für Karte und Sensoren bauen."""

from __future__ import annotations

import asyncio
import copy
from datetime import UTC, datetime, timedelta
import json
import logging
from pathlib import Path
from typing import Any

import aiohttp
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from . import logik, tv
from .const import (
    ABOS,
    ABSTAND_FEHLER,
    ABSTAND_LIVE,
    ABSTAND_NEWS,
    ABSTAND_SPIELPLAN,
    ABSTAND_SPIELPLAN_SPIELTAG,
    ABSTAND_VIDEO,
    ANTHROPIC_VERSION,
    BVB_ESPN_ID,
    BVB_OPENLIGA_ID,
    BVB_WEBSEITE,
    DIENST_AKTUALISIEREN,
    DIENST_ANWEISUNG,
    DIENST_EINSTELLUNGEN,
    DIENST_GELESEN,
    DIENST_OFFENE_RECHERCHE,
    DIENST_RECHERCHE_SPEICHERN,
    DIENST_VIDEO_AUSBLENDEN,
    DIENST_VIDEO_HINZUFUEGEN,
    ESPN_LIGEN,
    GELESEN_MAX,
    GELESEN_RUECK_MIN,
    GELESEN_VORLAUF_STUNDEN,
    LETZTE_SPIELE,
    LIVE_DAUER_MIN,
    LIVE_VORLAUF_MIN,
    MAX_ABGELEHNT,
    MAX_CLIP_SPIELE,
    NAME,
    NEWS_MAX,
    NEWS_QUELLEN,
    PK_VOR_TAGE,
    ROUTINEN_SEITE,
    ROUTINE_BETA,
    SIGNAL_NEU,
    SOFORT_ABSTAND_MIN,
    SOFORT_MAX_STUNDE,
    SPEICHER_SCHLUESSEL,
    SPEICHER_SOFORT,
    SPEICHER_VERSION,
    STANDARD_ABOS,
    TAKT,
    VERSION,
    VIDEO_ARTEN,
    VIDEO_SUCHE_STUNDEN,
)
from .nach_start import async_call_later, async_track_time_interval
from .quellen import Quellen, QuellenFehler

_LOGGER = logging.getLogger(__name__)
ANFANG = datetime(2000, 1, 1, tzinfo=UTC)
ANWEISUNG = Path(__file__).parent / "anweisung" / "arbeitsanweisung.md"
AUFGABE = Path(__file__).parent / "anweisung" / "aufgabe.md"
TEXT_TOKEN_FALSCH = ("Der Token sieht nicht richtig aus – er beginnt mit „sk-ant-“ und wird in claude.ai nur einmal "
                     "angezeigt (Aufgabe mit API-Auslöser → Bearbeiten → Token generieren; hat die Aufgabe nur einen "
                     "Zeitplan, eine eigene Sofort-Aufgabe anlegen – siehe „Sofort-Start einrichten“).")
TEXT_ADRESSE_FALSCH = ("Die Adresse muss so aussehen: https://api.anthropic.com/v1/claude_code/routines/trig_…/fire "
                       "(oder nur die Kennung trig_…).")


def _wahr(wert: Any) -> bool:
    """True für True, 1 und Texte wie „true“, „ja“, „on“."""
    if isinstance(wert, bool):
        return wert
    return str(wert).strip().lower() in ("true", "1", "ja", "yes", "on")


def _saison(jetzt: datetime) -> int:
    l = logik.lokal(jetzt)
    return l.year if l.month >= 7 else l.year - 1


def _leer() -> dict[str, Any]:
    return {
        "einstellungen": {"abos": list(STANDARD_ABOS), "claude_plan": ""},
        "recherche": {},
        "recherche_stand": {},
        "vergleiche": {},
        "berichte": {},
        "laeufe": [],
        "letzter_tageslauf": None,
        "auto": {"spiele": [], "tabelle": [], "torschuetzen": [], "saison": None, "news": [], "live": {},
                 "videos": {}, "vergleiche_ol": {}, "espn_ids": {}},
        "status": {},
        "sofort": {},
        "abgelehnte_videos": [],  # ausgeblendete Videos: [{url, schluessel, key, titel, zeit}]
        # weitere Videos je Spiel: {key: [{art, url, titel, quelle, datum, einbettbar, herkunft, hinzugefuegt}]}
        "clips": {},
        "video_neu": "",  # Zeit der letzten Hinzufügung eines Videos – nur Videos mit genau dieser Zeit sind „NEU“
        "protokoll": [],  # Läufe der Claude-Aufgabe, neuester zuerst (logik.protokoll_*)
        # Lesestand: {seit, ids: {Kennung: Zeit}, zuletzt: {zeit, ids}} – leer, bis es ihn zum ersten Mal gibt
        "gelesen": {},
        "lauf_offen": None,  # der Lauf, der gerade arbeitet (bis zur Abschlussmeldung)
    }


class BvbKern:
    def __init__(self, hass: HomeAssistant, entry: Any) -> None:
        self.hass = hass
        self.entry = entry
        self.store = Store(hass, SPEICHER_VERSION, SPEICHER_SCHLUESSEL)
        # Token und Adresse für den Sofort-Start liegen getrennt von den Daten (kommen nie in die Ansicht)
        self.sofort_store = Store(hass, SPEICHER_VERSION, SPEICHER_SOFORT)
        self._start: dict[str, str] = {"token": "", "url": "", "gesetzt": ""}
        self.daten: dict[str, Any] = _leer()
        self.ansicht: dict[str, Any] = {}
        self.quellen = Quellen(hass)
        self._faellig: dict[str, datetime] = {}
        self._sperre = asyncio.Lock()
        self._ab: Any = None
        self._ab_erster: Any = None
        self.aufgabe = ""

    # ------------------------------------------------------------ Laden, Start, Speichern

    async def async_laden(self) -> None:
        gespeichert = await self.store.async_load()
        if isinstance(gespeichert, dict):
            leer = _leer()
            for k, v in gespeichert.items():
                if isinstance(leer.get(k), dict) and isinstance(v, dict):
                    leer[k].update(v)
                else:
                    leer[k] = v
            self.daten = leer
        start = await self.sofort_store.async_load()
        if isinstance(start, dict):
            token = logik.token_sauber(start.get("token")) or ""
            self._start = {"token": token, "url": logik.routine_url(start.get("url")) or "",
                           "gesetzt": str(start.get("gesetzt") or "") if token else ""}
        self._nach_update()
        self.aufgabe = await self.hass.async_add_executor_job(AUFGABE.read_text, "utf-8")
        if not self.daten["gelesen"].get("seit"):  # erster Start mit Lesestand: was schon beim Spiel steht, ist bekannt
            jetzt = dt_util.utcnow()
            self.daten["gelesen"] = {"seit": logik.iso(jetzt - timedelta(hours=GELESEN_VORLAUF_STUNDEN)), "ids": {},
                                     "zuletzt": {}}
            self._ansicht_bauen()
            self._abhaken(jetzt, self._ungelesen("letztes"))
        self._ansicht_bauen()

    def _nach_update(self) -> None:
        """Nach einer neuen Version: Zwischengespeichertes, das die Logik berechnet, neu aufbereiten."""
        auto = self.daten["auto"]
        auto["news"] = logik.news_vereinen([auto.get("news") or []], NEWS_MAX)  # Filter gelten auch für Altes
        # Videos von Seiten mit Login oder Abo (z. B. sport.sky.de) nicht mehr anzeigen – die Suche läuft weiter
        for key, bericht in self.daten["berichte"].items():
            video = (bericht or {}).get("video") or {}
            if video and not logik.video_erlaubt(video.get("url")):
                _LOGGER.info("%s: Video %s entfernt (nicht frei abrufbar)", NAME, video.get("url"))
                bericht.pop("video", None)
        gesperrt = self._abgelehnt()
        for key in [k for k, v in auto["videos"].items() if logik.video_schluessel((v or {}).get("url")) in gesperrt]:
            auto["videos"].pop(key, None)
        # Hinzufügezeit (ab 1.5.0): bei Altbestand aus der Zeit, zu der das Video gefunden bzw. eingetragen wurde –
        # bei Zusammenfassungen aus der Recherche ist sie nicht bekannt ("")
        for liste in self.daten.get("clips", {}).values():
            for c in liste or []:
                if isinstance(c, dict) and "hinzugefuegt" not in c:
                    c["hinzugefuegt"] = c.get("zeit") or ""
        for v in auto["videos"].values():
            if isinstance(v, dict) and "hinzugefuegt" not in v:
                v["hinzugefuegt"] = v.get("gefunden") or ""
        for bericht in self.daten["berichte"].values():
            video = (bericht or {}).get("video")
            if isinstance(video, dict) and "hinzugefuegt" not in video:
                video["hinzugefuegt"] = ""
        if self.daten.get("version") != VERSION:
            auto["vergleiche_ol"] = {}  # direkter Vergleich wird beim nächsten Takt neu geholt
            self.daten["version"] = VERSION

    async def async_start(self) -> None:
        self._ab = async_track_time_interval(self.hass, self._takt, timedelta(seconds=TAKT))
        self._ab_erster = async_call_later(self.hass, 1, self._takt)  # gleich nach dem Start von Home Assistant

    async def async_stop(self) -> None:
        if self._ab:
            self._ab()
            self._ab = None
        if self._ab_erster:
            self._ab_erster()
            self._ab_erster = None
        await self.store.async_save(self.daten)

    def _speichern(self) -> None:
        self.store.async_delay_save(lambda: self.daten, 10)

    def _fertig(self) -> None:
        self._ansicht_bauen()
        self._speichern()
        async_dispatcher_send(self.hass, SIGNAL_NEU)

    def _status(self, quelle: str, jetzt: datetime, fehler: str | None = None) -> None:
        s = self.daten["status"].setdefault(quelle, {})
        s["zeit"] = logik.iso(jetzt)
        if fehler:
            s["fehler"] = fehler[:300]
            s["fehler_zeit"] = logik.iso(jetzt)
        else:
            s["ok"] = logik.iso(jetzt)
            s["fehler"] = ""

    # ------------------------------------------------------------ Takt

    async def _takt(self, *_: Any) -> None:
        if self._sperre.locked():
            return
        async with self._sperre:
            await self._ausfuehren(dt_util.utcnow())

    async def _ausfuehren(self, jetzt: datetime, nur: set[str] | None = None, erzwingen: bool = False) -> bool:
        geaendert = False
        for name, funktion in (("spielplan", self._spielplan), ("news", self._news), ("vergleich", self._vergleich),
                               ("live", self._live), ("videos", self._videos), ("einbettung", self._einbettung)):
            if nur is not None and name not in nur:
                continue
            if not erzwingen and jetzt < self._faellig.get(name, ANFANG):
                continue
            try:
                geaendert |= bool(await funktion(jetzt))
            except Exception:  # noqa: BLE001 – eine Quelle darf die anderen nicht aufhalten
                _LOGGER.exception("%s: Fehler beim Abruf „%s“", NAME, name)
                self._faellig[name] = jetzt + timedelta(seconds=ABSTAND_FEHLER)
        if geaendert:
            self._fertig()
        return geaendert

    def _spiele_vereint(self) -> list[dict[str, Any]]:
        return logik.spiele_vereinen(copy.deepcopy(self.daten["auto"]["spiele"]),
                                     copy.deepcopy(self.daten["recherche"].get("spiele") or []))

    def _spieltag(self, jetzt: datetime) -> bool:
        for s in self.daten["auto"]["spiele"]:
            a = logik.zeit(s.get("anpfiff"))
            if a and a - timedelta(hours=1) <= jetzt <= a + timedelta(hours=4):
                return True
        return False

    # ------------------------------------------------------------ Abrufe

    async def _spielplan(self, jetzt: datetime) -> bool:
        saison = _saison(jetzt)
        try:
            roh = await self.quellen.ol_spiele("bl1", saison)
            tabelle = await self.quellen.ol_tabelle("bl1", saison)
        except QuellenFehler as err:
            self._status("openliga", jetzt, str(err))
            self._faellig["spielplan"] = jetzt + timedelta(seconds=ABSTAND_FEHLER)
            return True
        auto = self.daten["auto"]
        auto["spiele"] = logik.ol_spiele(roh, BVB_OPENLIGA_ID)
        auto["tabelle"] = logik.ol_tabelle(tabelle)
        auto["torschuetzen"] = logik.ol_torschuetzen(roh)
        auto["saison"] = saison
        self._status("openliga", jetzt)
        abstand = ABSTAND_SPIELPLAN_SPIELTAG if self._spieltag(jetzt) else ABSTAND_SPIELPLAN
        self._faellig["spielplan"] = jetzt + timedelta(seconds=abstand)
        return True

    async def _news(self, jetzt: datetime) -> bool:
        self._faellig["news"] = jetzt + timedelta(seconds=ABSTAND_NEWS)
        listen, fehler = [], []
        for q in NEWS_QUELLEN:
            try:
                listen.append(logik.rss_lesen(await self.quellen.text(q["url"]), q))
            except QuellenFehler as err:
                fehler.append(f"{q['name']}: {err}")
        if any(listen):
            self.daten["auto"]["news"] = logik.news_vereinen([*listen, self.daten["auto"]["news"]], NEWS_MAX)
        if len(fehler) == len(NEWS_QUELLEN):
            self._status("news", jetzt, "; ".join(fehler))
        else:
            self._status("news", jetzt)
            if fehler:
                self.daten["status"]["news"]["hinweis"] = "; ".join(fehler)[:300]
            else:
                self.daten["status"]["news"]["hinweis"] = ""
        return True

    async def _vergleich(self, jetzt: datetime) -> bool:
        self._faellig["vergleich"] = jetzt + timedelta(hours=3)
        naechstes, _ = logik.naechstes_und_letztes(self.daten["auto"]["spiele"], jetzt)
        if not naechstes or not naechstes.get("gegner_id"):
            return False
        gid = str(naechstes["gegner_id"])
        vorhanden = self.daten["auto"]["vergleiche_ol"].get(gid)
        alt = logik.zeit((vorhanden or {}).get("zeit"))
        if alt and jetzt - alt < timedelta(hours=24):
            return False
        try:
            roh = await self.quellen.ol_vergleich(BVB_OPENLIGA_ID, int(gid))
        except (QuellenFehler, ValueError) as err:
            self._status("openliga_vergleich", jetzt, str(err))
            return True
        v = logik.ol_vergleich(roh, BVB_OPENLIGA_ID)
        v.update({"zeit": logik.iso(jetzt), "gegner": naechstes.get("gegner")})
        vergleiche = self.daten["auto"]["vergleiche_ol"]
        vergleiche[gid] = v
        for alt_id in sorted(vergleiche, key=lambda k: vergleiche[k].get("zeit") or "")[:-6]:
            vergleiche.pop(alt_id, None)
        self._status("openliga_vergleich", jetzt)
        return True

    def _live_spiel(self, jetzt: datetime) -> dict[str, Any] | None:
        kandidat = None
        for s in self._spiele_vereint():
            a = logik.zeit(s.get("anpfiff"))
            if a and a - timedelta(minutes=LIVE_VORLAUF_MIN) <= jetzt <= a + timedelta(minutes=LIVE_DAUER_MIN):
                kandidat = s
        return kandidat

    async def _live(self, jetzt: datetime) -> bool:
        spiel = self._live_spiel(jetzt)
        auto = self.daten["auto"]
        if not spiel:
            self._faellig["live"] = jetzt + timedelta(minutes=5)
            return False
        key = spiel["key"]
        vorhanden = auto["live"].get(key) or {}
        if vorhanden.get("final"):
            self._faellig["live"] = jetzt + timedelta(minutes=10)
            return False
        liga = ESPN_LIGEN.get(spiel.get("wettbewerb") or "")
        if not liga:
            self._faellig["live"] = jetzt + timedelta(minutes=30)
            return False
        event_id = auto["espn_ids"].get(key)
        try:
            if not event_id:
                anpfiff = logik.zeit(spiel["anpfiff"])
                gefunden = None
                for tag in dict.fromkeys((logik.lokal(anpfiff).date(), anpfiff.date())):
                    gefunden = logik.espn_event_finden(await self.quellen.espn_tag(liga, tag), BVB_ESPN_ID,
                                                       spiel.get("gegner") or "")
                    if gefunden:
                        break
                if not gefunden:
                    self._status("espn", jetzt, f"ESPN: Spiel gegen {spiel.get('gegner')} nicht gefunden")
                    self._faellig["live"] = jetzt + timedelta(minutes=10)
                    return True
                event_id = gefunden["id"]
                auto["espn_ids"][key] = event_id
                for alt in list(auto["espn_ids"])[:-10]:
                    auto["espn_ids"].pop(alt, None)
            roh = await self.quellen.espn_spiel(liga, event_id)
        except QuellenFehler as err:
            self._status("espn", jetzt, str(err))
            self._faellig["live"] = jetzt + timedelta(minutes=3)
            return True
        live = logik.espn_live(roh, BVB_ESPN_ID)
        live.update({"key": key, "zeit": logik.iso(jetzt), "final": live["zustand"] == "beendet"})
        auto["live"][key] = live
        for alt in sorted(auto["live"], key=lambda k: auto["live"][k].get("zeit") or "")[:-8]:
            auto["live"].pop(alt, None)
        self._status("espn", jetzt)
        anpfiff = logik.zeit(spiel["anpfiff"])
        if live["zustand"] == "vor" and anpfiff and anpfiff - jetzt > timedelta(minutes=10):
            self._faellig["live"] = jetzt + timedelta(minutes=5)
        else:
            self._faellig["live"] = jetzt + timedelta(seconds=ABSTAND_LIVE)
        if live["final"]:
            self._faellig["spielplan"] = jetzt
            self._faellig["videos"] = jetzt + timedelta(minutes=20)
        return True

    def _kanaele(self) -> list[dict[str, str]]:
        return list(self.daten["recherche"].get("youtube_kanaele") or [])

    async def _videos(self, jetzt: datetime) -> bool:
        """Offizielle YouTube-Kanäle: Zusammenfassung, Interviews und Pressekonferenz nach dem letzten Spiel (bis
        VIDEO_SUCHE_STUNDEN), Pressekonferenz vor dem nächsten (ab PK_VOR_TAGE Tage vorher)."""
        self._faellig["videos"] = jetzt + timedelta(seconds=ABSTAND_VIDEO)
        naechstes, letztes = logik.naechstes_und_letztes(self._spiele_vereint(), jetzt)
        ziele: list[tuple[dict[str, Any], bool]] = []  # (Spiel, nach dem Spiel?)
        anpfiff = logik.zeit((letztes or {}).get("anpfiff"))
        if anpfiff and anpfiff + timedelta(minutes=100) <= jetzt <= anpfiff + timedelta(hours=VIDEO_SUCHE_STUNDEN):
            ziele.append((letztes, True))
        anpfiff = logik.zeit((naechstes or {}).get("anpfiff"))
        if anpfiff and anpfiff - timedelta(days=PK_VOR_TAGE) <= jetzt < anpfiff:
            ziele.append((naechstes, False))
        kanaele = self._kanaele()
        if not ziele or not kanaele:
            return False
        videos, fehler = [], []
        for k in kanaele:
            try:
                videos += logik.youtube_lesen(await self.quellen.youtube(k["id"]), k["name"])
            except QuellenFehler as err:
                fehler.append(f"{k['name']}: {err}")
        if fehler and not videos:
            self._status("youtube", jetzt, "; ".join(fehler))
            return True
        self._status("youtube", jetzt)
        gesperrt = self._abgelehnt()
        for spiel, nach in ziele:
            key = spiel["key"]
            aktuell = self._zusammenfassung(key)
            # gesucht wird, solange keine da ist – und solange die vorhandene englisch ist (Deutsch hat Vorrang)
            englisch = bool(aktuell) and aktuell.get("herkunft") != "manuell" and logik.clip_sprache(aktuell) == "en"
            if nach and (not aktuell or englisch):
                # was schon in einer anderen Rubrik steht (z. B. von Hand als Interview eingetragen), nicht noch einmal
                belegt = gesperrt | {logik.video_schluessel(c.get("url")) for c in self.daten["clips"].get(key) or []}
                treffer = logik.highlight_finden(videos, spiel, belegt)
                if treffer and englisch and logik.SPRACH_RANG.get(logik.clip_sprache(treffer), 1) >= logik.SPRACH_RANG["en"]:
                    treffer = None  # eine andere englische Fassung ersetzt die vorhandene nicht
                if treffer:
                    self.daten["auto"]["videos"][key] = {**treffer, "gefunden": logik.iso(jetzt),
                                                         "hinzugefuegt": logik.iso(jetzt)}
                    vids = self.daten["auto"]["videos"]
                    for alt in sorted(vids, key=lambda k: vids[k].get("gefunden") or "")[:-10]:
                        vids.pop(alt, None)
            zus = logik.video_schluessel((self._zusammenfassung(key) or {}).get("url"))
            gefunden = [c for c in logik.clips_finden(videos, spiel, gesperrt, nur_vor=not nach)
                        if logik.video_schluessel(c["url"]) != zus]
            if gefunden:
                self._clips_speichern(key, [{**c, "zeit": logik.iso(jetzt), "hinzugefuegt": logik.iso(jetzt)}
                                            for c in gefunden])
        return True

    # ------------------------------------------------------------ Weitere Videos je Spiel

    def _clips_von(self, key: str) -> list[dict[str, Any]]:
        """Weitere Videos eines Spiels zum Anzeigen: ohne Ausgeblendete, von Hand Eingetragenes zuerst, dann Deutsch."""
        gesperrt = self._abgelehnt()
        return logik.clips_sortieren([c for c in self.daten.get("clips", {}).get(key) or []
                                      if logik.video_schluessel(c.get("url")) not in gesperrt])

    def _zusammenfassung(self, key: str) -> dict[str, Any] | None:
        """Die angezeigte Zusammenfassung eines Spiels: von Hand Eingetragenes gilt immer; sonst hat ein
        deutschsprachiges Video Vorrang (z. B. ZDF vor der englischen Fassung von bundesliga.com) – bei Gleichstand
        die aus der Recherche bzw. von Hand, dann die von der eigenen Suche gefundene."""
        gesperrt = self._abgelehnt()
        kandidaten = [v for v in ((self.daten["berichte"].get(key) or {}).get("video"), self.daten["auto"]["videos"].get(key))
                      if isinstance(v, dict) and v.get("url") and logik.video_schluessel(v["url"]) not in gesperrt]
        if not kandidaten:
            return None
        if kandidaten[0].get("herkunft") == "manuell":
            return kandidaten[0]
        return min(kandidaten, key=lambda v: logik.SPRACH_RANG.get(logik.clip_sprache(v), 1))

    def _clips_speichern(self, key: str, neu: list[dict[str, Any]]) -> None:
        """Weitere Videos eines Spiels ergänzen – ohne Ausgeblendete und ohne die Zusammenfassung selbst. Videos, die
        schon da waren, behalten ihre Hinzufügezeit (die Suche findet sie bei jedem Abruf wieder)."""
        clips = self.daten.setdefault("clips", {})
        zus = logik.video_schluessel((self._zusammenfassung(key) or {}).get("url"))
        neu = [c for c in neu if not zus or logik.video_schluessel(c.get("url")) != zus]
        vorher = {logik.video_schluessel(c.get("url")): c for c in clips.get(key) or [] if isinstance(c, dict)}
        clips[key] = logik.clips_vereinen(clips.get(key), neu, self._abgelehnt())
        for c in clips[key]:
            alt = vorher.get(logik.video_schluessel(c.get("url")))
            if alt is not None:
                c["hinzugefuegt"] = alt.get("hinzugefuegt", alt.get("zeit") or "")
        for alt in sorted(clips)[:-MAX_CLIP_SPIELE]:  # Schlüssel beginnen mit dem Datum
            clips.pop(alt, None)

    def _hinzugefuegt(self, key: str, url: Any, jetzt_iso: str) -> str:
        """Hinzufügezeit eines Videos, das (neu) zu einem Spiel eingetragen wird: Stand es schon bei diesem Spiel
        (in einer anderen Rubrik oder als Zusammenfassung), bleibt seine Zeit – sonst jetzt."""
        sch = logik.video_schluessel(url)
        for v in [*(self.daten.get("clips", {}).get(key) or []), (self.daten["berichte"].get(key) or {}).get("video"),
                  self.daten["auto"]["videos"].get(key)]:
            if isinstance(v, dict) and logik.video_schluessel(v.get("url")) == sch:
                return v.get("hinzugefuegt", v.get("zeit") or "")
        return jetzt_iso

    def _video_eintraege(self) -> list[dict[str, Any]]:
        """Alle gespeicherten Videos (Zusammenfassungen und weitere) – für die Prüfung auf Einbettbarkeit."""
        aus = [b["video"] for b in self.daten["berichte"].values() if isinstance((b or {}).get("video"), dict)]
        aus += [v for v in self.daten["auto"]["videos"].values() if isinstance(v, dict)]
        for liste in self.daten.get("clips", {}).values():
            aus += [c for c in liste or [] if isinstance(c, dict)]
        return aus

    async def _einbettung(self, jetzt: datetime) -> bool:
        """Bei YouTube nachsehen, ob sich ein Video einbetten lässt (sonst zeigt die Karte Vorschaubild und Link),
        und fehlende Titel/Kanäle ergänzen. Videos, die es nicht (mehr) gibt, verschwinden."""
        self._faellig["einbettung"] = jetzt + timedelta(seconds=ABSTAND_VIDEO)
        offen = [v for v in self._video_eintraege()
                 if v.get("einbettbar") is None and logik.youtube_id(v.get("url") or "")][:6]
        if not offen:
            return False
        weg: set[str] = set()
        for v in offen:
            try:
                status, info = await self.quellen.youtube_oembed(logik.youtube_id(v["url"]))
            except QuellenFehler:
                continue
            if status == 200:
                v["einbettbar"] = True
                v["titel"] = v.get("titel") or logik.text(info.get("title"), 160)
                v["quelle"] = v.get("quelle") or logik.text(info.get("author_name"), 60)
            elif status in (401, 403):
                v["einbettbar"] = False
            elif status in (400, 404):
                sch = logik.video_schluessel(v["url"])
                if sch not in weg:  # merken, damit die Suche es nicht wieder vorschlägt
                    weg.add(sch)
                    liste = [a for a in self.daten.get("abgelehnte_videos") or [] if a.get("schluessel") != sch]
                    liste.append({"url": v["url"], "schluessel": sch, "key": "", "titel": logik.text(v.get("titel"), 160),
                                  "zeit": logik.iso(jetzt), "grund": "gibt es nicht (mehr)"})
                    self.daten["abgelehnte_videos"] = liste[-MAX_ABGELEHNT:]
        if weg:
            for b in self.daten["berichte"].values():
                if logik.video_schluessel(((b or {}).get("video") or {}).get("url")) in weg:
                    b.pop("video", None)
            for key in [k for k, v in self.daten["auto"]["videos"].items()
                        if logik.video_schluessel((v or {}).get("url")) in weg]:
                self.daten["auto"]["videos"].pop(key, None)
            for key, liste in self.daten.get("clips", {}).items():
                self.daten["clips"][key] = [c for c in liste if logik.video_schluessel(c.get("url")) not in weg]
        return True

    # ------------------------------------------------------------ Sofort-Start der Claude-Aufgabe

    @property
    def sofort_aktiv(self) -> bool:
        return bool(self._start.get("token") and self._start.get("url"))

    def _sofort_ansicht(self, jetzt: datetime) -> dict[str, Any]:
        """Stand des Sofort-Starts für die Karte – ohne Token."""
        s = self.daten.get("sofort") or {}
        return {
            "aktiv": self.sofort_aktiv, "token": bool(self._start.get("token")),
            "gesetzt": self._start.get("gesetzt") or "", "url": self._start.get("url") or "",
            "letzter_start": s.get("letzter_start") or "", "session_url": s.get("session_url") or "",
            "letzte_aufgaben": s.get("letzte_aufgaben") or [], "fehler": s.get("fehler") or "",
            "fehler_stand": s.get("fehler_stand") or "", "starts_stunde": len(logik.starts_stunde(s.get("starts"), jetzt)),
            "abstand_min": SOFORT_ABSTAND_MIN, "max_stunde": SOFORT_MAX_STUNDE, "routinen_seite": ROUTINEN_SEITE,
        }

    async def async_sofort_setzen(self, *, token: Any = None, url: Any = None, token_entfernen: bool = False
                                  ) -> str:
        """Token und/oder Adresse der geplanten Aufgabe ändern. Leer = unverändert. Gibt einen Fehlertext zurück
        (dann wird nichts gespeichert) oder ""."""
        neu = dict(self._start)
        if str(url or "").strip():
            adresse = logik.routine_eingabe(url)
            if not adresse:
                return TEXT_ADRESSE_FALSCH
            neu["url"] = adresse
        if token_entfernen:
            neu["token"], neu["gesetzt"] = "", ""
        elif str(token or "").strip():
            sauber = logik.token_sauber(token)
            if not sauber:
                return TEXT_TOKEN_FALSCH
            if sauber != neu["token"]:
                neu["token"], neu["gesetzt"] = sauber, logik.iso(dt_util.utcnow()) or ""
        if neu != self._start:
            token_neu = neu["token"] != self._start.get("token")
            self._start = neu
            await self.sofort_store.async_save(dict(neu))
            if token_neu or not neu["token"]:
                s = self.daten.setdefault("sofort", {})
                s["fehler"], s["fehler_stand"] = "", ""
            _LOGGER.info("%s: Sofort-Start %s", NAME, "eingerichtet" if self.sofort_aktiv else "aus")
            self._fertig()
        return ""

    async def _claude_starten(self, jetzt: datetime) -> dict[str, Any]:
        """Startet die geplante Claude-Aufgabe sofort – nur wenn etwas offen ist und nicht eben erst gestartet."""
        if not self.sofort_aktiv:
            return {"gestartet": False, "grund": "aus",
                    "text": "Sofort-Start der Claude-Aufgabe ist nicht eingerichtet (Einstellungen)."}
        offen = logik.offene_aufgaben(self._zustand(jetzt), jetzt)
        if not offen:
            return {"gestartet": False, "grund": "nichts_offen",
                    "text": "Für die Claude-Recherche ist gerade nichts offen."}
        s = self.daten.setdefault("sofort", {})
        letzter = logik.zeit(s.get("letzter_start"))
        if letzter and timedelta(0) <= jetzt - letzter < timedelta(minutes=SOFORT_ABSTAND_MIN):
            minuten = max(1, int((jetzt - letzter).total_seconds() // 60))
            return {"gestartet": False, "grund": "laeuft", "session_url": s.get("session_url") or "",
                    "text": f"Die Claude-Recherche läuft schon (vor {minuten} Min. gestartet)."}
        starts = logik.starts_stunde(s.get("starts"), jetzt)
        if len(starts) >= SOFORT_MAX_STUNDE:
            return {"gestartet": False, "grund": "grenze",
                    "text": f"Schon {len(starts)} Sofort-Starts in der letzten Stunde – der nächste planmäßige Lauf "
                            "übernimmt."}
        arten = [a["art"] for a in offen]
        antwort = await self._routine_feuern(f"pebs-bvb-sofort: {', '.join(arten)}")
        zeit_iso = logik.iso(dt_util.utcnow()) or ""
        if not antwort.get("ok"):
            s.update(starts=starts, fehler=logik.sofort_fehlertext(antwort), fehler_stand=zeit_iso)
            _LOGGER.warning("%s: Claude-Aufgabe nicht gestartet (HTTP %s): %s", NAME, antwort.get("status"),
                            s["fehler"])
            return {"gestartet": False, "grund": "fehler", "text": s["fehler"]}
        link = logik.link(antwort.get("session_url"), nur_https=True)
        s.update(starts=[*starts, zeit_iso], letzter_start=zeit_iso, session_url=link, letzte_aufgaben=arten,
                 fehler="", fehler_stand="")
        _LOGGER.info("%s: Claude-Aufgabe sofort gestartet (%s)", NAME, ", ".join(arten))
        return {"gestartet": True, "grund": "gestartet", "aufgaben": arten, "session_url": link,
                "text": "Claude-Recherche gestartet – das Ergebnis erscheint in ein paar Minuten."}

    async def _routine_feuern(self, text: str) -> dict[str, Any]:
        """POST …/fire der geplanten Aufgabe. Antwort ohne Token: ok, status, session_url bzw. meldung."""
        kopf = {
            "Authorization": f"Bearer {self._start['token']}",
            "anthropic-version": ANTHROPIC_VERSION,
            "anthropic-beta": ROUTINE_BETA,
            "Content-Type": "application/json",
            "User-Agent": f"HomeAssistant-peBs-BVB-Infos/{VERSION}",
        }
        try:
            async with async_get_clientsession(self.hass).post(
                self._start["url"], data=json.dumps({"text": text}).encode("utf-8"), headers=kopf,
                timeout=aiohttp.ClientTimeout(total=30),
            ) as antwort:
                roh = await antwort.text(errors="replace")
                status = int(antwort.status or 0)
        except TimeoutError:
            return {"ok": False, "status": 0, "meldung": "keine Antwort innerhalb von 30 Sekunden"}
        except aiohttp.ClientError as err:
            meldung = str(err).strip()
            return {"ok": False, "status": 0,
                    "meldung": (f"{type(err).__name__}: {meldung}" if meldung else type(err).__name__)[:200]}
        try:
            daten = json.loads(roh or "{}")
        except ValueError:
            daten = {}
        if not isinstance(daten, dict):
            daten = {}
        if status >= 400 or status == 0:
            fehler = daten.get("error")
            meldung = str(fehler.get("message") or "")[:200] if isinstance(fehler, dict) else ""
            return {"ok": False, "status": status, "meldung": meldung}
        return {"ok": True, "status": status, "session_url": str(daten.get("claude_code_session_url") or "")[:300]}

    # ------------------------------------------------------------ Ansicht

    def _ansicht_bauen(self) -> None:
        jetzt = dt_util.utcnow()
        d = self.daten
        # NEU trägt nur, was zuletzt hinzukam (Zeit sinkt nie – auch nicht, wenn das neueste Video ausgeblendet wird)
        d["video_neu"] = logik.video_neu_zeit(self._video_eintraege(), d.get("video_neu"))

        def mit_neu(v: dict[str, Any]) -> dict[str, Any]:
            return logik.video_mit_neu(v, d["video_neu"], jetzt)

        abos = list(d["einstellungen"].get("abos") or [])
        r = d["recherche"]
        auto = d["auto"]
        spiele = self._spiele_vereint()
        for s in spiele:
            liste, herkunft = tv.tv_fuer(s)
            s["tv"], s["tv_herkunft"] = liste, herkunft
            s["zustand"] = logik.spiel_zustand(s, jetzt)
            if not s.get("zeit_offen") and s.get("quelle") == "openliga" and logik.platzhalter_zeit(s, jetzt):
                s["zeit_offen"] = True
            live = auto["live"].get(s["key"])
            if live and (live.get("stand") or {}).get("bvb") is not None:
                lz = live.get("zustand")
                if lz in ("laeuft", "pause") or (lz == "beendet"
                                                 and (s.get("ergebnis") or {}).get("status") != "beendet"):
                    s["ergebnis"] = {"bvb": live["stand"]["bvb"], "gegner": live["stand"]["gegner"],
                                     "halbzeit": (s.get("ergebnis") or {}).get("halbzeit", ""),
                                     "status": "beendet" if lz == "beendet" else "laeuft"}
                if lz in ("laeuft", "pause"):
                    s["zustand"] = "laeuft"
                elif lz == "beendet":
                    s["zustand"] = "beendet"
            bericht = d["berichte"].get(s["key"])
            if bericht and not s.get("ergebnis") and bericht.get("ergebnis"):
                teile = bericht["ergebnis"].replace("-", ":").split(":")
                if len(teile) == 2 and all(t.strip().isdigit() for t in teile):
                    s["ergebnis"] = {"bvb": int(teile[0]), "gegner": int(teile[1]), "halbzeit": "",
                                     "status": "beendet"}
            s["sehbar"] = logik.sehbar(s, abos)
            s["sendebeginn"] = logik.sendebeginn(s, abos)
            s["hat_bericht"] = bool(bericht)
        naechstes, letztes = logik.naechstes_und_letztes(spiele, jetzt)
        if naechstes:
            naechstes = dict(naechstes)
            vg = d["vergleiche"].get(logik.haupt(naechstes.get("gegner")))
            naechstes["vergleich"] = vg
            naechstes["vergleich_ol"] = auto["vergleiche_ol"].get(str(naechstes.get("gegner_id") or ""))
            naechstes["live"] = auto["live"].get(naechstes["key"])
            naechstes["clips"] = [mit_neu(c) for c in self._clips_von(naechstes["key"])]
        # Letztes Spiel und die davor (zur Auswahl in der Karte), neuestes zuerst
        letzte_spiele = []
        for s in reversed([s for s in spiele if s.get("zustand") == "beendet"][-LETZTE_SPIELE:]):
            e = dict(s)
            bericht = d["berichte"].get(e["key"])
            e["bericht"] = bericht
            e["live"] = auto["live"].get(e["key"])
            video = self._zusammenfassung(e["key"])
            e["video"] = mit_neu(video) if video else None
            e["clips"] = [mit_neu(c) for c in self._clips_von(e["key"])]
            e["suche_bis"] = logik.nachbereitung_bis(e)
            e["bester"] = logik.bester_spieler(bericht)
            e["teil_ids"], e["ungelesen"] = logik.spiel_elemente(e, d["gelesen"])
            letzte_spiele.append(e)
        letztes = letzte_spiele[0] if letzte_spiele else None
        bester = letztes["bester"] if letztes else None
        trikot = dict(r.get("trikot") or {})
        if bester and letztes:
            trikot["spieler"] = {**bester, "gegner": letztes.get("gegner"), "anpfiff": letztes.get("anpfiff")}
        kader = r.get("kader")
        tj = r.get("torjaeger") or {}
        # Lesestand: Kennung und „ungelesen“ nur in der Ansicht, nie in den Daten
        news = [{**n, "gid": k, "ungelesen": logik.ist_ungelesen(k, n.get("datum"), d["gelesen"])}
                for n in auto["news"] for k in [logik.news_id(n)]]
        hl = r.get("news_highlights") or {}
        wichtig = [{**n, "gid": k, "ungelesen": logik.ist_ungelesen(k, n.get("datum") or hl.get("zeit"), d["gelesen"])}
                   for n in hl.get("liste") or [] for k in [logik.news_id(n, wichtig=True)]]
        rueck = logik.zeit((d["gelesen"].get("zuletzt") or {}).get("zeit"))
        self.ansicht = {
            "version": VERSION, "zeit": logik.iso(jetzt), "webseite": BVB_WEBSEITE,
            "einstellungen": {"abos": abos, "abo_namen": ABOS, "claude_plan": d["einstellungen"].get("claude_plan")},
            "spiele": spiele, "naechstes": naechstes, "letztes": letztes, "letzte_spiele": letzte_spiele,
            "video_arten": VIDEO_ARTEN,
            "tabellen": {
                "bundesliga": {"zeilen": auto["tabelle"], "quelle": "OpenLigaDB",
                               "stand": d["status"].get("openliga", {}).get("ok"), "saison": auto.get("saison")},
                "champions_league": (r.get("tabellen") or {}).get("champions_league"),
            },
            "torjaeger": {"bundesliga_tore": auto["torschuetzen"],
                          "bundesliga_scorer": tj.get("bundesliga_scorer") or [],
                          "scorer_stand": tj.get("zeit"), "scorer_quelle": tj.get("quelle"),
                          "bvb": logik.bvb_listen(kader, auto["torschuetzen"])},
            "kader": kader, "transfers": r.get("transfers"), "news": news,
            "news_highlights": wichtig,
            "neu": {"news": sum(n["ungelesen"] for n in [*news, *wichtig]),
                    "letztes": sum(len(e["ungelesen"]) for e in letzte_spiele),
                    "rueck_bis": logik.iso(rueck + timedelta(minutes=GELESEN_RUECK_MIN)) if rueck else ""},
            "trikot": trikot, "youtube_kanaele": self._kanaele(),
            "status": d["status"], "sofort": self._sofort_ansicht(jetzt),
            "recherche": {"stand": d["recherche_stand"], "laeufe": d["laeufe"][:8], "aufgabe_text": self.aufgabe,
                          "letzter_tageslauf": d["letzter_tageslauf"],
                          "offen": logik.offene_aufgaben(self._zustand(jetzt), jetzt),
                          "protokoll": logik.protokoll_ansicht(d.get("protokoll"), d.get("lauf_offen"), jetzt)},
        }

    def _nur_englisch(self, key: str, mit_zusammenfassung: bool) -> list[str]:
        """Rubriken eines Spiels, in denen nur englische Videos stehen (für die Suche nach einer deutschen Fassung)."""
        if not key:
            return []
        je_art: dict[str, list[str]] = {}
        for c in self._clips_von(key):  # von Hand Eingetragenes hat der Nutzer so gewollt – zählt nie als „nur englisch“
            je_art.setdefault(c.get("art") or "", []).append("manuell" if c.get("herkunft") == "manuell"
                                                             else logik.clip_sprache(c))
        zus = self._zusammenfassung(key) if mit_zusammenfassung else None
        if zus:
            je_art["zusammenfassung"] = ["manuell" if zus.get("herkunft") == "manuell" else logik.clip_sprache(zus)]
        return sorted(art for art, sprachen in je_art.items() if art and sprachen and all(x == "en" for x in sprachen))

    def _zustand(self, jetzt: datetime) -> dict[str, Any]:
        spiele = self._spiele_vereint()
        _, letztes = logik.naechstes_und_letztes(spiele, jetzt)
        video = bool(letztes and self.daten["auto"]["videos"].get(letztes["key"]))
        return {"spiele": spiele, "berichte": self.daten["berichte"],
                "letzter_tageslauf": self.daten["letzter_tageslauf"], "video_gefunden": video,
                "recherche_stand": self.daten["recherche_stand"],
                "kader_da": bool((self.daten["recherche"].get("kader") or {}).get("spieler"))}

    # ------------------------------------------------------------ Dienste

    async def async_dienst(self, name: str, daten: dict[str, Any]) -> dict[str, Any] | None:
        jetzt = dt_util.utcnow()
        if name == DIENST_ANWEISUNG:
            text = await self.hass.async_add_executor_job(ANWEISUNG.read_text, "utf-8")
            return {"version": VERSION, "text": text}
        if name == DIENST_OFFENE_RECHERCHE:
            return self._offene(jetzt, bool(daten.get("alles")))
        if name == DIENST_RECHERCHE_SPEICHERN:
            return self._recherche_speichern(jetzt, daten)
        if name == DIENST_AKTUALISIEREN:
            teil = str(daten.get("teil") or "alles")
            nur = None if teil == "alles" else {teil}
            async with self._sperre:
                await self._ausfuehren(jetzt, nur=nur, erzwingen=True)
            antwort: dict[str, Any] = {"status": self.daten["status"]}
            if _wahr(daten.get("claude")):
                antwort["claude"] = await self._claude_starten(dt_util.utcnow())
            self._fertig()
            return antwort
        if name == DIENST_EINSTELLUNGEN:
            return self._einstellungen(daten)
        if name == DIENST_VIDEO_AUSBLENDEN:
            return self._video_ausblenden(jetzt, daten)
        if name == DIENST_VIDEO_HINZUFUEGEN:
            return await self._video_hinzufuegen(jetzt, daten)
        if name == DIENST_GELESEN:
            return self._gelesen(jetzt, daten)
        raise ServiceValidationError(f"Unbekannter Dienst {name}")

    def _ungelesen(self, bereich: str) -> list[str]:
        """Kennungen, die gerade als neu zählen: „news“ oder „letztes“ (die letzten Spiele)."""
        if bereich == "news":
            return [n["gid"] for n in [*self.ansicht["news"], *self.ansicht["news_highlights"]] if n["ungelesen"]]
        return [k for e in self.ansicht["letzte_spiele"] for k in e["ungelesen"]]

    def _abhaken(self, jetzt: datetime, ids: list[str]) -> None:
        alle = self.daten["gelesen"].setdefault("ids", {})
        for k in ids:
            alle[k] = logik.iso(jetzt)
        if len(alle) > GELESEN_MAX:
            self.daten["gelesen"]["ids"] = dict(sorted(alle.items(), key=lambda x: x[1])[-GELESEN_MAX:])

    def _gelesen(self, jetzt: datetime, daten: dict[str, Any]) -> dict[str, Any]:
        """Einträge abhaken (eintraege: Kennungen, oder alle: news|letztes) – oder das letzte Abhaken zurücknehmen."""
        g = self.daten["gelesen"]
        if _wahr(daten.get("rueckgaengig")):
            zuletzt = g.get("zuletzt") or {}
            z = logik.zeit(zuletzt.get("zeit"))
            if not z or jetzt - z > timedelta(minutes=GELESEN_RUECK_MIN):
                raise ServiceValidationError(f"Rückgängig geht nur {GELESEN_RUECK_MIN} Minuten lang.")
            for k in zuletzt.get("ids") or []:
                g["ids"].pop(k, None)
            g["zuletzt"] = {}
        else:
            alle, eintraege = daten.get("alle"), daten.get("eintraege")
            if alle:
                if alle not in ("news", "letztes"):
                    raise ServiceValidationError("alle: news oder letztes")
                ids = self._ungelesen(alle)
            else:
                if isinstance(eintraege, str):
                    eintraege = [eintraege]
                if not isinstance(eintraege, list) or not eintraege:
                    raise ServiceValidationError("eintraege: Kennungen der Einträge, oder alle: news | letztes")
                offen = {*self._ungelesen("news"), *self._ungelesen("letztes")}
                ids = [k for k in dict.fromkeys(map(str, eintraege)) if k in offen]
            if ids:
                self._abhaken(jetzt, ids)
                g["zuletzt"] = {"zeit": logik.iso(jetzt), "ids": ids}
        self._fertig()
        return {"news": self.ansicht["neu"]["news"], "letztes": self.ansicht["neu"]["letztes"]}

    def _abgelehnt(self) -> set[str]:
        return {a.get("schluessel") for a in self.daten.get("abgelehnte_videos") or [] if a.get("schluessel")}

    def _video_ausblenden(self, jetzt: datetime, daten: dict[str, Any]) -> dict[str, Any]:
        """Ein Video nicht mehr anzeigen und nie wieder vorschlagen – ohne url die Zusammenfassung eines Spiels
        (Standard: das letzte), mit url genau dieses Video (auch Interviews und Pressekonferenzen). Die Suche läuft
        weiter, solange das Spiel nachbereitet wird."""
        key = logik.text(daten.get("key"), 60)
        ziel = logik.video_schluessel(daten.get("url")) if logik.text(daten.get("url")) else ""
        if not key and not ziel:
            _, letztes = logik.naechstes_und_letztes(self._spiele_vereint(), jetzt)
            key = (letztes or {}).get("key") or ""
        if key and not ziel:  # ohne Link: die Zusammenfassung, die gerade angezeigt wird
            ziel = logik.video_schluessel((self._zusammenfassung(key) or {}).get("url"))
        clips = self.daten.setdefault("clips", {})
        schluessel = [key] if key else sorted(set(self.daten["berichte"]) | set(self.daten["auto"]["videos"]) | set(clips))
        gefunden: tuple[str, dict[str, Any]] | None = None
        for k in schluessel:
            for v in ((self.daten["berichte"].get(k) or {}).get("video"), self.daten["auto"]["videos"].get(k),
                      *(clips.get(k) or [] if ziel else [])):
                if isinstance(v, dict) and v.get("url") and (not ziel or logik.video_schluessel(v["url"]) == ziel):
                    gefunden = (k, v)
                    break
            if gefunden:
                break
        if not gefunden:
            raise ServiceValidationError("Dieses Video wird gerade nicht angezeigt.")
        key, video = gefunden
        sch = logik.video_schluessel(video["url"])
        liste = [a for a in self.daten.get("abgelehnte_videos") or [] if a.get("schluessel") != sch]
        liste.append({"url": video["url"], "schluessel": sch, "key": key, "titel": logik.text(video.get("titel"), 160),
                      "zeit": logik.iso(jetzt)})
        self.daten["abgelehnte_videos"] = liste[-MAX_ABGELEHNT:]
        bericht = self.daten["berichte"].get(key) or {}
        if logik.video_schluessel((bericht.get("video") or {}).get("url")) == sch:
            bericht.pop("video", None)
        if logik.video_schluessel((self.daten["auto"]["videos"].get(key) or {}).get("url")) == sch:
            self.daten["auto"]["videos"].pop(key, None)
        if key in clips:
            clips[key] = [c for c in clips[key] if logik.video_schluessel(c.get("url")) != sch]
        self._faellig["videos"] = jetzt  # gleich weitersuchen
        _LOGGER.info("%s: Video %s ausgeblendet", NAME, video["url"])
        self._fertig()
        return {"ok": True, "key": key, "ausgeblendet": video["url"]}

    async def _video_hinzufuegen(self, jetzt: datetime, daten: dict[str, Any]) -> dict[str, Any]:
        """Video von Hand zu einem Spiel eintragen (Karte: „Video hinzufügen“). art: zusammenfassung, interview,
        pk_nach, pk_vor. Ohne key: das letzte Spiel (bei pk_vor das nächste)."""
        url = logik.video_normal(daten.get("url"))
        if not url:
            raise ServiceValidationError("Bitte einen Link eintragen, der mit https:// beginnt.")
        if not logik.video_erlaubt(url):
            raise ServiceValidationError("Nur frei abrufbare Videos: YouTube, zdf.de, sportschau.de, ardmediathek.de "
                                         "oder bundesliga.com – keine Seiten mit Login oder Abo.")
        art = logik.text(daten.get("art"), 20).lower() or "zusammenfassung"
        if art not in VIDEO_ARTEN:
            raise ServiceValidationError(f"art: {', '.join(VIDEO_ARTEN)}")
        spiele = self._spiele_vereint()
        key = logik.text(daten.get("key"), 60)
        if not key:
            naechstes, letztes = logik.naechstes_und_letztes(spiele, jetzt)
            key = ((naechstes if art == "pk_vor" else letztes) or {}).get("key") or ""
        spiel = next((sp for sp in spiele if sp.get("key") == key), None)
        if not spiel:
            raise ServiceValidationError("Dieses Spiel gibt es nicht (mehr) im Spielplan.")
        eintrag: dict[str, Any] = {"url": url, "titel": logik.text(daten.get("titel"), 160),
                                   "quelle": logik.text(daten.get("quelle"), 60), "datum": "", "einbettbar": None,
                                   "herkunft": "manuell", "zeit": logik.iso(jetzt)}
        yid = logik.youtube_id(url)
        if yid:
            try:
                status, info = await self.quellen.youtube_oembed(yid)
            except QuellenFehler:
                status, info = 0, {}  # später noch einmal prüfen
            if status in (400, 404):
                raise ServiceValidationError("Dieses YouTube-Video gibt es nicht (mehr) – bitte den Link prüfen.")
            if status == 200:
                eintrag.update(einbettbar=True, titel=eintrag["titel"] or logik.text(info.get("title"), 160),
                               quelle=eintrag["quelle"] or logik.text(info.get("author_name"), 60))
            elif status in (401, 403):
                eintrag["einbettbar"] = False
        else:
            eintrag["einbettbar"] = False  # Videoseiten (zdf.de …) öffnet die Karte als Link
        sch = logik.video_schluessel(url)
        # Steht das Video schon bei diesem Spiel (z. B. von der Suche gefunden), Titel, Kanal und Datum übernehmen
        vorher = next((v for v in [*(self.daten.get("clips", {}).get(key) or []),
                                   (self.daten["berichte"].get(key) or {}).get("video"),
                                   self.daten["auto"]["videos"].get(key)]
                       if isinstance(v, dict) and logik.video_schluessel(v.get("url")) == sch), None) or {}
        for feld in ("titel", "quelle", "datum"):
            eintrag[feld] = eintrag[feld] or vorher.get(feld) or ""
        if eintrag["einbettbar"] is None and vorher.get("einbettbar") is not None:
            eintrag["einbettbar"] = vorher["einbettbar"]
        # Nur Umsortieren (stand schon bei diesem Spiel) → die Hinzufügezeit bleibt; sonst ist es jetzt neu
        eintrag["hinzugefuegt"] = self._hinzugefuegt(key, url, logik.iso(jetzt) or "")
        self.daten["abgelehnte_videos"] = [a for a in self.daten.get("abgelehnte_videos") or []
                                           if a.get("schluessel") != sch]
        # Jedes Video nur an einer Stelle: als Zusammenfassung oder in einer der anderen Rubriken
        clips = self.daten.setdefault("clips", {})
        if key in clips:
            clips[key] = [c for c in clips[key] if logik.video_schluessel(c.get("url")) != sch]
        if art != "zusammenfassung":
            b_alt = self.daten["berichte"].get(key) or {}
            if logik.video_schluessel((b_alt.get("video") or {}).get("url")) == sch:
                b_alt.pop("video", None)
            if logik.video_schluessel((self.daten["auto"]["videos"].get(key) or {}).get("url")) == sch:
                self.daten["auto"]["videos"].pop(key, None)
        if art == "zusammenfassung":
            bericht = self.daten["berichte"].get(key)
            if not bericht:
                bericht = {"spiel": {"anpfiff": spiel.get("anpfiff"), "gegner": spiel.get("gegner"),
                                     "wettbewerb": spiel.get("wettbewerb")}, "key": key, "stand": logik.iso(jetzt)}
                self.daten["berichte"][key] = bericht
                self.daten["berichte"] = logik.berichte_kuerzen(self.daten["berichte"])
            bericht["video"] = {k: eintrag[k] for k in ("url", "titel", "quelle", "datum", "einbettbar", "herkunft",
                                                         "hinzugefuegt")}
        else:
            self._clips_speichern(key, [{**eintrag, "art": art}])
        _LOGGER.info("%s: Video %s als %s zu %s eingetragen", NAME, url, art, key)
        self._abhaken(jetzt, [f"s:{key}#v:{sch}"])  # selbst eingetragen – nichts Neues für den Nutzer
        self._fertig()
        return {"ok": True, "key": key, "art": art, "titel": eintrag["titel"], "quelle": eintrag["quelle"],
                "einbettbar": eintrag["einbettbar"]}

    def _offene(self, jetzt: datetime, alles: bool) -> dict[str, Any]:
        zustand = self._zustand(jetzt)
        aufgaben = logik.offene_aufgaben(zustand, jetzt)
        _, letztes = logik.naechstes_und_letztes(zustand["spiele"], jetzt)
        if alles:
            aufgaben = [a for a in aufgaben if a["art"] != "tag"]
            aufgaben.insert(0, {"art": "tag", "grund": "Alles neu recherchieren (von Hand angestoßen)",
                                "umfang": logik.tagesumfang(zustand, jetzt, alles=True)})
            if letztes and not any(a["art"] == "nachbereitung" for a in aufgaben):
                aufgaben.append({"art": "nachbereitung", "key": letztes["key"], "fehlt": [],
                                 "grund": f"Spiel gegen {letztes.get('gegner')} nachbereiten"})
        # Ob der ganze Spielplan dran war, zählt erst, wenn die Spiele gespeichert sind (_recherche_speichern)
        self.daten["spiele_alle_offen"] = any((a.get("umfang") or {}).get("spiele_alle") for a in aufgaben)
        # Protokoll: hier beginnt ein Lauf der Claude-Aufgabe – oder er endet sofort, weil nichts offen ist
        self.daten["protokoll"], self.daten["lauf_offen"] = logik.protokoll_beginn(
            self.daten.get("protokoll"), self.daten.get("lauf_offen"), aufgaben, jetzt)
        self._fertig()
        return {"jetzt": logik.lokal(jetzt).isoformat(timespec="minutes"), "aufgaben": aufgaben,
                "kontext": self._kontext(jetzt) if aufgaben else {}}

    def _kontext(self, jetzt: datetime) -> dict[str, Any]:
        self._ansicht_bauen()
        a = self.ansicht

        def kurz(s: dict[str, Any]) -> dict[str, Any]:
            anpfiff = logik.zeit(s.get("anpfiff"))
            return {"key": s["key"], "wettbewerb": s.get("wettbewerb"), "runde": s.get("runde"),
                    "anpfiff": logik.lokal(anpfiff).isoformat(timespec="minutes") if anpfiff else None,
                    "heim": s.get("heim"), "gast": s.get("gast"), "stadion": s.get("stadion"), "ort": s.get("ort"),
                    "land": s.get("land"), "tv_herkunft": s.get("tv_herkunft"),
                    "tv": [f"{t['sender']} ({t['art']}{'' if t.get('sicher', True) else ', geschätzt'})"
                           for t in s.get("tv") or []], "ergebnis": s.get("ergebnis"), "quelle": s.get("quelle")}

        kommend = [kurz(s) for s in a["spiele"] if s["zustand"] != "beendet"][:6]
        vorbei = [kurz(s) for s in a["spiele"] if s["zustand"] == "beendet"][-3:]
        letztes = a.get("letztes") or {}
        live = letztes.get("live") or {}
        naechstes = a.get("naechstes") or {}
        r = self.daten["recherche"]
        return {
            "zeitzone": "Europe/Berlin", "abos": a["einstellungen"]["abos"], "kommende_spiele": kommend,
            "letzte_spiele": vorbei,
            "naechster_gegner": naechstes.get("gegner"),
            "vergleich_vorhanden": bool(naechstes.get("vergleich")),
            "letztes_spiel": {"key": letztes.get("key"), "gegner": letztes.get("gegner"),
                              "wettbewerb": letztes.get("wettbewerb"), "ergebnis": letztes.get("ergebnis"),
                              "tore_auto": letztes.get("tore") or [e for e in live.get("ereignisse") or []
                                                                     if e.get("art") in ("tor", "eigentor")],
                              "bericht_vorhanden": sorted(k for k, v in (letztes.get("bericht") or {}).items() if v),
                              "video_auto": (letztes.get("video") or {}).get("url")} if letztes else None,
            # Namen, wie sie im Kader stehen – für kader_status
            "kader_namen": [p["name"] for p in (r.get("kader") or {}).get("spieler") or []],
            "staende": self.daten["recherche_stand"], "trikot": r.get("trikot"),
            "youtube_kanaele": self._kanaele(),
            "abgelehnte_videos": [a.get("url") for a in self.daten.get("abgelehnte_videos") or [] if a.get("url")][-20:],
            "videos_vorhanden": {
                "letztes_spiel": sorted({c["art"] for c in self._clips_von(letztes.get("key") or "")}
                                        | ({"zusammenfassung"} if letztes.get("video") else set())),
                "naechstes_spiel": sorted({c["art"] for c in self._clips_von(naechstes.get("key") or "")}),
                # Deutsch hat Vorrang: in diesen Rubriken steht bisher nur eine englische Fassung
                "nur_englisch": {"letztes_spiel": self._nur_englisch(letztes.get("key") or "", True),
                                 "naechstes_spiel": self._nur_englisch(naechstes.get("key") or "", False)},
            },
            "selbst_geholt": "Bundesliga-Spielplan, -Ergebnisse, -Tabelle und -Torschützen (OpenLigaDB), "
                             "Live-Statistik (ESPN), News (Google News, kicker) und Videos der youtube_kanaele holt "
                             "die Integration selbst – nicht recherchieren.",
        }

    def _recherche_speichern(self, jetzt: datetime, daten: dict[str, Any]) -> dict[str, Any]:
        heute = logik.lokal(jetzt).date()
        roh = daten.get("daten")
        bereinigt, fehler = logik.recherche_pruefen(roh, heute) if roh is not None else ({}, [])
        r = self.daten["recherche"]
        stand = self.daten["recherche_stand"]
        jetzt_iso = logik.iso(jetzt)
        gespeichert: list[str] = []
        if "spiele" in bereinigt:
            neu = bereinigt["spiele"]
            for s in neu:
                s["tv_stand"] = jetzt_iso if s.get("tv") else None
            behalten = []
            for alt in r.get("spiele") or []:
                a = logik.zeit(alt.get("anpfiff"))
                if a and jetzt - a > timedelta(days=21):
                    continue
                if any(logik._gleiches_spiel(alt, n) for n in neu):  # noqa: SLF001
                    continue
                behalten.append(alt)
            r["spiele"] = sorted([*behalten, *neu], key=lambda s: s.get("anpfiff") or "")
            gespeichert.append("spiele")
            # Einmal pro Woche der ganze Spielplan (ab 1.11.0) – vor dem ersten Mal gilt der bisherige Stand
            if logik.text(daten.get("aufgabe"), 40) in ("tag", "alles") and self.daten.pop("spiele_alle_offen", False):
                stand["spiele_alle"] = jetzt_iso
            else:
                stand.setdefault("spiele_alle", stand.get("spiele"))
        if "vergleich" in bereinigt:
            v = {**bereinigt["vergleich"], "stand": jetzt_iso}
            self.daten["vergleiche"][logik.haupt(v["gegner"])] = v
            vg = self.daten["vergleiche"]
            for alt in sorted(vg, key=lambda k: vg[k].get("stand") or "")[:-10]:
                vg.pop(alt, None)
            gespeichert.append("vergleich")
        for teil in ("kader", "transfers", "trikot"):
            if teil in bereinigt:
                r[teil] = {**bereinigt[teil], "stand": jetzt_iso}
                gespeichert.append(teil)
        if "kader_status" in bereinigt:
            if (r.get("kader") or {}).get("spieler"):
                r["kader"] = {**logik.kader_status_anwenden(r["kader"], bereinigt["kader_status"], fehler),
                              "status_stand": jetzt_iso}
                gespeichert.append("kader_status")
            else:
                fehler.append("kader_status: es gibt noch keinen Kader – bitte kader vollständig schicken")
        if "tabellen" in bereinigt:
            tab = r.setdefault("tabellen", {})
            for name, inhalt in bereinigt["tabellen"].items():
                tab[name] = {**inhalt, "zeit": jetzt_iso}
            gespeichert.append("tabellen")
        if "torjaeger" in bereinigt:
            r["torjaeger"] = {**bereinigt["torjaeger"], "zeit": jetzt_iso}
            gespeichert.append("torjaeger")
        if "youtube_kanaele" in bereinigt:
            r["youtube_kanaele"] = bereinigt["youtube_kanaele"]
            gespeichert.append("youtube_kanaele")
            self._faellig["videos"] = jetzt
        if "news_highlights" in bereinigt:
            r["news_highlights"] = {"liste": bereinigt["news_highlights"], "zeit": jetzt_iso}
            gespeichert.append("news_highlights")
        if bereinigt.get("clips"):
            nach_key: dict[str, list[dict[str, Any]]] = {}
            for c in bereinigt["clips"]:
                key = c["key"]
                for sp in self._spiele_vereint():
                    if logik._gleiches_spiel(sp, c["spiel"]):  # noqa: SLF001
                        key = sp["key"]
                        break
                nach_key.setdefault(key, []).append({k: v for k, v in c.items() if k not in ("spiel", "key")}
                                                    | {"herkunft": "recherche", "zeit": jetzt_iso,
                                                       "hinzugefuegt": jetzt_iso})
            for key, liste in nach_key.items():
                self._clips_speichern(key, liste)
            gespeichert.append("clips")
        if "spielbericht" in bereinigt:
            b = bereinigt["spielbericht"]
            zus = logik.video_schluessel((b.get("video") or {}).get("url"))
            clips_neu = [c | {"herkunft": "recherche", "zeit": jetzt_iso, "hinzugefuegt": jetzt_iso}
                         for c in b.pop("clips", None) or [] if not zus or logik.video_schluessel(c.get("url")) != zus]
            if b.get("video") and logik.video_schluessel(b["video"].get("url")) in self._abgelehnt():
                fehler.append("spielbericht.video: dieses Video wurde in der Karte ausgeblendet – nicht wieder vorschlagen")
                b["video"] = None
            key = b["key"]
            for s in self._spiele_vereint():
                if logik._gleiches_spiel(s, b["spiel"]):  # noqa: SLF001
                    key = s["key"]
                    break
            b["key"] = key
            b["stand"] = jetzt_iso
            if b.get("video"):  # von Hand in eine andere Rubrik gelegt → bleibt dort; sonst gilt die Zusammenfassung
                # Stand es schon beim Spiel (z. B. dasselbe Video noch einmal geschickt), bleibt seine Hinzufügezeit
                b["video"]["hinzugefuegt"] = self._hinzugefuegt(key, b["video"].get("url"), jetzt_iso or "")
                sch = logik.video_schluessel(b["video"].get("url"))
                gleich = [c for c in self.daten["clips"].get(key) or [] if logik.video_schluessel(c.get("url")) == sch]
                von_hand = (self.daten["berichte"].get(key) or {}).get("video") or {}
                if von_hand.get("herkunft") == "manuell" and logik.video_schluessel(von_hand.get("url")) != sch:
                    fehler.append("spielbericht.video: der Nutzer hat die Zusammenfassung von Hand eingetragen – sie bleibt")
                    b["video"] = None
                elif any(c.get("herkunft") == "manuell" for c in gleich):
                    fehler.append("spielbericht.video: wurde in der Karte einer anderen Rubrik zugeordnet – nicht als "
                                  "Zusammenfassung vorschlagen")
                    b["video"] = None
                elif gleich:
                    self.daten["clips"][key] = [c for c in self.daten["clips"][key]
                                                if logik.video_schluessel(c.get("url")) != sch]
            if clips_neu:
                self._clips_speichern(key, clips_neu)
            self.daten["berichte"][key] = logik.bericht_vereinen(self.daten["berichte"].get(key), b)
            self.daten["berichte"] = logik.berichte_kuerzen(self.daten["berichte"])
            gespeichert.append("spielbericht")
        for teil in gespeichert:
            stand[teil] = jetzt_iso
        aufgabe = logik.text(daten.get("aufgabe"), 40)
        lauf = daten.get("lauf") if isinstance(daten.get("lauf"), dict) else {}
        if aufgabe or lauf or gespeichert:
            self.daten["laeufe"].insert(0, {"zeit": jetzt_iso, "aufgabe": aufgabe, "teile": gespeichert,
                                            "fehler": fehler[:10], "text": logik.text(lauf.get("text"), 300),
                                            "lauf_fehler": logik.text(lauf.get("fehler"), 300)})
            del self.daten["laeufe"][20:]
        # Protokoll: sammeln, bis die Abschlussmeldung (lauf) kommt – dann ein Eintrag mit Datum, Uhrzeit, Ergebnis
        abschluss = daten["lauf"] if isinstance(daten.get("lauf"), dict) else None
        if aufgabe or abschluss is not None or gespeichert or fehler:
            self.daten["protokoll"], self.daten["lauf_offen"] = logik.protokoll_speichern(
                self.daten.get("protokoll"), self.daten.get("lauf_offen"), aufgabe, gespeichert, fehler, abschluss,
                jetzt)
        if aufgabe in ("tag", "alles") and gespeichert:
            self.daten["letzter_tageslauf"] = jetzt_iso
        self._status("recherche", jetzt, "; ".join(fehler) if fehler and not gespeichert else None)
        self._fertig()
        return {"ok": bool(gespeichert) or not fehler, "gespeichert": gespeichert, "fehler": fehler}

    def _einstellungen(self, daten: dict[str, Any]) -> dict[str, Any]:
        e = self.daten["einstellungen"]
        if "abos" in daten:
            abos = daten.get("abos")
            if not isinstance(abos, list) or any(a not in ABOS for a in abos):
                raise ServiceValidationError(f"abos: Liste aus {', '.join(ABOS)}")
            e["abos"] = list(dict.fromkeys(abos))
        if "claude_plan" in daten:
            e["claude_plan"] = logik.text(daten.get("claude_plan"), 120)
        self._fertig()
        return {"einstellungen": e}
