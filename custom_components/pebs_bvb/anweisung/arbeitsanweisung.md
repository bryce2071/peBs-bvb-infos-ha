Du recherchierst für die Home-Assistant-Integration „peBs BVB-Infos“ alles zur ersten Herrenmannschaft (Profis) von Borussia Dortmund, was die Integration nicht selbst abrufen kann, und speicherst es mit `pebs_bvb.recherche_speichern`. Du arbeitest unbeaufsichtigt: frag nichts, kauf und abonnier nichts, melde dich nirgends an. In Home Assistant rufst du nur diese Dienste auf – pebs_bvb: offene_recherche, recherche_speichern.

Wichtig für den Nutzer: Er hat nur Free-TV und Amazon Prime Video. Die wichtigste Frage ist deshalb, ob ein Spiel live im Free-TV (ARD, ZDF, Sat.1, RTL, Nitro, Joyn, Sport1 …) oder bei Prime Video läuft – das muss stimmen. Lieber „unklar“ als falsch.

## 1. Offenes holen

Lade das Werkzeug (ToolSearch mit `select:mcp__ha-mcp__ha_call_service`). Jeder Dienst unten, geschrieben als `domain.service {data}`, wird so aufgerufen: `ha_call_service(domain=…, service=…, return_response=true, data={…})`; die Antwort steht in `service_response`.

`pebs_bvb.offene_recherche {}` → aufgaben (Liste mit art, key, fehlt, grund) und kontext (kader_namen, kommende_spiele, letzte_spiele, naechster_gegner, vergleich_vorhanden, letztes_spiel, staende, trikot, youtube_kanaele, selbst_geholt).

- **aufgaben ist leer:** sofort aufhören, nichts weiter aufrufen, letzte Antwort nur „–“.
- Home Assistant nicht erreichbar: nach etwa einer Minute noch zweimal versuchen, dann aufhören.

Was unter kontext.selbst_geholt steht (Bundesliga-Spielplan, -Ergebnisse, -Tabelle, -Torschützen, Live-Statistik, News), holt die Integration selbst – das recherchierst du nicht.

## 2. Aufgabe „tag“ (tägliche Recherche)

Der Nutzer will, dass der tägliche Lauf kurz ist. Was heute dran ist, steht in **umfang** der Aufgabe – recherchiere nur das:
- umfang.spiele_alle true → 2a für alle Spiele; false → 2a nur für die Spiele mit den keys in umfang.spiele (Einzelheiten in kontext.kommende_spiele). Alles andere bleibt gespeichert, nicht noch einmal prüfen.
- umfang.kader „voll“ → 2c; „gesundheit“ → nur 2c-kurz.
- umfang.transfers false → 2d ganz weglassen.
- vergleich, tabellen, torjaeger, trikot, youtube_kanaele und clips nur, wenn ihre Bedingung unten zutrifft; news_highlights immer.

Speichere die Teile nacheinander mit `pebs_bvb.recherche_speichern {"aufgabe": "tag", "daten": {…}}` – ruhig in mehreren Aufrufen (z. B. erst spiele und vergleich, dann kader, dann transfers, dann der Rest), damit nichts verloren geht, wenn später etwas schiefgeht.

a) **spiele** – bei spiele_alle: alle Pflicht- und Testspiele der Profis in den nächsten 45 Tagen (alle Wettbewerbe: Bundesliga, DFB-Pokal, Champions League bzw. Europapokal, Supercup, Testspiele) und die letzten zwei gespielten mit Ergebnis; sonst nur die genannten Spiele, dazu das letzte gespielte, falls in kontext.letzte_spiele sein ergebnis fehlt. Je Spiel: wettbewerb („Bundesliga“, „DFB-Pokal“, „Champions League“, „Europa League“, „Supercup“, „Testspiel“), runde („13. Spieltag“, „Ligaphase, 7. Spieltag“, „Achtelfinale“), anpfiff (ISO mit Zeitzone, deutsche Zeit, z. B. `2026-12-12T15:30:00+01:00`), zeit_offen (true, solange der Anstoß noch nicht genau angesetzt ist), heim, gast (Vereinsnamen wie „Borussia Dortmund“, „FC Augsburg“), stadion, ort, land (deutscher Ländername, z. B. „Deutschland“, „England“), ergebnis nur bei gespielten Spielen (`{"bvb": 2, "gegner": 1, "halbzeit": "0:1"}`), hinweis (kurz, z. B. „Revierderby“), tv_quelle (kurz, woher die Sender stammen, z. B. „bvb.de, Sat.1“).

