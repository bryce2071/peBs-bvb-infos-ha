"""Ablauf mit Home-Assistant-Attrappe: Abrufe, Ansicht, Sensoren, Dienste der Claude-Aufgabe, Live und Videos."""

from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Any

import ha_attrappe
from conftest import espn_spiel, seiten_standard
import pytest

from custom_components import pebs_bvb
from custom_components.pebs_bvb.const import DOMAIN

BERLIN = ha_attrappe.ZEITZONE


async def _erster_abruf(hass: Any, kern: Any) -> None:
    """Der erste Abruf läuft erst nach dem Start von Home Assistant (nach_start.py) – hier gleich, ohne die Uhr zu stellen."""
    erster = [e for e in hass.spaeter if e[1] == kern._takt]
    assert len(erster) == 1 and not getattr(hass, "aufgaben", [])
    hass.spaeter.remove(erster[0])
    await erster[0][1](ha_attrappe.UHR.now())


async def _einrichten(hass: Any) -> Any:
    ha_attrappe.SITZUNG.seiten = seiten_standard()
    await pebs_bvb.async_setup(hass, {})
    eintrag = ha_attrappe.ConfigEntry(hass, {}, domain=DOMAIN)
    hass.config_entries.liste.append(eintrag)
    await pebs_bvb.async_setup_entry(hass, eintrag)
    eintrag.state = ha_attrappe.ConfigEntryState.LOADED
    await _erster_abruf(hass, eintrag.runtime_data)
    hass.aufgaben = []
    return eintrag.runtime_data


async def _dienst(hass: Any, name: str, daten: dict[str, Any] | None = None) -> Any:
    return await hass.services.async_call(DOMAIN, name, daten or {}, blocking=True, return_response=True)


def _uhr(tag: int, stunde: int, minute: int = 0, monat: int = 12, jahr: int = 2026) -> None:
    ha_attrappe.UHR.stellen(datetime(jahr, monat, tag, stunde, minute, tzinfo=BERLIN))


@pytest.mark.asyncio
async def test_start_und_ansicht(hass):
    kern = await _einrichten(hass)
    a = kern.ansicht
    n = a["naechstes"]
    assert n["gegner"] == "FC Augsburg" and n["stadion"] == "Signal Iduna Park" and n["land"] == "Deutschland"
    assert n["tv_herkunft"] == "geschaetzt" and n["sehbar"]["wert"] == "nein"
    assert n["vergleich_ol"]["spiele"] == 3 and n["vergleich_ol"]["siege"] == 2
    assert a["letztes"]["gegner"] == "FC Schalke 04" and a["letztes"]["ergebnis"]["bvb"] == 1
    assert a["tabellen"]["bundesliga"]["zeilen"][1]["bvb"]
    assert a["torjaeger"]["bundesliga_tore"][0]["name"] == "Kane"
    assert a["torjaeger"]["bvb"]["tore"][0]["name"] == "Guirassy"
    assert len(a["news"]) == 4 and any(x["offiziell"] for x in a["news"])
    assert a["status"]["openliga"]["fehler"] == "" and a["status"]["news"]["fehler"] == ""
    assert a["recherche"]["offen"][0]["art"] == "tag"
    assert "pebs_bvb_dateien/pebs-bvb-karte.js" in hass.extra_js[0]
    # Sensoren
    assert hass.states.get("sensor.pebs_bvb_naechstes_spiel").state.startswith("2026-12-12 14:30")
    assert hass.states.get("sensor.pebs_bvb_sehbar").state == "nein"
    assert hass.states.get("sensor.pebs_bvb_tabellenplatz").state == "2"
    assert hass.states.get("sensor.pebs_bvb_letztes_spiel").state == "1:0"


@pytest.mark.asyncio
async def test_quelle_faellt_aus(hass):
    ha_attrappe.SITZUNG.seiten = {}
    await pebs_bvb.async_setup(hass, {})
    eintrag = ha_attrappe.ConfigEntry(hass, {}, domain=DOMAIN)
    hass.config_entries.liste.append(eintrag)
    await pebs_bvb.async_setup_entry(hass, eintrag)
    await _erster_abruf(hass, eintrag.runtime_data)
    a = eintrag.runtime_data.ansicht
    assert "404" in a["status"]["openliga"]["fehler"]
    assert a["naechstes"] is None and a["spiele"] == []


@pytest.mark.asyncio
async def test_claude_aufgabe(hass):
    kern = await _einrichten(hass)
    anweisung = await _dienst(hass, "anweisung")
    assert anweisung["version"] == pebs_bvb.const.VERSION and "recherche_speichern" in anweisung["text"]
    offen = await _dienst(hass, "offene_recherche")
    assert offen["aufgaben"][0]["art"] == "tag"
    k = offen["kontext"]
    assert k["kommende_spiele"][0]["key"] == "2026-12-12|augsburg"
    assert "geschätzt" in k["kommende_spiele"][0]["tv"][0]
    assert k["letztes_spiel"]["gegner"] == "FC Schalke 04"

    antwort = await _dienst(hass, "recherche_speichern", {"aufgabe": "tag", "daten": {
        "spiele": [
            {"wettbewerb": "Bundesliga", "runde": "13. Spieltag", "anpfiff": "2026-12-12T15:30:00+01:00",
             "heim": "Borussia Dortmund", "gast": "FC Augsburg", "stadion": "Signal Iduna Park", "ort": "Dortmund",
             "land": "Deutschland", "tv_quelle": "bvb.de",
             "tv": [{"sender": "Sky / WOW", "art": "sky", "beginn": "2026-12-12T14:00:00+01:00"},
                    {"sender": "DAZN (Konferenz)", "art": "dazn"},
                    {"sender": "Sportschau", "art": "highlights", "live": False,
                     "beginn": "2026-12-12T18:30:00+01:00"}]},
            {"wettbewerb": "Bundesliga", "anpfiff": "2027-01-08T20:30:00+01:00", "heim": "Borussia Dortmund",
             "gast": "1. FSV Mainz 05", "tv_quelle": "ran.de",
             "tv": [{"sender": "Sat.1 / Joyn", "art": "free", "beginn": "2027-01-08T19:50:00+01:00"},
                    {"sender": "Sky / WOW", "art": "sky"}]},
            {"wettbewerb": "Champions League", "runde": "Ligaphase, 7. Spieltag",
             "anpfiff": "2027-01-19T21:00:00+01:00", "heim": "Aston Villa", "gast": "Borussia Dortmund",
             "stadion": "Villa Park", "ort": "Birmingham", "land": "England",
             "tv": [{"sender": "Prime Video oder DAZN", "art": "unklar", "moeglich": ["prime", "dazn"]}]},
        ],
        "vergleich": {"gegner": "FC Augsburg", "spiele": 31, "siege": 19, "unentschieden": 7, "niederlagen": 5,
                      "tore": 73, "gegentore": 36, "letzte": [{"datum": "2026-03-14", "heim": "Borussia Dortmund",
                                                               "gast": "FC Augsburg", "ergebnis": "2:0"}]},
        "kader": {"spieler": [{"nr": 9, "name": "Serhou Guirassy", "position": "Sturm", "tore": 7, "vorlagen": 2,
                               "status": "fit"},
                              {"nr": 8, "name": "Felix Nmecha", "position": "Mittelfeld", "tore": 6, "vorlagen": 4,
                               "status": "angeschlagen"}]},
    }})
    assert antwort["ok"] and antwort["gespeichert"] == ["spiele", "vergleich", "kader"] and antwort["fehler"] == []
    a = kern.ansicht
    n = a["naechstes"]
    assert n["tv_herkunft"] == "recherche" and n["sehbar"]["wert"] == "nein"
    assert n["sendebeginn"] == "2026-12-12T13:00:00+00:00"
    assert n["vergleich"]["spiele"] == 31 and n["vergleich"]["letzte"][0]["ausgang"] == "S"
    mainz = next(s for s in a["spiele"] if s["key"] == "2027-01-08|mainz")
    assert mainz["sehbar"]["wert"] == "ja" and mainz["sehbar"]["ueber"] == ["Sat.1 / Joyn"]
    villa = next(s for s in a["spiele"] if s["gegner"] == "Aston Villa")
    assert villa["sehbar"]["wert"] == "vielleicht" and villa["land"] == "England"
    assert [p["name"] for p in a["torjaeger"]["bvb"]["scorer"]] == ["Felix Nmecha", "Serhou Guirassy"]
    assert a["recherche"]["offen"] == [] and kern.daten["letzter_tageslauf"]
    # Offene Recherche ist jetzt leer → die Aufgabe hört sofort auf
    assert (await _dienst(hass, "offene_recherche"))["aufgaben"] == []
    assert (await _dienst(hass, "offene_recherche", {"alles": True}))["aufgaben"][0]["art"] == "tag"
    # Fehlerhafte Recherche: Rückmeldung mit Fehlern, nichts kaputt
    falsch = await _dienst(hass, "recherche_speichern", {"aufgabe": "tag", "daten": {"kader": "quatsch"}})
    assert not falsch["ok"] and "kader" in falsch["fehler"][0]
    assert kern.ansicht["kader"]["spieler"][0]["name"] == "Serhou Guirassy"


