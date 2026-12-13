"""Gemeinsame Hilfen: Attrappen laden, Beispieldaten der Quellen bauen.

Die Beispieldaten sind im Aufbau den echten Antworten von OpenLigaDB, ESPN, Google News, kicker und YouTube
nachgebildet; Spiele, Spieler und Ergebnisse sind frei gewählt.
"""

from __future__ import annotations

import json
from pathlib import Path
import sys
from typing import Any

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import ha_attrappe  # noqa: E402

ha_attrappe.installieren()

PAKET = Path(__file__).resolve().parents[1] / "custom_components" / "pebs_bvb"

BVB = {"teamId": 7, "teamName": "Borussia Dortmund", "shortName": "BVB", "teamIconUrl": "https://bilder.test/bvb.png"}
FCA = {"teamId": 95, "teamName": "FC Augsburg", "shortName": "FCA", "teamIconUrl": "https://bilder.test/fca.png"}
S04 = {"teamId": 9, "teamName": "FC Schalke 04", "shortName": "S04", "teamIconUrl": "https://bilder.test/s04.png"}
RBL = {"teamId": 1635, "teamName": "RB Leipzig", "shortName": "RBL", "teamIconUrl": ""}
M05 = {"teamId": 81, "teamName": "1. FSV Mainz 05", "shortName": "M05", "teamIconUrl": ""}
FCB = {"teamId": 40, "teamName": "FC Bayern München", "shortName": "FCB", "teamIconUrl": ""}


def tor(nr: int, s1: int, s2: int, minute: int, name: str, elfmeter: bool = False, eigentor: bool = False
        ) -> dict[str, Any]:
    return {"goalID": nr, "scoreTeam1": s1, "scoreTeam2": s2, "matchMinute": minute, "goalGetterID": nr,
            "goalGetterName": name, "isPenalty": elfmeter, "isOwnGoal": eigentor, "isOvertime": False}


def ol_spiel(nr: int, utc: str, t1: dict[str, Any], t2: dict[str, Any], spieltag: int, *, tore: list | None = None,
             fertig: bool = False, halbzeit: tuple[int, int] | None = None, ort: dict | None = None
             ) -> dict[str, Any]:
    tore = tore or []
    ergebnisse = []
    if fertig:
        ende = (tore[-1]["scoreTeam1"], tore[-1]["scoreTeam2"]) if tore else (0, 0)
        ergebnisse.append({"resultID": nr * 10 + 2, "resultName": "Endergebnis", "pointsTeam1": ende[0],
                           "pointsTeam2": ende[1], "resultOrderID": 2, "resultTypeID": 2})
        if halbzeit:
            ergebnisse.append({"resultID": nr * 10 + 1, "resultName": "Halbzeit", "pointsTeam1": halbzeit[0],
                               "pointsTeam2": halbzeit[1], "resultOrderID": 1, "resultTypeID": 1})
    return {"matchID": nr, "matchDateTime": utc.replace("Z", ""), "timeZoneID": "W. Europe Standard Time",
            "leagueId": 5000, "leagueName": "1. Fußball-Bundesliga 2026/2027", "leagueSeason": 2026,
            "leagueShortcut": "bl1", "matchDateTimeUTC": utc,
            "group": {"groupName": f"{spieltag}. Spieltag", "groupOrderID": spieltag, "groupID": spieltag},
            "team1": t1, "team2": t2, "matchIsFinished": fertig, "matchResults": ergebnisse, "goals": tore,
            "location": ort, "numberOfViewers": None}


def saison() -> list[dict[str, Any]]:
    return [
        ol_spiel(1, "2026-12-06T14:30:00Z", S04, BVB, 12, fertig=True, halbzeit=(0, 1),
                 tore=[tor(11, 0, 1, 38, "Guirassy")]),
        ol_spiel(2, "2026-12-06T14:30:00Z", FCB, FCA, 12, fertig=True, halbzeit=(1, 0),
                 tore=[tor(21, 1, 0, 10, "Kane"), tor(22, 2, 0, 50, "Kane", elfmeter=True),
                       tor(23, 2, 1, 70, "Müller", eigentor=True)]),
        ol_spiel(3, "2026-12-12T14:30:00Z", BVB, FCA, 13),
        ol_spiel(4, "2026-12-19T17:30:00Z", RBL, BVB, 14),
        ol_spiel(5, "2027-01-08T19:30:00Z", BVB, M05, 15),
    ]


def tabelle() -> list[dict[str, Any]]:
    zeilen = [("FC Bayern München", 30, 33, 10, 12), ("Borussia Dortmund", 27, 19, 9, 12),
              ("FC Augsburg", 20, 18, 15, 12)]
    return [{"teamInfoId": i, "teamName": n, "shortName": n[:3], "teamIconUrl": "", "points": p, "goals": g,
             "opponentGoals": og, "matches": m, "won": p // 3, "draw": p % 3, "lost": m - p // 3 - p % 3,
             "goalDiff": g - og} for i, (n, p, g, og, m) in enumerate(zeilen, start=1)]