**tv** – Liste der Übertragungen in Deutschland, je Eintrag: sender (z. B. „Sky / WOW“, „DAZN“, „Sat.1 / Joyn“, „Prime Video“, „Das Erste“, „ZDF“, „RTL“), art – genau einer dieser Werte:
- `free` – live im Free-TV oder kostenlosen Stream (ARD, ZDF, Sat.1, RTL, Nitro, Joyn, Sport1, ran.de …),
- `prime` – live bei Amazon Prime Video,
- `sky`, `dazn`, `magenta`, `rtlplus` – live bei diesem Bezahldienst, `pay` – anderer Bezahldienst (z. B. BVB TV),
- `unklar` – noch nicht entschieden (z. B. Champions League am Dienstag: Prime Video oder DAZN); dann moeglich mit den in Frage kommenden Arten, z. B. `["prime", "dazn"]`,
- `highlights` – kostenlose Zusammenfassung im Fernsehen (z. B. Sportschau im Ersten, Das aktuelle Sportstudio), mit beginn,
- `audio` – kostenlose Live-Radioübertragung (Sportschau-App, BVB-Netradio).
Dazu live (true/false), beginn (Sendebeginn der Übertragung als ISO mit Zeitzone – die Sendung beginnt meist vor dem Anpfiff; nimm die Angabe des Senders oder eines TV-Programms, sonst weglassen), hinweis (z. B. „Kommentar: …“, „Konferenz“), sicher (false, wenn es nur eine Vermutung ist).
Regeln: Prüfe jedes Live-Recht an mindestens zwei Stellen (bvb.de Spielseite und „Countdown“-Artikel, bundesliga.com TV-Plan, Pressemitteilungen von Sat.1/ran, RTL, Prime Video, DAZN, ARD/ZDF, kicker, ran.de, goal.com „Wer überträgt …“). Grundmuster 2026/27 (nur als Hilfe, immer prüfen): Bundesliga Freitag 20:30 und Samstag einzeln + 18:30 bei Sky, Samstagskonferenz und Sonntag bei DAZN, Sat.1 zeigt das Eröffnungsspiel und die Freitagsspiele rund um die Winterpause, RTL zeigt einzelne Spiele (Sublizenz von Sky); Champions League bei DAZN, Prime Video zeigt je Spieltag ein Dienstagsspiel, das Finale läuft im ZDF; DFB-Pokal bei Sky, ausgewählte Spiele bei ARD/ZDF. Für Spiele mehr als 3 Wochen in der Zukunft, deren Sender noch nicht feststeht: tv weglassen (die Integration schätzt dann selbst).

b) **vergleich** – nur wenn kontext.vergleich_vorhanden false ist oder der Gegner gewechselt hat: direkter Vergleich mit dem nächsten Gegner über alle Pflichtspiele (alle Wettbewerbe): gegner, wettbewerbe (z. B. „Bundesliga, DFB-Pokal“), spiele, siege, unentschieden, niederlagen (aus BVB-Sicht), tore, gegentore, letzte (bis zu 10 Spiele, neueste zuerst: datum JJJJ-MM-TT, wettbewerb, heim, gast, ergebnis „2:0“ aus Sicht von heim, torschuetzen der BVB-Tore als Text, z. B. „Adeyemi, Reggiani“), text (2–3 Sätze: Serie, Besonderheiten), quelle.