@pytest.mark.asyncio
async def test_einstellungen(hass):
    kern = await _einrichten(hass)
    await _dienst(hass, "einstellungen", {"abos": ["free_tv", "prime", "sky"], "claude_plan": "täglich 07:41"})
    assert kern.ansicht["naechstes"]["sehbar"]["wert"] == "vielleicht"  # Sky nur geschätzt
    assert kern.ansicht["einstellungen"]["claude_plan"] == "täglich 07:41"
    with pytest.raises(ha_attrappe.ServiceValidationError):
        await _dienst(hass, "einstellungen", {"abos": ["netflix"]})


@pytest.mark.asyncio
async def test_live_und_video(hass):
    kern = await _einrichten(hass)
    _uhr(12, 15, 45)
    await kern._ausfuehren(ha_attrappe.UHR.utcnow(), nur={"live"}, erzwingen=True)
    live = kern.ansicht["naechstes"]["live"]
    assert live["zustand"] == "laeuft" and live["stand"] == {"bvb": 1, "gegner": 1}
    assert kern.ansicht["naechstes"]["ergebnis"]["status"] == "laeuft"
    assert kern.daten["auto"]["espn_ids"]["2026-12-12|augsburg"] == "900001"
    # Abpfiff
    _uhr(12, 17, 25)
    ha_attrappe.SITZUNG.seiten["summary?event=900001"] = (200, json.dumps(espn_spiel("post", "2", "1")))
    await kern._ausfuehren(ha_attrappe.UHR.utcnow(), nur={"live"}, erzwingen=True)
    a = kern.ansicht
    assert a["letztes"]["gegner"] == "FC Augsburg" and a["letztes"]["ergebnis"]["bvb"] == 2
    assert a["letztes"]["live"]["final"] and a["naechstes"]["gegner"] == "RB Leipzig"
    # Video: Kanäle aus der Recherche, Suche nach dem Spiel
    await _dienst(hass, "recherche_speichern", {"aufgabe": "tag", "daten": {
        "youtube_kanaele": [{"name": "DAZN", "id": "UC" + "b" * 22}]}})
    _uhr(12, 19, 45)
    await kern._ausfuehren(ha_attrappe.UHR.utcnow(), nur={"videos"}, erzwingen=True)
    assert kern.ansicht["letztes"]["video"]["id"] == "BBBBBBBBBBB"
    # Nachbereitung: Noten und bester Spieler → Trikot zeigt ihn
    offen = await _dienst(hass, "offene_recherche")
    nb = next(x for x in offen["aufgaben"] if x["art"] == "nachbereitung")
    assert nb["key"] == "2026-12-12|augsburg" and "video" not in nb["fehlt"]
    await _dienst(hass, "recherche_speichern", {"aufgabe": "nachbereitung", "daten": {
        "spielbericht": {"spiel": {"anpfiff": "2026-12-12T15:30:00+01:00", "gegner": "FC Augsburg"},
                         "ergebnis": "2:1", "noten": [{"name": "Serhou Guirassy", "nr": 9, "note": 1.5},
                                                      {"name": "Felix Nmecha", "nr": 8, "note": 3.0}],
                         "bericht": "Später Sieg."},
        "trikot": {"bild": "https://shop.test/heim.jpg", "saison": "2026/27", "art": "Heimtrikot"}}})
    a = kern.ansicht
    assert a["letztes"]["bester"]["name"] == "Serhou Guirassy"
    assert a["trikot"]["spieler"]["nr"] == 9 and a["trikot"]["bild"] == "https://shop.test/heim.jpg"
    assert hass.states.get("sensor.pebs_bvb_letztes_spiel").attributes["bester_spieler"] == "Serhou Guirassy"
    # Ansicht für den Test der Karte (tests/karte_test.mjs) ablegen
    await _dienst(hass, "recherche_speichern", {"aufgabe": "tag", "daten": {
        "kader": {"spieler": [{"nr": 9, "name": "Serhou Guirassy", "position": "Sturm", "tore": 7, "vorlagen": 2,
                               "status": "fit", "nation": "Guinea", "geburtsdatum": "1996-03-12"},
                              {"nr": 23, "name": "Emre Can", "position": "Abwehr", "status": "verletzt",
                               "status_text": "Kreuzbandriss", "rueckkehr": "Sommer", "kapitaen": True}],
                  "trainer": "Niko Kovač"},
        "transfers": {"liste": [{"name": "Beispiel Spieler", "richtung": "zugang", "status": "geruecht",
                                 "verein": "Musterklub", "alter": 21, "abloese": "ca. 20 Mio. €",
                                 "wahrscheinlichkeit": "mittel", "quelle": "kicker", "datum": "2026-12-09"},
                                {"name": "Anderer Spieler", "richtung": "abgang", "status": "fix",
                                 "verein": "Anderer Klub", "abloese": "Leihe"}]},
        "tabellen": {"champions_league": {"stand": "nach dem 6. Spieltag", "zeilen": [
            {"platz": 1, "team": "Arsenal", "spiele": 6, "punkte": 16},
            {"platz": 7, "team": "Borussia Dortmund", "spiele": 6, "siege": 4, "unentschieden": 1,
             "niederlagen": 1, "tore": 12, "gegentore": 7, "punkte": 13}]}},
        "torjaeger": {"bundesliga_scorer": [{"name": "Harry Kane", "verein": "FC Bayern München", "tore": 14,
                                             "vorlagen": 4}]},
        "news_highlights": [{"titel": "Wichtige Meldung", "text": "Kurz erklärt.", "link": "https://www.bvb.de/x",
                             "quelle": "bvb.de", "datum": "2026-12-12T10:00:00+01:00"}],
    }})
    # Abschlussmeldung → Protokoll mit einem fertigen Lauf (und dem abgebrochenen vom Nachmittag)
    await _dienst(hass, "recherche_speichern", {"aufgabe": "tag", "lauf": {
        "text": "tag: Kader 2, 2 Transfers, CL-Tabelle", "fehler": "Scorerliste nur bis Platz 10"}})
    p = kern.ansicht["recherche"]["protokoll"]
    assert p[0]["abschluss"] and p[0]["aufgaben"] == ["nachbereitung", "tag"] and not p[1]["abschluss"]
    ziel = Path(__file__).parent / "beispiele" / "ansicht.json"
    ziel.parent.mkdir(exist_ok=True)
    ziel.write_text(json.dumps(kern.ansicht, ensure_ascii=False, indent=1), encoding="utf-8")


