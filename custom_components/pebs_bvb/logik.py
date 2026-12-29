"""Reine Logik ohne Home Assistant: Daten lesen, zusammenführen und prüfen.

Quellen ohne Schlüssel (OpenLigaDB, ESPN, RSS) liefern Spielplan, Ergebnisse, Tabelle, Tore, Live-Statistik, News und
Videos. Was sich nur mit einer Recherche sagen lässt (TV-Sender, Kader mit Gesundheitszustand, Transfers, Noten,
Champions-League-Tabelle, Scorer), schreibt die geplante Claude-Aufgabe über den Dienst ``recherche_speichern``;
``recherche_pruefen`` macht daraus saubere Daten. Alle Zeiten werden als ISO-Text in UTC gespeichert.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
import html
import re
from typing import Any
import unicodedata
from urllib.parse import urlparse
import xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo

from .const import (
    BVB_NAME,
    BVB_OPENLIGA_ID,
    BVB_ORT,
    BVB_STADION,
    CLIP_ARTEN,
    KICKER_NOTEN_STUNDEN,
    LAUF_PAUSE_STUNDEN,
    MAX_BERICHTE,
    MAX_CLIPS,
    MAX_KADER,
    MAX_NOTEN,
    MAX_PROTOKOLL,
    MAX_SPIELE,
    MAX_TABELLE,
    MAX_TEXT,
    MAX_TORJAEGER,
    MAX_TRANSFERS,
    NACHBEREITUNG_STUNDEN,
    PK_VOR_TAGE,
    SOFORT_MAX_STUNDE,
    TAGESRECHERCHE_STUNDEN,
    TAG_SPIELE,
    TRANSFER_MONATE,
    VIDEO_NEU_TAGE,
    VIDEO_SEITEN,
    WOCHE_STUNDEN,
)

BERLIN = ZoneInfo("Europe/Berlin")
SPIELDAUER = timedelta(minutes=115)  # Anpfiff bis Abpfiff (mit Pause und Nachspielzeit), grob

# ---------------------------------------------------------------- Zeit


def zeit(wert: Any) -> datetime | None:
    """ISO-Text (mit oder ohne Zeitzone; ohne = deutsche Zeit) oder datetime → datetime in UTC."""
    if isinstance(wert, datetime):
        dt = wert
    elif isinstance(wert, str) and wert.strip():
        text = wert.strip().replace("Z", "+00:00")
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
            text += "T00:00:00"
        try:
            dt = datetime.fromisoformat(text)
        except ValueError:
            return None
    else:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=BERLIN)
    return dt.astimezone(UTC)


def iso(dt: datetime | None) -> str | None:
    return dt.astimezone(UTC).isoformat(timespec="seconds") if dt else None


def lokal(dt: datetime) -> datetime:
    return dt.astimezone(BERLIN)


# ---------------------------------------------------------------- Mannschaftsnamen

_ZEICHEN = str.maketrans({"ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss", "ø": "o", "æ": "ae", "ı": "i", "ł": "l",
                          "đ": "d", "ð": "d", "þ": "th", "'": "", "’": ""})
_FUELLWOERTER = {
    "fc", "sc", "sv", "vfb", "vfl", "tsg", "fsv", "bv", "rb", "bsc", "afc", "cf", "ac", "as", "ssc", "sk", "fk", "ud",
    "cd", "club", "de", "der", "the", "calcio", "borussia", "rasenballsport", "1", "04", "05", "07", "09", "1899",
    "1846", "1848", "1860", "1900", "1909", "e", "v", "ev", "kv", "ksv", "fv", "spvgg", "osc", "aj", "rc", "sl",
    "futbol", "football", "fussball", "sport", "sportclub", "sporting club", "ff", "if", "bk", "nk", "hnk", "gnk",
    "pfc", "cfc", "sad", "s", "a", "u", "ii",
}
_MEHRDEUTIG = {
    "real", "sporting", "atletico", "athletic", "union", "united", "city", "dynamo", "dinamo", "lokomotive",
    "lokomotiv", "racing", "olympique", "eintracht", "fortuna", "rapid", "red", "star", "stade", "saint", "st",
    "san", "sankt", "new", "rot", "weiss", "blau", "inter", "mailand", "milan", "milano", "madrid", "manchester",
    "london", "lissabon", "lisbon", "rom", "glasgow", "berlin", "hamburg", "muenchen", "sevilla", "istanbul",
    "athen", "prag", "praha", "kickers", "young", "boys",
}
_ALIASE = {
    "internazionale": "inter mailand", "fc internazionale milano": "inter mailand", "inter milan": "inter mailand",
    "inter": "inter mailand", "ac milan": "ac mailand", "milan": "ac mailand", "hsv": "hamburger sv",
    "bvb": "borussia dortmund", "dortmund": "borussia dortmund", "bmg": "moenchengladbach",
    "gladbach": "moenchengladbach", "m gladbach": "moenchengladbach", "mgladbach": "moenchengladbach",
    "man city": "manchester city", "man utd": "manchester united", "man united": "manchester united",
    "fcb": "fc bayern", "bayern munich": "bayern muenchen", "sge": "eintracht frankfurt", "s04": "schalke",
    "psg": "paris saint germain", "atleti": "atletico madrid",
    "atletico de madrid": "atletico madrid", "spurs": "tottenham", "barca": "barcelona", "rbl": "leipzig",
    "koln": "koeln", "cologne": "koeln", "munich": "muenchen", "athens": "athen", "rome": "rom", "lisboa": "lissabon",
    "prague": "prag", "real betis": "betis sevilla", "betis": "betis sevilla", "tsg hoffenheim": "hoffenheim",
    "1899 hoffenheim": "hoffenheim", "elversberg": "elversberg", "sv 07 elversberg": "elversberg",
}


def _grund(name: Any) -> str:
    text = unicodedata.normalize("NFKD", str(name or "").lower().translate(_ZEICHEN))
    text = "".join(z for z in text if not unicodedata.combining(z))
    text = re.sub(r"[^a-z0-9]+", " ", text).strip()
    return _ALIASE.get(text, text)


def teile(name: Any) -> set[str]:
    """Bedeutende Wortteile eines Mannschaftsnamens (ohne FC, 04 …)."""
    grund = _grund(name)
    woerter = {_ALIASE.get(w, w) for w in grund.split()}
    aus: set[str] = set()
    for w in woerter:
        aus |= set(w.split())
    return {w for w in aus if w not in _FUELLWOERTER and len(w) >= 3}


def gleiches_team(a: Any, b: Any) -> bool:
    ta, tb = teile(a), teile(b)
    if not ta or not tb:
        return False
    gemeinsam = ta & tb
    return bool(gemeinsam - _MEHRDEUTIG) or (ta == tb)


def ist_bvb(name: Any) -> bool:
    return gleiches_team(name, BVB_NAME)


def haupt(name: Any) -> str:
    """Kurzer, fester Schlüssel für einen Gegner (für Spiel-Schlüssel und Direktvergleich)."""
    t = teile(name)
    if not t:
        return _grund(name).replace(" ", "-") or "unbekannt"
    eindeutig = sorted(t - _MEHRDEUTIG)
    return (eindeutig or sorted(t))[0]


def spiel_key(anpfiff: Any, gegner: Any) -> str:
    dt = zeit(anpfiff)
    tag = lokal(dt).date().isoformat() if dt else "ohne-datum"
    return f"{tag}|{haupt(gegner)}"


# ---------------------------------------------------------------- kleine Helfer


def _text_teil(wert: Any) -> str:
    """Ein Listeneintrag als Text – Einträge wie {"name": "Adeyemi", "minute": 13} werden zu „Adeyemi (13.)“."""
    if wert is None:
        return ""
    if isinstance(wert, dict):
        name = wert.get("name") or wert.get("titel")
        if name:
            minute = wert.get("minute")
            return f"{name} ({minute}.)" if minute not in (None, "") else str(name)
        return " ".join(str(v) for v in wert.values() if v not in (None, "") and not isinstance(v, (dict, list)))
    return str(wert)


def text(wert: Any, laenge: int = MAX_TEXT) -> str:
    """Bereinigter Text; Listen (z. B. Torschützen) werden mit Komma verbunden statt als „['…']“ gezeigt."""
    if wert is None:
        return ""
    if isinstance(wert, (list, tuple)):
        wert = ", ".join(t for t in (_text_teil(x).strip() for x in wert) if t)
    elif isinstance(wert, dict):
        wert = _text_teil(wert)
    s = re.sub(r"\s+", " ", str(wert)).strip()
    return s[:laenge]


def zahl(wert: Any, standard: int | None = None) -> int | None:
    if isinstance(wert, bool):
        return standard
    if isinstance(wert, int):
        return wert
    if isinstance(wert, float):
        return int(round(wert))
    if isinstance(wert, str):
        m = re.search(r"-?\d+", wert.replace(".", "") if re.fullmatch(r"\d{1,3}(\.\d{3})+", wert.strip()) else wert)
        if m:
            return int(m.group(0))
    return standard


def kommazahl(wert: Any) -> float | None:
    if isinstance(wert, bool) or wert is None:
        return None
    if isinstance(wert, (int, float)):
        return float(wert)
    m = re.search(r"-?\d+(?:[.,]\d+)?", str(wert))
    return float(m.group(0).replace(",", ".")) if m else None


def link(wert: Any, nur_https: bool = False) -> str:
    s = text(wert, 2000)
    if re.match(r"^https://", s, re.I) or (not nur_https and re.match(r"^http://", s, re.I)):
        return s
    return ""


def datum_text(wert: Any) -> str:
    s = text(wert, 40)
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", s)
    if m:
        return m.group(0)
    m = re.match(r"^(\d{1,2})\.(\d{1,2})\.(\d{4})", s)
    if m:
        return f"{m.group(3)}-{int(m.group(2)):02d}-{int(m.group(1)):02d}"
    return ""


def alter_aus(geburtsdatum: str, heute: date) -> int | None:
    try:
        g = date.fromisoformat(geburtsdatum)
    except ValueError:
        return None
    return heute.year - g.year - ((heute.month, heute.day) < (g.month, g.day))


# ---------------------------------------------------------------- OpenLigaDB


def _ol_ergebnis(spiel: dict[str, Any]) -> tuple[int | None, int | None, str]:
    """Stand (Team1, Team2) und Halbzeit aus einem OpenLigaDB-Spiel – auch während des Spiels aus den Toren."""
    ende = halb = None
    for r in spiel.get("matchResults") or []:
        if r.get("resultTypeID") == 2 or "end" in str(r.get("resultName", "")).lower():
            ende = (r.get("pointsTeam1"), r.get("pointsTeam2"))
        elif r.get("resultTypeID") == 1 or "halb" in str(r.get("resultName", "")).lower():
            halb = (r.get("pointsTeam1"), r.get("pointsTeam2"))
    tore = sorted(spiel.get("goals") or [], key=lambda t: (t.get("matchMinute") or 0, t.get("goalID") or 0))
    if tore and not spiel.get("matchIsFinished"):
        letzter = tore[-1]
        ende = (letzter.get("scoreTeam1"), letzter.get("scoreTeam2"))
    halbzeit = f"{halb[0]}:{halb[1]}" if halb and halb[0] is not None else ""
    if ende is None:
        return None, None, halbzeit
    return ende[0], ende[1], halbzeit


def ol_spiele(roh: Any, team_id: int, wettbewerb: str = "Bundesliga") -> list[dict[str, Any]]:
    """Spiele einer Mannschaft aus ``getmatchdata/<liga>/<saison>``."""
    aus = []
    for s in roh if isinstance(roh, list) else []:
        t1, t2 = s.get("team1") or {}, s.get("team2") or {}
        if team_id not in (t1.get("teamId"), t2.get("teamId")):
            continue
        heimspiel = t1.get("teamId") == team_id
        gegner = t2 if heimspiel else t1
        anpfiff = zeit(s.get("matchDateTimeUTC")) or zeit(s.get("matchDateTime"))
        p1, p2, halb = _ol_ergebnis(s)
        ort = s.get("location") or {}
        ergebnis = None
        if p1 is not None and p2 is not None:
            ergebnis = {"bvb": p1 if heimspiel else p2, "gegner": p2 if heimspiel else p1, "halbzeit": halb,
                        "status": "beendet" if s.get("matchIsFinished") else "laeuft"}
        tore = []
        vorher = (0, 0)
        for t in sorted(s.get("goals") or [], key=lambda g: (g.get("matchMinute") or 0, g.get("goalID") or 0)):
            stand = (t.get("scoreTeam1") or 0, t.get("scoreTeam2") or 0)
            team1_traf = stand[0] > vorher[0]
            vorher = stand
            fuer_bvb = team1_traf == heimspiel
            tore.append({
                "minute": t.get("matchMinute"), "name": text(t.get("goalGetterName"), 80),
                "team": "bvb" if fuer_bvb else "gegner", "elfmeter": bool(t.get("isPenalty")),
                "eigentor": bool(t.get("isOwnGoal")), "stand": f"{stand[0]}:{stand[1]}" if heimspiel else
                f"{stand[1]}:{stand[0]}",
            })
        aus.append({
            "quelle": "openliga", "ol_id": s.get("matchID"), "wettbewerb": wettbewerb,
            "runde": text((s.get("group") or {}).get("groupName"), 60),
            "spieltag": (s.get("group") or {}).get("groupOrderID"),
            "anpfiff": iso(anpfiff), "heimspiel": heimspiel,
            "heim": text(t1.get("teamName"), 80), "gast": text(t2.get("teamName"), 80),
            "gegner": text(gegner.get("teamName"), 80), "gegner_kurz": text(gegner.get("shortName"), 20),
            "gegner_id": gegner.get("teamId"), "gegner_logo": link(gegner.get("teamIconUrl")),
            "stadion": text(ort.get("locationStadium"), 80) or (BVB_STADION if heimspiel else ""),
            "ort": text(ort.get("locationCity"), 60) or (BVB_ORT if heimspiel else ""),
            "land": "Deutschland", "ergebnis": ergebnis, "tore": tore,
        })
    aus.sort(key=lambda x: x["anpfiff"] or "")
    return aus


def ol_tabelle(roh: Any) -> list[dict[str, Any]]:
    zeilen = []
    for i, z in enumerate(roh if isinstance(roh, list) else [], start=1):
        zeilen.append({
            "platz": i, "team": text(z.get("teamName"), 60), "kurz": text(z.get("shortName"), 20),
            "logo": link(z.get("teamIconUrl")), "spiele": zahl(z.get("matches"), 0), "siege": zahl(z.get("won"), 0),
            "unentschieden": zahl(z.get("draw"), 0), "niederlagen": zahl(z.get("lost"), 0),
            "tore": zahl(z.get("goals"), 0), "gegentore": zahl(z.get("opponentGoals"), 0),
            "diff": zahl(z.get("goalDiff"), 0), "punkte": zahl(z.get("points"), 0),
            "bvb": ist_bvb(z.get("teamName")),
        })
    return zeilen[:MAX_TABELLE]


def ol_torschuetzen(roh: Any) -> list[dict[str, Any]]:
    """Torschützenliste der Liga aus allen Spielen der Saison (mit Verein; Eigentore zählen nicht)."""
    spieler: dict[tuple[str, str], dict[str, Any]] = {}
    for s in roh if isinstance(roh, list) else []:
        t1, t2 = s.get("team1") or {}, s.get("team2") or {}
        vorher = (0, 0)
        for t in sorted(s.get("goals") or [], key=lambda g: (g.get("matchMinute") or 0, g.get("goalID") or 0)):
            stand = (t.get("scoreTeam1") or 0, t.get("scoreTeam2") or 0)
            team1_traf = stand[0] > vorher[0]
            vorher = stand
            name = text(t.get("goalGetterName"), 80)
            if not name or t.get("isOwnGoal"):
                continue
            verein = t1 if team1_traf else t2
            k = (name.lower(), str(verein.get("teamId")))
            e = spieler.setdefault(k, {"name": name, "verein": text(verein.get("teamName"), 60), "tore": 0,
                                       "elfmeter": 0, "bvb": verein.get("teamId") == BVB_OPENLIGA_ID})
            e["tore"] += 1
            e["elfmeter"] += 1 if t.get("isPenalty") else 0
    liste = sorted(spieler.values(), key=lambda e: (-e["tore"], e["elfmeter"], e["name"]))
    _plaetze(liste, "tore")
    return liste[:MAX_TORJAEGER]


def _plaetze(liste: list[dict[str, Any]], feld: str) -> None:
    vorher, platz = None, 0
    for i, e in enumerate(liste, start=1):
        if e.get(feld) != vorher:
            platz, vorher = i, e.get(feld)
        e["platz"] = platz


_OL_WETTBEWERB = re.compile(r"bundesliga|pokal|champions|europa|conference|supercup", re.IGNORECASE)


def _ol_offiziell(s: dict[str, Any]) -> bool:
    """Spiele aus den offiziellen OpenLigaDB-Ligen zuerst (Nutzer-Ligen wie „Liga17“ wiederholen Spiele)."""
    name = str(s.get("leagueName") or "")
    return str(s.get("leagueShortcut") or "").lower() == "bl1" or name.startswith("1. Fußball-Bundesliga")


def ol_vergleich(roh: Any, team_id: int, max_spiele: int = 10) -> dict[str, Any]:
    """Direkter Vergleich aus ``getmatchdata/<team1>/<team2>`` (nur, was OpenLigaDB kennt – Bundesliga, Pokal).

    OpenLigaDB enthält auch Ligen von Nutzern (Tipprunden), die echte Spiele noch einmal führen – deshalb
    nur Wettbewerbe mit passendem Namen und jedes Spiel (Tag + Mannschaften) nur einmal.
    """
    spiele = []
    bilanz = {"spiele": 0, "siege": 0, "unentschieden": 0, "niederlagen": 0, "tore": 0, "gegentore": 0}
    gesehen: set[tuple[str, frozenset[Any]]] = set()
    liste = [s for s in roh if isinstance(s, dict)] if isinstance(roh, list) else []
    for s in sorted(liste, key=lambda s: 0 if _ol_offiziell(s) else 1):
        if not s.get("matchIsFinished"):
            continue
        if not _ol_offiziell(s) and not _OL_WETTBEWERB.search(str(s.get("leagueName") or "")):
            continue
        t1, t2 = s.get("team1") or {}, s.get("team2") or {}
        if team_id not in (t1.get("teamId"), t2.get("teamId")):
            continue
        p1, p2, _ = _ol_ergebnis(s)
        if p1 is None or p2 is None:
            continue
        dt = zeit(s.get("matchDateTimeUTC")) or zeit(s.get("matchDateTime"))
        tag = lokal(dt).date().isoformat() if dt else ""
        schluessel = (tag, frozenset((t1.get("teamId"), t2.get("teamId"))))
        if not tag or schluessel in gesehen:
            continue
        gesehen.add(schluessel)
        heim = t1.get("teamId") == team_id
        eigene, fremde = (p1, p2) if heim else (p2, p1)
        bilanz["spiele"] += 1
        bilanz["tore"] += eigene
        bilanz["gegentore"] += fremde
        bilanz["siege" if eigene > fremde else "niederlagen" if eigene < fremde else "unentschieden"] += 1
        spiele.append({"datum": tag, "wettbewerb": text(s.get("leagueName"), 60),
                       "heim": text(t1.get("teamName"), 60), "gast": text(t2.get("teamName"), 60),
                       "ergebnis": f"{p1}:{p2}", "ausgang": "S" if eigene > fremde else "N" if eigene < fremde else "U"})
    spiele.sort(key=lambda x: x["datum"], reverse=True)
    return {**bilanz, "letzte": spiele[:max_spiele], "quelle": "OpenLigaDB (Bundesliga, ab 2002)"}


# ---------------------------------------------------------------- ESPN (live)

STATISTIK_NAMEN = {
    "possessionPct": ("Ballbesitz", "%"), "totalShots": ("Torschüsse", ""), "shotsOnTarget": ("Schüsse aufs Tor", ""),
    "wonCorners": ("Ecken", ""), "foulsCommitted": ("Fouls", ""), "yellowCards": ("Gelbe Karten", ""),
    "redCards": ("Rote Karten", ""), "offsides": ("Abseits", ""), "saves": ("Paraden", ""),
    "totalPasses": ("Pässe", ""), "accuratePasses": ("Angekommene Pässe", ""), "passPct": ("Passquote", "%"),
    "totalCrosses": ("Flanken", ""), "effectiveTackles": ("Gewonnene Tacklings", ""),
    "interceptions": ("Abgefangene Bälle", ""), "effectiveClearance": ("Klärungen", ""),
    "totalLongBalls": ("Lange Bälle", ""), "blockedShots": ("Geblockte Schüsse", ""),
}
_STATISTIK_REIHENFOLGE = list(STATISTIK_NAMEN)


def espn_event_finden(roh: Any, espn_id: str, gegner: str = "") -> dict[str, Any] | None:
    """Das Spiel des BVB im ESPN-Spielplan eines Tages (Kennung, Anpfiff, Stand)."""
    for e in (roh or {}).get("events") or []:
        for comp in e.get("competitions") or []:
            teams = comp.get("competitors") or []
            ids = [str((c.get("team") or {}).get("id") or c.get("id")) for c in teams]
            namen = [(c.get("team") or {}).get("displayName") or "" for c in teams]
            if espn_id in ids or any(ist_bvb(n) for n in namen):
                if gegner and not any(gleiches_team(n, gegner) for n in namen if not ist_bvb(n)):
                    continue
                return {"id": str(e.get("id")), "anpfiff": iso(zeit(e.get("date")))}
    return None


def _wert(stat: dict[str, Any]) -> str:
    return text(stat.get("displayValue") if stat.get("displayValue") is not None else stat.get("value"), 20)


def espn_live(roh: Any, espn_id: str) -> dict[str, Any]:
    """Stand, Ereignisse, Mannschaftsstatistik und BVB-Aufstellung aus ``summary?event=…``."""
    roh = roh or {}
    comp = ((roh.get("header") or {}).get("competitions") or [{}])[0]
    status = comp.get("status") or {}
    art = (status.get("type") or {})
    zustand = {"pre": "vor", "in": "laeuft", "post": "beendet"}.get(art.get("state"), "unbekannt")
    kennung = (str(art.get("name") or "") + str(art.get("description") or "")).lower().replace(" ", "")
    if zustand == "laeuft" and "halftime" in kennung:
        zustand = "pause"
    bvb_id, stand = None, {"bvb": None, "gegner": None}
    gegner_name = ""
    for c in comp.get("competitors") or []:
        tid = str((c.get("team") or {}).get("id") or c.get("id"))
        name = (c.get("team") or {}).get("displayName") or ""
        punkte = zahl(c.get("score"))
        if tid == espn_id or ist_bvb(name):
            bvb_id, stand["bvb"] = tid, punkte
        else:
            stand["gegner"], gegner_name = punkte, name
    ereignisse = []
    for k in roh.get("keyEvents") or []:
        typ_text = str((k.get("type") or {}).get("text") or "")
        tl = typ_text.lower()
        if "own goal" in tl or "eigentor" in tl:
            art_e = "eigentor"
        elif k.get("scoringPlay") or "goal" in tl or "penalty - scored" in tl:
            art_e = "tor"
        elif "red" in tl:
            art_e = "rot"
        elif "yellow" in tl:
            art_e = "gelb"
        elif "substitution" in tl:
            art_e = "wechsel"
        elif "penalty" in tl and "miss" in tl:
            art_e = "elfmeter_verschossen"
        else:
            continue
        team = k.get("team") or {}
        tid = str(team.get("id") or "")
        beteiligte = [text((p.get("athlete") or {}).get("displayName"), 60) for p in k.get("participants") or []]
        ereignisse.append({
            "minute": text((k.get("clock") or {}).get("displayValue"), 12), "art": art_e,
            "team": "bvb" if (tid and tid == bvb_id) or ist_bvb(team.get("displayName")) else "gegner",
            "spieler": [b for b in beteiligte if b], "text": text(k.get("shortText") or k.get("text"), 160),
            "elfmeter": "penalty" in tl,
        })
    statistik = []
    teams = (roh.get("boxscore") or {}).get("teams") or []
    werte: dict[str, dict[str, str]] = {}
    beschriftung: dict[str, str] = {}
    for t in teams:
        tid = str((t.get("team") or {}).get("id") or "")
        seite = "bvb" if tid == bvb_id or ist_bvb((t.get("team") or {}).get("displayName")) else "gegner"
        for st in t.get("statistics") or []:
            name = st.get("name") or st.get("label")
            if not name:
                continue
            werte.setdefault(name, {})[seite] = _wert(st)
            beschriftung[name] = text(st.get("label"), 40)
    for name in sorted(werte, key=lambda n: (_STATISTIK_REIHENFOLGE.index(n) if n in _STATISTIK_REIHENFOLGE
                                              else 99, n)):
        if name not in STATISTIK_NAMEN:
            continue
        titel, einheit = STATISTIK_NAMEN[name]
        statistik.append({"name": titel, "einheit": einheit, "bvb": werte[name].get("bvb", ""),
                          "gegner": werte[name].get("gegner", "")})
    aufstellung = []
    for r in roh.get("rosters") or []:
        tid = str((r.get("team") or {}).get("id") or "")
        if not (tid == bvb_id or ist_bvb((r.get("team") or {}).get("displayName"))):
            continue
        for p in r.get("roster") or []:
            st = {s.get("name"): s.get("value") if s.get("value") is not None else s.get("displayValue")
                  for s in p.get("stats") or []}
            aufstellung.append({
                "name": text((p.get("athlete") or {}).get("displayName"), 60), "nr": zahl(p.get("jersey")),
                "position": text((p.get("position") or {}).get("abbreviation"), 6), "startelf": bool(p.get("starter")),
                "eingewechselt": bool(p.get("subbedIn")), "ausgewechselt": bool(p.get("subbedOut")),
                "tore": zahl(st.get("totalGoals"), 0), "vorlagen": zahl(st.get("goalAssists"), 0),
                "schuesse": zahl(st.get("totalShots"), 0), "gelb": zahl(st.get("yellowCards"), 0),
                "rot": zahl(st.get("redCards"), 0),
            })
    info = roh.get("gameInfo") or {}
    venue = info.get("venue") or {}
    return {
        "zustand": zustand, "minute": text(status.get("displayClock"), 12),
        "status_text": text(art.get("shortDetail") or art.get("detail") or art.get("description"), 40),
        "stand": stand, "gegner": text(gegner_name, 60), "ereignisse": ereignisse, "statistik": statistik,
        "aufstellung": aufstellung, "zuschauer": zahl(info.get("attendance")),
        "stadion": text(venue.get("fullName"), 80), "ort": text((venue.get("address") or {}).get("city"), 60),
    }


# ---------------------------------------------------------------- Spiele zusammenführen

_WETTBEWERBE = {
    "bundesliga": "Bundesliga", "1. bundesliga": "Bundesliga", "champions league": "Champions League",
    "uefa champions league": "Champions League", "cl": "Champions League", "dfb-pokal": "DFB-Pokal",
    "dfb pokal": "DFB-Pokal", "pokal": "DFB-Pokal", "europa league": "Europa League", "supercup": "Supercup",
    "franz-beckenbauer-supercup": "Supercup", "testspiel": "Testspiel", "freundschaftsspiel": "Testspiel",
    "conference league": "Conference League",
}


def wettbewerb_name(wert: Any) -> str:
    s = text(wert, 60)
    return _WETTBEWERBE.get(s.lower(), s or "Spiel")


def _gleiches_spiel(a: dict[str, Any], b: dict[str, Any]) -> bool:
    ta, tb = zeit(a.get("anpfiff")), zeit(b.get("anpfiff"))
    if not ta or not tb or abs(ta - tb) > timedelta(hours=36):
        return False
    return gleiches_team(a.get("gegner"), b.get("gegner"))


def spiele_vereinen(auto: list[dict[str, Any]], recherche: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Spiele aus OpenLigaDB und Recherche zu einer Liste (OpenLigaDB-Anstoßzeit hat Vorrang in der Liga)."""
    liste = [dict(s) for s in auto]
    for r in recherche:
        treffer = next((s for s in liste if _gleiches_spiel(s, r)), None)
        if treffer is None:
            liste.append({**r, "quelle": "recherche"})
            continue
        for feld in ("stadion", "ort", "land", "runde", "hinweis", "zeit_offen"):
            if r.get(feld) and (feld not in ("stadion", "ort") or not treffer.get(feld)):
                treffer[feld] = r[feld]
        for feld in ("tv", "tv_quelle", "tv_stand", "gegner_logo"):
            if r.get(feld):
                treffer[feld] = r[feld]
        if not treffer.get("ergebnis") and r.get("ergebnis"):
            treffer["ergebnis"] = r["ergebnis"]
        treffer["quelle"] = "openliga+recherche"
    for s in liste:
        s["key"] = spiel_key(s.get("anpfiff"), s.get("gegner"))
    liste.sort(key=lambda s: s.get("anpfiff") or "")
    return liste


