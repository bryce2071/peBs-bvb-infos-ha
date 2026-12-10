"""Wo läuft das Spiel? Schätzung nach den deutschen TV-Rechten – nur solange die Recherche nichts Genaueres weiß.

Stand der Rechte: Bundesliga 2025/26–2028/29 (Sky: Freitag, Samstag einzeln und 18:30 Uhr, englische Wochen; DAZN:
Samstagskonferenz und Sonntag; Sat.1: Eröffnungsspiel und die Freitagsspiele rund um die Winterpause), Champions
League 2024/25–2026/27 (DAZN; Prime Video ein Dienstagsspiel je Spieltag; Finale im ZDF), DFB-Pokal (Sky, ausgewählte
Spiele bei ARD/ZDF). Alles hier ist eine Schätzung („sicher“: False) – die Karte schreibt „vermutlich“ dazu.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from .logik import iso, lokal, zeit


def _eintrag(sender: str, art: str, anpfiff: datetime, vorlauf_min: int | None, hinweis: str = "", *,
             live: bool = True, moeglich: list[str] | None = None, beginn: datetime | None = None) -> dict[str, Any]:
    if beginn is None and vorlauf_min is not None:
        beginn = anpfiff - timedelta(minutes=vorlauf_min)
    return {"sender": sender, "art": art, "live": live, "beginn": iso(beginn), "hinweis": hinweis,
            "moeglich": moeglich or [], "sicher": False}


def _am(anpfiff: datetime, stunde: int, minute: int = 0) -> datetime:
    l = lokal(anpfiff)
    return l.replace(hour=stunde, minute=minute, second=0, microsecond=0)


def _rund_um_winterpause(l: datetime) -> bool:
    return (l.month == 12 and l.day >= 10) or (l.month == 1 and l.day <= 20)


def schaetzen(spiel: dict[str, Any]) -> list[dict[str, Any]]:
    anpfiff = zeit(spiel.get("anpfiff"))
    if not anpfiff:
        return []
    l = lokal(anpfiff)
    wt, hm = l.weekday(), l.strftime("%H:%M")
    saison = l.year if l.month >= 7 else l.year - 1
    wb = spiel.get("wettbewerb") or ""
    runde = str(spiel.get("runde") or "").lower()
    tv: list[dict[str, Any]] = []
    if wb == "Bundesliga" and 2025 <= saison <= 2028:
        spieltag = spiel.get("spieltag")
        if wt == 4:
            tv.append(_eintrag("Sky / WOW", "sky", anpfiff, 45))
            if spieltag == 1 or _rund_um_winterpause(l):
                tv.append(_eintrag("Sat.1 / Joyn", "free", anpfiff, 40,
                                   "Sat.1 zeigt das Eröffnungsspiel und die Freitagsspiele rund um die Winterpause"))
            tv.append(_eintrag("ARD (Zusammenfassung)", "highlights", anpfiff, None, live=False,
                               beginn=_am(anpfiff, 23, 0)))
        elif wt == 5:
            if hm == "15:30":
                tv.append(_eintrag("Sky / WOW (Einzelspiel)", "sky", anpfiff, None, beginn=_am(anpfiff, 14, 0)))
                tv.append(_eintrag("DAZN (Konferenz)", "dazn", anpfiff, 15))
                tv.append(_eintrag("Sportschau, Das Erste (Zusammenfassung)", "highlights", anpfiff, None, live=False,
                                   beginn=_am(anpfiff, 18, 30)))
            else:
                tv.append(_eintrag("Sky / WOW", "sky", anpfiff, 60))
                tv.append(_eintrag("Das aktuelle Sportstudio, ZDF (Zusammenfassung)", "highlights", anpfiff, None,
                                   live=False, beginn=_am(anpfiff, 23, 0)))
        elif wt == 6:
            tv.append(_eintrag("DAZN", "dazn", anpfiff, 30))
            tv.append(_eintrag("ARD (Zusammenfassung)", "highlights", anpfiff, None, live=False,
                               beginn=_am(anpfiff, 21, 15)))
        else:
            tv.append(_eintrag("Sky / WOW (Einzelspiel)", "sky", anpfiff, 45))
            tv.append(_eintrag("DAZN (Konferenz)", "dazn", anpfiff, 15))
        tv.append(_eintrag("Sportschau-App / ARD Audiothek (Radio)", "audio", anpfiff, 0, live=False,
                           hinweis="Live-Audio, kostenlos"))
    elif wb == "Champions League" and 2024 <= saison <= 2026:
        if "finale" in runde and not any(w in runde for w in ("halb", "viertel", "achtel")):
            tv.append(_eintrag("ZDF", "free", anpfiff, 75))
            tv.append(_eintrag("DAZN", "dazn", anpfiff, 75))
        elif wt == 1:
            tv.append(_eintrag("Prime Video oder DAZN", "unklar", anpfiff, 60,
                               "Prime Video zeigt je Spieltag ein Dienstagsspiel, alle anderen laufen bei DAZN",
                               moeglich=["prime", "dazn"]))
        else:
            tv.append(_eintrag("DAZN", "dazn", anpfiff, 45))
    elif wb in ("Europa League", "Conference League") and 2024 <= saison <= 2026:
        tv.append(_eintrag("RTL+", "rtlplus", anpfiff, 30))
        tv.append(_eintrag("RTL / Nitro (ausgewählte Spiele)", "unklar", anpfiff, 30, moeglich=["free"]))
    elif wb == "DFB-Pokal":
        tv.append(_eintrag("Sky / WOW", "sky", anpfiff, 45))
        tv.append(_eintrag("ARD oder ZDF (ausgewählte Spiele)", "unklar", anpfiff, 30, moeglich=["free"]))
    elif wb == "Supercup":
        tv.append(_eintrag("Sat.1 / Joyn", "free", anpfiff, 45))
        tv.append(_eintrag("Sky / WOW", "sky", anpfiff, 45))
    if wb in ("Bundesliga", "DFB-Pokal", "Champions League", "Supercup", "Europa League", "Conference League"):
        tv.append(_eintrag("BVB-Netradio", "audio", anpfiff, 0, live=False, hinweis="Live-Audio, kostenlos"))
    return tv


def tv_fuer(spiel: dict[str, Any]) -> tuple[list[dict[str, Any]], str]:
    """TV-Angaben eines Spiels: aus der Recherche, sonst geschätzt. Gibt (liste, herkunft) zurück."""
    if spiel.get("tv"):
        return spiel["tv"], "recherche"
    return schaetzen(spiel), "geschaetzt"