class Verbindung:
    """Websocket-Verbindung der Karte (nur, was ws_sofort braucht)."""

    def __init__(self) -> None:
        self.ergebnisse: list[Any] = []
        self.fehler: list[tuple[str, str]] = []

    def send_result(self, kennung: int, daten: Any = None) -> None:
        self.ergebnisse.append(daten)

    def send_error(self, kennung: int, code: str, text: str) -> None:
        self.fehler.append((code, text))


@pytest.mark.asyncio
async def test_sofort_start(hass):
    kern = await _einrichten(hass)
    ws_sofort = next(b for b in hass.ws_befehle if b.__name__ == "ws_sofort")
    trig = "trig_01AbCdEfGhIjKlMnOpQrSt"
    token = "sk-ant-oat01-" + "x" * 60
    # Ohne Einrichtung: Aktualisieren läuft, die Claude-Aufgabe wird nicht gestartet
    antwort = await _dienst(hass, "aktualisieren", {"teil": "news", "claude": True})
    assert antwort["claude"]["grund"] == "aus" and not kern.ansicht["sofort"]["aktiv"]
    # Falscher Token → Fehler, nichts gespeichert
    v = Verbindung()
    await ws_sofort(hass, v, {"id": 1, "type": "pebs_bvb/sofort", "token": "geheim"})
    assert v.fehler and v.fehler[0][0] == "ungueltig" and "sk-ant-" in v.fehler[0][1]
    # Adresse als kopierte Seite und Token → aktiv; der Token steht nie in der Ansicht
    await ws_sofort(hass, v, {"id": 2, "type": "pebs_bvb/sofort", "token": token,
                              "url": f"https://claude.ai/code/routines/{trig}"})
    so = v.ergebnisse[-1]
    assert so["aktiv"] and so["token"] is True and so["url"].endswith(f"/{trig}/fire") and so["gesetzt"]
    assert token not in json.dumps(kern.ansicht) and token not in json.dumps(hass.speicher["pebs_bvb.daten"])
    assert hass.speicher["pebs_bvb.sofort"]["token"] == token
    # Nach dem Spiel ist die Nachbereitung offen → Knopf startet die Aufgabe
    _uhr(12, 19, 45)
    ha_attrappe.SITZUNG.aufrufe.clear()
    antwort = await _dienst(hass, "aktualisieren", {"teil": "news", "claude": True})
    assert antwort["claude"]["gestartet"] and "nachbereitung" in antwort["claude"]["aufgaben"]
    aufruf = ha_attrappe.SITZUNG.aufrufe[-1]
    assert aufruf["url"] == f"https://api.anthropic.com/v1/claude_code/routines/{trig}/fire"
    assert aufruf["headers"]["Authorization"] == f"Bearer {token}"
    assert aufruf["headers"]["anthropic-beta"] == "experimental-cc-routine-2026-04-01"
    assert json.loads(aufruf["data"])["text"].startswith("pebs-bvb-sofort")
    so = kern.ansicht["sofort"]
    assert so["letzter_start"] and so["session_url"] == "https://claude.ai/code/s1" and so["starts_stunde"] == 1
    # Gleich noch einmal: läuft schon – kein zweiter Start
    antwort = await _dienst(hass, "aktualisieren", {"teil": "news", "claude": True})
    assert antwort["claude"]["grund"] == "laeuft" and len(ha_attrappe.SITZUNG.aufrufe) == 1
    # Ohne claude-Feld (z. B. Automation) startet nichts
    antwort = await _dienst(hass, "aktualisieren", {"teil": "news"})
    assert "claude" not in antwort
    # Abgelehnter Token → verständlicher Fehler in der Ansicht
    _uhr(12, 20, 15)
    ha_attrappe.SITZUNG.antworten.append((401, '{"error": {"message": "invalid token"}}'))
    antwort = await _dienst(hass, "aktualisieren", {"teil": "news", "claude": True})
    assert antwort["claude"]["grund"] == "fehler" and "Token" in kern.ansicht["sofort"]["fehler"]
    # Neuer Token löscht den Fehler; Token entfernen schaltet den Sofort-Start aus
    await ws_sofort(hass, v, {"id": 3, "type": "pebs_bvb/sofort", "token": "sk-ant-oat01-" + "y" * 60})
    assert kern.ansicht["sofort"]["fehler"] == ""
    await ws_sofort(hass, v, {"id": 4, "type": "pebs_bvb/sofort", "token_entfernen": True})
    assert not kern.ansicht["sofort"]["aktiv"] and kern.ansicht["sofort"]["url"]
    # Nichts offen (alles nachbereitet, Tageslauf erledigt) → kein Start
    await ws_sofort(hass, v, {"id": 5, "type": "pebs_bvb/sofort", "token": token})
    _uhr(16, 12, 0)
    kern.daten["letzter_tageslauf"] = ha_attrappe.UHR.utcnow().isoformat()
    antwort = await _dienst(hass, "aktualisieren", {"teil": "news", "claude": True})
    assert antwort["claude"]["grund"] == "nichts_offen"