def platzhalter_zeit(spiel: dict[str, Any], jetzt: datetime, ab_tagen: int = 28) -> bool:
    """True, wenn die Anstoßzeit aus OpenLigaDB wohl nur ein Platzhalter ist.

    Noch nicht angesetzte Spieltage stehen dort mit Samstag 15:30 (englische Woche: Di/Mi 20:30). Erst für
    Spiele, die mehr als ``ab_tagen`` Tage entfernt sind – nähere hat die DFL meist schon genau angesetzt.
    """
    t = zeit(spiel.get("anpfiff"))
    if not t or t - jetzt < timedelta(days=ab_tagen):
        return False
    lt = lokal(t)
    hm = (lt.hour, lt.minute)
    return (lt.weekday() == 5 and hm == (15, 30)) or (lt.weekday() in (1, 2) and hm == (20, 30))


def spiel_zustand(spiel: dict[str, Any], jetzt: datetime) -> str:
    """geplant | laeuft | beendet – nach Ergebnis oder Uhrzeit."""
    erg = spiel.get("ergebnis") or {}
    if erg.get("status") == "beendet":
        return "beendet"
    anpfiff = zeit(spiel.get("anpfiff"))
    if not anpfiff:
        return "geplant"
    if jetzt < anpfiff:
        return "geplant"
    if erg.get("status") == "laeuft" or jetzt < anpfiff + SPIELDAUER:
        return "laeuft"
    return "beendet"


