"""Konstanten für peBs BVB-Infos."""

from __future__ import annotations

DOMAIN = "pebs_bvb"
NAME = "peBs BVB-Infos"
VERSION = "1.13.1"

SPEICHER_SCHLUESSEL = "pebs_bvb.daten"
SPEICHER_SOFORT = "pebs_bvb.sofort"  # Token und Adresse der geplanten Aufgabe – getrennt von den Daten
SPEICHER_VERSION = 1

STATIC_URL = "/pebs_bvb_dateien"
KARTE_DATEI = "pebs-bvb-karte.js"
KARTE_URL = f"{STATIC_URL}/{KARTE_DATEI}?v={VERSION}"

SIGNAL_NEU = f"{DOMAIN}_neu"
WS_DATEN = f"{DOMAIN}/daten"
WS_ABO = f"{DOMAIN}/abonnieren"
WS_SOFORT = f"{DOMAIN}/sofort"  # Sofort-Start einrichten (nur Admins, Token nie über Dienste)

# Dienste
DIENST_ANWEISUNG = "anweisung"
DIENST_OFFENE_RECHERCHE = "offene_recherche"
DIENST_RECHERCHE_SPEICHERN = "recherche_speichern"
DIENST_AKTUALISIEREN = "aktualisieren"
DIENST_EINSTELLUNGEN = "einstellungen"
DIENST_VIDEO_AUSBLENDEN = "video_ausblenden"
DIENST_VIDEO_HINZUFUEGEN = "video_hinzufuegen"
DIENST_GELESEN = "gelesen"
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
# Videos nur von frei abrufbaren Seiten – keine mit Login oder Abo (z. B. sport.sky.de, dazn.com, RTL+).
# Ob ein YouTube-Kanal offiziell ist, prüft die Claude-Aufgabe; Falsches blendet „Ausblenden“ in der Karte aus.
VIDEO_SEITEN = ("youtube.com", "youtu.be", "youtube-nocookie.com", "zdf.de", "sportschau.de", "ardmediathek.de",
                "bundesliga.com")
MAX_ABGELEHNT = 60  # ausgeblendete Videos, die nie wieder vorgeschlagen werden
YOUTUBE_OEMBED = "https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3D{id}"
# Videos je Spiel: die Zusammenfassung (eine) und weitere Rubriken (mehrere)
VIDEO_ARTEN = {
    "zusammenfassung": "Spielzusammenfassung / Highlights",
    "interview": "Interviews vom Spiel",
    "pk_nach": "Pressekonferenz nach dem Spiel",
    "pk_vor": "Pressekonferenz vor dem Spiel",
}
CLIP_ARTEN = ("interview", "pk_nach", "pk_vor")
MAX_CLIPS = 8  # weitere Videos je Spiel
MAX_CLIP_SPIELE = 16  # für so viele Spiele werden weitere Videos aufbewahrt
LETZTE_SPIELE = 5  # zur Auswahl im Reiter „Letztes Spiel“
PK_VOR_TAGE = 4  # so lange vor dem Anpfiff sucht die Integration die Pressekonferenz
VIDEO_NEU_TAGE = 7  # so lange trägt das zuletzt hinzugefügte Video in der Karte „NEU“ (immer nur das neueste)

# Protokoll der Claude-Läufe (Karte: Einstellungen → Claude-Aufgabe, zugeklappt)
MAX_PROTOKOLL = 50  # Einträge, neuester zuerst
LAUF_PAUSE_STUNDEN = 2  # so lange ohne Meldung gilt ein Lauf als abgebrochen (ein Lauf dauert sonst Minuten)

# Routine-Schnittstelle von Claude: geplante Aufgabe sofort starten (Knopf „Aktualisieren“)
ROUTINE_BETA = "experimental-cc-routine-2026-04-01"
ANTHROPIC_VERSION = "2023-06-01"
ROUTINEN_SEITE = "https://claude.ai/code/routines"
SOFORT_ABSTAND_MIN = 10  # so lange nach einem Sofort-Start kein weiterer (ein Lauf dauert einige Minuten)
SOFORT_MAX_STUNDE = 6  # eigene Bremse (die Schnittstelle erlaubt mehr)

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

# Lesestand (ab 1.7.0): Zähler an „News“ und „Letztes Spiel“
GELESEN_VORLAUF_STUNDEN = 24  # beim allerersten Start zählen nur Meldungen und Spiele der letzten 24 Stunden als neu
GELESEN_MAX = 2000  # so viele gelesene Einträge werden gemerkt (die ältesten fallen heraus)
GELESEN_RUECK_MIN = 10  # so lange lässt sich das letzte Abhaken rückgängig machen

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
VIDEO_SUCHE_STUNDEN = 72  # so lange nach dem Anpfiff sucht die Integration selbst in den YouTube-Kanälen
TAGESRECHERCHE_STUNDEN = 20
# Kürzere tägliche Recherche (ab 1.11.0): was nicht jeden Tag nötig ist
TAG_SPIELE = 2  # so viele kommende Spiele werden täglich geprüft, alle zusammen nur einmal pro Woche
WOCHE_STUNDEN = 7 * 24 - 12  # etwas Luft, damit der Lauf zur gewohnten Uhrzeit nicht knapp zu früh kommt
TRANSFER_MONATE = {1, 6, 7, 8}  # in diesen Monaten täglich nach Transfers suchen, sonst einmal pro Woche
NACHBEREITUNG_STUNDEN = 72  # so lange nach dem Abpfiff sucht die Claude-Aufgabe Video, Noten und Bericht
KICKER_NOTEN_STUNDEN = 24  # gibt es erst Bewertungen, wird so lange weiter nach den kicker-Noten gesucht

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