@pytest.mark.asyncio
async def test_video_nur_frei_und_ausblenden(hass):
    kern = await _einrichten(hass)
    _uhr(12, 19, 45)
    spiel = {"anpfiff": "2026-12-12T15:30:00+01:00", "gegner": "FC Augsburg", "wettbewerb": "Bundesliga"}
    # Seiten mit Login oder Abo werden abgelehnt (z. B. Sky-Highlights nur für Abonnenten)
    antwort = await _dienst(hass, "recherche_speichern", {"aufgabe": "nachbereitung", "daten": {"spielbericht": {
        "spiel": spiel, "bericht": "x",
        "video": {"url": "https://sport.sky.de/fussball/artikel/dortmund-zittert/13623058/34828", "quelle": "Sky"}}}})
    assert any("frei abrufbare" in f for f in antwort["fehler"])
    assert not kern.daten["berichte"]["2026-12-12|augsburg"].get("video")
    # Altbestand aus 1.1.0: beim Laden entfernt
    kern.daten["berichte"]["2026-12-12|augsburg"]["video"] = {"url": "https://sport.sky.de/x/1", "quelle": "Sky"}
    kern._nach_update()
    assert not kern.daten["berichte"]["2026-12-12|augsburg"].get("video")
    # Eigene YouTube-Suche findet ein Video → ausblenden → wird nicht wieder gefunden, Suche bleibt offen
    await _dienst(hass, "recherche_speichern", {"aufgabe": "tag", "daten": {
        "youtube_kanaele": [{"name": "ZDFsport", "id": "UC" + "b" * 22}]}})
    await kern._ausfuehren(ha_attrappe.UHR.utcnow(), nur={"videos"}, erzwingen=True)
    url = kern.ansicht["letztes"]["video"]["url"]
    assert "youtube.com" in url
    antwort = await _dienst(hass, "video_ausblenden", {})
    assert antwort["ok"] and antwort["ausgeblendet"] == url and not kern.ansicht["letztes"]["video"]
    await kern._ausfuehren(ha_attrappe.UHR.utcnow(), nur={"videos"}, erzwingen=True)
    assert not kern.ansicht["letztes"]["video"]
    # Auch die Claude-Aufgabe kann es nicht wieder eintragen; sie bekommt die Liste im Kontext
    antwort = await _dienst(hass, "recherche_speichern", {"aufgabe": "nachbereitung", "daten": {"spielbericht": {
        "spiel": spiel, "video": {"url": url.replace("www.", ""), "quelle": "ZDF"}}}})
    assert any("ausgeblendet" in f for f in antwort["fehler"]) and not kern.ansicht["letztes"]["video"]
    offen = await _dienst(hass, "offene_recherche")
    nb = next(x for x in offen["aufgaben"] if x["art"] == "nachbereitung")
    assert "video" in nb["fehlt"] and url in offen["kontext"]["abgelehnte_videos"]
    # Frei abrufbare Seiten gehen weiter
    antwort = await _dienst(hass, "recherche_speichern", {"aufgabe": "nachbereitung", "daten": {"spielbericht": {
        "spiel": spiel, "video": {"url": "https://www.zdf.de/sport/bundesliga/dortmund-augsburg-100.html",
                                  "quelle": "ZDF"}}}})
    assert not antwort["fehler"] and kern.ansicht["letztes"]["video"]["quelle"] == "ZDF"
    # Ohne angezeigtes Video meldet der Dienst einen Fehler
    await _dienst(hass, "video_ausblenden", {})
    with pytest.raises(ha_attrappe.ServiceValidationError):
        await _dienst(hass, "video_ausblenden", {})


def _oembed(video_id: str) -> str:
    return f"watch%3Fv%3D{video_id}"