def naechstes_und_letztes(spiele: list[dict[str, Any]], jetzt: datetime
                          ) -> tuple[dict[str, Any] | None, dict[str, Any] | None]:
    """Nächstes (auch gerade laufendes) und letztes beendetes Spiel."""
    naechstes = letztes = None
    for s in spiele:
        z = spiel_zustand(s, jetzt)
        if z == "beendet":
            letztes = s
        elif naechstes is None:
            naechstes = s
    return naechstes, letztes


# ---------------------------------------------------------------- Kann ich das Spiel sehen?

ABO_ARTEN = {"free_tv": {"free"}, "prime": {"prime"}, "sky": {"sky"}, "dazn": {"dazn"}, "magenta": {"magenta"},
             "rtlplus": {"rtlplus"}}
LIVE_ARTEN = {"free", "prime", "sky", "dazn", "magenta", "rtlplus", "pay", "unklar"}


def sehbar(spiel: dict[str, Any], abos: list[str]) -> dict[str, Any]:
    """ja | vielleicht | nein | unbekannt – mit Sendern, über die es geht."""
    meine: set[str] = set()
    for a in abos:
        meine |= ABO_ARTEN.get(a, set())
    live = [t for t in spiel.get("tv") or [] if t.get("art") in LIVE_ARTEN and t.get("live", True)]
    if not live:
        return {"wert": "unbekannt", "ueber": [], "text": "Noch keine Angaben, wo das Spiel live läuft."}
    sicher = [t for t in live if t.get("art") in meine and t.get("sicher", True)]
    wohl = [t for t in live if (t.get("art") in meine and not t.get("sicher", True))
            or (t.get("art") == "unklar" and set(t.get("moeglich") or []) & meine)]
    if sicher:
        namen = [t["sender"] for t in sicher]
        return {"wert": "ja", "ueber": namen, "text": f"Live zu sehen bei {', '.join(namen)}."}
    if wohl:
        namen = [t["sender"] for t in wohl]
        return {"wert": "vielleicht", "ueber": namen,
                "text": f"Möglicherweise bei {', '.join(namen)} – noch nicht bestätigt."}
    andere = sorted({t["sender"] for t in live})
    return {"wert": "nein", "ueber": [], "text": f"Live nur bei {', '.join(andere)} – mit deinen Abos nicht zu sehen."}


def sendebeginn(spiel: dict[str, Any], abos: list[str]) -> str | None:
    """Frühester Sendebeginn bei einem Sender, den man sehen kann (sonst beim ersten Live-Sender)."""
    meine: set[str] = set()
    for a in abos:
        meine |= ABO_ARTEN.get(a, set())
    tv = [t for t in spiel.get("tv") or [] if t.get("beginn") and t.get("art") in LIVE_ARTEN and t.get("live", True)]
    passend = [t for t in tv if t.get("art") in meine] or tv
    zeiten = sorted(z for z in (zeit(t.get("beginn")) for t in passend) if z)
    return iso(zeiten[0]) if zeiten else None


# ---------------------------------------------------------------- Recherche prüfen

TV_ARTEN = {"free", "prime", "sky", "dazn", "magenta", "rtlplus", "pay", "unklar", "highlights", "audio"}
STATUS_WERTE = {"fit", "angeschlagen", "verletzt", "gesperrt", "krank", "fraglich", "abwesend", "aufbau"}
TRANSFER_RICHTUNG = {"zugang", "abgang"}
TRANSFER_STATUS = {"fix", "geruecht", "verhandlung", "leihe", "verlaengert", "kaufoption"}
POSITIONEN = {"tor": "Tor", "torwart": "Tor", "abwehr": "Abwehr", "verteidigung": "Abwehr", "mittelfeld": "Mittelfeld",
              "sturm": "Sturm", "angriff": "Sturm"}


def _tv_eintrag(t: Any, fehler: list[str], ort: str) -> dict[str, Any] | None:
    if not isinstance(t, dict):
        return None
    sender = text(t.get("sender"), 60)
    art = text(t.get("art"), 20).lower()
    if not sender:
        fehler.append(f"{ort}: Sender fehlt")
        return None
    if art not in TV_ARTEN:
        fehler.append(f"{ort}: unbekannte Art „{art}“ bei {sender} – erlaubt: {', '.join(sorted(TV_ARTEN))}")
        art = "unklar"
    beginn = zeit(t.get("beginn"))
    moeglich = [m for m in (t.get("moeglich") or []) if isinstance(m, str) and m in TV_ARTEN]
    return {"sender": sender, "art": art, "live": bool(t.get("live", art not in ("highlights", "audio"))),
            "beginn": iso(beginn), "hinweis": text(t.get("hinweis"), 200), "moeglich": moeglich,
            "sicher": bool(t.get("sicher", True))}