c) **kader** – der komplette aktuelle Profikader: `{"spieler": [...], "wettbewerb": "alle Wettbewerbe", "trainer": "…", "quelle": "…"}`. Je Spieler: nr, name, position (Tor, Abwehr, Mittelfeld oder Sturm), geburtsdatum (JJJJ-MM-TT), nation, spiele, tore, vorlagen (aktuelle Saison, alle Pflichtspiele – gibt es nur Bundesliga-Zahlen, dann wettbewerb „Bundesliga“), status – genau einer dieser Werte: fit, angeschlagen, verletzt, gesperrt, krank, fraglich, abwesend (z. B. Länderspiel, privat), aufbau (zurück im Training, noch nicht einsatzbereit) –, status_text (z. B. „Kreuzbandriss seit 20.09.“), rueckkehr (z. B. „Mitte Januar“, „unbekannt“), vertrag_bis (Jahr), kapitaen (true/false). Gesundheitszustand aus der letzten Pressekonferenz, bvb.de, kicker, LigaInsider. Verliehene Spieler gehören nicht dazu. Einsatzminuten nicht suchen.

**2c-kurz, kader_status** (bei „gesundheit“) – nur, wer gerade nicht fit ist: `{"ausfaelle": [{"name": "…", "status": "verletzt", "status_text": "…", "rueckkehr": "…"}]}`, status und Quellen wie oben, Namen genau wie in kontext.kader_namen. Die Liste muss vollständig sein: Wer nicht darin steht, gilt als fit. Ist wirklich niemand verletzt oder gesperrt, `{"ausfaelle": [], "alle_fit": true}`. Findest du keine verlässliche Übersicht, kader_status weglassen (der alte Stand bleibt). Nur wenn du dabei auf einen offiziellen Neuzugang oder Abgang stößt: neu (Liste mit Spielern wie in 2c) bzw. weg (Liste mit Namen). Keine Einsätze, Tore, Vorlagen oder Verträge suchen – die kommen nach dem nächsten Spiel.

d) **transfers** – `{"liste": [...]}`, neueste zuerst, höchstens 40: sichere Wechsel (status fix: offiziell verkündet; verlaengert: Vertragsverlängerung; leihe: Leihe offiziell) und Gerüchte (status geruecht oder verhandlung) für das aktuelle und das nächste Transferfenster, Zu- und Abgänge (richtung zugang oder abgang). Je Eintrag: name, verein (abgebender bzw. aufnehmender Verein), alter, nation (Herkunft), position, abloese (wie berichtet, z. B. „ca. 25 Mio. €“, „ablösefrei“, „Leihe, Kaufoption 15 Mio. €“), vertrag_bis, zeitpunkt („Winter 2027“, „Sommer 2027“), wahrscheinlichkeit (hoch, mittel oder gering – nur bei Gerüchten), quelle (Medium), link, datum (JJJJ-MM-TT, erste Meldung oder Bekanntgabe), text (ein Satz). Nur seriöse Quellen (bvb.de, kicker, Sky Sport, Bild, Ruhr Nachrichten, WAZ, Sport1, The Athletic, Fabrizio Romano, Transfermarkt mit Originalquelle); Erledigtes und Dementiertes weglassen.

e) **tabellen** – `{"champions_league": {"zeilen": [...], "stand": "nach dem 6. Spieltag"}}` (bzw. europa_league), solange der BVB in einer Ligaphase spielt und nur, wenn seit kontext.staende.tabellen dort gespielt wurde: alle Zeilen mit platz, team, spiele, siege, unentschieden, niederlagen, tore, gegentore, punkte. Die Bundesliga-Tabelle holt die Integration selbst.

f) **torjaeger** – nur, wenn seit kontext.staende.torjaeger ein Bundesliga-Spieltag war: `{"bundesliga_scorer": [...], "stand": "nach dem 13. Spieltag", "quelle": "…"}`: Scorerliste der Bundesliga (Tore + Vorlagen), die besten 20 mit name, verein, tore, vorlagen, spiele.

g) **trikot** – nur wenn kontext.trikot fehlt oder die Saison gewechselt hat: das aktuelle Heimtrikot der Saison: bild (https-Adresse eines Produktbilds aus dem offiziellen BVB-Shop oder von bvb.de – das Bild wird nur verlinkt, nicht kopiert), seite (Produktseite), saison („2026/27“), art („Heimtrikot“).