@pytest.mark.asyncio
async def test_videos_je_spiel(hass):
    kern = await _einrichten(hass)
    await _dienst(hass, "recherche_speichern", {"aufgabe": "tag", "daten": {
        "youtube_kanaele": [{"name": "Borussia Dortmund", "id": "UC" + "b" * 22}]}})
    # Nach dem Spiel: Zusammenfassung, Interviews und Pressekonferenzen aus den offiziellen Kanälen
    _uhr(12, 19, 45)
    await kern._ausfuehren(ha_attrappe.UHR.utcnow(), nur={"videos"}, erzwingen=True)
    a = kern.ansicht
    letztes = a["letztes"]
    assert letztes["video"]["id"] == "BBBBBBBBBBB"
    assert {c["url"][-11:]: c["art"] for c in letztes["clips"]} == {
        "DDDDDDDDDDD": "interview", "CCCCCCCCCCC": "pk_nach", "FFFFFFFFFFF": "pk_vor"}
    assert [s["key"] for s in a["letzte_spiele"]] == [letztes["key"], "2026-12-06|schalke"]
    assert a["video_arten"]["interview"] == "Interviews vom Spiel" and a["naechstes"]["clips"] == []
    # Einbetten erlaubt? Die Integration fragt YouTube selbst: 401 = gesperrt, 404 = gibt es nicht (mehr)
    seiten = ha_attrappe.SITZUNG.seiten
    seiten[_oembed("DDDDDDDDDDD")] = (401, "")
    seiten[_oembed("FFFFFFFFFFF")] = (404, "")
    seiten[_oembed("ZZZZZZZZZZZ")] = (404, "")
    seiten[_oembed("PCrIbZhBqN8")] = (401, "")
    seiten["youtube.com/oembed"] = (200, json.dumps({"title": "Titel von YouTube", "author_name": "Kanal X"}))
    await kern._ausfuehren(ha_attrappe.UHR.utcnow(), nur={"einbettung"}, erzwingen=True)
    clips = {c["url"][-11:]: c for c in kern.ansicht["letztes"]["clips"]}
    assert set(clips) == {"DDDDDDDDDDD", "CCCCCCCCCCC"}
    assert clips["DDDDDDDDDDD"]["einbettbar"] is False and clips["CCCCCCCCCCC"]["einbettbar"] is True
    assert kern.ansicht["letztes"]["video"]["einbettbar"] is True
    # Von Hand: Link aus „Teilen“ (youtu.be …?si=…), Rubrik Interview – kommt nach oben, Titel von YouTube
    # (Einbetten gesperrt → YouTube nennt auch keinen Titel; den kann man mitgeben)
    w = await _dienst(hass, "video_hinzufuegen", {"url": "https://youtu.be/PCrIbZhBqN8?si=abc", "art": "interview",
                                                   "titel": "„Wir mussten leiden“"})
    assert w["ok"] and w["key"] == "2026-12-12|augsburg" and w["einbettbar"] is False
    erster = kern.ansicht["letztes"]["clips"][0]
    assert erster["url"] == "https://www.youtube.com/watch?v=PCrIbZhBqN8" and erster["herkunft"] == "manuell"
    assert erster["titel"] == "„Wir mussten leiden“" and erster["art"] == "interview"
    for falsch in ({"url": "https://sport.sky.de/fussball/video/1", "art": "interview"},
                   {"url": "https://youtu.be/ZZZZZZZZZZZ", "art": "interview"},
                   {"url": "https://youtu.be/PCrIbZhBqN8", "art": "quatsch"},
                   {"url": "kein link"}):
        with pytest.raises(ha_attrappe.ServiceValidationError):
            await _dienst(hass, "video_hinzufuegen", falsch)
    # Rubrik wechseln: dasselbe Video steht danach nur an der neuen Stelle
    await _dienst(hass, "video_hinzufuegen", {"url": "https://www.youtube.com/watch?v=DDDDDDDDDDD", "art": "pk_nach"})
    treffer = [c for c in kern.ansicht["letztes"]["clips"] if c["url"].endswith("DDDDDDDDDDD")]
    assert len(treffer) == 1 and treffer[0]["art"] == "pk_nach" and treffer[0]["herkunft"] == "manuell"
    # (YouTube nennt keinen Titel, weil das Einbetten gesperrt ist – Titel, Kanal und Datum der Suche bleiben)
    assert treffer[0]["titel"].startswith("„Wir mussten leiden“") and treffer[0]["quelle"] == "Borussia Dortmund"
    assert treffer[0]["datum"] == "2026-12-12T17:45:00+00:00" and treffer[0]["einbettbar"] is False
    # Die gefundene Zusammenfassung ist eigentlich ein Interview → die Suche schlägt sie nicht wieder als
    # Zusammenfassung vor, die Claude-Aufgabe auch nicht
    await _dienst(hass, "video_hinzufuegen", {"url": "https://youtu.be/BBBBBBBBBBB", "art": "interview"})
    await kern._ausfuehren(ha_attrappe.UHR.utcnow(), nur={"videos"}, erzwingen=True)
    assert not kern.ansicht["letztes"]["video"]
    spiel = {"anpfiff": "2026-12-12T15:30:00+01:00", "gegner": "FC Augsburg", "wettbewerb": "Bundesliga"}
    antwort = await _dienst(hass, "recherche_speichern", {"aufgabe": "nachbereitung", "daten": {"spielbericht": {
        "spiel": spiel, "video": {"url": "https://www.youtube.com/watch?v=BBBBBBBBBBB", "quelle": "BVB"},
        "clips": [{"art": "interview", "url": "https://youtu.be/HHHHHHHHHHH", "titel": "Stimmen", "quelle": "DAZN"},
                  {"art": "highlights", "url": "https://youtu.be/IIIIIIIIIII"}]}}})
    assert any("anderen Rubrik" in f for f in antwort["fehler"]) and any("art muss" in f for f in antwort["fehler"])
    assert not kern.ansicht["letztes"]["video"]
    assert any(c["url"].endswith("HHHHHHHHHHH") and c["herkunft"] == "recherche"
               for c in kern.ansicht["letztes"]["clips"])
    # Ausblenden mit Link: genau dieses Video, auch aus den weiteren Rubriken; die Suche bringt es nicht zurück
    w = await _dienst(hass, "video_ausblenden", {"url": "https://www.youtube.com/watch?v=CCCCCCCCCCC"})
    assert w["ausgeblendet"].endswith("CCCCCCCCCCC")
    await kern._ausfuehren(ha_attrappe.UHR.utcnow(), nur={"videos"}, erzwingen=True)
    assert not any(c["url"].endswith("CCCCCCCCCCC") for c in kern.ansicht["letztes"]["clips"])
    # … von Hand wieder eingetragen, gilt es wieder
    await _dienst(hass, "video_hinzufuegen", {"url": "https://youtu.be/CCCCCCCCCCC", "art": "pk_nach"})
    assert any(c["url"].endswith("CCCCCCCCCCC") for c in kern.ansicht["letztes"]["clips"])
    assert not any(x["schluessel"] == "yt:CCCCCCCCCCC" for x in kern.daten["abgelehnte_videos"])
    # Zusammenfassung zu einem früheren Spiel (Schlüssel) – auch ohne Spielbericht
    w = await _dienst(hass, "video_hinzufuegen", {"url": "https://youtu.be/_A1kx8McPo8", "art": "zusammenfassung",
                                                   "key": "2026-12-06|schalke"})
    frueher = next(s for s in kern.ansicht["letzte_spiele"] if s["key"] == "2026-12-06|schalke")
    assert frueher["video"]["url"] == "https://www.youtube.com/watch?v=_A1kx8McPo8"
    assert frueher["video"]["titel"] == "Titel von YouTube" and frueher["video"]["einbettbar"] is True
    # Pressekonferenz vor dem Spiel: ohne Schlüssel gilt sie fürs nächste Spiel
    w = await _dienst(hass, "video_hinzufuegen", {"url": "https://youtu.be/GGGGGGGGGGG", "art": "pk_vor"})
    assert w["key"] == "2026-12-19|leipzig" and kern.ansicht["naechstes"]["clips"][0]["art"] == "pk_vor"
    offen = await _dienst(hass, "offene_recherche")
    vorhanden = offen["kontext"]["videos_vorhanden"]
    assert vorhanden["letztes_spiel"] == ["interview", "pk_nach"] and vorhanden["naechstes_spiel"] == ["pk_vor"]
    # … und die eigene Suche findet sie ab 4 Tagen vorher in den offiziellen Kanälen
    _uhr(17, 15, 0)
    await kern._ausfuehren(ha_attrappe.UHR.utcnow(), nur={"videos"}, erzwingen=True)
    assert [c["url"][-11:] for c in kern.ansicht["naechstes"]["clips"]] == ["GGGGGGGGGGG", "EEEEEEEEEEE"]
    # Die Claude-Aufgabe kann Videos zu einem Spiel auch ohne Spielbericht schicken (clips)
    antwort = await _dienst(hass, "recherche_speichern", {"aufgabe": "tv", "daten": {"clips": [
        {"spiel": {"anpfiff": "2026-12-19T18:30:00+01:00", "gegner": "RB Leipzig", "wettbewerb": "Bundesliga"},
         "art": "pk_vor", "url": "https://www.sportschau.de/fussball/bundesliga/video-pk-100.html",
         "titel": "Pressekonferenz", "quelle": "Sportschau"},
        {"spiel": {"anpfiff": "2026-12-19T18:30:00+01:00", "gegner": "RB Leipzig"},
         "art": "pk_vor", "url": "https://www.dazn.com/de-DE/video/1"}]}})
    assert "clips" in antwort["gespeichert"] and any("frei abrufbare" in f for f in antwort["fehler"])
    assert any(c["quelle"] == "Sportschau" for c in kern.ansicht["naechstes"]["clips"])


def _alle_videos(a: dict[str, Any]) -> list[dict[str, Any]]:
    aus = [c for c in (a.get("naechstes") or {}).get("clips") or []]
    for s in a["letzte_spiele"]:
        aus += [s["video"]] if s.get("video") else []
        aus += s.get("clips") or []
    return aus


