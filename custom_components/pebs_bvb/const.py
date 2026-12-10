"""Konstanten für peBs BVB-Infos."""

from __future__ import annotations

DOMAIN = "pebs_bvb"
NAME = "peBs BVB-Infos"
VERSION = "1.0.2"

SPEICHER_SCHLUESSEL = "pebs_bvb.daten"
SPEICHER_VERSION = 1

STATIC_URL = "/pebs_bvb_dateien"
KARTE_DATEI = "pebs-bvb-karte.js"
KARTE_URL = f"{STATIC_URL}/{KARTE_DATEI}?v={VERSION}"

SIGNAL_NEU = f"{DOMAIN}_neu"
WS_DATEN = f"{DOMAIN}/daten"
WS_ABO = f"{DOMAIN}/abonnieren"

# Dienste
DIENST_ANWEISUNG = "anweisung"
DIENST_OFFENE_RECHERCHE = "offene_recherche"
DIENST_RECHERCHE_SPEICHERN = "recherche_speichern"
DIENST_AKTUALISIEREN = "aktualisieren"
DIENST_EINSTELLUNGEN = "einstellungen"
NUR_ANTWORT = {DIENST_ANWEISUNG, DIENST_OFFENE_RECHERCHE}
NUR_ADMIN = {DIENST_RECHERCHE_SPEICHERN, DIENST_EINSTELLUNGEN}

# Verein
BVB_NAME = "Borussia Dortmund"
BVB_OPENLIGA_ID = 7
BVB_ESPN_ID = "124"
BVB_WEBSEITE = "https://www.bvb.de"
BVB_STADION = "Signal Iduna Park"
BVB_ORT = "Dortmund"

# Quellen ohne Schlüssel
OPENLIGA_URL = "https://api.openligadb.de"
ESPN_URL = "https://site.api.espn.com/apis/site/v2/sports/soccer"
ESPN_LIGEN = {
    "Bundesliga": "ger.1",
    "Champions League": "uefa.champions",
    "Europa League": "uefa.europa",
    "Conference League": "uefa.europa.conf",
    "DFB-Pokal": "ger.dfb_pokal",
    "Supercup": "ger.super_cup",
    "Testspiel": "club.friendly",
}
YOUTUBE_RSS = "https://www.youtube.com/feeds/videos.xml?channel_id={kanal}"

NEWS_QUELLEN = [
    {"id": "bvb", "name": "BVB (offiziell)", "offiziell": True,
     "url": "https://news.google.com/rss/search?q=site%3Abvb.de%20when%3A30d&hl=de&gl=DE&ceid=DE%3Ade"},
    {"id": "kicker", "name": "kicker", "offiziell": False,
     "url": "https://newsfeed.kicker.de/team/borussia-dortmund"},
    {"id": "medien", "name": "Medien", "offiziell": False,
     "url": "https://news.google.com/rss/search?q=%22Borussia%20Dortmund%22%20OR%20BVB%20when%3A7d"
            "&hl=de&gl=DE&ceid=DE%3Ade"},
]
NEWS_MAX = 120

# Zeiten (Sekunden)
TAKT = 60  # alle 60 s prüft der Kern, was fällig ist
ABSTAND_SPIELPLAN = 30 * 60
ABSTAND_SPIELPLAN_SPIELTAG = 5 * 60
ABSTAND_NEWS = 30 * 60
ABSTAND_LIVE = 60
ABSTAND_VIDEO = 10 * 60
ABSTAND_FEHLER = 10 * 60
LIVE_VORLAUF_MIN = 30  # so lange vor dem Anpfiff beginnt die Live-Abfrage
LIVE_DAUER_MIN = 200  # so lange nach dem Anpfiff (Verlängerung, Elfmeterschießen) höchstens
VIDEO_SUCHE_STUNDEN = 48
TAGESRECHERCHE_STUNDEN = 20
NACHBEREITUNG_STUNDEN = 48

# Abos: Was zählt als „kann ich sehen“?
ABOS = {
    "free_tv": "Free-TV (ARD, ZDF, Sat.1, RTL, Joyn …)",
    "prime": "Amazon Prime Video",
    "sky": "Sky / WOW",
    "dazn": "DAZN",
    "magenta": "MagentaTV",
    "rtlplus": "RTL+",
}
STANDARD_ABOS = ["free_tv", "prime"]

# Grenzen für Daten aus der Recherche
MAX_SPIELE = 24
MAX_KADER = 45
MAX_TRANSFERS = 60
MAX_NOTEN = 30
MAX_TABELLE = 40
MAX_TORJAEGER = 40
MAX_BERICHTE = 12
MAX_TEXT = 600