def _spiel(s: Any, fehler: list[str], i: int) -> dict[str, Any] | None:
    if not isinstance(s, dict):
        return None
    anpfiff = zeit(s.get("anpfiff"))
    heim, gast = text(s.get("heim"), 80), text(s.get("gast"), 80)
    if not anpfiff or not heim or not gast:
        fehler.append(f"spiele[{i}]: anpfiff, heim und gast sind nötig")
        return None
    if not (ist_bvb(heim) or ist_bvb(gast)):
        fehler.append(f"spiele[{i}]: kein BVB-Spiel ({heim} – {gast})")
        return None
    heimspiel = ist_bvb(heim)
    tv = [e for e in (_tv_eintrag(t, fehler, f"spiele[{i}].tv") for t in s.get("tv") or []) if e]
    erg = s.get("ergebnis")
    ergebnis = None
    if isinstance(erg, dict) and zahl(erg.get("bvb")) is not None and zahl(erg.get("gegner")) is not None:
        ergebnis = {"bvb": zahl(erg.get("bvb")), "gegner": zahl(erg.get("gegner")),
                    "halbzeit": text(erg.get("halbzeit"), 10), "status": "beendet"}
    return {
        "wettbewerb": wettbewerb_name(s.get("wettbewerb")), "runde": text(s.get("runde"), 60),
        "anpfiff": iso(anpfiff), "zeit_offen": bool(s.get("zeit_offen")), "heimspiel": heimspiel,
        "heim": heim, "gast": gast, "gegner": gast if heimspiel else heim,
        "stadion": text(s.get("stadion"), 80), "ort": text(s.get("ort"), 60), "land": text(s.get("land"), 40),
        "tv": tv, "tv_quelle": text(s.get("tv_quelle"), 200), "hinweis": text(s.get("hinweis"), 300),
        "gegner_logo": link(s.get("gegner_logo"), nur_https=True), "ergebnis": ergebnis,
    }


def _vergleich(v: Any, fehler: list[str]) -> dict[str, Any] | None:
    if not isinstance(v, dict) or not text(v.get("gegner")):
        fehler.append("vergleich: gegner fehlt")
        return None
    letzte = []
    for s in (v.get("letzte") or [])[:15]:
        if isinstance(s, dict) and (s.get("heim") or s.get("gast")):
            letzte.append({"datum": datum_text(s.get("datum")), "wettbewerb": text(s.get("wettbewerb"), 60),
                           "heim": text(s.get("heim"), 60), "gast": text(s.get("gast"), 60),
                           "ergebnis": text(s.get("ergebnis"), 15), "torschuetzen": text(s.get("torschuetzen"), 200)})
    for s in letzte:
        bvb_heim = ist_bvb(s["heim"])
        m = re.match(r"^\s*(\d+)\s*[:\-]\s*(\d+)", s["ergebnis"])
        if m:
            eigene, fremde = (int(m.group(1)), int(m.group(2))) if bvb_heim else (int(m.group(2)), int(m.group(1)))
            s["ausgang"] = "S" if eigene > fremde else "N" if eigene < fremde else "U"
    return {"gegner": text(v.get("gegner"), 80), "wettbewerbe": text(v.get("wettbewerbe"), 120),
            "spiele": zahl(v.get("spiele")), "siege": zahl(v.get("siege")),
            "unentschieden": zahl(v.get("unentschieden")), "niederlagen": zahl(v.get("niederlagen")),
            "tore": zahl(v.get("tore")), "gegentore": zahl(v.get("gegentore")), "letzte": letzte,
            "text": text(v.get("text"), 900), "quelle": text(v.get("quelle"), 200)}


def _kader(k: Any, fehler: list[str], heute: date) -> dict[str, Any] | None:
    if isinstance(k, list):
        k = {"spieler": k}
    if not isinstance(k, dict) or not isinstance(k.get("spieler"), list):
        fehler.append("kader: spieler (Liste) fehlt")
        return None
    spieler = []
    for i, p in enumerate(k["spieler"][:MAX_KADER]):
        if not isinstance(p, dict) or not text(p.get("name")):
            fehler.append(f"kader.spieler[{i}]: name fehlt")
            continue
        status = text(p.get("status"), 20).lower() or "fit"
        if status not in STATUS_WERTE:
            fehler.append(f"kader.spieler[{i}]: Status „{status}“ unbekannt – als fraglich übernommen")
            status = "fraglich"
        geburt = datum_text(p.get("geburtsdatum"))
        alter = (alter_aus(geburt, heute) if geburt else None) or zahl(p.get("alter"))
        spieler.append({
            "nr": zahl(p.get("nr")), "name": text(p.get("name"), 60),
            "position": POSITIONEN.get(text(p.get("position"), 20).lower(), text(p.get("position"), 20)),
            "geburtsdatum": geburt, "alter": alter, "nation": text(p.get("nation"), 40),
            "spiele": zahl(p.get("spiele")), "tore": zahl(p.get("tore")), "vorlagen": zahl(p.get("vorlagen")),
            "status": status, "status_text": text(p.get("status_text"), 160),
            "rueckkehr": text(p.get("rueckkehr"), 60), "vertrag_bis": text(p.get("vertrag_bis"), 20),
            "kapitaen": bool(p.get("kapitaen")),
        })
    return {"spieler": spieler, "wettbewerb": text(k.get("wettbewerb"), 60) or "alle Wettbewerbe",
            "trainer": text(k.get("trainer"), 60), "quelle": text(k.get("quelle"), 200)}


def _kader_status(k: Any, fehler: list[str], heute: date) -> dict[str, Any] | None:
    """Nur der Gesundheitszustand (ab 1.11.0): ausfaelle = alle, die nicht fit sind; neu = neue Spieler wie im Kader;
    weg = Namen, die nicht mehr zum Kader gehören. Eine leere Liste ausfaelle gilt nur mit alle_fit."""
    if not isinstance(k, dict) or not isinstance(k.get("ausfaelle"), list):
        fehler.append("kader_status: ausfaelle (Liste) fehlt")
        return None
    if not k["ausfaelle"] and k.get("alle_fit") is not True:
        fehler.append("kader_status: ausfaelle ist leer – nur mit alle_fit: true, wenn wirklich alle fit sind")
        return None
    ausfaelle = (_kader({"spieler": k["ausfaelle"]}, fehler, heute) or {}).get("spieler") or []
    if k["ausfaelle"] and not ausfaelle:
        return None
    neu = (_kader({"spieler": k["neu"]}, fehler, heute) or {}).get("spieler") or [] if isinstance(k.get("neu"), list) else []
    weg = [text(n, 60) for n in k["weg"][:MAX_KADER] if text(n)] if isinstance(k.get("weg"), list) else []
    return {"ausfaelle": [{f: p[f] for f in ("name", "status", "status_text", "rueckkehr")} for p in ausfaelle],
            "neu": neu, "weg": weg, "trainer": text(k.get("trainer"), 60)}


def _spieler_finden(spieler: list[dict[str, Any]], name: str) -> dict[str, Any] | None:
    """Spieler nach Namen: ganz gleich (ohne Akzente), sonst der einzige mit demselben Nachnamen."""
    g = _grund(name)
    gleich = [p for p in spieler if _grund(p["name"]) == g]
    if gleich or not g:
        return gleich[0] if gleich else None
    nach = [p for p in spieler if (_grund(p["name"]).split() or [""])[-1] == g.split()[-1]]
    return nach[0] if len(nach) == 1 else None


def kader_status_anwenden(kader: dict[str, Any], status: dict[str, Any], fehler: list[str]) -> dict[str, Any]:
    """Gesundheitszustand in den gespeicherten Kader übernehmen; wer nicht unter ausfaelle steht, ist fit. Zahlen,
    Verträge und Stand des Kaders bleiben."""
    spieler = [dict(p) for p in kader.get("spieler") or []]
    for name in status["weg"]:
        p = next((x for x in spieler if _grund(x["name"]) == _grund(name)), None)
        if p:
            spieler.remove(p)
        else:
            fehler.append(f"kader_status.weg: „{name}“ steht nicht im Kader")
    for p in status["neu"]:
        if not any(_grund(x["name"]) == _grund(p["name"]) for x in spieler):
            spieler.append(dict(p))
    betroffen: dict[int, dict[str, Any]] = {}
    for a in status["ausfaelle"]:
        p = _spieler_finden(spieler, a["name"])
        if p is None:
            fehler.append(f"kader_status: „{a['name']}“ steht nicht im Kader – Name wie im Kader schreiben oder unter neu")
        else:
            betroffen[id(p)] = a
    for p in spieler:
        a = betroffen.get(id(p)) or {"status": "fit", "status_text": "", "rueckkehr": ""}
        p.update({f: a[f] for f in ("status", "status_text", "rueckkehr")})
    return {**kader, "spieler": spieler, **({"trainer": status["trainer"]} if status["trainer"] else {})}


def _transfers(t: Any, fehler: list[str]) -> dict[str, Any] | None:
    if isinstance(t, list):
        t = {"liste": t}
    if not isinstance(t, dict) or not isinstance(t.get("liste"), list):
        fehler.append("transfers: liste fehlt")
        return None
    liste = []
    for i, e in enumerate(t["liste"][:MAX_TRANSFERS]):
        if not isinstance(e, dict) or not text(e.get("name")):
            fehler.append(f"transfers.liste[{i}]: name fehlt")
            continue
        richtung = text(e.get("richtung"), 10).lower()
        status = text(e.get("status"), 20).lower()
        if richtung not in TRANSFER_RICHTUNG:
            fehler.append(f"transfers.liste[{i}]: richtung zugang/abgang fehlt")
            continue
        if status not in TRANSFER_STATUS:
            status = "geruecht"
        liste.append({
            "name": text(e.get("name"), 60), "richtung": richtung, "status": status,
            "verein": text(e.get("verein"), 60), "alter": zahl(e.get("alter")), "nation": text(e.get("nation"), 40),
            "position": text(e.get("position"), 30), "abloese": text(e.get("abloese"), 60),
            "vertrag_bis": text(e.get("vertrag_bis"), 20), "zeitpunkt": text(e.get("zeitpunkt"), 30),
            "wahrscheinlichkeit": text(e.get("wahrscheinlichkeit"), 20).lower(),
            "quelle": text(e.get("quelle"), 120), "link": link(e.get("link")), "datum": datum_text(e.get("datum")),
            "text": text(e.get("text"), 400),
        })
    return {"liste": liste}


def _tabelle(t: Any, fehler: list[str], name: str) -> dict[str, Any] | None:
    if isinstance(t, list):
        t = {"zeilen": t}
    if not isinstance(t, dict) or not isinstance(t.get("zeilen"), list):
        fehler.append(f"tabellen.{name}: zeilen fehlt")
        return None
    zeilen = []
    for i, z in enumerate(t["zeilen"][:MAX_TABELLE], start=1):
        if not isinstance(z, dict) or not text(z.get("team")):
            continue
        tore, gegentore = zahl(z.get("tore")), zahl(z.get("gegentore"))
        zeilen.append({"platz": zahl(z.get("platz"), i), "team": text(z.get("team"), 60),
                       "spiele": zahl(z.get("spiele")), "siege": zahl(z.get("siege")),
                       "unentschieden": zahl(z.get("unentschieden")), "niederlagen": zahl(z.get("niederlagen")),
                       "tore": tore, "gegentore": gegentore,
                       "diff": zahl(z.get("diff"), (tore - gegentore) if tore is not None and gegentore is not None
                                    else None),
                       "punkte": zahl(z.get("punkte")), "bvb": ist_bvb(z.get("team"))})
    return {"zeilen": zeilen, "stand": text(t.get("stand"), 60), "hinweis": text(t.get("hinweis"), 200)}


def _scorer_liste(liste: Any) -> list[dict[str, Any]]:
    aus = []
    for e in (liste or [])[:MAX_TORJAEGER] if isinstance(liste, list) else []:
        if not isinstance(e, dict) or not text(e.get("name")):
            continue
        tore, vorlagen = zahl(e.get("tore"), 0), zahl(e.get("vorlagen"), 0)
        aus.append({"name": text(e.get("name"), 60), "verein": text(e.get("verein"), 60), "tore": tore,
                    "vorlagen": vorlagen, "scorer": zahl(e.get("scorer"), tore + vorlagen),
                    "spiele": zahl(e.get("spiele")), "bvb": ist_bvb(e.get("verein"))})
    aus.sort(key=lambda e: (-e["scorer"], -e["tore"], e["name"]))
    _plaetze(aus, "scorer")
    return aus