@pytest.mark.asyncio
async def test_hinzugefuegt_und_neu(hass):
    kern = await _einrichten(hass)
    await _dienst(hass, "recherche_speichern", {"aufgabe": "tag", "daten": {
        "youtube_kanaele": [{"name": "Borussia Dortmund", "id": "UC" + "b" * 22}]}})
    # Eigene Suche nach dem Spiel: Zusammenfassung und weitere Videos kommen im selben Moment dazu → alle NEU
    _uhr(12, 19, 45)
    await kern._ausfuehren(ha_attrappe.UHR.utcnow(), nur={"videos"}, erzwingen=True)
    t1 = "2026-12-12T18:45:00+00:00"
    letztes = kern.ansicht["letztes"]
    assert letztes["video"]["hinzugefuegt"] == t1 and letztes["video"]["neu"]
    assert letztes["video"]["neu_bis"] == "2026-12-19T18:45:00+00:00"
    assert letztes["clips"] and all(c["hinzugefuegt"] == t1 and c["neu"] for c in letztes["clips"])
    # Die Suche findet dieselben Videos wieder → ihre Zeit bleibt
    _uhr(12, 20, 15)
    await kern._ausfuehren(ha_attrappe.UHR.utcnow(), nur={"videos"}, erzwingen=True)
    assert all(c["hinzugefuegt"] == t1 for c in kern.ansicht["letztes"]["clips"])
    # Von Hand ein neues Video → nur dieses ist NEU, die anderen behalten ihre Zeit
    _uhr(13, 9, 0)
    ha_attrappe.SITZUNG.seiten["youtube.com/oembed"] = (200, json.dumps({"title": "Stimmen", "author_name": "DAZN"}))
    await _dienst(hass, "video_hinzufuegen", {"url": "https://youtu.be/PCrIbZhBqN8", "art": "interview"})
    t2 = "2026-12-13T08:00:00+00:00"
    letztes = kern.ansicht["letztes"]
    neue = [v for v in _alle_videos(kern.ansicht) if v["neu"]]
    assert [v["url"][-11:] for v in neue] == ["PCrIbZhBqN8"] and neue[0]["hinzugefuegt"] == t2
    assert not letztes["video"]["neu"] and letztes["video"]["hinzugefuegt"] == t1
    # Umsortieren (das Video stand schon da) ist nichts Neues: Zeit bleibt, NEU bleibt beim neuesten
    _uhr(13, 10, 0)
    await _dienst(hass, "video_hinzufuegen", {"url": "https://www.youtube.com/watch?v=DDDDDDDDDDD", "art": "pk_nach"})
    d = next(c for c in kern.ansicht["letztes"]["clips"] if c["url"].endswith("DDDDDDDDDDD"))
    assert d["art"] == "pk_nach" and d["hinzugefuegt"] == t1 and not d["neu"]
    assert [v["url"][-11:] for v in _alle_videos(kern.ansicht) if v["neu"]] == ["PCrIbZhBqN8"]
    # Claude schickt die schon gefundene Zusammenfassung noch einmal (Zeit bleibt) und ein neues Interview (NEU)
    _uhr(13, 11, 0)
    spiel = {"anpfiff": "2026-12-12T15:30:00+01:00", "gegner": "FC Augsburg", "wettbewerb": "Bundesliga"}
    await _dienst(hass, "recherche_speichern", {"aufgabe": "nachbereitung", "daten": {"spielbericht": {
        "spiel": spiel, "video": {"url": "https://www.youtube.com/watch?v=BBBBBBBBBBB", "quelle": "BVB"},
        "clips": [{"art": "interview", "url": "https://youtu.be/HHHHHHHHHHH", "titel": "Stimmen", "quelle": "DAZN"}]}}})
    letztes = kern.ansicht["letztes"]
    assert letztes["video"]["hinzugefuegt"] == t1 and not letztes["video"]["neu"]
    neu = [v for v in _alle_videos(kern.ansicht) if v["neu"]]
    assert [v["url"][-11:] for v in neu] == ["HHHHHHHHHHH"] and neu[0]["hinzugefuegt"] == "2026-12-13T10:00:00+00:00"
    # Das neueste Video ausblenden → kein älteres bekommt das NEU zurück; die Zeiten bleiben stehen
    await _dienst(hass, "video_ausblenden", {"url": "https://youtu.be/HHHHHHHHHHH"})
    alle = _alle_videos(kern.ansicht)
    assert not any(v["neu"] for v in alle) and all(v["hinzugefuegt"] for v in alle)
    # Pressekonferenz vor dem nächsten Spiel (eigene Suche) → jetzt ist die NEU
    _uhr(17, 15, 0)
    await kern._ausfuehren(ha_attrappe.UHR.utcnow(), nur={"videos"}, erzwingen=True)
    pk = kern.ansicht["naechstes"]["clips"]
    assert pk and all(c["neu"] and c["hinzugefuegt"] == "2026-12-17T14:00:00+00:00" for c in pk)
    assert [v for v in _alle_videos(kern.ansicht) if v["neu"]] == pk
    # Nach 7 Tagen trägt nichts mehr NEU – die Hinzufügezeit steht weiter da
    _uhr(24, 15, 1)
    kern._ansicht_bauen()
    alle = _alle_videos(kern.ansicht)
    assert alle and not any(v["neu"] for v in alle)
    assert any(v["hinzugefuegt"] == "2026-12-17T14:00:00+00:00" for v in alle)
    # die Markierung steht nur in der Ansicht, nicht in den gespeicherten Daten
    assert not any("neu" in c for liste in kern.daten["clips"].values() for c in liste)
    # Altbestand (vor 1.5.0): weitere Videos bekommen ihre Fundzeit, Zusammenfassungen aus der Recherche keine
    kern.daten["clips"]["2026-12-06|schalke"] = [{"art": "interview", "url": "https://youtu.be/KKKKKKKKKKK",
                                                  "zeit": "2026-12-06T20:00:00+00:00", "herkunft": "youtube"}]
    kern.daten["berichte"]["2026-12-06|schalke"] = {
        "spiel": {"anpfiff": "2026-12-06T18:30:00+01:00", "gegner": "FC Schalke 04"}, "key": "2026-12-06|schalke",
        "video": {"url": "https://www.zdf.de/sport/schalke-dortmund-100.html", "quelle": "ZDF"}}
    kern._nach_update()
    assert kern.daten["clips"]["2026-12-06|schalke"][0]["hinzugefuegt"] == "2026-12-06T20:00:00+00:00"
    assert kern.daten["berichte"]["2026-12-06|schalke"]["video"]["hinzugefuegt"] == ""


@pytest.mark.asyncio
async def test_protokoll(hass):
    kern = await _einrichten(hass)
    # Ein Lauf: offene_recherche (Beginn), Speichern, Abschlussmeldung
    _uhr(12, 19, 45)
    offen = await _dienst(hass, "offene_recherche")
    assert offen["aufgaben"]
    p = kern.ansicht["recherche"]["protokoll"]
    assert len(p) == 1 and p[0]["laeuft"] and p[0]["offen"] and p[0]["teile"] == []
    _uhr(12, 19, 48)
    await _dienst(hass, "recherche_speichern", {"aufgabe": "tag", "daten": {
        "kader": {"spieler": [{"nr": 9, "name": "Serhou Guirassy", "position": "Sturm"}]}, "trikot": {"bild": "x"}}})
    _uhr(12, 19, 50)
    await _dienst(hass, "recherche_speichern", {"aufgabe": "tag", "lauf": {
        "text": "tag: Kader 1", "fehler": "Transfers nicht gefunden"}})
    p = kern.ansicht["recherche"]["protokoll"]
    assert len(p) == 1 and p[0]["abschluss"] and not p[0].get("laeuft")
    assert p[0]["text"] == "tag: Kader 1" and p[0]["fehler"] == "Transfers nicht gefunden"
    assert p[0]["teile"] == ["kader"] and p[0]["aufgaben"] == ["tag"] and p[0]["probleme"][0].startswith("trikot")
    assert p[0]["beginn"] == "2026-12-12T18:45:00+00:00" and p[0]["zeit"] == "2026-12-12T18:50:00+00:00"
    assert kern.daten["lauf_offen"] is None
    # Läufe ohne offene Aufgabe enden sofort und stehen zusammengefasst im Protokoll
    _uhr(16, 12, 0)
    kern.daten["letzter_tageslauf"] = ha_attrappe.UHR.utcnow().isoformat()
    assert (await _dienst(hass, "offene_recherche"))["aufgaben"] == []
    _uhr(16, 14, 0)
    assert (await _dienst(hass, "offene_recherche"))["aufgaben"] == []
    p = kern.ansicht["recherche"]["protokoll"]
    assert len(p) == 2 and p[0]["leer"] and p[0]["anzahl"] == 2 and p[1]["text"] == "tag: Kader 1"
    # Bleibt nach einem Neustart erhalten
    await kern.async_stop()
    assert hass.speicher["pebs_bvb.daten"]["protokoll"][0]["anzahl"] == 2