def espn_tag(event_id: str = "900001", gegner: str = "FC Augsburg") -> dict[str, Any]:
    return {"events": [
        {"id": "800000", "date": "2026-12-12T14:30Z", "competitions": [{"competitors": [
            {"id": "132", "homeAway": "home", "team": {"id": "132", "displayName": "FC Bayern Munich"}},
            {"id": "96", "homeAway": "away", "team": {"id": "96", "displayName": "Werder Bremen"}}]}]},
        {"id": event_id, "date": "2026-12-12T14:30Z", "competitions": [{"competitors": [
            {"id": "124", "homeAway": "home", "team": {"id": "124", "displayName": "Borussia Dortmund"}},
            {"id": "3841", "homeAway": "away", "team": {"id": "3841", "displayName": gegner}}]}]},
    ]}


def espn_spiel(zustand: str = "in", bvb: str = "1", fca: str = "1") -> dict[str, Any]:
    return {
        "header": {"competitions": [{"status": {"displayClock": "63'", "type": {
            "state": zustand, "description": "Second Half" if zustand == "in" else "Full Time",
            "shortDetail": "63'" if zustand == "in" else "FT"}}, "competitors": [
            {"id": "124", "homeAway": "home", "score": bvb, "team": {"id": "124", "displayName": "Borussia Dortmund"}},
            {"id": "3841", "homeAway": "away", "score": fca, "team": {"id": "3841", "displayName": "FC Augsburg"}}]}]},
        "boxscore": {"teams": [
            {"team": {"id": "124", "displayName": "Borussia Dortmund"}, "statistics": [
                {"name": "possessionPct", "displayValue": "61.5", "label": "Possession"},
                {"name": "totalShots", "displayValue": "14", "label": "Shots"},
                {"name": "wonCorners", "displayValue": "7", "label": "Corners"},
                {"name": "irgendwas", "displayValue": "3", "label": "Unknown"}]},
            {"team": {"id": "3841", "displayName": "FC Augsburg"}, "statistics": [
                {"name": "possessionPct", "displayValue": "38.5", "label": "Possession"},
                {"name": "totalShots", "displayValue": "6", "label": "Shots"}]}]},
        "keyEvents": [
            {"type": {"text": "Goal"}, "scoringPlay": True, "clock": {"displayValue": "12'"},
             "team": {"id": "3841", "displayName": "FC Augsburg"},
             "participants": [{"athlete": {"displayName": "Spieler Gast"}}], "shortText": "Tor Augsburg"},
            {"type": {"text": "Yellow Card"}, "clock": {"displayValue": "30'"},
             "team": {"id": "124"}, "participants": [{"athlete": {"displayName": "Felix Nmecha"}}]},
            {"type": {"text": "Penalty - Scored"}, "scoringPlay": True, "clock": {"displayValue": "55'"},
             "team": {"id": "124"}, "participants": [{"athlete": {"displayName": "Serhou Guirassy"}}]},
            {"type": {"text": "Kickoff"}, "clock": {"displayValue": "0'"}},
        ],
        "rosters": [{"team": {"id": "124", "displayName": "Borussia Dortmund"}, "roster": [
            {"jersey": "9", "starter": True, "athlete": {"displayName": "Serhou Guirassy"},
             "position": {"abbreviation": "F"}, "stats": [{"name": "totalGoals", "value": 1},
                                                          {"name": "goalAssists", "value": 0}]},
            {"jersey": "8", "starter": True, "athlete": {"displayName": "Felix Nmecha"},
             "position": {"abbreviation": "M"}, "stats": [{"name": "yellowCards", "value": 1}]}]}],
        "gameInfo": {"attendance": 81365, "venue": {"fullName": "Signal Iduna Park",
                                                    "address": {"city": "Dortmund", "country": "Germany"}}},
    }


GOOGLE_RSS = """<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>BVB</title>
<item><title>Kovač vor Augsburg: Personallage entspannt sich - Ruhr Nachrichten</title>
<link>https://news.google.com/rss/articles/abc1</link><pubDate>Thu, 10 Dec 2026 15:00:00 GMT</pubDate>
<description>&lt;a href="x"&gt;Kovač vor Augsburg&lt;/a&gt; Text</description>
<source url="https://www.ruhrnachrichten.de">Ruhr Nachrichten</source></item>
<item><title>BVB gewinnt spät gegen Inter - kicker</title><link>https://news.google.com/rss/articles/abc2</link>
<pubDate>Wed, 09 Dec 2026 22:10:00 GMT</pubDate><source url="https://www.kicker.de">kicker</source></item>
</channel></rss>"""