def _bericht(b: Any, fehler: list[str]) -> dict[str, Any] | None:
    if not isinstance(b, dict):
        return None
    sp = b.get("spiel") or {}
    anpfiff = zeit(sp.get("anpfiff"))
    gegner = text(sp.get("gegner"), 80)
    if not anpfiff or not gegner:
        fehler.append("spielbericht: spiel.anpfiff und spiel.gegner sind nötig")
        return None
    noten = []
    for i, n in enumerate((b.get("noten") or [])[:MAX_NOTEN]):
        if not isinstance(n, dict) or not text(n.get("name")):
            continue
        note = kommazahl(n.get("note"))
        if note is not None and not 1.0 <= note <= 6.0:
            fehler.append(f"spielbericht.noten[{i}]: Note {note} außerhalb 1–6")
            note = None
        bew = kommazahl(n.get("bewertung"))
        if bew is not None and not 0.0 <= bew <= 10.0:
            bew = None
        noten.append({"name": text(n.get("name"), 60), "nr": zahl(n.get("nr")), "note": note, "bewertung": bew,
                      "minuten": zahl(n.get("minuten")), "tore": zahl(n.get("tore"), 0),
                      "vorlagen": zahl(n.get("vorlagen"), 0), "text": text(n.get("text"), 200)})
    tore = []
    for t in (b.get("torschuetzen") or [])[:20]:
        if isinstance(t, dict) and text(t.get("name")):
            tore.append({"minute": text(t.get("minute"), 10), "name": text(t.get("name"), 60),
                         "team": "gegner" if text(t.get("team"), 10).lower() == "gegner" else "bvb",
                         "art": text(t.get("art"), 30), "vorlage": text(t.get("vorlage"), 60)})
    statistik = []
    for st in (b.get("statistik") or [])[:30]:
        if isinstance(st, dict) and text(st.get("name")):
            statistik.append({"name": text(st.get("name"), 40), "bvb": text(st.get("bvb"), 20),
                              "gegner": text(st.get("gegner"), 20), "einheit": ""})
    video_daten = video_daten_pruefen(b.get("video"), fehler, "spielbericht.video") if b.get("video") else None
    clips = clips_pruefen(b.get("clips"), fehler, "spielbericht.clips")
    bester = b.get("bester_spieler") if isinstance(b.get("bester_spieler"), dict) else None
    return {
        "spiel": {"anpfiff": iso(anpfiff), "gegner": gegner, "wettbewerb": wettbewerb_name(sp.get("wettbewerb"))},
        "key": spiel_key(anpfiff, gegner), "ergebnis": text(b.get("ergebnis"), 15),
        "halbzeit": text(b.get("halbzeit"), 10), "torschuetzen": tore, "statistik": statistik, "noten": noten,
        "noten_quelle": text(b.get("noten_quelle"), 200),
        "bester_spieler": {"name": text(bester.get("name"), 60), "nr": zahl(bester.get("nr")),
                           "grund": text(bester.get("grund"), 200)} if bester and text(bester.get("name")) else None,
        "video": video_daten, "clips": clips, "bericht": text(b.get("bericht"), 1500),
        "quellen": [text(q, 200) for q in (b.get("quellen") or [])[:8] if text(q)],
    }


def recherche_pruefen(daten: Any, heute: date) -> tuple[dict[str, Any], list[str]]:
    """Recherche der Claude-Aufgabe prüfen und bereinigen. Gibt (bereinigt, fehler) zurück; fehlende Teile bleiben
    weg (es wird nur ersetzt, was geliefert wurde)."""
    fehler: list[str] = []
    if not isinstance(daten, dict):
        return {}, ["daten muss ein Objekt sein"]
    aus: dict[str, Any] = {}
    if "spiele" in daten:
        spiele = [s for s in (_spiel(s, fehler, i) for i, s in enumerate((daten.get("spiele") or [])[:MAX_SPIELE]))
                  if s]
        aus["spiele"] = spiele
    if "vergleich" in daten:
        v = _vergleich(daten["vergleich"], fehler)
        if v:
            aus["vergleich"] = v
    if "kader" in daten:
        k = _kader(daten["kader"], fehler, heute)
        if k:
            aus["kader"] = k
    if "kader_status" in daten:
        ks = _kader_status(daten["kader_status"], fehler, heute)
        if ks:
            aus["kader_status"] = ks
    if "transfers" in daten:
        t = _transfers(daten["transfers"], fehler)
        if t:
            aus["transfers"] = t
    if isinstance(daten.get("tabellen"), dict):
        tab = {}
        for name, inhalt in daten["tabellen"].items():
            if name in ("champions_league", "bundesliga", "europa_league", "dfb_pokal"):
                t = _tabelle(inhalt, fehler, name)
                if t:
                    tab[name] = t
        if tab:
            aus["tabellen"] = tab
    if isinstance(daten.get("torjaeger"), dict):
        tj = daten["torjaeger"]
        aus["torjaeger"] = {"bundesliga_scorer": _scorer_liste(tj.get("bundesliga_scorer")),
                            "stand": text(tj.get("stand"), 60), "quelle": text(tj.get("quelle"), 200)}
    if "spielbericht" in daten:
        b = _bericht(daten["spielbericht"], fehler)
        if b:
            aus["spielbericht"] = b
    if isinstance(daten.get("trikot"), dict):
        tr = daten["trikot"]
        bild = link(tr.get("bild"), nur_https=True)
        if bild:
            aus["trikot"] = {"bild": bild, "seite": link(tr.get("seite"), nur_https=True),
                             "saison": text(tr.get("saison"), 20), "art": text(tr.get("art"), 40)}
        else:
            fehler.append("trikot.bild: https-Adresse eines Bildes nötig")
    if isinstance(daten.get("youtube_kanaele"), list):
        kanaele = []
        for k in daten["youtube_kanaele"][:12]:
            if isinstance(k, dict) and re.fullmatch(r"UC[A-Za-z0-9_-]{22}", str(k.get("id") or "")):
                kanaele.append({"name": text(k.get("name"), 40) or k["id"], "id": k["id"]})
            else:
                fehler.append(f"youtube_kanaele: ungültige Kanal-ID {k!r}")
        aus["youtube_kanaele"] = kanaele
    if "clips" in daten:
        liste = []
        for c in (daten["clips"] if isinstance(daten["clips"], list) else [])[:12]:
            sp = c.get("spiel") if isinstance(c, dict) and isinstance(c.get("spiel"), dict) else {}
            anpfiff, gegner = zeit(sp.get("anpfiff")), text(sp.get("gegner"), 60)
            if not (anpfiff and gegner):
                fehler.append("clips: spiel mit anpfiff und gegner nötig")
                continue
            for clip in clips_pruefen([c], fehler, "clips"):
                liste.append({**clip, "spiel": {"anpfiff": iso(anpfiff), "gegner": gegner,
                                                "wettbewerb": wettbewerb_name(sp.get("wettbewerb"))},
                              "key": spiel_key(anpfiff, gegner)})
        aus["clips"] = liste
    if isinstance(daten.get("news_highlights"), list):
        hl = []
        for n in daten["news_highlights"][:10]:
            if isinstance(n, dict) and text(n.get("titel")):
                hl.append({"titel": text(n.get("titel"), 200), "text": text(n.get("text"), 500),
                           "link": link(n.get("link")), "quelle": text(n.get("quelle"), 60),
                           "datum": iso(zeit(n.get("datum"))) or ""})
        aus["news_highlights"] = hl
    unbekannt = set(daten) - {"spiele", "vergleich", "kader", "kader_status", "transfers", "tabellen", "torjaeger", "spielbericht",
                              "trikot", "youtube_kanaele", "news_highlights", "clips"}
    if unbekannt:
        fehler.append(f"unbekannte Teile ignoriert: {', '.join(sorted(unbekannt))}")
    return aus, fehler


def bericht_vereinen(alt: dict[str, Any] | None, neu: dict[str, Any]) -> dict[str, Any]:
    """Spätere Läufe ergänzen einen Spielbericht (z. B. nur das Video) – Leeres überschreibt nichts."""
    if not alt:
        return neu
    aus = dict(alt)
    for k, v in neu.items():
        if v not in (None, "", [], {}):
            aus[k] = v
    return aus


def berichte_kuerzen(berichte: dict[str, Any]) -> dict[str, Any]:
    reihe = sorted(berichte.items(), key=lambda kv: (kv[1].get("spiel") or {}).get("anpfiff") or "", reverse=True)
    return dict(reihe[:MAX_BERICHTE])


def bester_spieler(bericht: dict[str, Any] | None) -> dict[str, Any] | None:
    """Bester BVB-Spieler: wie in der Recherche angegeben, sonst beste kicker-Note, sonst beste Bewertung."""
    if not bericht:
        return None
    if bericht.get("bester_spieler"):
        return bericht["bester_spieler"]
    noten = [n for n in bericht.get("noten") or [] if n.get("note") is not None]
    if noten:
        n = min(noten, key=lambda x: (x["note"], -(x.get("bewertung") or 0)))
        return {"name": n["name"], "nr": n.get("nr"), "grund": f"Beste Note ({_komma(n['note'])})"}
    bew = [n for n in bericht.get("noten") or [] if n.get("bewertung") is not None]
    if bew:
        n = max(bew, key=lambda x: x["bewertung"])
        return {"name": n["name"], "nr": n.get("nr"), "grund": f"Beste Bewertung ({_komma(n['bewertung'])})"}
    return None


def _komma(z: float) -> str:
    return f"{z:.1f}".replace(".", ",")


# ---------------------------------------------------------------- Torjäger intern

def bvb_listen(kader: dict[str, Any] | None, auto_tore: list[dict[str, Any]]) -> dict[str, Any]:
    """Torschützen und Scorer nur mit BVB-Spielern – aus dem Kader der Recherche, sonst aus den Bundesliga-Toren."""
    spieler = [p for p in (kader or {}).get("spieler") or [] if (p.get("tore") or 0) + (p.get("vorlagen") or 0) > 0]
    if spieler:
        tore = sorted(({**p, "scorer": (p.get("tore") or 0) + (p.get("vorlagen") or 0)} for p in spieler),
                      key=lambda p: (-(p.get("tore") or 0), -(p.get("vorlagen") or 0), p["name"]))
        tore = [p for p in tore if (p.get("tore") or 0) > 0]
        _plaetze(tore, "tore")
        scorer = sorted(({**p, "scorer": (p.get("tore") or 0) + (p.get("vorlagen") or 0)} for p in spieler),
                        key=lambda p: (-p["scorer"], -(p.get("tore") or 0), p["name"]))
        _plaetze(scorer, "scorer")
        return {"tore": tore, "scorer": scorer, "quelle": "kader",
                "wettbewerb": (kader or {}).get("wettbewerb") or "alle Wettbewerbe"}
    tore = [dict(e) for e in auto_tore if e.get("bvb")]
    _plaetze(tore, "tore")
    return {"tore": tore, "scorer": [], "quelle": "openliga", "wettbewerb": "Bundesliga"}


# ---------------------------------------------------------------- News und Videos

_NS = {"atom": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015",
       "media": "http://search.yahoo.com/mrss/"}


def _rss_zeit(wert: str | None) -> str:
    if not wert:
        return ""
    from email.utils import parsedate_to_datetime  # noqa: PLC0415

    try:
        return iso(parsedate_to_datetime(wert.strip())) or ""
    except (TypeError, ValueError):
        return iso(zeit(wert)) or ""


def _ohne_html(wert: str | None) -> str:
    return text(re.sub(r"<[^>]+>", " ", html.unescape(wert or "")), 300)