@pytest.mark.asyncio
async def test_lesestand(hass):
    kern = await _einrichten(hass)
    z = lambda s: hass.states.get(f"sensor.pebs_bvb_{s}").state  # noqa: E731
    a = kern.ansicht
    assert a["neu"]["news"] == sum(n["ungelesen"] for n in a["news"]) and "gid" not in kern.daten["auto"]["news"][0]
    # News: alles als neu ansehen, einzeln abhaken, alle, rückgängig
    kern.daten["gelesen"]["seit"] = "2026-01-01T00:00:00+00:00"
    kern.daten["gelesen"]["ids"] = {}
    kern._fertig()
    assert kern.ansicht["neu"]["news"] == 4 and z("ungelesene_news") == "4"
    eine = kern.ansicht["news"][0]["gid"]
    assert (await _dienst(hass, "gelesen", {"eintraege": [eine, "unbekannt"]}))["news"] == 3
    assert "unbekannt" not in kern.daten["gelesen"]["ids"]
    await kern._ausfuehren(ha_attrappe.UHR.utcnow(), nur={"news"}, erzwingen=True)
    assert kern.ansicht["neu"]["news"] == 3  # wieder abgerufen – bleibt gelesen
    assert (await _dienst(hass, "gelesen", {"alle": "news"}))["news"] == 0
    assert (await _dienst(hass, "gelesen", {"rueckgaengig": True}))["news"] == 3
    with pytest.raises(Exception, match="Rückgängig"):
        await _dienst(hass, "gelesen", {"rueckgaengig": True})
    with pytest.raises(Exception, match="eintraege"):
        await _dienst(hass, "gelesen", {})
    # Letztes Spiel: Videos, Bewertungen, dann kicker-Noten
    await _dienst(hass, "gelesen", {"alle": "letztes"})
    assert z("neu_letztes_spiel") == "0"
    await _dienst(hass, "recherche_speichern", {"aufgabe": "tag", "daten": {
        "youtube_kanaele": [{"name": "Borussia Dortmund", "id": "UC" + "b" * 22}]}})
    _uhr(12, 19, 45)
    await kern._ausfuehren(ha_attrappe.UHR.utcnow(), nur={"videos"}, erzwingen=True)
    letztes = kern.ansicht["letztes"]
    videos = [letztes["video"], *letztes["clips"]]
    assert all(v["gid"] in letztes["ungelesen"] for v in videos)
    await _dienst(hass, "gelesen", {"alle": "letztes"})
    assert kern.ansicht["neu"]["letztes"] == 0
    spiel = {"anpfiff": "2026-12-12T15:30:00+01:00", "gegner": "FC Augsburg", "wettbewerb": "Bundesliga"}
    for note, teil in ((None, "#noten"), (2.0, "#noten+kicker")):
        await _dienst(hass, "recherche_speichern", {"aufgabe": "nachbereitung", "daten": {"spielbericht": {
            "spiel": spiel, "noten": [{"name": "Guirassy", "note": note, "bewertung": 8.1}]}}})
        offen = kern.ansicht["letztes"]["ungelesen"]
        assert len(offen) == 1 and offen[0].endswith(teil), offen
        assert z("neu_letztes_spiel") == "1"
        await _dienst(hass, "gelesen", {"eintraege": offen})
    # selbst eingetragenes Video zählt nicht
    ha_attrappe.SITZUNG.seiten["youtube.com/oembed"] = (200, json.dumps({"title": "Stimmen", "author_name": "DAZN"}))
    await _dienst(hass, "video_hinzufuegen", {"url": "https://youtu.be/PCrIbZhBqN8", "art": "interview"})
    assert kern.ansicht["neu"]["letztes"] == 0


@pytest.mark.asyncio
async def test_lesestand_nach_update(hass):
    """Altbestand ohne Lesestand: was schon beim Spiel steht, zählt nicht; was danach kommt, schon."""
    kern = await _einrichten(hass)
    key = kern.ansicht["letztes"]["key"]
    kern.daten["clips"][key] = [{"art": "interview", "url": "https://youtu.be/KKKKKKKKKKK", "zeit": "", "herkunft": "youtube"}]
    kern.daten.pop("gelesen")
    await kern.store.async_save(kern.daten)
    await kern.async_laden()
    assert kern.ansicht["neu"]["letztes"] == 0 and kern.ansicht["letztes"]["clips"]
    kern._clips_speichern(key, [{"art": "interview", "url": "https://youtu.be/LLLLLLLLLLL", "herkunft": "youtube"}])
    kern._fertig()
    assert kern.ansicht["neu"]["letztes"] == 1