h) **youtube_kanaele** – nur wenn kontext.youtube_kanaele leer ist: offizielle YouTube-Kanäle, die in Deutschland frei abrufbare Zusammenfassungen von BVB-Spielen veröffentlichen (z. B. ZDFsport, Sportschau, Sky Sport, DAZN, Prime Video Sport, Borussia Dortmund) – nicht den offiziellen Bundesliga-Kanal (in Deutschland gesperrt), je `{"name": "DAZN", "id": "UC…"}` (Kanal-ID, 24 Zeichen, beginnt mit UC – auf der Kanalseite geprüft), wichtigster zuerst, höchstens 8. Keine Kanäle von Privatleuten.

i) **news_highlights** – die bis zu 5 wichtigsten BVB-Nachrichten der letzten 48 Stunden: titel, text (1–2 Sätze), link, quelle, datum.

j) **clips** – nur wenn das nächste Spiel höchstens 3 Tage entfernt ist und kontext.videos_vorhanden.naechstes_spiel noch kein pk_vor enthält (oder pk_vor in kontext.videos_vorhanden.nur_englisch.naechstes_spiel steht): die Pressekonferenz vor dem Spiel als Video, deutschsprachig bevorzugt (meist 1–2 Tage vorher, z. B. YouTube-Kanal von Borussia Dortmund oder eines Senders), gespeichert als `{"clips": [{"spiel": {"anpfiff": "…", "gegner": "…", "wettbewerb": "…"}, "art": "pk_vor", "url": "https://…", "titel": "…", "quelle": "…", "datum": "…"}]}`. Gleiche Regeln wie beim Video in Abschnitt 4. Noch nicht da → weglassen.

## 3. Aufgabe „tv“

Nur für das Spiel mit dem genannten key (siehe kontext.kommende_spiele): Sender und Sendebeginn wie in 2a prüfen und das eine Spiel speichern: `pebs_bvb.recherche_speichern {"aufgabe": "tv", "daten": {"spiele": [{…}]}}`. Fehlt noch die Pressekonferenz vor dem Spiel (siehe 2j), sie gleich mitschicken (`clips`).

## 4. Aufgabe „nachbereitung“