# Seiten, die über die Google-News-Suche nach bvb.de mitkommen, aber keine News sind
_KEINE_NEWS_QUELLEN = ("fanshop",)
_KEINE_NEWS_TITEL = re.compile(
    r"^(login|anmeld|registrier|warenkorb|newsletter|impressum|datenschutz|kontakt|suche)\b"
    r"|förderkurs|feriencamp|fußballschule|fussballschule|probetraining|torwartschule",
    re.IGNORECASE,
)


def news_brauchbar(titel: str, medium: str = "") -> bool:
    """False für Shop-Artikel, Formulare und Seitentitel ohne Meldung (z. B. „Login“, „SINGEN“, „26/27HW“)."""
    if len(titel.split()) < 3:
        return False
    if any(q in (medium or "").lower() for q in _KEINE_NEWS_QUELLEN):
        return False
    return not _KEINE_NEWS_TITEL.search(titel)


def _ohne_titel(beschreibung: str, titel: str) -> str:
    """Google News wiederholt in der Beschreibung nur Titel und Quelle – dann keinen Text zeigen."""
    t = re.sub(r"[^a-z0-9]+", "", _grund(titel))
    b = re.sub(r"[^a-z0-9]+", "", _grund(beschreibung))
    return "" if t and b.startswith(t) else beschreibung


def rss_lesen(inhalt: str, quelle: dict[str, Any]) -> list[dict[str, Any]]:
    """RSS 2.0 (Google News, kicker) oder Atom → News-Einträge."""
    try:
        wurzel = ET.fromstring(inhalt)
    except ET.ParseError:
        return []
    aus = []
    for item in wurzel.iter("item"):
        titel = text(html.unescape(item.findtext("title") or ""), 240)
        verweis = link(item.findtext("link"))
        if not titel or not verweis:
            continue
        medium = text(item.findtext("source"), 60)
        if medium and titel.endswith(f" - {medium}"):
            titel = titel[: -len(medium) - 3].strip()
        elif not medium and quelle.get("id") != "kicker" and " - " in titel:
            titel, medium = (x.strip() for x in titel.rsplit(" - ", 1))
        if not news_brauchbar(titel, medium):
            continue
        offiziell = bool(quelle.get("offiziell")) or "bvb.de" in verweis
        aus.append({"titel": titel, "link": verweis, "quelle": medium or quelle.get("name") or "",
                    "datum": _rss_zeit(item.findtext("pubDate")),
                    "text": _ohne_titel(_ohne_html(item.findtext("description")), titel),
                    "feed": quelle.get("id"), "offiziell": offiziell})
    for e in wurzel.findall("atom:entry", _NS):
        titel = text(e.findtext("atom:title", default="", namespaces=_NS), 240)
        l_el = e.find("atom:link", _NS)
        verweis = link(l_el.get("href") if l_el is not None else "")
        if titel and verweis:
            aus.append({"titel": titel, "link": verweis, "quelle": quelle.get("name") or "",
                        "datum": iso(zeit(e.findtext("atom:published", default="", namespaces=_NS))) or "",
                        "text": "", "feed": quelle.get("id"), "offiziell": bool(quelle.get("offiziell"))})
    return aus