@pytest.mark.asyncio
async def test_deutsch_hat_vorrang(hass):
    kern = await _einrichten(hass)
    await _dienst(hass, "recherche_speichern", {"aufgabe": "tag", "daten": {
        "youtube_kanaele": [{"name": "Sportschau Fußball", "id": "UC" + "b" * 22}]}})
    _uhr(13, 12, 0)
    spiel = {"anpfiff": "2026-12-12T15:30:00+01:00", "gegner": "FC Augsburg", "wettbewerb": "Bundesliga"}
    # Die Recherche bringt zuerst nur die englische Zusammenfassung (bundesliga.com) …
    englisch = {"url": "https://www.bundesliga.com/en/bundesliga/videos/highlights-dortmund-augsburg-1",
                "titel": "Highlights | Borussia Dortmund vs. FC Augsburg | Matchday 13", "quelle": "bundesliga.com"}
    await _dienst(hass, "recherche_speichern", {"aufgabe": "nachbereitung", "daten": {"spielbericht": {
        "spiel": spiel, "video": englisch}}})
    assert kern.ansicht["letztes"]["video"]["quelle"] == "bundesliga.com"
    offen = await _dienst(hass, "offene_recherche")
    assert offen["kontext"]["videos_vorhanden"]["nur_englisch"]["letztes_spiel"] == ["zusammenfassung"]
    # … die eigene Suche sucht weiter und findet eine im deutschen Kanal – die hat Vorrang
    await kern._ausfuehren(ha_attrappe.UHR.utcnow(), nur={"videos"}, erzwingen=True)
    assert kern.ansicht["letztes"]["video"]["id"] == "BBBBBBBBBBB"
    offen = await _dienst(hass, "offene_recherche")
    assert "zusammenfassung" not in offen["kontext"]["videos_vorhanden"]["nur_englisch"]["letztes_spiel"]
    # „Ausblenden“ ohne Link trifft die angezeigte Zusammenfassung – danach steht wieder die englische da
    w = await _dienst(hass, "video_ausblenden", {"key": "2026-12-12|augsburg"})
    assert w["ausgeblendet"].endswith("BBBBBBBBBBB")
    assert kern.ansicht["letztes"]["video"]["quelle"] == "bundesliga.com"
    # Von Hand eingetragen gilt immer – auch eine englische Fassung
    ha_attrappe.SITZUNG.seiten["youtube.com/oembed"] = (200, json.dumps({"title": "", "author_name": ""}))
    await _dienst(hass, "video_hinzufuegen", {"url": "https://www.youtube.com/watch?v=MMMMMMMMMMM", "art": "zusammenfassung",
                                               "titel": "Highlights | Dortmund vs. Augsburg | Matchday 13"})
    await kern._ausfuehren(ha_attrappe.UHR.utcnow(), nur={"videos"}, erzwingen=True)
    assert kern.ansicht["letztes"]["video"]["url"].endswith("MMMMMMMMMMM")
    offen = await _dienst(hass, "offene_recherche")  # was er von Hand eingetragen hat, sucht Claude nicht neu
    assert offen["kontext"]["videos_vorhanden"]["nur_englisch"]["letztes_spiel"] == []
    antwort = await _dienst(hass, "recherche_speichern", {"aufgabe": "nachbereitung", "daten": {"spielbericht": {
        "spiel": spiel, "video": {"url": "https://www.youtube.com/watch?v=NNNNNNNNNNN", "titel": "Highlights, 13. Spieltag"}}}})
    assert any("von Hand" in f for f in antwort["fehler"])
    assert kern.ansicht["letztes"]["video"]["url"].endswith("MMMMMMMMMMM")
    # Pressekonferenz: die englische Fassung weicht, sobald die deutsche kommt; Interviews: Deutsch zuerst
    await _dienst(hass, "video_ausblenden", {"url": "https://www.youtube.com/watch?v=CCCCCCCCCCC"})  # deutsche PK der Suche
    kern._clips_speichern("2026-12-12|augsburg", [
        {"art": "pk_nach", "url": "https://www.youtube.com/watch?v=EEEEEEEEEEE", "herkunft": "youtube",
         "titel": "Kovac: “We Didn’t Deserve More Today” | Press Conference", "hinzugefuegt": ""},
        {"art": "interview", "url": "https://www.youtube.com/watch?v=QQQQQQQQQQQ", "herkunft": "youtube",
         "titel": "Interview with Veerman & Meyer | BVB - FC Augsburg 4:2", "hinzugefuegt": ""}])
    kern._fertig()
    offen = await _dienst(hass, "offene_recherche")
    assert "pk_nach" in offen["kontext"]["videos_vorhanden"]["nur_englisch"]["letztes_spiel"]
    await _dienst(hass, "recherche_speichern", {"aufgabe": "nachbereitung", "daten": {"spielbericht": {
        "spiel": spiel, "clips": [
            {"art": "pk_nach", "url": "https://www.youtube.com/watch?v=RRRRRRRRRRR",
             "titel": "„Kompliment an die Mannschaft!“ | PK mit Kovac | BVB – FC Augsburg", "quelle": "Borussia Dortmund"},
            {"art": "interview", "url": "https://www.youtube.com/watch?v=SSSSSSSSSSS",
             "titel": "„Wir mussten leiden“ | Borussia Dortmund - FC Augsburg", "quelle": "Sky Sport Bundesliga"}]}}})
    clips = kern.ansicht["letztes"]["clips"]
    assert [c["url"][-11:] for c in clips if c["art"] == "pk_nach"] == ["RRRRRRRRRRR"]
    interviews = [c["url"][-11:] for c in clips if c["art"] == "interview"]
    assert interviews.index("SSSSSSSSSSS") < interviews.index("QQQQQQQQQQQ")
    offen = await _dienst(hass, "offene_recherche")
    assert offen["kontext"]["videos_vorhanden"]["nur_englisch"]["letztes_spiel"] == []


async def test_kurze_tagesrecherche(hass):
    kern = await _einrichten(hass)
    # Ohne Kader geht der Gesundheitszustand nicht
    erst = await _dienst(hass, "offene_recherche")
    assert erst["aufgaben"][0]["umfang"]["spiele_alle"] and erst["aufgaben"][0]["umfang"]["kader"] == "voll"
    r = await _dienst(hass, "recherche_speichern", {"aufgabe": "tag", "daten": {"kader_status": {
        "ausfaelle": [{"name": "Felix Nmecha", "status": "verletzt"}]}}})
    assert not r["ok"] and "noch keinen Kader" in r["fehler"][0]
    spiel = {"wettbewerb": "Bundesliga", "anpfiff": "2026-12-12T15:30:00+01:00", "heim": "Borussia Dortmund",
             "gast": "FC Augsburg", "tv": [{"sender": "Sky / WOW", "art": "sky"}]}
    villa = {"wettbewerb": "Champions League", "anpfiff": "2027-01-19T21:00:00+01:00", "heim": "Aston Villa",
             "gast": "Borussia Dortmund", "tv": [{"sender": "Prime Video", "art": "prime"}]}
    await _dienst(hass, "recherche_speichern", {"aufgabe": "tag", "daten": {"spiele": [spiel, villa], "transfers": {"liste": []},
        "kader": {"spieler": [{"name": "Felix Nmecha", "tore": 6}, {"name": "Serhou Guirassy", "tore": 7}]}}})
    stand = kern.daten["recherche_stand"]
    ganz, kader_stand = stand["spiele_alle"], stand["kader"]
    assert ganz == stand["spiele"]
    # Am nächsten Tag nur noch das Kurze
    kern.daten["letzter_tageslauf"] = None
    offen = await _dienst(hass, "offene_recherche")
    u = offen["aufgaben"][0]["umfang"]
    assert not u["spiele_alle"] and len(u["spiele"]) == 2 and u["kader"] == "gesundheit"
    assert offen["kontext"]["kader_namen"] == ["Felix Nmecha", "Serhou Guirassy"]
    r = await _dienst(hass, "recherche_speichern", {"aufgabe": "tag", "daten": {"spiele": [spiel], "kader_status": {
        "ausfaelle": [{"name": "Nmecha", "status": "verletzt", "status_text": "Knie"}]}}})
    assert r["ok"] and r["gespeichert"] == ["spiele", "kader_status"] and not r["fehler"]
    k = kern.ansicht["kader"]
    assert [(p["status"], p["tore"]) for p in k["spieler"]] == [("verletzt", 6), ("fit", 7)] and k["status_stand"]
    assert stand["spiele_alle"] == ganz and stand["kader"] == kader_stand
    # Was nicht geprüft wurde, bleibt mit seinem Sender stehen
    assert next(s for s in kern.ansicht["spiele"] if s["gegner"] == "Aston Villa")["sehbar"]["wert"] == "ja"
    # „Alles neu“ holt weiterhin alles
    alles = (await _dienst(hass, "offene_recherche", {"alles": True}))["aufgaben"][0]["umfang"]
    assert alles["spiele_alle"] and alles["kader"] == "voll" and alles["transfers"]
