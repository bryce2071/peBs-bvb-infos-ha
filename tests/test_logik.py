"""Reine Logik: Namen, OpenLigaDB, ESPN, Zusammenführen, „Kann ich es sehen?“, Recherche prüfen, News, Videos."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

from conftest import BVB, FCA, GOOGLE_RSS, KICKER_RSS, YOUTUBE_ATOM, espn_spiel, espn_tag, ol_spiel, saison, tabelle, tor

from custom_components.pebs_bvb import logik, tv

JETZT = datetime(2026, 12, 10, 18, 30, tzinfo=UTC)


def test_namen():
    assert logik.ist_bvb("Borussia Dortmund") and logik.ist_bvb("BVB") and logik.ist_bvb("Dortmund")
    assert not logik.ist_bvb("Borussia Mönchengladbach")
    assert logik.gleiches_team("Borussia M'gladbach", "Borussia Mönchengladbach")
    assert logik.gleiches_team("Inter Mailand", "Internazionale")
    assert not logik.gleiches_team("Inter Mailand", "AC Mailand")
    assert logik.gleiches_team("AC Milan", "AC Mailand")
    assert not logik.gleiches_team("Real Madrid", "Atlético Madrid")
    assert not logik.gleiches_team("Manchester City", "Manchester United")
    assert logik.gleiches_team("RasenBallsport Leipzig", "RB Leipzig")
    assert logik.gleiches_team("1. FSV Mainz 05", "Mainz 05")
    assert logik.gleiches_team("FC Bayern", "FC Bayern München")
    assert logik.gleiches_team("Werder", "SV Werder Bremen")
    assert logik.gleiches_team("AEK Athen", "AEK Athens")
    assert logik.gleiches_team("HSV", "Hamburger SV")
    assert not logik.gleiches_team("Bayer 04 Leverkusen", "FC Bayern München")
    assert logik.haupt("FC Augsburg") == "augsburg"
    assert logik.haupt("Internazionale") == logik.haupt("Inter Mailand") == "inter"
    assert logik.spiel_key("2026-12-12T14:30:00Z", "FC Augsburg") == "2026-12-12|augsburg"


def test_zeit():
    assert logik.iso(logik.zeit("2026-12-12T15:30:00+01:00")) == "2026-12-12T14:30:00+00:00"
    assert logik.iso(logik.zeit("2026-12-12T15:30:00")) == "2026-12-12T14:30:00+00:00"  # ohne Zone = deutsch
    assert logik.iso(logik.zeit("2026-12-12T14:30:00Z")) == "2026-12-12T14:30:00+00:00"
    assert logik.zeit("quatsch") is None
    assert logik.zahl("1.234") == 1234 and logik.zahl("12") == 12 and logik.zahl(True) is None
    assert logik.kommazahl("2,5") == 2.5


def test_openliga_spiele():
    spiele = logik.ol_spiele(saison(), 7)
    assert [s["gegner"] for s in spiele] == ["FC Schalke 04", "FC Augsburg", "RB Leipzig", "1. FSV Mainz 05"]
    schalke = spiele[0]
    assert schalke["heimspiel"] is False and schalke["ergebnis"] == {"bvb": 1, "gegner": 0, "halbzeit": "0:1",
                                                                       "status": "beendet"}
    assert schalke["tore"][0]["team"] == "bvb" and schalke["tore"][0]["stand"] == "1:0"
    augsburg = spiele[1]
    assert augsburg["heimspiel"] and augsburg["stadion"] == "Signal Iduna Park" and augsburg["ergebnis"] is None
    assert augsburg["spieltag"] == 13 and augsburg["anpfiff"] == "2026-12-12T14:30:00+00:00"


def test_openliga_live_stand_aus_toren():
    s = ol_spiel(9, "2026-12-12T14:30:00Z", BVB, FCA, 13, tore=[tor(1, 0, 1, 12, "Gast"), tor(2, 1, 1, 55, "Guirassy")])
    erg = logik.ol_spiele([s], 7)[0]["ergebnis"]
    assert erg == {"bvb": 1, "gegner": 1, "halbzeit": "", "status": "laeuft"}


def test_tabelle_und_torschuetzen():
    zeilen = logik.ol_tabelle(tabelle())
    assert zeilen[1]["bvb"] and zeilen[1]["punkte"] == 27 and zeilen[1]["platz"] == 2
    tj = logik.ol_torschuetzen(saison())
    kane = next(t for t in tj if t["name"] == "Kane")
    assert kane["tore"] == 2 and kane["elfmeter"] == 1 and kane["verein"] == "FC Bayern München"
    assert not any(t["name"] == "Müller" for t in tj)  # Eigentor zählt nicht
    guirassy = next(t for t in tj if t["name"] == "Guirassy")
    assert guirassy["bvb"] and guirassy["platz"] == 2


def test_vergleich_openliga():
    roh = [ol_spiel(1, "2026-03-14T14:30:00Z", BVB, FCA, 26, fertig=True, tore=[tor(1, 1, 0, 13, "A"),
                                                                              tor(2, 2, 0, 59, "B")]),
           ol_spiel(2, "2025-03-08T14:30:00Z", BVB, FCA, 25, fertig=True, tore=[tor(3, 0, 1, 23, "C")]),
           ol_spiel(3, "2024-10-26T13:30:00Z", FCA, BVB, 8, fertig=True, tore=[tor(4, 1, 0, 5, "D"),
                                                                             tor(5, 1, 1, 50, "E"),
                                                                             tor(6, 2, 1, 70, "F")])]
    # Nutzer-Ligen in OpenLigaDB wiederholen echte Spiele („Liga17“) oder führen eigene – nicht mitzählen
    doppelt = {**roh[0], "matchID": 91, "leagueName": "Liga17", "leagueShortcut": "liga17", "leagueId": 9001}
    fremd = {**roh[1], "matchID": 92, "matchDateTimeUTC": "2019-05-01T14:30:00Z", "leagueName": "Tipprunde Büro",
             "leagueShortcut": "tipp", "leagueId": 9002}
    v = logik.ol_vergleich([doppelt, fremd, *roh], 7)
    assert (v["spiele"], v["siege"], v["unentschieden"], v["niederlagen"]) == (3, 1, 0, 2)
    assert (v["tore"], v["gegentore"]) == (3, 3)
    assert v["letzte"][0]["datum"] == "2026-03-14" and v["letzte"][0]["ausgang"] == "S"
    assert v["letzte"][0]["wettbewerb"].startswith("1. Fußball-Bundesliga")
    assert v["letzte"][2]["ergebnis"] == "2:1" and v["letzte"][2]["ausgang"] == "N"


def test_espn():
    assert logik.espn_event_finden(espn_tag(), "124")["id"] == "900001"
    assert logik.espn_event_finden(espn_tag(), "124", "Werder Bremen") is None
    live = logik.espn_live(espn_spiel(), "124")
    assert live["zustand"] == "laeuft" and live["stand"] == {"bvb": 1, "gegner": 1}
    assert [e["art"] for e in live["ereignisse"]] == ["tor", "gelb", "tor"]
    assert live["ereignisse"][0]["team"] == "gegner" and live["ereignisse"][2]["elfmeter"]
    ballbesitz = live["statistik"][0]
    assert ballbesitz == {"name": "Ballbesitz", "einheit": "%", "bvb": "61.5", "gegner": "38.5"}
    assert all(s["name"] != "irgendwas" for s in live["statistik"])
    assert live["aufstellung"][0] == {"name": "Serhou Guirassy", "nr": 9, "position": "F", "startelf": True,
                                      "eingewechselt": False, "ausgewechselt": False, "tore": 1, "vorlagen": 0,
                                      "schuesse": 0, "gelb": 0, "rot": 0}
    assert logik.espn_live(espn_spiel("post", "2", "1"), "124")["zustand"] == "beendet"
    pause = espn_spiel()
    pause["header"]["competitions"][0]["status"]["type"].update(name="STATUS_HALFTIME", description="Halftime")
    assert logik.espn_live(pause, "124")["zustand"] == "pause"


def test_spiele_vereinen_und_naechstes():
    auto = logik.ol_spiele(saison(), 7)
    recherche = [
        {"wettbewerb": "Bundesliga", "anpfiff": "2026-12-12T15:30:00+01:00", "heim": "Borussia Dortmund",
         "gast": "FC Augsburg", "gegner": "FC Augsburg", "tv": [{"sender": "Sky", "art": "sky", "live": True}],
         "tv_quelle": "bvb.de", "stadion": "Signal Iduna Park"},
        {"wettbewerb": "Champions League", "anpfiff": "2027-01-19T21:00:00+01:00", "heim": "Aston Villa",
         "gast": "Borussia Dortmund", "gegner": "Aston Villa", "ort": "Birmingham", "land": "England"},
    ]
    spiele = logik.spiele_vereinen(auto, recherche)
    assert len(spiele) == 5
    augsburg = next(s for s in spiele if s["gegner"] == "FC Augsburg")
    assert augsburg["tv"][0]["sender"] == "Sky" and augsburg["quelle"] == "openliga+recherche"
    assert spiele[-1]["gegner"] == "Aston Villa" and spiele[-1]["key"] == "2027-01-19|aston"
    naechstes, letztes = logik.naechstes_und_letztes(spiele, JETZT)
    assert naechstes["gegner"] == "FC Augsburg" and letztes["gegner"] == "FC Schalke 04"
    # Während des Spiels ist es noch das „nächste“
    naechstes, _ = logik.naechstes_und_letztes(spiele, datetime(2026, 12, 12, 15, 0, tzinfo=UTC))
    assert naechstes["gegner"] == "FC Augsburg"
    assert logik.spiel_zustand(naechstes, datetime(2026, 12, 12, 15, 0, tzinfo=UTC)) == "laeuft"


def test_sehbar():
    spiel = {"tv": [{"sender": "Sky", "art": "sky"}, {"sender": "DAZN", "art": "dazn"},
                    {"sender": "Sportschau", "art": "highlights", "live": False}]}
    assert logik.sehbar(spiel, ["free_tv", "prime"])["wert"] == "nein"
    assert logik.sehbar(spiel, ["sky"])["wert"] == "ja"
    spiel = {"tv": [{"sender": "Sat.1", "art": "free", "beginn": "2027-01-08T18:50:00+00:00"},
                    {"sender": "Sky", "art": "sky", "beginn": "2027-01-08T19:15:00+00:00"}]}
    s = logik.sehbar(spiel, ["free_tv", "prime"])
    assert s["wert"] == "ja" and s["ueber"] == ["Sat.1"]
    assert logik.sendebeginn(spiel, ["free_tv"]) == "2027-01-08T18:50:00+00:00"
    spiel = {"tv": [{"sender": "Prime Video oder DAZN", "art": "unklar", "moeglich": ["prime", "dazn"]}]}
    assert logik.sehbar(spiel, ["free_tv", "prime"])["wert"] == "vielleicht"
    assert logik.sehbar({"tv": []}, ["free_tv"])["wert"] == "unbekannt"
    spiel = {"tv": [{"sender": "Sat.1", "art": "free", "sicher": False}]}
    assert logik.sehbar(spiel, ["free_tv"])["wert"] == "vielleicht"


def test_tv_schaetzung():
    def tv_von(anpfiff, wb="Bundesliga", spieltag=None, runde=""):
        return tv.schaetzen({"anpfiff": anpfiff, "wettbewerb": wb, "spieltag": spieltag, "runde": runde})

    samstag = tv_von("2026-12-12T15:30:00+01:00")
    assert [t["art"] for t in samstag if t["live"]] == ["sky", "dazn"]
    sportschau = next(t for t in samstag if t["art"] == "highlights")
    assert sportschau["beginn"] == "2026-12-12T17:30:00+00:00"  # 18:30 Uhr
    assert next(t for t in samstag if t["art"] == "sky")["beginn"] == "2026-12-12T13:00:00+00:00"  # 14:00 Uhr
    freitag = tv_von("2027-01-08T20:30:00+01:00", spieltag=15)
    assert any(t["art"] == "free" and "Sat.1" in t["sender"] for t in freitag)
    assert logik.sehbar({"tv": freitag}, ["free_tv"])["wert"] == "vielleicht"
    oktober = tv_von("2026-10-09T20:30:00+02:00", spieltag=5)
    assert not any(t["art"] == "free" for t in oktober)
    dienstag = tv_von("2027-01-19T21:00:00+01:00", "Champions League")
    assert dienstag[0]["art"] == "unklar" and dienstag[0]["moeglich"] == ["prime", "dazn"]
    mittwoch = tv_von("2027-01-27T21:00:00+01:00", "Champions League")
    assert mittwoch[0]["art"] == "dazn"
    finale = tv_von("2027-05-29T21:00:00+02:00", "Champions League", runde="Finale")
    assert finale[0]["sender"] == "ZDF" and finale[0]["art"] == "free"
    assert tv.tv_fuer({"tv": [{"sender": "X", "art": "free"}]})[1] == "recherche"


def test_recherche_pruefen():
    daten = {
        "spiele": [
            {"wettbewerb": "UEFA Champions League", "runde": "Ligaphase, 7. Spieltag",
             "anpfiff": "2027-01-19T21:00:00+01:00", "heim": "Aston Villa", "gast": "Borussia Dortmund",
             "stadion": "Villa Park", "ort": "Birmingham", "land": "England",
             "tv": [{"sender": "Prime Video", "art": "prime", "beginn": "2027-01-19T20:00:00+01:00"},
                    {"sender": "Quatsch", "art": "gibtsnicht"}]},
            {"anpfiff": "2027-01-20T21:00:00+01:00", "heim": "Real Madrid", "gast": "Inter"},
        ],
        "kader": {"spieler": [{"nr": "9", "name": "Serhou Guirassy", "position": "Sturm",
                               "geburtsdatum": "12.03.1996", "spiele": 14, "tore": "6", "vorlagen": 2,
                               "status": "fit"},
                              {"nr": 23, "name": "Emre Can", "status": "kaputt"}]},
        "transfers": {"liste": [{"name": "Neuer Spieler", "richtung": "zugang", "status": "geruecht",
                                 "abloese": "ca. 20 Mio. €", "alter": 21},
                                {"name": "Ohne Richtung"}]},
        "spielbericht": {"spiel": {"anpfiff": "2026-12-09T21:00:00+01:00", "gegner": "Inter Mailand",
                                   "wettbewerb": "Champions League"},
                         "ergebnis": "2:1", "noten": [{"name": "Maximilian Beier", "nr": 14, "note": "2,0",
                                                       "bewertung": 8.1}, {"name": "X", "note": 7}],
                         "video": {"url": "http://unsicher.test/v"}},
        "trikot": {"bild": "https://shop.test/trikot.jpg", "saison": "2026/27"},
        "youtube_kanaele": [{"name": "DAZN", "id": "UC" + "a" * 22}, {"name": "kaputt", "id": "abc"}],
        "unsinn": 1,
    }
    aus, fehler = logik.recherche_pruefen(daten, date(2026, 12, 10))
    assert len(aus["spiele"]) == 1
    villa = aus["spiele"][0]
    assert villa["wettbewerb"] == "Champions League" and villa["gegner"] == "Aston Villa"
    assert villa["tv"][0]["art"] == "prime" and villa["tv"][1]["art"] == "unklar"
    g = aus["kader"]["spieler"][0]
    assert g["nr"] == 9 and g["alter"] == 30 and g["tore"] == 6 and g["geburtsdatum"] == "1996-03-12"
    assert aus["kader"]["spieler"][1]["status"] == "fraglich"
    assert len(aus["transfers"]["liste"]) == 1
    b = aus["spielbericht"]
    assert b["key"] == "2026-12-09|inter" and b["noten"][0]["note"] == 2.0 and b["noten"][1]["note"] is None
    assert b["video"] is None
    assert aus["trikot"]["bild"].startswith("https://")
    assert aus["youtube_kanaele"] == [{"name": "DAZN", "id": "UC" + "a" * 22}]
    text = " | ".join(fehler)
    for teil in ("kein BVB-Spiel", "gibtsnicht", "kaputt", "richtung", "außerhalb 1–6", "https://", "unsinn"):
        assert teil in text, teil
    assert logik.recherche_pruefen("kaputt", date(2026, 12, 10)) == ({}, ["daten muss ein Objekt sein"])


def test_bester_spieler_und_listen():
    bericht = {"noten": [{"name": "A", "nr": 1, "note": 2.5, "bewertung": 7.0},
                         {"name": "B", "nr": 2, "note": 1.5, "bewertung": 6.9}]}
    assert logik.bester_spieler(bericht)["name"] == "B"
    assert logik.bester_spieler({"noten": [{"name": "C", "bewertung": 8.3}, {"name": "D", "bewertung": 7.1}]
                                 })["grund"] == "Beste Bewertung (8,3)"
    assert logik.bester_spieler({**bericht, "bester_spieler": {"name": "Z"}})["name"] == "Z"
    kader = {"spieler": [{"name": "A", "tore": 5, "vorlagen": 1}, {"name": "B", "tore": 2, "vorlagen": 6},
                         {"name": "C", "tore": 0, "vorlagen": 0}], "wettbewerb": "alle Wettbewerbe"}
    listen = logik.bvb_listen(kader, [])
    assert [p["name"] for p in listen["tore"]] == ["A", "B"]
    assert [p["name"] for p in listen["scorer"]] == ["B", "A"] and listen["scorer"][0]["scorer"] == 8
    ersatz = logik.bvb_listen(None, [{"name": "G", "tore": 3, "bvb": True}, {"name": "K", "tore": 9, "bvb": False}])
    assert ersatz["quelle"] == "openliga" and [p["name"] for p in ersatz["tore"]] == ["G"]


def test_news():
    google = logik.rss_lesen(GOOGLE_RSS, {"id": "medien", "name": "Medien"})
    assert google[0]["titel"] == "Kovač vor Augsburg: Personallage entspannt sich"
    assert google[0]["quelle"] == "Ruhr Nachrichten" and google[0]["datum"] == "2026-12-10T15:00:00+00:00"
    assert "<a" not in google[0]["text"]
    kicker = logik.rss_lesen(KICKER_RSS, {"id": "kicker", "name": "kicker"})
    assert kicker[0]["quelle"] == "kicker"
    alle = logik.news_vereinen([google, kicker], 10)
    assert len(alle) == 3  # „BVB gewinnt spät gegen Inter“ nur einmal
    assert alle[0]["titel"].startswith("Kovač")
    assert logik.rss_lesen("<kaputt", {"id": "x"}) == []


def test_news_ohne_shop_und_seiten():
    def item(titel: str, quelle: str, beschreibung: str = "") -> str:
        return (f"<item><title>{titel} - {quelle}</title><link>https://news.google.com/rss/articles/{len(titel)}</link>"
                f"<pubDate>Thu, 10 Dec 2026 12:00:00 GMT</pubDate><description>{beschreibung}</description>"
                f'<source url="https://www.bvb.de">{quelle}</source></item>')

    rss = ('<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>bvb.de</title>'
           + item("Login", "BVB.de") + item("SINGEN", "BVB.de") + item("26/27HW", "Offizieller BVB-Fanshop")
           + item("BVB Schnapsglas 7cl (2 St.)", "Offizieller BVB-Fanshop")
           + item("Förderkurs Dienstag 9 bis 11 Jahre", "BVB.de")
           + item("BVB im Jahresendspurt ohne Kobel", "BVB.de",
                  "&lt;a href=\"x\"&gt;BVB im Jahresendspurt ohne Kobel&lt;/a&gt;&amp;nbsp;&lt;font&gt;BVB.de&lt;/font&gt;")
           + "</channel></rss>")
    news = logik.rss_lesen(rss, {"id": "bvb", "name": "BVB.de", "offiziell": True})
    assert [n["titel"] for n in news] == ["BVB im Jahresendspurt ohne Kobel"]
    assert news[0]["text"] == "" and news[0]["offiziell"]  # Beschreibung = nur Titel und Quelle
    assert logik.news_brauchbar("Stimmen nach Inter Mailand", "BVB-TV")
    assert not logik.news_brauchbar("6. Spieltag", "BVB-TV")


def test_videos():
    videos = logik.youtube_lesen(YOUTUBE_ATOM, "DAZN")
    assert len(videos) == 6 and videos[1]["url"] == "https://www.youtube.com/watch?v=BBBBBBBBBBB"
    assert videos[3]["beschreibung"].startswith("Die Stimmen nach dem Spiel")
    spiel = {"anpfiff": "2026-12-12T14:30:00+00:00", "gegner": "FC Augsburg"}
    assert logik.highlight_finden(videos, spiel)["id"] == "BBBBBBBBBBB"
    assert logik.highlight_finden(videos, {**spiel, "gegner": "RB Leipzig"}) is None
    assert logik.youtube_id("https://youtu.be/BBBBBBBBBBB") == "BBBBBBBBBBB"
    assert logik.youtube_id("https://www.youtube.com/watch?v=BBBBBBBBBBB&t=3") == "BBBBBBBBBBB"


def test_weitere_videos():
    videos = logik.youtube_lesen(YOUTUBE_ATOM, "DAZN")
    spiel = {"anpfiff": "2026-12-12T14:30:00+00:00", "gegner": "FC Augsburg"}
    # Nach dem Spiel: Interview (Stimmen in der Beschreibung), Pressekonferenz nach und vor dem Spiel – keine Highlights
    gefunden = logik.clips_finden(videos, spiel)
    assert {c["url"][-11:]: c["art"] for c in gefunden} == {
        "CCCCCCCCCCC": "pk_nach", "DDDDDDDDDDD": "interview", "FFFFFFFFFFF": "pk_vor"}
    assert all(c["herkunft"] == "youtube" and c["quelle"] == "DAZN" for c in gefunden)
    assert not logik.clips_finden(videos, spiel, abgelehnt={"yt:CCCCCCCCCCC", "yt:DDDDDDDDDDD", "yt:FFFFFFFFFFF"})
    # Vor dem nächsten Spiel nur die Pressekonferenz vor dem Spiel (BVB steht hier nur in der Beschreibung)
    leipzig = {"anpfiff": "2026-12-19T17:30:00+00:00", "gegner": "RB Leipzig"}
    assert [c["url"][-11:] for c in logik.clips_finden(videos, leipzig, nur_vor=True)] == ["EEEEEEEEEEE"]
    # Im BVB-Kanal reicht der Gegner im Titel
    eigen = [{"titel": "Pressekonferenz vor dem Spiel gegen Leipzig", "url": "https://www.youtube.com/watch?v=KKKKKKKKKKK",
              "datum": "2026-12-18T12:00:00+00:00", "quelle": "Borussia Dortmund", "beschreibung": ""}]
    assert logik.clips_finden(eigen, leipzig, nur_vor=True)[0]["art"] == "pk_vor"
    assert not logik.clips_finden([{**eigen[0], "quelle": "Sky Sport"}], leipzig, nur_vor=True)
    anpfiff = datetime(2026, 12, 12, 14, 30, tzinfo=UTC)
    nach, vor = anpfiff + timedelta(hours=3), anpfiff - timedelta(days=1)
    assert logik.clip_art_raten("Das sagen die Trainer zum Spiel!", "", nach, anpfiff) == "pk_nach"
    assert logik.clip_art_raten("Pressekonferenz", "", vor, anpfiff) == "pk_vor"
    assert logik.clip_art_raten("Stimmen zum Spiel", "", nach, anpfiff) == "interview"
    assert logik.clip_art_raten("Stimmen zum Spiel", "", vor, anpfiff) == ""
    assert logik.clip_art_raten("Highlights mit Stimmen", "", nach, anpfiff) == ""
    # Links vereinheitlichen, prüfen und zusammenführen
    assert logik.video_normal("https://youtu.be/PCrIbZhBqN8?si=5ntkB9eKDgTgwsyt") == "https://www.youtube.com/watch?v=PCrIbZhBqN8"
    assert logik.video_normal("https://www.zdf.de/sport/a-100.html") == "https://www.zdf.de/sport/a-100.html"
    assert logik.video_normal("http://youtu.be/PCrIbZhBqN8") == "" and logik.video_normal("quatsch") == ""
    fehler: list[str] = []
    geprueft = logik.clips_pruefen([{"art": "interview", "url": "https://youtu.be/PCrIbZhBqN8", "titel": "Stimmen"},
                                    {"art": "pk_nach", "url": "https://www.rtl.de/video/1"},
                                    {"art": "tor", "url": "https://youtu.be/PCrIbZhBqN8"}, "kaputt"], fehler, "clips")
    assert geprueft == [{"art": "interview", "url": "https://www.youtube.com/watch?v=PCrIbZhBqN8", "titel": "Stimmen",
                         "quelle": "", "datum": ""}]
    assert len(fehler) == 3
    alt = [{"art": "interview", "url": "https://www.youtube.com/watch?v=AAAAAAAAAAA", "titel": "Alt", "herkunft": "youtube"}]
    neu = [{"art": "pk_nach", "url": "https://youtu.be/AAAAAAAAAAA", "titel": "", "herkunft": "manuell"},
           {"art": "interview", "url": "https://youtu.be/BBBBBBBBBBB", "herkunft": "youtube"},
           {"art": "interview", "url": "https://youtu.be/CCCCCCCCCCC", "herkunft": "youtube"}]
    zusammen = logik.clips_vereinen(alt, neu, gesperrt={"yt:CCCCCCCCCCC"})
    assert [c["url"][-11:] for c in zusammen] == ["AAAAAAAAAAA", "BBBBBBBBBBB"]
    assert zusammen[0]["art"] == "pk_nach" and zusammen[0]["titel"] == "Alt"
    # Recherche: weitere Videos im Spielbericht oder ohne Spielbericht (clips mit spiel)
    bereinigt, fehler = logik.recherche_pruefen({"clips": [
        {"spiel": {"anpfiff": "2026-12-19T18:30:00+01:00", "gegner": "RB Leipzig"}, "art": "pk_vor",
         "url": "https://youtu.be/EEEEEEEEEEE"},
        {"art": "pk_vor", "url": "https://youtu.be/EEEEEEEEEEE"}]}, JETZT.date())
    assert bereinigt["clips"][0]["key"] == "2026-12-19|leipzig" and len(bereinigt["clips"]) == 1
    assert fehler == ["clips: spiel mit anpfiff und gegner nötig"]


def test_offene_aufgaben():
    spiele = logik.spiele_vereinen(logik.ol_spiele(saison(), 7), [])
    zustand = {"spiele": spiele, "berichte": {}, "letzter_tageslauf": None}
    arten = [a["art"] for a in logik.offene_aufgaben(zustand, JETZT)]
    assert arten == ["tag"]  # das Schalke-Spiel liegt schon mehr als 48 h zurück
    # Schalke-Spiel liegt mehr als 48 h zurück → keine Nachbereitung mehr, Tageslauf erledigt
    spaeter = datetime(2026, 12, 10, 20, 0, tzinfo=UTC)
    zustand["letzter_tageslauf"] = (spaeter - timedelta(hours=2)).isoformat()
    assert logik.offene_aufgaben(zustand, spaeter) == []
    # 30 h vor dem Augsburg-Spiel ohne recherchierte Sender → „tv“
    vorher = datetime(2026, 12, 11, 9, 0, tzinfo=UTC)
    zustand["letzter_tageslauf"] = (vorher - timedelta(hours=1)).isoformat()
    assert [a["art"] for a in logik.offene_aufgaben(zustand, vorher)] == ["tv"]
    # Nach dem Spiel: Nachbereitung, bis alles da ist
    nach = datetime(2026, 12, 12, 17, 30, tzinfo=UTC)
    zustand["letzter_tageslauf"] = nach.isoformat()
    nb = logik.offene_aufgaben(zustand, nach)
    assert nb[0]["art"] == "nachbereitung" and nb[0]["key"] == "2026-12-12|augsburg"
    assert nb[0]["suche_bis"] == "2026-12-15T16:25:00+00:00"  # Abpfiff (grob) + 3 Tage
    # Erst Bewertungen, noch keine kicker-Noten → einen Tag lang weiter nach den Noten suchen
    zustand["berichte"] = {"2026-12-12|augsburg": {"noten": [{"name": "A", "bewertung": 7.1}],
                                                   "bester_spieler": {"name": "A"}, "bericht": "x"}}
    assert [a["fehlt"] for a in logik.offene_aufgaben(zustand, nach)] == [["noten", "video"]]
    zustand["berichte"]["2026-12-12|augsburg"]["noten"] = [{"name": "A", "note": 2.5}]
    assert [a["fehlt"] for a in logik.offene_aufgaben(zustand, nach)] == [["video"]]
    # Ohne Video wird bei jedem Lauf weitergesucht – bis 3 Tage nach dem Spiel (früher nur 24 h)
    zwei_tage = datetime(2026, 12, 14, 18, 0, tzinfo=UTC)
    zustand["letzter_tageslauf"] = zwei_tage.isoformat()
    assert [a["fehlt"] for a in logik.offene_aufgaben(zustand, zwei_tage)] == [["video"]]
    vier_tage = datetime(2026, 12, 16, 9, 0, tzinfo=UTC)
    zustand["letzter_tageslauf"] = vier_tage.isoformat()
    assert [a["art"] for a in logik.offene_aufgaben(zustand, vier_tage)] == []
    # Nur Bewertungen, aber schon mehr als 24 h vorbei → Noten gelten als erledigt
    zustand["berichte"]["2026-12-12|augsburg"]["noten"] = [{"name": "A", "bewertung": 7.1}]
    assert [a["fehlt"] for a in logik.offene_aufgaben(zustand, zwei_tage)] == [["video"]]
    zustand["video_gefunden"] = True
    assert logik.offene_aufgaben(zustand, zwei_tage) == []
    assert logik.nachbereitung_bis({"anpfiff": "2026-12-12T14:30:00+00:00"}) == "2026-12-15T16:25:00+00:00"


def test_sofort_hilfen():
    trig = "trig_01AbCdEfGhIjKlMnOpQrSt"
    url = f"https://api.anthropic.com/v1/claude_code/routines/{trig}/fire"
    assert logik.routine_url(trig) == url and logik.routine_url(url) == url
    assert logik.routine_eingabe(f"https://claude.ai/code/routines/{trig}") == url
    assert logik.routine_eingabe("") == "" and logik.routine_eingabe("quatsch") is None
    assert logik.token_sauber("sk-ant-oat01-" + "a" * 40) and logik.token_sauber("geheim") is None
    jetzt = datetime(2026, 12, 13, 14, 0, tzinfo=UTC)
    starts = ["2026-12-13T12:30:00+00:00", "2026-12-13T13:30:00+00:00", "2026-12-13T13:50:00+00:00"]
    assert logik.starts_stunde(starts, jetzt) == ["2026-12-13T13:30:00+00:00", "2026-12-13T13:50:00+00:00"]
    assert "Token" in logik.sofort_fehlertext({"status": 401})
    assert "abgelehnt" in logik.sofort_fehlertext({"status": 401})  # danach sucht der Zugangs-Alarm in Home Assistant
    assert "Kein Zugriff" in logik.sofort_fehlertext({"status": 403})
    assert "nicht gefunden" in logik.sofort_fehlertext({"status": 404})
    assert "pausiert" in logik.sofort_fehlertext({"status": 400, "meldung": "routine disabled"})


def test_text_aus_listen():
    assert logik.text(["Adeyemi", "Reggiani"]) == "Adeyemi, Reggiani"
    assert logik.text([{"name": "Guirassy", "minute": 63}, {"name": "Beier"}]) == "Guirassy (63.), Beier"
    assert logik.text(None) == "" and logik.text("  a  b ") == "a b"
    v, fehler = logik.recherche_pruefen({"vergleich": {"gegner": "FC Augsburg", "letzte": [
        {"datum": "2026-03-14", "heim": "Borussia Dortmund", "gast": "FC Augsburg", "ergebnis": "2:0",
         "torschuetzen": ["Adeyemi", "Reggiani"]}]}}, date(2026, 12, 10))
    assert not fehler and v["vergleich"]["letzte"][0]["torschuetzen"] == "Adeyemi, Reggiani"


def test_platzhalter_zeit():
    jetzt = datetime(2026, 12, 10, 19, 0, tzinfo=UTC)
    assert logik.platzhalter_zeit({"anpfiff": "2027-05-22T13:30:00+00:00"}, jetzt)  # Sa 15:30, weit weg
    assert logik.platzhalter_zeit({"anpfiff": "2027-03-02T19:30:00+00:00"}, jetzt)  # Di 20:30, englische Woche
    assert not logik.platzhalter_zeit({"anpfiff": "2027-01-23T17:30:00+00:00"}, jetzt)  # Sa 18:30 = angesetzt
    assert not logik.platzhalter_zeit({"anpfiff": "2026-12-19T14:30:00+00:00"}, jetzt)  # zu nah
    assert not logik.platzhalter_zeit({"anpfiff": "2027-02-26T19:30:00+00:00"}, jetzt)  # Freitag 20:30
    assert not logik.platzhalter_zeit({}, jetzt)


def test_news_alte_eintraege_bereinigt():
    alt = [{"titel": "Login", "link": "https://x/1", "quelle": "BVB.de", "datum": "2026-12-10T10:00:00+00:00",
            "text": "Login BVB.de", "feed": "bvb", "offiziell": True},
           {"titel": "BVB Pilstulpe 0,3l im Angebot", "link": "https://x/2", "quelle": "Offizieller BVB-Fanshop",
            "datum": "2026-12-10T09:00:00+00:00", "text": "", "feed": "bvb", "offiziell": True},
           {"titel": "BVB im Jahresendspurt ohne Kobel", "link": "https://x/3", "quelle": "BVB.de",
            "datum": "2026-12-10T08:00:00+00:00", "text": "BVB im Jahresendspurt ohne Kobel BVB.de", "feed": "bvb",
            "offiziell": True}]
    neu = logik.news_vereinen([alt], 10)
    assert [n["titel"] for n in neu] == ["BVB im Jahresendspurt ohne Kobel"] and neu[0]["text"] == ""


def test_video_nur_frei_abrufbar():
    assert logik.video_erlaubt("https://www.youtube.com/watch?v=abcdefghijk")
    assert logik.video_erlaubt("https://youtu.be/abcdefghijk")
    assert logik.video_erlaubt("https://www.zdf.de/sport/video-100.html")
    assert logik.video_erlaubt("https://www.sportschau.de/fussball/bundesliga/video.html")
    assert logik.video_erlaubt("https://www.bundesliga.com/de/bundesliga/videos/x")
    assert not logik.video_erlaubt("https://sport.sky.de/fussball/artikel/x/1/2")
    assert not logik.video_erlaubt("https://www.dazn.com/de-DE/x")
    assert not logik.video_erlaubt("https://www.youtube.com.boese.de/watch?v=abcdefghijk")
    assert not logik.video_erlaubt("http://www.youtube.com/watch?v=abcdefghijk")
    assert logik.video_schluessel("https://youtu.be/abcdefghijk") == logik.video_schluessel(
        "https://www.youtube.com/watch?v=abcdefghijk&t=3") == "yt:abcdefghijk"
    spiel = {"anpfiff": "2026-12-12T14:30:00+00:00", "gegner": "FC Augsburg"}
    videos = [{"titel": "Borussia Dortmund - FC Augsburg | Highlights", "url": "https://youtu.be/abcdefghijk",
               "datum": "2026-12-13T10:00:00+00:00"}]
    assert logik.highlight_finden(videos, spiel)
    assert logik.highlight_finden(videos, spiel, {"yt:abcdefghijk"}) is None


def test_video_neu():
    jetzt = datetime(2026, 12, 20, 12, 0, tzinfo=UTC)
    alt = {"url": "https://youtu.be/AAAAAAAAAAA", "hinzugefuegt": "2026-12-19T20:00:00+00:00"}
    neu = {"url": "https://youtu.be/BBBBBBBBBBB", "hinzugefuegt": "2026-12-20T11:00:00+00:00"}
    gleichzeitig = {"url": "https://youtu.be/CCCCCCCCCCC", "hinzugefuegt": "2026-12-20T11:00:00+00:00"}
    ohne = {"url": "https://www.zdf.de/x-100.html", "hinzugefuegt": ""}
    # Die neueste Hinzufügezeit gilt – sie sinkt nie (auch nicht, wenn das neueste Video verschwindet)
    zeit = logik.video_neu_zeit([alt, neu, gleichzeitig, ohne], "")
    assert zeit == "2026-12-20T11:00:00+00:00"
    assert logik.video_neu_zeit([alt], zeit) == zeit and logik.video_neu_zeit([], "") == ""
    # NEU nur beim zuletzt Hinzugefügten (und allen im selben Moment), die Hinzufügezeit bleibt bei allen
    markiert = {v["url"].rsplit("/", 1)[-1]: logik.video_mit_neu(v, zeit, jetzt)
                for v in (alt, neu, gleichzeitig, ohne)}
    assert markiert["BBBBBBBBBBB"]["neu"] and markiert["CCCCCCCCCCC"]["neu"]
    assert markiert["BBBBBBBBBBB"]["neu_bis"] == "2026-12-27T11:00:00+00:00"
    assert not markiert["AAAAAAAAAAA"]["neu"] and markiert["AAAAAAAAAAA"]["hinzugefuegt"] == alt["hinzugefuegt"]
    assert not markiert["x-100.html"]["neu"] and markiert["x-100.html"]["neu_bis"] == ""
    assert "neu" not in neu  # Kopie – das gespeicherte Video bleibt unverändert
    # Höchstens 7 Tage
    assert not logik.video_mit_neu(neu, zeit, jetzt + timedelta(days=7))["neu"]
    assert logik.video_mit_neu(neu, zeit, jetzt + timedelta(days=6, hours=22))["neu"]


def test_protokoll():
    t0 = datetime(2026, 12, 20, 12, 41, tzinfo=UTC)
    offen_aufgaben = [{"art": "nachbereitung", "grund": "Spiel gegen RB Leipzig nachbereiten: noten, video"}]
    # Lauf beginnt (offene_recherche), speichert zweimal, meldet sich zum Schluss
    prot, lauf = logik.protokoll_beginn([], None, offen_aufgaben, t0)
    assert prot == [] and lauf["beginn"] == "2026-12-20T12:41:00+00:00" and lauf["offen"][0].startswith("Spiel gegen")
    prot, lauf = logik.protokoll_speichern(prot, lauf, "nachbereitung", ["spielbericht"], [], None,
                                           t0 + timedelta(minutes=3))
    prot, lauf = logik.protokoll_speichern(prot, lauf, "nachbereitung", ["spielbericht", "clips"],
                                           ["clips: url muss mit https:// beginnen"], None, t0 + timedelta(minutes=4))
    zwischen = logik.protokoll_ansicht(prot, lauf, t0 + timedelta(minutes=5))
    assert zwischen[0]["laeuft"] and not zwischen[0]["abschluss"] and zwischen[0]["teile"] == ["spielbericht", "clips"]
    prot, lauf = logik.protokoll_speichern(prot, lauf, "nachbereitung", [], [],
                                           {"text": "Noten und Video gespeichert.", "fehler": ""},
                                           t0 + timedelta(minutes=6))
    assert lauf is None and len(prot) == 1
    e = prot[0]
    assert e["abschluss"] and e["text"] == "Noten und Video gespeichert." and e["zeit"] == "2026-12-20T12:47:00+00:00"
    assert e["beginn"] == "2026-12-20T12:41:00+00:00" and e["aufgaben"] == ["nachbereitung"]
    assert e["teile"] == ["spielbericht", "clips"] and e["probleme"] == ["clips: url muss mit https:// beginnen"]
    # Läufe ohne offene Aufgabe: ein Eintrag mit Anzahl
    for stunde in (2, 4, 6):
        prot, lauf = logik.protokoll_beginn(prot, lauf, [], t0 + timedelta(hours=stunde))
    assert len(prot) == 2 and prot[0]["leer"] and prot[0]["anzahl"] == 3
    assert prot[0]["beginn"] == "2026-12-20T14:41:00+00:00" and prot[0]["zeit"] == "2026-12-20T18:41:00+00:00"
    # Ein Lauf, der sich nicht mehr meldet, kommt nach zwei Stunden ohne Abschluss ins Protokoll
    prot, lauf = logik.protokoll_beginn(prot, lauf, offen_aufgaben, t0 + timedelta(hours=7))
    prot, lauf = logik.protokoll_speichern(prot, lauf, "tag", ["kader"], [], None, t0 + timedelta(hours=7, minutes=2))
    assert not logik.protokoll_ansicht(prot, lauf, t0 + timedelta(hours=10))[0]["laeuft"]
    prot, lauf = logik.protokoll_beginn(prot, lauf, [], t0 + timedelta(hours=10))
    assert [x.get("leer", False) for x in prot] == [True, False, True, False]
    assert not prot[1]["abschluss"] and prot[1]["teile"] == ["kader"] and lauf is None
    # Höchstens MAX_PROTOKOLL Einträge
    for i in range(60):
        prot, lauf = logik.protokoll_speichern(prot, lauf, "tv", [], [], {"text": f"Lauf {i}"},
                                               t0 + timedelta(days=1, minutes=i))
    assert len(prot) == 50 and prot[0]["text"] == "Lauf 59"


def test_deutsch_hat_vorrang():
    # Sprache nach dem Titel (bei Gleichstand nach der Beschreibung) – Titel aus echten Kanälen
    beispiele = {
        "„Wir mussten leiden“ | Borussia Dortmund - FC Augsburg | Bundesliga Interviews 2026/27": "de",
        "Interview with Veerman & Meyer | BVB - FC Augsburg 4:2": "en",
        "„Kompliment an die Mannschaft!“ | PK mit Kovac & Baum | BVB – FC Augsburg 4:2": "de",
        "BVB FURIOS: Standard-Irrsinn gegen Augsburg! FC Bayern unter Druck! Das sagen die Trainer zum Spiel!": "de",
        "Live: Pressekonferenz mit Niko Kovac | Leipzig - BVB": "de",
        "Kovac: “We Didn’t Deserve Any More Today” | Press Conference": "en",
        "\"Das tut schon weh\" | RB Leipzig - Borussia Dortmund | Bundesliga Interviews 2026/27": "de",
        "RB Leipzig - Borussia Dortmund Highlights Bundesliga, 14. Spieltag | Sportschau": "de",
        "Highlights | Borussia Dortmund vs. FC Augsburg | Matchday 13 – Bundesliga 2026/27": "en",
        "Borussia Dortmund - FC Augsburg | Bundesliga Highlights": "",
    }
    for titel, sprache in beispiele.items():
        assert logik.sprache_raten(titel) == sprache, titel
    assert logik.sprache_raten("BVB - RB Leipzig", "Die Stimmen nach dem Spiel") == "de"
    spiel = {"anpfiff": "2026-12-19T17:30:00+00:00", "gegner": "RB Leipzig"}

    def vid(zeichen: str, titel: str, stunde: int, beschreibung: str = "", tag: int = 19) -> dict:
        return {"titel": titel, "beschreibung": beschreibung, "url": f"https://www.youtube.com/watch?v={zeichen * 11}",
                "datum": f"2026-12-{tag}T{stunde}:00:00+00:00", "quelle": "Borussia Dortmund"}

    en_pk = vid("E", "Kovac: “We Didn’t Deserve Any More Today” | Press Conference", 21, "RB Leipzig vs. Borussia Dortmund")
    de_pk = vid("D", "„Heute nicht mehr verdient“ | PK mit Kovac | RB Leipzig – BVB", 22)
    en_iv = vid("F", "Interview with Bellingham | RB Leipzig - BVB", 20)
    de_iv = vid("G", "„Das tut schon weh“ | RB Leipzig - Borussia Dortmund | Interviews", 20)
    de_iv2 = vid("H", "Stimmen nach dem Spiel | RB Leipzig - BVB", 21)
    # Ohne deutsche Fassung bleibt die englische Pressekonferenz
    nur_en = logik.clips_finden([en_pk], spiel)
    assert [(c["art"], c["sprache"]) for c in nur_en] == [("pk_nach", "en")]
    # Mit deutscher Fassung entfällt sie; je Rubrik höchstens 2, Deutsch zuerst
    beide = logik.clips_finden([en_iv, en_pk, de_pk, de_iv, de_iv2], spiel)
    assert [c["url"][-11:] for c in beide if c["art"] == "pk_nach"] == ["DDDDDDDDDDD"]
    assert [c["url"][-11:] for c in beide if c["art"] == "interview"] == ["GGGGGGGGGGG", "HHHHHHHHHHH"]
    # Zusammenführen: kommt die deutsche Pressekonferenz später (z. B. aus der Recherche), fällt die englische weg –
    # außer sie wurde von Hand eingetragen; Interviews bleiben alle, Deutsch zuerst
    alt = [{"art": "pk_nach", "url": en_pk["url"], "titel": en_pk["titel"], "herkunft": "youtube"}]
    neu = [{"art": "pk_nach", "url": de_pk["url"], "titel": de_pk["titel"], "herkunft": "recherche"}]
    assert [c["url"][-11:] for c in logik.clips_vereinen(alt, neu)] == ["DDDDDDDDDDD"]
    alt[0]["herkunft"] = "manuell"
    assert [c["url"][-11:] for c in logik.clips_vereinen(alt, neu)] == ["EEEEEEEEEEE", "DDDDDDDDDDD"]
    iv = logik.clips_vereinen([{"art": "interview", "url": en_iv["url"], "titel": en_iv["titel"], "herkunft": "youtube"}],
                              [{"art": "interview", "url": de_iv["url"], "titel": de_iv["titel"], "herkunft": "youtube"}])
    assert [c["url"][-11:] for c in iv] == ["GGGGGGGGGGG", "FFFFFFFFFFF"]
    # Zusammenfassung: Deutsch vor Englisch, auch wenn der englische Kanal zuerst kommt; sonst die englische
    hl_en = vid("J", "Highlights | RB Leipzig vs. Borussia Dortmund | Matchday 14", 10, tag=20)
    hl_de = vid("K", "RB Leipzig - Borussia Dortmund Highlights Bundesliga, 14. Spieltag | Sportschau", 18, tag=20)
    assert logik.highlight_finden([hl_en, hl_de], spiel)["url"] == hl_de["url"]
    assert logik.highlight_finden([hl_en], spiel)["url"] == hl_en["url"]


# ---------------------------------------------------------------- Kürzere tägliche Recherche (ab 1.11.0)


def test_tagesumfang():
    def spiel(tage, gegner):
        a = jetzt + timedelta(days=tage)
        return {"key": f"{tage}|{gegner}", "anpfiff": logik.iso(a), "gegner": gegner}

    jetzt = logik.zeit("2026-11-20T08:41:00+00:00")
    alt = lambda tage: logik.iso(jetzt - timedelta(days=tage))  # noqa: E731
    spiele = [spiel(-5, "a"), spiel(3, "b"), spiel(6, "c"), spiel(20, "d")]
    zustand = {"spiele": spiele, "kader_da": True,
               "recherche_stand": {"spiele": alt(1), "kader": alt(1), "transfers": alt(1)}}
    u = logik.tagesumfang(zustand, jetzt)
    assert u == {"spiele_alle": False, "spiele": ["3|b", "6|c"], "kader": "gesundheit", "transfers": False}
    # Einmal pro Woche alles; der Stand des ganzen Spielplans geht vor dem der täglichen Prüfung
    zustand["recherche_stand"] |= {"spiele_alle": alt(7), "transfers": alt(7)}
    u = logik.tagesumfang(zustand, jetzt)
    assert u["spiele_alle"] and u["spiele"] == [] and u["transfers"]
    # Nach einem Spiel die Zahlen im Kader
    zustand["recherche_stand"]["kader"] = alt(6)
    assert logik.tagesumfang(zustand, jetzt)["kader"] == "voll"
    # Januar: Transfers täglich
    januar = logik.zeit("2027-01-05T08:41:00+00:00")
    assert logik.tagesumfang({"recherche_stand": {"transfers": "2027-01-04T08:41:00+00:00"}}, januar)["transfers"]
    # Noch nichts da oder alles gewünscht
    for leer in (logik.tagesumfang({"spiele": spiele}, jetzt), logik.tagesumfang(zustand, jetzt, alles=True)):
        assert leer["spiele_alle"] and leer["kader"] == "voll" and leer["transfers"]


def test_kader_status():
    heute = logik.lokal(logik.zeit("2026-11-20T08:41:00+00:00")).date()
    kader = {"stand": "x", "trainer": "T", "spieler": [
        {"name": "José Álvarez", "status": "verletzt", "status_text": "Knie", "rueckkehr": "bald", "tore": 3},
        {"name": "Max Muster", "status": "fit", "status_text": "", "rueckkehr": "", "tore": 1}]}
    aus, fehler = logik.recherche_pruefen({"kader_status": {
        "ausfaelle": [{"name": "Muster", "status": "gesperrt", "status_text": "Rot"}, {"name": "Fremd", "status": "krank"}],
        "neu": [{"name": "Neu Zugang", "position": "Sturm"}], "weg": ["Gibt Es Nicht"]}}, heute)
    assert fehler == []
    neu = logik.kader_status_anwenden(kader, aus["kader_status"], fehler)
    a, m, n = neu["spieler"]
    assert (a["status"], a["status_text"], a["tore"]) == ("fit", "", 3)
    assert (m["status"], m["status_text"], m["tore"]) == ("gesperrt", "Rot", 1) and n["name"] == "Neu Zugang"
    assert neu["stand"] == "x" and neu["trainer"] == "T" and len(fehler) == 2
    assert kader["spieler"][0]["status"] == "verletzt"  # das Original bleibt unverändert
    # Eine leere Liste macht nicht aus Versehen alle gesund
    aus, fehler = logik.recherche_pruefen({"kader_status": {"ausfaelle": []}}, heute)
    assert not aus and "alle_fit" in fehler[0]
    aus, fehler = logik.recherche_pruefen({"kader_status": {"ausfaelle": [], "alle_fit": True}}, heute)
    assert aus["kader_status"]["ausfaelle"] == [] and not fehler