KICKER_RSS = """<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>kicker</title>
<item><title>BVB gewinnt spät gegen Inter</title><link>https://www.kicker.de/artikel-1</link>
<pubDate>Wed, 09 Dec 2026 22:05:00 +0100</pubDate><description>Spielbericht</description></item>
<item><title>Transfer: BVB beobachtet Innenverteidiger</title><link>https://www.kicker.de/artikel-2</link>
<pubDate>Thu, 10 Dec 2026 09:00:00 +0100</pubDate></item>
</channel></rss>"""

BVB_RSS = """<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>bvb.de</title>
<item><title>Countdown für Augsburg: Tickets, Übertragung, Wetter - bvb.de</title>
<link>https://news.google.com/rss/articles/bvb1</link><pubDate>Thu, 10 Dec 2026 12:00:00 GMT</pubDate>
<source url="https://www.bvb.de">bvb.de</source></item></channel></rss>"""

YOUTUBE_ATOM = """<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/"
 xmlns="http://www.w3.org/2005/Atom"><title>Kanal</title>
<entry><yt:videoId>AAAAAAAAAAA</yt:videoId><title>FC Bayern - Werder Bremen | Highlights</title>
<published>2026-12-12T18:00:00+00:00</published></entry>
<entry><yt:videoId>BBBBBBBBBBB</yt:videoId><title>Borussia Dortmund - FC Augsburg | Bundesliga Highlights</title>
<published>2026-12-12T18:30:00+00:00</published></entry>
<entry><yt:videoId>CCCCCCCCCCC</yt:videoId><title>Borussia Dortmund – FC Augsburg: Pressekonferenz</title>
<published>2026-12-12T19:30:00+00:00</published></entry>
<entry><yt:videoId>DDDDDDDDDDD</yt:videoId><title>„Wir mussten leiden“ | Borussia Dortmund – FC Augsburg</title>
<published>2026-12-12T17:45:00+00:00</published>
<media:group><media:description>Die Stimmen nach dem Spiel von Kovač und Guirassy.</media:description></media:group></entry>
<entry><yt:videoId>EEEEEEEEEEE</yt:videoId><title>Pressekonferenz vor RB Leipzig</title>
<published>2026-12-17T12:30:00+00:00</published>
<media:group><media:description>Borussia Dortmund vor dem Spiel bei RB Leipzig.</media:description></media:group></entry>
<entry><yt:videoId>FFFFFFFFFFF</yt:videoId><title>BVB-Pressekonferenz vor dem Spiel gegen den FC Augsburg</title>
<published>2026-12-11T12:00:00+00:00</published></entry>
</feed>"""


@pytest.fixture
def hass(tmp_path: Path) -> Any:
    ha_attrappe.UHR.stellen(ha_attrappe.UHR.jetzt.replace(year=2026, month=12, day=10, hour=19, minute=30))
    ha_attrappe.SITZUNG.seiten = {}
    ha_attrappe.SITZUNG.abrufe = []
    h = ha_attrappe.FakeHass(str(tmp_path))
    return h


def seiten_standard() -> dict[str, Any]:
    return {
        "/getmatchdata/bl1/2026": (200, json.dumps(saison())),
        "/getbltable/bl1/2026": (200, json.dumps(tabelle())),
        "/getmatchdata/7/95": (200, json.dumps([
            ol_spiel(90, "2026-03-14T14:30:00Z", BVB, FCA, 26, fertig=True,
                     tore=[tor(91, 1, 0, 13, "Adeyemi"), tor(92, 2, 0, 59, "Reggiani")]),
            ol_spiel(80, "2025-10-31T19:30:00Z", FCA, BVB, 9, fertig=True, tore=[tor(81, 0, 1, 37, "Guirassy")]),
            ol_spiel(70, "2025-03-08T14:30:00Z", BVB, FCA, 25, fertig=True, tore=[tor(71, 0, 1, 23, "Gouweleeuw")]),
        ])),
        "q=site%3Abvb.de": (200, BVB_RSS),
        "newsfeed.kicker.de": (200, KICKER_RSS),
        "news.google.com/rss/search?q=%22Borussia": (200, GOOGLE_RSS),
        "scoreboard": (200, json.dumps(espn_tag())),
        "summary?event=900001": (200, json.dumps(espn_spiel())),
        "youtube.com/feeds": (200, YOUTUBE_ATOM),
    }


# ---------------------------------------------------------------- asynchrone Tests ohne Zusatzpaket


def pytest_configure(config: Any) -> None:
    config.addinivalue_line("markers", "asyncio: Test läuft in einer eigenen Ereignisschleife")


@pytest.hookimpl(tryfirst=True)
def pytest_pyfunc_call(pyfuncitem: Any) -> bool | None:
    import asyncio  # noqa: PLC0415
    import inspect  # noqa: PLC0415

    if not inspect.iscoroutinefunction(pyfuncitem.obj):
        return None
    argumente = {name: pyfuncitem.funcargs[name] for name in pyfuncitem._fixtureinfo.argnames}  # noqa: SLF001
    asyncio.run(pyfuncitem.obj(**argumente))
    return True