def _titel_schluessel(t: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", _grund(t))[:80]


def news_vereinen(listen: list[list[dict[str, Any]]], max_anzahl: int) -> list[dict[str, Any]]:
    """Neue und gespeicherte News zusammenführen – dieselben Filter gelten auch für schon Gespeichertes."""
    gesehen: dict[str, dict[str, Any]] = {}
    for liste in listen:
        for n in liste:
            if not isinstance(n, dict) or not news_brauchbar(str(n.get("titel") or ""), str(n.get("quelle") or "")):
                continue
            k = _titel_schluessel(n["titel"])
            if not k:
                continue
            if k in gesehen:
                vorher = gesehen[k]
                vorher["offiziell"] = vorher["offiziell"] or n["offiziell"]
                continue
            gesehen[k] = {**n, "text": _ohne_titel(str(n.get("text") or ""), n["titel"])}
    return sorted(gesehen.values(), key=lambda n: n.get("datum") or "", reverse=True)[:max_anzahl]


def youtube_lesen(inhalt: str, kanal: str) -> list[dict[str, Any]]:
    try:
        wurzel = ET.fromstring(inhalt)
    except ET.ParseError:
        return []
    aus = []
    for e in wurzel.findall("atom:entry", _NS):
        vid = e.findtext("yt:videoId", default="", namespaces=_NS)
        titel = text(e.findtext("atom:title", default="", namespaces=_NS), 200)
        if re.fullmatch(r"[A-Za-z0-9_-]{11}", vid or "") and titel:
            beschreibung = e.findtext("media:group/media:description", default="", namespaces=_NS)
            aus.append({"id": vid, "titel": titel, "url": f"https://www.youtube.com/watch?v={vid}",
                        "datum": iso(zeit(e.findtext("atom:published", default="", namespaces=_NS))) or "",
                        "quelle": kanal, "beschreibung": text(beschreibung, 600)})
    return aus


_HIGHLIGHT_WOERTER = ("highlight", "zusammenfassung", "alle tore", "spielbericht", "extended", "recap")

# Deutschsprachige Videos haben Vorrang (ab 1.10.0): Rang 0 Deutsch, 1 unklar, 2 Englisch
SPRACH_RANG = {"de": 0, "": 1, "en": 2}
_DEUTSCH = {"der", "die", "das", "den", "dem", "und", "mit", "nach", "vor", "gegen", "im", "zum", "zur", "beim", "vom",
            "ist", "sind", "nicht", "kein", "keine", "wir", "ich", "uns", "schon", "noch", "auch", "heute", "mehr", "sieg",
            "spiel", "trainer", "mannschaft", "tor", "tore", "unter", "über", "auf", "für", "ein", "eine", "einen",
            "sagt", "sagen", "zu", "aus", "bei", "wie", "jetzt", "hat", "haben", "war"}
_DEUTSCH_STARK = ("pressekonferenz", "spieltag", "zusammenfassung", "stimmen", " pk ", "„")
_ENGLISCH = {"the", "we", "and", "with", "after", "before", "vs", "today", "our", "is", "are", "were", "it", "it's",
             "of", "on", "for", "to", "didn't", "don't", "can't", "won't", "won", "win", "lost", "against", "deserve",
             "deserved", "goal", "goals", "this", "that", "what", "how", "why", "my", "you", "your", "every", "first"}
_ENGLISCH_STARK = ("press conference", "interview with", "matchday", "reaction", "post-match", "pre-match")


def _sprachpunkte(t: str) -> tuple[int, int]:
    tl = f" {t.lower().replace(chr(0x2019), chr(39))} "
    woerter = re.findall(r"[a-zäöüß']+", tl)
    de = sum(1 for w in woerter if w in _DEUTSCH) + sum(2 for w in _DEUTSCH_STARK if w in tl)
    de += 1 if re.search(r"[äöüß]", tl) else 0
    en = sum(1 for w in woerter if w in _ENGLISCH) + sum(2 for w in _ENGLISCH_STARK if w in tl)
    return de, en


def sprache_raten(titel: Any, beschreibung: Any = "") -> str:
    """Sprache eines Videos nach dem Titel, bei Gleichstand nach der Beschreibung: "de", "en" oder "" (unklar)."""
    for t in (titel, beschreibung):
        de, en = _sprachpunkte(text(t, 2000))
        if de != en:
            return "de" if de > en else "en"
    return ""


def clip_sprache(v: Any) -> str:
    """Sprache eines gespeicherten Videos: wie beim Finden geraten, sonst aus Titel und Beschreibung."""
    if not isinstance(v, dict):
        return ""
    return v.get("sprache") or sprache_raten(v.get("titel"), v.get("beschreibung"))


def clips_sortieren(werte: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Reihenfolge der weiteren Videos: von Hand Eingetragenes zuerst, dann Deutsch, unklar, Englisch (sonst wie
    bisher). Eine Pressekonferenz gibt es je Spiel nur einmal – die englische Fassung fällt weg, sobald eine deutsche
    da ist (nicht bei Interviews, nie bei von Hand Eingetragenem)."""
    aus = sorted(werte, key=lambda c: (0 if c.get("herkunft") == "manuell" else 1, SPRACH_RANG.get(clip_sprache(c), 1)))
    for art in ("pk_nach", "pk_vor"):
        if any(c.get("art") == art and clip_sprache(c) == "de" for c in aus):
            aus = [c for c in aus if not (c.get("art") == art and clip_sprache(c) == "en"
                                          and c.get("herkunft") != "manuell")]
    return aus


def highlight_finden(videos: list[dict[str, Any]], spiel: dict[str, Any], abgelehnt: Any = ()
                     ) -> dict[str, Any] | None:
    """Offizielles Zusammenfassungs-Video zum Spiel: BVB und Gegner im Titel, „Highlights“/„Zusammenfassung“, nach
    dem Anpfiff veröffentlicht, nicht ausgeblendet. Deutschsprachiges hat Vorrang, sonst die Reihenfolge der Kanäle."""
    anpfiff = zeit(spiel.get("anpfiff"))
    if not anpfiff:
        return None
    gegner = spiel.get("gegner") or ""
    gesperrt = set(abgelehnt or ())
    treffer: list[dict[str, Any]] = []
    for v in videos:
        if video_schluessel(v.get("url")) in gesperrt:
            continue
        t = v.get("titel") or ""
        tl = _grund(t)
        if not any(w in t.lower() for w in _HIGHLIGHT_WOERTER):
            continue
        if not ("dortmund" in tl or "bvb" in tl.split()):
            continue
        g_teile = teile(gegner) - _MEHRDEUTIG or teile(gegner)
        if not any(g in tl.split() for g in g_teile):
            continue
        veroeff = zeit(v.get("datum"))
        if veroeff and not (anpfiff + timedelta(minutes=60) <= veroeff <= anpfiff + timedelta(days=4)):
            continue
        treffer.append(v)
    return min(treffer, key=lambda v: SPRACH_RANG.get(clip_sprache(v), 1)) if treffer else None


def youtube_id(url: str) -> str:
    m = re.search(r"(?:v=|youtu\.be/|/embed/|/shorts/)([A-Za-z0-9_-]{11})", url or "")
    return m.group(1) if m else ""


def video_erlaubt(url: Any) -> bool:
    """Nur frei abrufbare Seiten (siehe VIDEO_SEITEN) – keine mit Login oder Abo wie sport.sky.de."""
    u = link(url, nur_https=True)
    if not u:
        return False
    host = (urlparse(u).hostname or "").lower()
    return any(host == s or host.endswith("." + s) for s in VIDEO_SEITEN)


def video_schluessel(url: Any) -> str:
    """Vergleichswert eines Videos: YouTube-Kennung oder die Adresse ohne Anker und Schrägstrich am Ende."""
    u = text(url, 2000)
    yid = youtube_id(u)
    return f"yt:{yid}" if yid else u.split("#")[0].rstrip("/").lower()


def video_normal(url: Any) -> str:
    """YouTube-Links (auch youtu.be/…?si=…) einheitlich als watch?v=…; andere https-Adressen unverändert."""
    u = link(url, nur_https=True)
    yid = youtube_id(u) if u else ""
    return f"https://www.youtube.com/watch?v={yid}" if yid else u


def video_daten_pruefen(v: Any, fehler: list[str], feld: str) -> dict[str, Any] | None:
    """Ein Video aus der Recherche: frei abrufbare Seite, Titel, Quelle, Datum (einbettbar prüft der Kern)."""
    if not isinstance(v, dict):
        fehler.append(f"{feld}: Objekt mit url nötig")
        return None
    if not link(v.get("url"), nur_https=True):
        fehler.append(f"{feld}: url muss mit https:// beginnen")
        return None
    if not video_erlaubt(v.get("url")):
        fehler.append(f"{feld}: nur frei abrufbare Seiten (YouTube-Kanal eines Senders oder Vereins, zdf.de, "
                      "sportschau.de, ardmediathek.de, bundesliga.com) – keine mit Login oder Abo")
        return None
    return {"url": video_normal(v.get("url")), "titel": text(v.get("titel"), 160), "quelle": text(v.get("quelle"), 60),
            "datum": iso(zeit(v.get("datum"))) or ""}


def clips_pruefen(liste: Any, fehler: list[str], feld: str) -> list[dict[str, Any]]:
    """Weitere Videos eines Spiels: Interviews, Pressekonferenz nach bzw. vor dem Spiel."""
    aus = []
    for c in (liste if isinstance(liste, list) else [])[:MAX_CLIPS]:
        art = text((c or {}).get("art") if isinstance(c, dict) else "", 20).lower()
        if art not in CLIP_ARTEN:
            fehler.append(f"{feld}: art muss {', '.join(CLIP_ARTEN)} sein")
            continue
        v = video_daten_pruefen(c, fehler, feld)
        if v:
            aus.append({"art": art, **v})
    return aus


def clips_vereinen(alt: list[dict[str, Any]] | None, neu: list[dict[str, Any]], gesperrt: Any = ()
                   ) -> list[dict[str, Any]]:
    """Weitere Videos zusammenführen: gleiche Videos einmal (Neues ergänzt Leeres), Ausgeblendetes nie,
    höchstens MAX_CLIPS – von Hand Eingetragenes bleibt zuerst erhalten."""
    gesperrt = set(gesperrt or ())
    aus: dict[str, dict[str, Any]] = {}
    for c in [*(alt or []), *(neu or [])]:
        if not isinstance(c, dict) or not c.get("url"):
            continue
        sch = video_schluessel(c["url"])
        if sch in gesperrt:
            continue
        if sch in aus:
            vorher = aus[sch]
            aus[sch] = {**c, **{k: v for k, v in vorher.items() if v not in (None, "", [], {})}}
            if c.get("herkunft") == "manuell":  # von Hand gewählte Rubrik gilt
                aus[sch]["art"] = c.get("art") or vorher.get("art")
        else:
            aus[sch] = dict(c)
    return clips_sortieren(list(aus.values()))[:MAX_CLIPS]


def video_neu_zeit(videos: Any, bisher: Any) -> str:
    """Zeitpunkt der letzten Hinzufügung: die neueste Hinzufügezeit aller Videos, nie früher als bisher – wird das
    neueste Video ausgeblendet, bekommt kein älteres die NEU-Markierung zurück."""
    zeiten = [z for z in (zeit(v.get("hinzugefuegt")) for v in videos or [] if isinstance(v, dict)) if z]
    alt = zeit(bisher)
    return iso(max([*zeiten, *([alt] if alt else [])], default=None)) or ""


def video_mit_neu(v: dict[str, Any], neu_zeit: Any, jetzt: datetime) -> dict[str, Any]:
    """Kopie eines Videos für die Ansicht. „neu“ trägt nur das zuletzt hinzugefügte Video (bzw. die im selben Moment
    hinzugefügten), höchstens VIDEO_NEU_TAGE lang; kommt ein neueres dazu, verliert es die Markierung. Die
    Hinzufügezeit selbst bleibt immer stehen."""
    aus = dict(v)
    h, n = zeit(v.get("hinzugefuegt")), zeit(neu_zeit)
    bis = n + timedelta(days=VIDEO_NEU_TAGE) if n else None
    aus["neu"] = bool(h and bis and h == n and jetzt < bis)
    aus["neu_bis"] = iso(bis) if aus["neu"] else ""
    return aus


_PK_WOERTER = ("pressekonferenz", "press conference", " pk ", "pk:", "pk |", "pk-", "pk vor", "pk nach",
               "trainer zum spiel", "die trainer")
_INTERVIEW_WOERTER = ("stimmen", "interview", "reaktion", "mixed zone", "das sagen", "nach dem spiel", "o-töne")


def clip_art_raten(titel: str, beschreibung: str, datum: datetime | None, anpfiff: datetime) -> str:
    """Rubrik eines gefundenen Videos: Pressekonferenz vor/nach dem Spiel oder Interview – sonst "".
    Zusammenfassungen (Highlights) gehören nicht dazu – die sucht highlight_finden."""
    t, b = f" {titel} ".lower(), f" {beschreibung} ".lower()
    if any(w in t for w in _HIGHLIGHT_WOERTER):
        return ""
    if any(w in t for w in _PK_WOERTER) or any(w in b for w in ("pressekonferenz", "press conference")):
        return "pk_vor" if datum and datum < anpfiff else "pk_nach"
    if datum and datum > anpfiff and (any(w in t for w in _INTERVIEW_WOERTER)
                                      or any(w in b for w in ("stimmen", "interview", "mixed zone"))):
        return "interview"
    return ""


def clips_finden(videos: list[dict[str, Any]], spiel: dict[str, Any], abgelehnt: Any = (), nur_vor: bool = False
                 ) -> list[dict[str, Any]]:
    """Interviews und Pressekonferenzen zum Spiel in den Videos der offiziellen Kanäle: BVB und Gegner in Titel
    oder Beschreibung, passende Zeit (vor dem Spiel: bis PK_VOR_TAGE Tage vorher, danach: bis 4 Tage). Je Rubrik
    höchstens 2, deutschsprachige zuerst; gibt es eine deutsche Pressekonferenz, entfällt die englische Fassung."""
    anpfiff = zeit(spiel.get("anpfiff"))
    if not anpfiff:
        return []
    gegner = spiel.get("gegner") or ""
    g_teile = teile(gegner) - _MEHRDEUTIG or teile(gegner)
    gesperrt = set(abgelehnt or ())
    aus: list[dict[str, Any]] = []
    for v in videos:
        if video_schluessel(v.get("url")) in gesperrt or any(a["url"] == v.get("url") for a in aus):
            continue
        titel, beschreibung = v.get("titel") or "", v.get("beschreibung") or ""
        tl = _grund(f"{titel} {beschreibung}")
        kanal = _grund(v.get("quelle") or "")
        bvb = "dortmund" in tl or "bvb" in tl.split() or "dortmund" in kanal or "bvb" in kanal.split()
        if not bvb or not any(g in tl.split() for g in g_teile):
            continue
        veroeff = zeit(v.get("datum"))
        if not veroeff:
            continue
        if nur_vor and not (anpfiff - timedelta(days=PK_VOR_TAGE) <= veroeff < anpfiff):
            continue
        if not nur_vor and not (anpfiff - timedelta(days=PK_VOR_TAGE) <= veroeff <= anpfiff + timedelta(days=4)):
            continue
        art = clip_art_raten(titel, beschreibung, veroeff, anpfiff)
        if not art or (nur_vor and art != "pk_vor"):
            continue
        aus.append({"art": art, "url": v["url"], "titel": text(titel, 160), "quelle": v.get("quelle") or "",
                    "datum": v.get("datum") or "", "herkunft": "youtube", "sprache": sprache_raten(titel, beschreibung)})
    aus = clips_sortieren(aus)
    return [c for i, c in enumerate(aus) if sum(1 for x in aus[:i] if x["art"] == c["art"]) < 2]


# ---------------------------------------------------------------- Was soll Claude recherchieren?

def tagesumfang(zustand: dict[str, Any], jetzt: datetime, alles: bool = False) -> dict[str, Any]:
    """Was die tägliche Recherche heute umfasst (ab 1.11.0). spiele_alle: ganzer Spielplan mit Sendern (einmal pro
    Woche), sonst nur spiele (die nächsten TAG_SPIELE). kader: „voll“ nach einem Spiel, sonst „gesundheit“.
    transfers: im Transferfenster täglich, sonst einmal pro Woche."""
    staende = zustand.get("recherche_stand") or {}

    def alt(*namen: str) -> bool:
        z = next((x for x in (zeit(staende.get(n)) for n in namen) if x), None)
        return z is None or jetzt - z >= timedelta(hours=WOCHE_STUNDEN)

    spiele = zustand.get("spiele") or []
    kommend = [s for s in spiele if spiel_zustand(s, jetzt) != "beendet"]
    _, letztes = naechstes_und_letztes(spiele, jetzt)
    kader_stand = zeit(staende.get("kader"))
    anpfiff = zeit((letztes or {}).get("anpfiff"))
    gespielt = bool(anpfiff and (kader_stand is None or anpfiff + SPIELDAUER > kader_stand))
    spiele_alle = alles or not kommend or alt("spiele_alle", "spiele")
    return {
        "spiele_alle": spiele_alle, "spiele": [] if spiele_alle else [s["key"] for s in kommend[:TAG_SPIELE]],
        "kader": "voll" if alles or kader_stand is None or not zustand.get("kader_da") or gespielt else "gesundheit",
        "transfers": alles or lokal(jetzt).month in TRANSFER_MONATE or alt("transfers"),
    }


def umfang_text(u: dict[str, Any]) -> str:
    return ", ".join(["alle Spiele mit Sendern" if u["spiele_alle"] else f"Sender der nächsten {len(u['spiele'])} Spiele",
                      "ganzer Kader mit Zahlen" if u["kader"] == "voll" else "Verletzte und Gesperrte",
                      *(["Transfers"] if u["transfers"] else []), "wichtigste News"])


def offene_aufgaben(zustand: dict[str, Any], jetzt: datetime) -> list[dict[str, Any]]:
    """Aufgaben für die Claude-Recherche. zustand: spiele (vereint, mit tv_quelle), berichte, recherche_stand,
    letzter_tageslauf."""
    aufgaben: list[dict[str, Any]] = []
    letzter = zeit(zustand.get("letzter_tageslauf"))
    if not letzter or jetzt - letzter >= timedelta(hours=TAGESRECHERCHE_STUNDEN):
        umfang = tagesumfang(zustand, jetzt)
        aufgaben.append({"art": "tag", "grund": f"Tägliche Recherche: {umfang_text(umfang)}", "umfang": umfang})
    spiele = zustand.get("spiele") or []
    naechstes, letztes = naechstes_und_letztes(spiele, jetzt)
    if naechstes and not any(a["art"] == "tag" for a in aufgaben):
        anpfiff = zeit(naechstes.get("anpfiff"))
        tv_stand = zeit(naechstes.get("tv_stand"))
        bald = anpfiff and anpfiff - jetzt <= timedelta(hours=36)
        if bald and (not naechstes.get("tv") or not str(naechstes.get("tv_quelle") or "").strip()
                     or not tv_stand or jetzt - tv_stand > timedelta(hours=12)):
            aufgaben.append({"art": "tv", "key": naechstes["key"],
                             "grund": "Nächstes Spiel in weniger als 36 Stunden – Sender und Sendebeginn prüfen"})
    if letztes:
        anpfiff = zeit(letztes.get("anpfiff"))
        ende = anpfiff + SPIELDAUER if anpfiff else None
        if ende and timedelta(minutes=45) <= jetzt - ende <= timedelta(hours=NACHBEREITUNG_STUNDEN):
            b = (zustand.get("berichte") or {}).get(letztes["key"]) or {}
            noten = [n for n in b.get("noten") or [] if isinstance(n, dict)]
            # Gibt es erst Bewertungen (0–10), sucht die Aufgabe noch einen Tag lang nach den kicker-Noten
            kicker_da = any(n.get("note") is not None for n in noten)
            noten_da = bool(noten) and (kicker_da or jetzt - ende > timedelta(hours=KICKER_NOTEN_STUNDEN))
            # Video: bis zum Ende des Fensters (3 Tage) oder bis eines gefunden ist – bei jedem Lauf
            fehlt = [n for n, da in (("noten", noten_da), ("bester_spieler", b.get("bester_spieler")),
                                     ("video", b.get("video") or zustand.get("video_gefunden")),
                                     ("bericht", b.get("bericht"))) if not da]
            if fehlt:
                aufgaben.append({"art": "nachbereitung", "key": letztes["key"], "fehlt": fehlt,
                                 "suche_bis": iso(ende + timedelta(hours=NACHBEREITUNG_STUNDEN)),
                                 "grund": f"Spiel gegen {letztes.get('gegner')} nachbereiten: {', '.join(fehlt)}"})
    return aufgaben


def nachbereitung_bis(spiel: dict[str, Any] | None) -> str | None:
    """Bis wann nach einem Spiel Video, Noten und Bericht gesucht werden (Abpfiff grob + 3 Tage)."""
    anpfiff = zeit((spiel or {}).get("anpfiff"))
    return iso(anpfiff + SPIELDAUER + timedelta(hours=NACHBEREITUNG_STUNDEN)) if anpfiff else None


# ---------------------------------------------------------------- Protokoll der Claude-Läufe
#
# Ein Lauf der Claude-Aufgabe ruft offene_recherche (Beginn), dann recherche_speichern (ein- oder mehrmals) und zum
# Schluss recherche_speichern mit „lauf“ (Abschlussmeldung: Ergebnistext und was nicht ging). Bis dahin sammelt
# „lauf_offen“, was gespeichert wurde; daraus wird ein Eintrag im Protokoll (neuester zuerst).


def _lauf_eintrag(offen: dict[str, Any], jetzt: datetime, lauf: dict[str, Any] | None = None) -> dict[str, Any]:
    """Ein Lauf im Protokoll. lauf = Abschlussmeldung der Aufgabe (text, fehler); ohne sie ist er nicht fertig."""
    return {"beginn": offen.get("beginn") or iso(jetzt),
            "zeit": iso(jetzt) if lauf is not None else offen.get("zuletzt") or offen.get("beginn") or iso(jetzt),
            "aufgaben": list(offen.get("aufgaben") or []), "offen": list(offen.get("offen") or []),
            "teile": list(offen.get("teile") or []), "probleme": list(offen.get("probleme") or []),
            "text": text((lauf or {}).get("text"), 600), "fehler": text((lauf or {}).get("fehler"), 800),
            "abschluss": lauf is not None}


def _lauf_frisch(offen: dict[str, Any], jetzt: datetime) -> bool:
    z = zeit(offen.get("zuletzt") or offen.get("beginn"))
    return bool(z and jetzt - z <= timedelta(hours=LAUF_PAUSE_STUNDEN))


def _protokoll_mit(protokoll: Any, offen: Any, jetzt: datetime) -> tuple[list[dict[str, Any]], dict[str, Any] | None]:
    """Gespeichertes Protokoll – ein Lauf, der seit LAUF_PAUSE_STUNDEN nichts gemeldet hat, kommt ohne Abschluss
    hinein (abgebrochen)."""
    liste = [e for e in protokoll or [] if isinstance(e, dict)]
    if not isinstance(offen, dict):
        return liste, None
    if _lauf_frisch(offen, jetzt):
        return liste, offen
    return [_lauf_eintrag(offen, jetzt), *liste], None


def protokoll_beginn(protokoll: Any, offen: Any, aufgaben: list[dict[str, Any]], jetzt: datetime
                     ) -> tuple[list[dict[str, Any]], dict[str, Any] | None]:
    """offene_recherche: Ist etwas offen, beginnt ein Lauf (gemerkt wird, was offen ist). Sonst endet der Lauf
    sofort – aufeinanderfolgende solche Läufe stehen als ein Eintrag mit Anzahl im Protokoll."""
    liste, offen = _protokoll_mit(protokoll, offen, jetzt)
    if aufgaben:
        neu = dict(offen or {"beginn": iso(jetzt)})
        neu["zuletzt"] = iso(jetzt)
        if not neu.get("offen"):
            neu["offen"] = [text(a.get("grund") or a.get("art"), 160) for a in aufgaben if isinstance(a, dict)][:6]
        return liste[:MAX_PROTOKOLL], neu
    if liste and liste[0].get("leer"):
        liste[0] = {**liste[0], "zeit": iso(jetzt), "anzahl": (zahl(liste[0].get("anzahl"), 1) or 1) + 1}
    else:
        liste.insert(0, {"leer": True, "beginn": iso(jetzt), "zeit": iso(jetzt), "anzahl": 1})
    return liste[:MAX_PROTOKOLL], offen


def protokoll_speichern(protokoll: Any, offen: Any, aufgabe: str, teile: list[str], probleme: list[str],
                        lauf: dict[str, Any] | None, jetzt: datetime
                        ) -> tuple[list[dict[str, Any]], dict[str, Any] | None]:
    """recherche_speichern: Gespeichertes und Fehler zum laufenden Lauf sammeln. Mit der Abschlussmeldung (lauf)
    wird daraus ein Eintrag im Protokoll – Datum und Uhrzeit, Ergebnistext, was nicht ging."""
    liste, offen = _protokoll_mit(protokoll, offen, jetzt)
    neu = dict(offen or {"beginn": iso(jetzt)})
    neu["zuletzt"] = iso(jetzt)
    if aufgabe:
        neu["aufgaben"] = list(dict.fromkeys([*(neu.get("aufgaben") or []), aufgabe]))
    neu["teile"] = list(dict.fromkeys([*(neu.get("teile") or []), *teile]))
    neu["probleme"] = list(dict.fromkeys([*(neu.get("probleme") or []), *(text(p, 200) for p in probleme)]))[:6]
    if lauf is None:
        return liste[:MAX_PROTOKOLL], neu
    return [_lauf_eintrag(neu, jetzt, lauf), *liste][:MAX_PROTOKOLL], None


def protokoll_ansicht(protokoll: Any, offen: Any, jetzt: datetime) -> list[dict[str, Any]]:
    """Protokoll für die Karte, neuester Eintrag zuerst. Ein Lauf, der noch arbeitet, steht oben („läuft“); einer,
    der sich nicht mehr meldet, als abgebrochen."""
    liste = [e for e in protokoll or [] if isinstance(e, dict)]
    if isinstance(offen, dict):
        liste.insert(0, {**_lauf_eintrag(offen, jetzt), "laeuft": _lauf_frisch(offen, jetzt)})
    return liste[:MAX_PROTOKOLL]


# ---------------------------------------------------------------- Sofort-Start der geplanten Claude-Aufgabe

_ROUTINE_URL = re.compile(
    r"^(?:https://api\.anthropic\.com/v1/claude_code/routines/)?(trig_[A-Za-z0-9]{8,64})(?:/fire)?/?$")
_ROUTINE_IN_ADRESSE = re.compile(r"(trig_[A-Za-z0-9]{8,64})")


def token_sauber(wert: Any) -> str | None:
    """Gültig aussehender Token der Routine-Schnittstelle (sk-ant-…) oder None."""
    t = str(wert or "").strip()
    return t if re.fullmatch(r"sk-ant-[A-Za-z0-9_\-]{20,400}", t) else None


def routine_url(wert: Any) -> str | None:
    """Startadresse der geplanten Aufgabe aus der ganzen Adresse oder nur der Kennung trig_… – oder None."""
    m = _ROUTINE_URL.match(str(wert or "").strip())
    return f"https://api.anthropic.com/v1/claude_code/routines/{m.group(1)}/fire" if m else None


def routine_eingabe(wert: Any) -> str | None:
    """Adresse aus der Eingabe: Startadresse, nur ``trig_…`` oder eine kopierte Seite wie
    ``https://claude.ai/code/routines/trig_…``. Leer → "", ungültig → None."""
    s = str(wert or "").strip()
    if not s:
        return ""
    url = routine_url(s)
    if url:
        return url
    if s.startswith("https://"):
        treffer = _ROUTINE_IN_ADRESSE.search(s)
        if treffer:
            return routine_url(treffer.group(1))
    return None


def starts_stunde(starts: Any, jetzt: datetime) -> list[str]:
    """Sofort-Starts der letzten Stunde (ISO-Zeiten), älteste zuerst."""
    aus = []
    for st in starts or []:
        z = zeit(st)
        if z and timedelta(0) <= jetzt - z < timedelta(hours=1):
            aus.append(iso(z))
    return sorted(aus)[-SOFORT_MAX_STUNDE * 2:]


def sofort_fehlertext(antwort: dict[str, Any]) -> str:
    """Verständlicher Text zu einer abgelehnten Startanfrage."""
    st = int(antwort.get("status") or 0)
    msg = text(antwort.get("meldung"), 160)
    if st == 401:
        return "Der Token wurde abgelehnt (ungültig oder inzwischen neu erzeugt) – bitte in den Einstellungen neu eintragen."
    if st == 403:
        return "Kein Zugriff auf die geplante Aufgabe (Abo oder „Claude Code im Web“ prüfen)."
    if st == 404:
        return "Die geplante Aufgabe wurde nicht gefunden – Adresse in den Einstellungen prüfen."
    if st == 429:
        return "Zu viele Starts in kurzer Zeit – die Recherche kommt beim nächsten planmäßigen Lauf dran."
    if st == 400:
        return "Start abgelehnt" + (f" ({msg})" if msg else "") + " – ist die geplante Aufgabe pausiert?"
    if st >= 500:
        return f"Claude ist gerade nicht erreichbar (HTTP {st}) – die Recherche kommt beim nächsten Lauf dran."
    return "Start fehlgeschlagen" + (f": {msg}" if msg else "") + " – die Recherche kommt beim nächsten Lauf dran."


# ---------------------------------------------------------------- Lesestand (Zähler an „News“ und „Letztes Spiel“)


def news_id(n: dict[str, Any], wichtig: bool = False) -> str:
    """Kennung einer Meldung. „Das Wichtigste“ hat eigene (nach dem Link – die Claude-Aufgabe formuliert Titel neu)."""
    if wichtig:
        return f"w:{n.get('link') or _titel_schluessel(str(n.get('titel') or ''))}"
    return f"n:{_titel_schluessel(str(n.get('titel') or ''))}"


def ist_ungelesen(kennung: str, datum: Any, gelesen: dict[str, Any]) -> bool:
    """Neu ist, was nicht abgehakt und nicht älter als der Beginn des Lesestands ist."""
    d, seit = zeit(datum), zeit(gelesen.get("seit"))
    return kennung not in (gelesen.get("ids") or {}) and bool(d) and (seit is None or d >= seit)


def spiel_elemente(e: dict[str, Any], gelesen: dict[str, Any]) -> tuple[dict[str, str], list[str]]:
    """Was zu einem beendeten Spiel da ist: ({Teil: Kennung}, [ungelesene Kennungen]). Videos bekommen ihre Kennung als
    „gid“; sie hängt am Video, nicht an der Rubrik. Kommen nach reinen Bewertungen die kicker-Noten dazu, sind die
    Noten wieder neu. Ergebnis, Statistik und Aufstellung sofort nach Abpfiff zählen nicht bei Spielen, die vor dem
    Beginn des Lesestands lagen."""
    bericht, live = e.get("bericht") or {}, e.get("live") or {}
    noten = bericht.get("noten") or []
    da = {
        "ergebnis": (e.get("ergebnis") or {}).get("bvb") is not None,
        "noten": bool(noten),
        "statistik": bool(live.get("statistik") or bericht.get("statistik")),
        "aufstellung": bool(live.get("aufstellung")),
        "bericht": bool(bericht.get("bericht")),
    }
    teile = {t: f"s:{e['key']}#{t}" for t, ja in da.items() if ja}
    if any(n.get("note") is not None for n in noten):
        teile["noten"] += "+kicker"
    abgehakt = gelesen.get("ids") or {}
    offen = [k for t, k in teile.items() if (ist_ungelesen(k, e.get("anpfiff"), gelesen)
                                             if t in ("ergebnis", "statistik", "aufstellung") else k not in abgehakt)]
    for v in [e.get("video"), *(e.get("clips") or [])]:
        if v and v.get("url"):
            v["gid"] = f"s:{e['key']}#v:{video_schluessel(v['url'])}"
            if v["gid"] not in abgehakt and v["gid"] not in offen:
                offen.append(v["gid"])
    return teile, offen