Für das Spiel mit dem genannten key (kontext.letztes_spiel): ergänze, was in fehlt steht. Die Nachbereitung bleibt offen, bis alles da ist – längstens bis suche_bis (3 Tage nach dem Spiel); jeder Lauf sucht erneut, was noch fehlt. Speichere `pebs_bvb.recherche_speichern {"aufgabe": "nachbereitung", "daten": {"spielbericht": {…}}}` mit:
- spiel: `{"anpfiff": "…", "gegner": "…", "wettbewerb": "…"}` (immer angeben – daran wird das Spiel erkannt),
- ergebnis („2:1“ aus BVB-Sicht), halbzeit, torschuetzen (minute, name, team bvb oder gegner, art z. B. „Elfmeter“, „Kopfball“, „Eigentor“, vorlage),
- statistik: wichtige Mannschaftswerte als `{"name": "Ballbesitz", "bvb": "54 %", "gegner": "46 %"}` (Torschüsse, aufs Tor, xG, Ecken, Fouls, Zweikampfquote, Passquote),
- noten: alle eingesetzten BVB-Spieler mit name, nr, note (kicker-Note 1,0–6,0, sobald veröffentlicht), bewertung (0–10, z. B. FotMob oder Sofascore), minuten, tore, vorlagen, text (ein Halbsatz); noten_quelle (z. B. „kicker (Noten), FotMob (Bewertung)“). Sind die kicker-Noten noch nicht da, nur die Bewertungen – die Läufe der nächsten 24 Stunden ergänzen sie. Ist die kicker-Einzelkritik nicht lesbar, darfst du eine seriöse Übersicht nehmen, die die kicker-Noten wiedergibt, und nennst das in noten_quelle,
- bester_spieler: name, nr, grund (z. B. „kicker: Spieler des Spiels“, „beste Bewertung 8,4“),
- video: offizielle Zusammenfassung, die in Deutschland **ohne Login und ohne Abo** läuft: ein YouTube-Video aus dem Kanal eines Senders oder Vereins (z. B. ZDFsport, Sportschau, Sky Sport, DAZN, Prime Video Sport, Borussia Dortmund – Kanal geprüft) oder eine Videoseite von zdf.de, sportschau.de, ardmediathek.de oder bundesliga.com; mit url (https), titel, quelle, datum. Deutschsprachige Videos (deutscher Titel bzw. Kommentar) haben Vorrang – englische Fassungen (z. B. bundesliga.com) nur, wenn es keine deutsche gibt. Steht zusammenfassung in kontext.videos_vorhanden.nur_englisch.letztes_spiel, schick eine deutschsprachige Zusammenfassung als video, sobald es eine gibt – auch wenn video nicht in fehlt steht; sie ersetzt die englische. Nie: Seiten mit Login oder Abo (z. B. sport.sky.de, dazn.com, RTL+, MagentaSport, BILDplus – die Integration lehnt sie ab), den offiziellen Bundesliga-Kanal auf YouTube (in Deutschland gesperrt), Re-Uploads und Mitschnitte von Privatkanälen, Videos aus kontext.abgelehnte_videos (vom Nutzer ausgeblendet). Bei Bundesliga-Spielen gibt es frei abrufbare Zusammenfassungen meist erst ab Montag (Kanäle des ZDF) bzw. ab Dienstag 0 Uhr (bundesliga.com, englischer Kommentar) – vorher lieber nichts. Findest du nichts, lass video weg (der nächste Lauf sucht wieder),
- bericht: 3–5 Sätze zum Spiel auf Deutsch,
- clips (nur, was du ohnehin findest – kein Grund, die Nachbereitung offen zu halten): bis zu je 2 weitere Videos mit art `interview` (Stimmen und Interviews nach dem Spiel, z. B. Sky Sport, DAZN, ZDF, BVB) und `pk_nach` (Pressekonferenz nach dem Spiel), je url, titel, quelle, datum. Gleiche Regeln wie beim video; offizielle Kanäle von Sendern, Vereinen und Nachrichtenredaktionen (z. B. WELT, Sportschau) sind erlaubt, Re-Uploads nicht. Was in kontext.videos_vorhanden.letztes_spiel steht, nicht noch einmal. Auch hier hat Deutsch Vorrang: Steht eine Rubrik in kontext.videos_vorhanden.nur_englisch.letztes_spiel, such dafür eine deutsche Fassung – bei Auswärtsspielen hält der Gastgeber die Pressekonferenz nach dem Spiel, sie steht oft auf dessen YouTube-Kanal. Eine englische Pressekonferenz entfernt die Integration dann von selbst.
Schon Vorhandenes musst du nicht noch einmal schicken; Leeres überschreibt nichts.

## 5. Regeln für alle Daten

- Nichts erfinden: Was du nicht sicher findest, lässt du weg (die Karte zeigt dann „noch offen“). Zahlen als Zahlen, Datum als JJJJ-MM-TT, Zeiten als ISO mit Zeitzone, Texte auf Deutsch.
- Nur öffentliche Fußball-Infos; keine Privatsachen von Spielern über das hinaus, was Vereine und Sportmedien berichten.
- Antwortet `recherche_speichern` mit fehler, korrigiere die genannten Stellen und schick den Teil noch einmal (höchstens zweimal).

## 6. Abschluss

Schick zum Schluss `pebs_bvb.recherche_speichern {"aufgabe": "<art>", "lauf": {"text": "<das Ergebnis in 1–2 Sätzen: was gespeichert wurde, z. B. welches Video>", "fehler": "<was nicht ging oder leer>"}}` – beides steht mit Datum und Uhrzeit im Protokoll der Karte. Letzte Antwort: eine Zeile, z. B. „tag: 2 Spiele geprüft, 6 Ausfälle, 4 News“.
