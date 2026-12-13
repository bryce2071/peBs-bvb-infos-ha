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


async def _einrichten(hass: Any) -> Any:
    ha_attrappe.SITZUNG.seiten = seiten_standard()
    await pebs_bvb.async_setup(hass, {})
    eintrag = ha_attrappe.ConfigEntry(hass, {}, domain=DOMAIN)
    hass.config_entries.liste.append(eintrag)
    await pebs_bvb.async_setup_entry(hass, eintrag)
    eintrag.state = ha_attrappe.ConfigEntryState.LOADED
    for aufgabe in getattr(hass, "aufgaben", []):
        await aufgabe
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
    for aufgabe in hass.aufgaben:
        await aufgabe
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
