# Hinweise für Claude

**Erster Schritt bei jeder Änderung** (Regel des Nutzers vom 2.1.2027): die Prüfliste durchgehen – `docs/pruefliste.md` im Repo
peBs-ha-assistent. Sind alle festen Regeln in dieser Karte enthalten und richtig umgesetzt, und stimmen die Hilfetexte hinter dem
Fragezeichen noch? Was fehlt oder falsch ist, gleich mit ändern und ihm danach sagen. Schnellprüfung (zeigt nur Abweichungen):
`python werkzeuge/karten_pruefen.py <Repo-Ordner>` im Repo peBs-ha-assistent.

## Versionsnummern und Releases

- Umbenannt am 28.12.2026: Das Repo hieß bis dahin `peBs-bvb-infos-ha`. GitHub leitet alte Adressen weiter; der Marketplace
  behält in Home Assistant Ordner, Domain und Karten-Adresse unverändert – dort heißt also nichts neu.
- Jede Änderung an `custom_components/` bekommt eine neue Versionsnummer `x.y.z`: Fehlerbehebung → z, neue Funktion → y, große Umstellung → x.
- Die Nummer steht an diesen Stellen und muss überall gleich sein (der Test `tests/test_paket.py` prüft das):
  - `custom_components/pebs_bvb/manifest.json` („version“)
  - `custom_components/pebs_bvb/const.py` (`VERSION`)
  - `custom_components/pebs_bvb/frontend/pebs-bvb-karte.js` (`VERSION`)
- Nach dem Push auf `main` legt die Action „Release“ (`.github/workflows/release.yml`) Tag und GitHub-Release mit dieser Nummer an (ohne „v“, z. B. `1.0.0`). Die Commit-Texte seit dem letzten Release werden zu den Release-Notes – deshalb als Betreff „x.y.z: Was ist neu“ und darunter kurz auf Deutsch, was sich ändert.
- Ohne neue Nummer gibt es kein Release. Tags und Releases nicht von Hand anlegen oder verschieben.
- In Home Assistant installieren: warten, bis GitHub das Release zeigt (`gh api repos/bryce2071/peBs-ha-bvb-infos/releases --jq '.[0].tag_name'`), dann im Marketplace `update_information` und `download` für dieses Repo. Danach nicht selbst neu starten: Regel seit 29.12.2026 – Neustarts nur über die Neustart-Zentrale (Dienst `pebs_logs_auswertung.neustart`: vor der Installation `aktion: arbeite`, danach `aktion: wunsch`; `ausfuehren` erst, wenn der Nutzer es sagt). `anweisung/arbeitsanweisung.md` wirkt schon vor dem Neustart, der Code erst danach – zwischen Installation und Neustart sollte kein Lauf der Claude-Aufgabe liegen.

## Prüfen

- `python -m pytest -q tests` (ohne Home Assistant; `tests/ha_attrappe.py` bildet die genutzten Schnittstellen nach) – schreibt dabei `tests/beispiele/ansicht.json`.
- danach `node tests/karte_test.mjs`: zeichnet alle Reiter der Karte mit dieser Ansicht (kleines Ersatz-DOM).
- `hacs.json` nur mit Schlüsseln aus der HACS-Doku (name, homeassistant, filename, zip_release, content_in_root,
  hide_default_branch, country, hacs, persistent_directory): Die Prüfung „HACS / Marketplace“ lehnt seit 27.12.2026
  `render_readme` ab (deshalb entfernt). Die Datei liegt nicht in `custom_components/` – eine Änderung braucht keine neue
  Versionsnummer.

## Aufbau

- Reine Logik ohne Home Assistant: `logik.py` (Mannschaftsnamen, OpenLigaDB, ESPN, Spiele zusammenführen, „Kann ich es sehen?“, Recherche prüfen, News, YouTube, offene Aufgaben), `tv.py` (Schätzung der Sender nach den deutschen TV-Rechten – bei neuen Rechteperioden anpassen: Bundesliga bis 2028/29, Champions League bis 2026/27).
- Home-Assistant-Teil: `kern.py` (Takt jede Minute, Abrufe spielplan/news/vergleich/live/videos mit eigenen Abständen, Ansicht für Karte und Sensoren, Dienste), `quellen.py` (HTTP), `__init__.py` (Dienste, Websocket `pebs_bvb/daten` und `pebs_bvb/abonnieren`, Karte als extra_js_url), `sensor.py`, `config_flow.py`.
- Karte `frontend/pebs-bvb-karte.js`: oben Hilfen, dann die Bausteine „gleich in allen peBs-Karten“ (Rückmeldung beim Speichern, animierter Aktualisieren-Knopf, ✕ zum Leeren, Markieren und kopieren, Weitergeben) – unverändert aus den anderen peBs-Karten übernehmen, wenn sie sich dort ändern –, dann die Klasse `PebsBvbKarte`. Die Karte setzt nur Bereiche neu, deren HTML sich geändert hat (`_setzen`), damit Videos weiterlaufen und Eingaben nicht verloren gehen. Jeder Reiter endet mit zugeklappten Erklärungen (`_erkl…`) – neue Funktionen dort beschreiben.
- Claude-Aufgabe: Im Zeitplan steht nur der kurze Text `anweisung/aufgabe.md` (feste Regeln mit den erlaubten Diensten). Die ausführliche `anweisung/arbeitsanweisung.md` liefert der Dienst `anweisung` – Änderungen am Ablauf oder am Datenformat nur dort (und in `logik.recherche_pruefen`). Braucht Claude einen neuen Dienst, muss er auch in `aufgabe.md` – dann den kurzen Text in beiden Aufgaben (planmäßig und Sofort, siehe unten) neu einfügen. Die Arbeitsanweisung bleibt unter 20.000 Zeichen (Test).
- Sofort-Start (ab 1.1.0): Der Dienst `aktualisieren` mit `claude: true` (Karte: „Aktualisieren“, „Jetzt suchen“) startet die geplante Aufgabe über die Routine-Schnittstelle (`POST …/routines/trig_…/fire`, Kopf `anthropic-beta: experimental-cc-routine-2026-04-01`) – nur wenn `offene_aufgaben` etwas liefert, höchstens alle 10 Minuten und 6-mal pro Stunde. Token und Adresse setzt nur der Websocket-Befehl `pebs_bvb/sofort` (Admins; bewusst kein Dienst, damit der Token nicht im Ereignisverlauf steht); gespeichert in eigenem Store `pebs_bvb.sofort`, nie in Ansicht, Daten-Store, Logs oder Tests mit echten Werten.
- Nachbereitung: offen bis `NACHBEREITUNG_STUNDEN` (72 h) nach Abpfiff oder bis Noten, bester Spieler, Video und Bericht da sind; nur Bewertungen ohne kicker-Noten gelten in den ersten `KICKER_NOTEN_STUNDEN` (24 h) als „Noten fehlen“. Die eigene YouTube-Suche läuft `VIDEO_SUCHE_STUNDEN` (72 h).
- Videos: nur frei abrufbare Seiten aus `VIDEO_SEITEN` (YouTube, zdf.de, sportschau.de, ardmediathek.de, bundesliga.com) – keine mit Login oder Abo wie sport.sky.de; `recherche_pruefen` lehnt andere ab, `_nach_update` entfernt Altbestand. Mit „Ausblenden“ (Dienst `video_ausblenden`) verworfene Videos landen in `abgelehnte_videos` und werden weder von der eigenen YouTube-Suche noch aus der Recherche wieder übernommen (Kontext `abgelehnte_videos`).
- Weitere Videos je Spiel (ab 1.3.0): `daten["clips"]` = {Spiel-Schlüssel: [{art interview|pk_nach|pk_vor, url, titel, quelle, datum, einbettbar, herkunft youtube|recherche|manuell}]}; die Zusammenfassung bleibt `berichte[key].video` bzw. `auto.videos[key]`. Jedes Video steht nur an einer Stelle (`_clips_speichern`, `_video_hinzufuegen`, `recherche_speichern`); von Hand Eingetragenes (`video_hinzufuegen`) geht vor und steht zuerst; stand das Video schon bei diesem Spiel (z. B. von der Suche gefunden), übernimmt `_video_hinzufuegen` Titel, Kanal, Datum und `einbettbar` (ab 1.3.1 – YouTube nennt bei gesperrter Einbettung keinen Titel). Die eigene Suche (`_videos`, `logik.clips_finden`) läuft nach dem letzten Spiel bis `VIDEO_SUCHE_STUNDEN` und vor dem nächsten ab `PK_VOR_TAGE`. `_einbettung` fragt YouTube-oEmbed (200 = einbettbar mit Titel/Kanal, 401/403 = gesperrt → Karte zeigt Vorschaubild mit Link, 400/404 = weg und in `abgelehnte_videos`). Ansicht: `letzte_spiele` (die letzten `LETZTE_SPIELE`, neuestes zuerst; `letztes` = erstes davon), `naechstes.clips`, `video_arten`.
- Deutsch hat Vorrang (ab 1.10.0, Wunsch des Nutzers vom 27.12.2026): `logik.sprache_raten(titel, beschreibung)` rät die Sprache aus Wortlisten (`_DEUTSCH`/`_ENGLISCH`, starke Merkmale wie „Pressekonferenz“, „Spieltag“, „„“ bzw. „press conference“, „matchday“; Titel zuerst, bei Gleichstand die Beschreibung) → "de", "en" oder "" (unklar); `clip_sprache` nimmt das beim Finden gespeicherte Feld `sprache`. `SPRACH_RANG`: de 0, unklar 1, en 2. `clips_sortieren` (in `clips_vereinen`, `clips_finden` und `_clips_von`): von Hand Eingetragenes zuerst, dann nach Rang; je Spiel nur eine Pressekonferenz – eine englische fällt weg, sobald eine deutsche da ist (nicht bei Interviews, nie bei „manuell“). `highlight_finden` nimmt den besten Rang. `kern._zusammenfassung(key)` bestimmt die angezeigte Zusammenfassung: „manuell“ gilt immer, sonst bester Rang (bei Gleichstand der Bericht vor `auto.videos`); `_videos` sucht im 72-h-Fenster weiter, solange sie englisch ist, und ersetzt sie nur durch einen besseren Rang. `video_ausblenden` ohne url trifft die angezeigte Zusammenfassung. Kontext `videos_vorhanden.nur_englisch` (letztes_spiel/naechstes_spiel; „manuell“ zählt nie) – die Arbeitsanweisung lässt Claude dann eine deutsche Fassung suchen (auch die Zusammenfassung, wenn video nicht fehlt). `recherche_speichern` überschreibt eine von Hand eingetragene Zusammenfassung nicht (Fehlermeldung „von Hand eingetragen“).
- Hinzufügezeit und NEU (ab 1.5.0): Jedes Video (Zusammenfassung `berichte[key].video`/`auto.videos[key]` und `clips`) hat `hinzugefuegt` = erstes Auftauchen bei diesem Spiel; bleibt beim Wiederfinden (`_clips_speichern`), Umsortieren und erneuten Schicken erhalten (`_hinzugefuegt`), "" = unbekannt (Altbestand, `_nach_update`). `daten["video_neu"]` = neueste Hinzufügezeit, sinkt nie (`logik.video_neu_zeit`); die Ansicht markiert Videos mit genau dieser Zeit `neu` bis `neu_bis` (`VIDEO_NEU_TAGE`, `logik.video_mit_neu`) – nur in der Ansicht, nie in den Daten. Karte: `_videoZeit` über jedem Video (nur feste Zeiten, damit laufende Videos nicht neu starten).
- Lesestand und Zähler (ab 1.7.0): `daten["gelesen"]` = {seit, ids: {Kennung: Zeit}, zuletzt}. Kennungen: `n:` Meldung (Titel), `w:` „Das Wichtigste“ (Link), `s:<Spiel>#<Teil>` bzw. `s:<Spiel>#v:<Video>` (`logik.news_id`, `logik.spiel_elemente`; Noten mit kicker-Noten heißen `noten+kicker` und sind damit wieder neu). Neu = nicht in `ids`; bei News und Ergebnis/Statistik/Aufstellung zusätzlich nicht älter als `seit`. In der Ansicht: `gid`, `ungelesen`, `teil_ids`, `neu` {news, letztes, rueck_bis} – nie in den Daten. Dienst `gelesen` (eintraege | alle news/letztes | rueckgaengig); selbst eingetragene Videos gelten als gelesen. Sensoren `ungelesene_news` und `neu_letztes_spiel` liefern die Zahl fürs Menü (www/peBs-menue-zahlen in Home Assistant, liest auch `.zahl` an den Reitern). Karte: `_neuKnopf` steht immer im HTML, `_neuZeigen` blendet nur ein und aus (Videos laufen weiter). Neuer Teil im Reiter „Letztes Spiel“ → in `spiel_elemente` und mit `_neuKnopf` in der Karte ergänzen.
- Protokoll der Claude-Läufe (ab 1.5.0): `offene_recherche` beginnt einen Lauf (`daten["lauf_offen"]`); ohne offene Aufgabe zählt ein „leer“-Eintrag hoch. `recherche_speichern` sammelt teile und probleme, die Abschlussmeldung `lauf` macht daraus einen Eintrag in `daten["protokoll"]` (neuester zuerst, `MAX_PROTOKOLL`); nach `LAUF_PAUSE_STUNDEN` ohne Meldung gilt ein Lauf als abgebrochen (`logik.protokoll_*`). Karte: Einstellungen → `_protokoll`, zugeklappt; Auf/Zu merkt sich die Karte über `data-offen` (`_aufToggle`).
- Kürzere tägliche Recherche (ab 1.11.0, Wunsch des Nutzers vom 29.12.2026, vorher 28–54 Minuten je Lauf): `logik.tagesumfang` legt fest, was die Aufgabe „tag“ heute umfasst, und steht als `umfang` in `offene_recherche` – `spiele_alle` (einmal pro Woche, `WOCHE_STUNDEN`) oder `spiele` (Schlüssel der nächsten `TAG_SPIELE`), `kader` „voll“ (nach einem Spiel) oder „gesundheit“, `transfers` (täglich in `TRANSFER_MONATE`, sonst wöchentlich). `alles: true` holt alles. `kader_status` {ausfaelle, alle_fit, neu, weg} ändert nur den Gesundheitszustand (`logik.kader_status_anwenden`; wer nicht unter ausfaelle steht, wird fit), Zahlen und `kader.stand` bleiben, eigener Stand `kader.status_stand`. `recherche_stand.spiele_alle` = letzter ganzer Spielplan (gesetzt beim Speichern, wenn `spiele_alle_offen` vom Beginn des Laufs gilt). Einsatzminuten im Kader gibt es nicht mehr.
- Zum bloßen Nachsehen nie `offene_recherche` aufrufen – das beginnt einen Lauf im Protokoll. Stattdessen den Websocket-Befehl `pebs_bvb/daten` (Feld `recherche`). Den Stand der Läufe liest auch die Karte „Claude-Aufgaben“ in Home Assistant (`www/peBs-menue-zahlen/claude-aufgaben.js`: `recherche.protokoll` mit `zeit`, `leer`, `laeuft`, `text`, `fehler`) – diese Felder nicht umbenennen, ohne dort mitzuziehen.
- Datenformat der Recherche: siehe Arbeitsanweisung; `recherche_pruefen` bereinigt, `recherche_speichern` im Kern führt zusammen (spiele nach Spiel, vergleich nach Gegner, spielbericht nach Spiel-Schlüssel `JJJJ-MM-TT|gegner`, Rest ersetzt).

## Öffentliches Repo

- Nur öffentliche Fußballdaten; keine Zugangsdaten, keine privaten Angaben des Nutzers in Code, Tests oder Commits.
- Keine Bilder von Vereinslogos, Trikots oder Spielern ins Repo – die Karte lädt sie nur von den offiziellen Adressen.

## Position halten (gemeinsamer Baustein)

- `PebsPosition` steht vor den übrigen gemeinsamen Bausteinen und ist in allen peBs-Karten gleich (zuletzt aus peBs
  Kostenaufstellung 1.6.0) – Änderungen in allen Karten mitziehen. Eingebunden mit `PebsPosition.anbinden(this.shadowRoot)`
  direkt nach `attachShadow`: Was angetippt wurde, bleibt beim Neuzeichnen an seiner Stelle (verschwindet es, rückt das
  Nächste nach); ohne Tippen bleibt stehen, was oben im Bild ist. Eigenes Rollen, Mausrad, Tasten und eine Größenänderung
  des Bildes (Handy-Tastatur) beenden den Halt.
- Von selbst rollt die Karte nur über `PebsPosition.zeigen(el)`: nur so weit, dass der Anfang zu sehen ist
  (`{ ganz: true }`: das ganze Element, wenn es passt) – kein `scrollIntoView` mit `block: "start"`/`"center"`, nie von
  selbst ganz nach oben. `{ oben: true }` nur für Sprünge aus einer anderen Karte (Link mit Parameter).
- `PebsPosition` ab 1.6.1: fängt `wurzel.innerHTML = …` ab und hält die Höhe der Karte, bis die neue `ha-card` ihren
  Inhalt zeigt (Lit zeichnet erst im nächsten Microtask – vorher rollte die Seite beim Tippen ganz nach oben); beim
  Tippen gelten zuerst Elemente mit `data-…`/`id`, dann erst Klassen. Gleich in allen peBs-Karten (seit 24.12.2026).

## ✕ zum Leeren (gemeinsamer Baustein)

- Regel für alle peBs-Karten (Wunsch des Nutzers vom 8.12.2026): in jedem Eingabe- und Suchfeld ein ✕ zum Löschen des
  Eingetippten. `PebsLeeren` in `custom_components/pebs_bvb/frontend/pebs-bvb-karte.js` steht vor „Markieren und
  kopieren“ und ist in allen peBs-Karten mit Eingabefeldern gleich – Änderungen in allen Karten mitziehen; für neue
  Karten unverändert aus einer bestehenden nehmen. Eingebunden mit `PebsLeeren.anbinden(this.shadowRoot)` in
  `PebsBvbKarte`. Neue Felder brauchen nichts: Der Baustein kennzeichnet sie selbst (MutationObserver, Attribut
  `data-pebs-x`).
- Verhalten: Steht etwas im Feld, zeigt es rechts ein ✕ – in Suchfeldern immer (`type="search"` oder „such“, „search“,
  „filter“ in Name, Klasse, Platzhalter bzw. `data-*` → `data-pebs-x="suche"`), in anderen Feldern nur mit Fokus, am
  Rechner auch beim Darüberfahren. Schmale Felder (unter 110 px, `data-pebs-x-eng`) bekommen ein kleineres ✕,
  mehrzeilige eins oben rechts (links vom Rollbalken). Tipp aufs ✕: Feld leer, `input` sofort, `change` beim Verlassen
  des Felds wie beim Tippen – oder sofort, wenn es nicht ausgewählt war; ein nicht ausgewähltes Suchfeld bekommt dabei
  keinen Fokus (am Handy geht keine Tastatur auf). Strg+Z gleich danach holt den Text zurück.
- Technik: Das ✕ ist ein Hintergrundbild im Feld (kein zusätzliches Element, das Layout bleibt); der Tipp in seinen
  Bereich wird in der Capture-Phase der Wurzel abgefangen (`pointerdown`, `mousedown`, `click`). Felder ohne
  Platzhalter bekommen `placeholder=" "`, damit `:placeholder-shown` „leer“ erkennt. Seit 28.12.2026 (Version 1.10.1)
  prüft auch `mousedown` den Tipp, wenn kein `pointerdown` ankam – am Handy schluckt der Griff zum Vergrößern
  niedriger Textfelder (unten rechts, für Finger rund 30 px groß) sonst die Berührung, nur `mousedown` und `click`
  kommen an.
- Ohne ✕ bleiben Datum und Uhrzeit, Haken, Schieber und Dateiauswahl, schreibgeschützte Felder und Felder mit
  `data-pebs-x="aus"` – für Felder mit eigenem Knopf zum Leeren (hier keins).
- Erklärt zugeklappt unter „So funktionieren die News“ („So funktioniert der Kader“ nannte das ✕ im Suchfeld schon) (Punkt „✕ zum Leeren“, seit 1.10.2).

## Weitere zeigen: Ansicht bleibt stehen (ab 1.6.2)

- Jeder Knopf, der Zeilen nachlädt („Weitere zeigen“, „Alle … zeigen“), bekommt das Attribut `data-pebs-weiter` (bei
  Umschaltern nur zugeklappt). `PebsPosition` hält dann fest, was über dem Knopf steht; die neuen Zeilen wachsen nach unten.

## Dubletten (Regel für alle peBs-Integrationen, festgelegt am 27.12.2026)

- Wunsch des Nutzers: Vor jedem automatischen Anlegen oder Übernehmen prüfen, ob es das schon gibt.
  - Sicher doppelt: das neue Exemplar von selbst weg, das ältere bleibt mit allem, was daran hängt. Nur eine Meldung
    „… war eine Dublette“ – keine Aufgabe, zählt nirgends mit –, mit „Zurückholen“, wo es geht.
  - Unsicher: eine Frage „Ist das doppelt?“ mit Ja und Nein und beiden Dokumenten bzw. Einträgen direkt darunter
    (nebeneinander, am Handy untereinander). Nur dann eine Aufgabe.
  - Anderes Datum, anderer Betrag, andere Nummer oder eine andere Person im Haushalt: kein Doppel, keine Frage.
- Dokumente (Paperless, Synology Drive) prüft und löscht nur peBs Assistent; hier geht es um die eigenen Einträge.
  Vorbild: Repo peBs-ha-assistent, `dubletten_logik.py`, `dubletten.py`, in der Karte `_dublettenHtml` und
  `_dubletteFrageHtml` (dort in der CLAUDE.md: „Dubletten ab“).
- Diese Regel ist hier nur festgehalten. Was es in dieser Integration schon gegen Doppeltes gibt, steht oben; bei der
  nächsten passenden Änderung angleichen. Verlangt eine Regel oben ausdrücklich ein OK vor dem Löschen, vorher fragen.

## Aktualisieren-Knopf und „Zuletzt aktualisiert“ (feste Regel für alle peBs-Karten, 27.12.2026)

- Jeder Knopf, der Daten neu holt, nutzt den gemeinsamen Baustein `PebsAktualisieren` (Attribut `data-pebs-ak`, unverändert
  aus den anderen Karten): Solange es läuft, dreht sich das ⟳; danach kurz ✓ (grün) oder rot mit dem Grund. Holt die
  Integration von selbst Daten, setzt die Karte `data-pebs-ak="laeuft"`.
- Beim Knopf steht immer `pebsStand(zeit)`: „Zuletzt aktualisiert: TT.MM.JJJJ, HH:MM Uhr“ – mit Datum, nicht „Stand“,
  „heute“ oder „vor 5 Min.“. `zeit` ist der letzte gelungene Abruf der Integration; lädt der Knopf nur die Ansicht neu,
  der Zeitpunkt dieses Ladens. Nach dem Aktualisieren muss dort die neue Zeit stehen.
- `pebsStand` steht direkt hinter `PebsAktualisieren` und ist in allen peBs-Karten gleich.

## Zugangs-Alarm (ab 1.8.1)

- `sensor.pebs_bvb_ungelesene_news` hat das Attribut `sofort_fehler` (Text aus `logik.sofort_fehlertext`, sonst leer). Steht darin
  „abgelehnt“ oder „Kein Zugriff“, meldet sich in Home Assistant der gemeinsame Zugangs-Alarm
  (`binary_sensor.pebs_zugang_claude_bvb` → Handy-Meldung und Karte auf der Startseite). Beschreibung:
  `www/peBs-zugaenge/README.md` in Home Assistant. Attribut und diese Wörter nicht ändern, ohne dort mitzuziehen.

## „Antworten“ im Baustein „Weitergeben“ (gemeinsamer Baustein, ab 1.6.0)

- Wunsch des Nutzers (20.12.2026): direkt unter Claudes Antwort antworten können, ohne woandershin zu springen.
- Unter der letzten beantworteten Rückfrage aus „Claude fragen“ steht „Antworten“ – das Feld öffnet sich genau dort
  (`fragenFormular(karte, k, auf)`), gesendet über `pebs_assistent.frage` mit `antwort_auf`; Claude sieht dabei Frage
  und Antwort davor. Erklärung zugeklappt in der Hilfe („Claude antworten (neu in 1.6)“). Abhaken durch Claude
  (`erledigen` → `<domain>.eintrag_erledigt`, peBs Assistent ab 1.68.0) gibt diese Karte nicht mit – ohne ändert sich
  nichts. Den Baustein in allen peBs-Karten gleich halten (Vorlage: eine aktuelle Karte, z. B. peBs Kontoauszüge).

## Sofort-Start: Aufgabe mit API-Auslöser (Stand 14.12.2026)

- Token und Adresse müssen zur selben Aufgabe gehören – ein Token gilt nur für seine Aufgabe; sonst lehnt die
  Schnittstelle ab („abgelehnt“ → Zugangs-Alarm). `pebs_bvb/sofort` lässt ein leeres Feld unverändert: Wer nur den
  Token tauscht, behält die alte Adresse.
- Aufgaben, die Claude im Chat angelegt hat (`create_trigger`), haben als Auslöser nur einen Zeitplan, kein „+“ für
  API. Dann eine eigene Sofort-Aufgabe: claude.ai/code/routines → Neu → „Manuell einrichten“, Text
  `anweisung/aufgabe.md`, nur Auslöser API, ein Repository auswählen, Connector nur ha-mcp (die Aufgabe liest
  Webseiten – kein Postfach-Zugriff). API-Auslöser und Token legt nur der Nutzer im Web an.
- Beim Nutzer so eingerichtet (14.12.2026): „peBs BVB-Infos – Recherche“ (im Chat angelegt, mit `update_trigger`
  änderbar; Zeitplan anfangs alle 2 Stunden, seit 27.12.2026 täglich um 9:41 und 23:41 Uhr) und „peBs BVB-Infos - Sofort ausführen“ (nur API, im Web angelegt – nur der Nutzer
  kann sie im Editor ändern); die Adresse im Sofort-Start zeigt auf die Sofort-Aufgabe.
- README, Karte (Einstellungen → Sofort-Start mit den Hinweisen unter Token und Adresse, Hilfe `_erklSofort`) und
  `kern.TEXT_TOKEN_FALSCH` beschreiben beide Wege (ab 1.8.2).

## Fragen an Claude als orange Zahl (ab 1.9.0, Regel für alle peBs-Karten mit „Claude fragen“)

- Wunsch des Nutzers (27.12.2026): Alles, was er in Home Assistant in ein Claude-Feld eingibt, bekommt eine orange Zahl
  und zählt in jedem Bereich mit, wo das geht – vom Absenden, bis die Antwort gesehen ist.
- Der Baustein „Weitergeben“ (gleich in allen peBs-Karten, Stand peBs Assistent 1.97.0) schickt beim Fragen den Reiter
  mit (`pebsReiter()` der Karte) und hat die Helfer `claudeAnzahl` (je Eintrag, Schlüssel wie bei
  `PebsWeitergeben.knoepfe`), `claudeJeReiter` (Fragen ohne oder mit unbekanntem Reiter zählen beim angegebenen Reiter,
  so ergeben die Reiter zusammen alle Fragen der Karte), `claudeZahl` (orange mit Sprechblase, `.pebs-claude-zahl`) und
  `claudeNeu` (in `set hass`: neu zeichnen, wenn sich die Zahlen ändern). Daten: `sensor.pebs_assistent_in_arbeit`,
  Attribute `claude_schluessel` und `claude_reiter`. peBs Menü-Zahlen färbt die Zahl grau, wenn „Fragen an Claude“ der
  Karte nicht mitzählt.
- Hier: Reiter über `claudeJeReiter` in `_tabsHtml` (ältere Fragen ohne Reiter bei „Nächstes Spiel“), Transfers mit eigener Zahl (`bvb-transfer-…`). Nächstes und letztes Spiel sind ganze Reiter – dort trägt der Knopf „Claude fragen“ die Zahl (peBs Menü-Zahlen). `set hass` baut bei `claudeNeu` neu (`_gebaut = false`). Hilfe: Absatz in den Erklärungen.
- Neue Einträge mit „Claude fragen“ bekommen die Zahl ebenso, neue Bereiche die Summe ihrer Einträge.

## Zeitgeber erst nach dem Start (ab 1.9.1, gemeinsamer Baustein)

- `nach_start.py` ist in allen Integrationen mit diesem Baustein gleich (Änderungen überall mitziehen): `async_call_later`
  und `async_track_time_interval` von dort statt aus `homeassistant.helpers.event` nehmen – `tests/test_nach_start.py`
  prüft das. Die Zeit läuft erst ab dem fertigen Start. Grund: Home Assistant wartet am Ende des Starts auf alle
  angemeldeten Aufgaben, höchstens 5 Minuten; das Einlesen hielt den Start so lange auf. Auch der erste Lauf beim Start
  gehört dahin – kein `hass.async_create_task` in `async_start`.
  Eingebaut in (Stand 27.12.2026): Assistent, Kostenaufstellung, Versicherungen, Strom & Wasser, Gehaltsabrechnungen,
  Kontoauszüge, Krankenkassenleistungen, Diabetes-Live, Hausanalyse, Garantieablaufliste, Google Play, Laborwerte,
  Einkäufe, Update-Überwachung, Grundlast, YouTube-Serien, FRITZ!Box-Infos, BVB-Infos, Geräteverwaltung. Bewusst nicht:
  YourLoops und Medikamente (Alarme und Erinnerungen sollen nach einem Neustart nicht später kommen), Warmwasser und
  Aquarium (Steuerung), Logs-Auswertung (misst den Start selbst); Fahrtenbuch und Dawarich warten schon selbst mit
  `async_at_started`; die übrigen haben beim Start keine solche Aufgabe.

## Veröffentlichung: Lizenz, Haftungsausschluss, keine echten Daten

Das Repo ist öffentlich. Seit 6.12.2026 gilt (so für alle peBs-Repos festgelegt):

- Lizenz MIT (Datei `LICENSE`). Die README endet mit dem Abschnitt „Haftungsausschluss“ (privates Hobbyprojekt,
  kostenlos und ohne Gewähr, Nutzung auf eigene Gefahr, darunter eine englische Zeile) – beim Überarbeiten der
  README stehen lassen.
- Tests, Beispiele und Kommentare nur mit erfundenen Namen und Orten (z. B. „Musterstadt“): keine echten Namen,
  Adressen, Koordinaten, Kennzeichen, Vertrags- oder Versichertennummern, Zugangsdaten oder Messwerte.

## Volle Breite (ab 1.12.0)

Regel des Nutzers (30.12.2026) für alle peBs-Karten: Die Karte nutzt immer die ganze Breite (100 %), passend zum Gerät.
Keine feste Höchstbreite (`max-width` in Pixeln) und kein `margin: 0 auto` am äußeren Rahmen der Karte (`:host`, `ha-card`,
äußerster Behälter). Begrenzt werden dürfen nur einzelne Teile im Inneren (Fenster, Hinweiszettel, Fließtext, einzelne Felder).
Im Dashboard steht eine Karte, die allein auf einer Ansicht ist, in einer Ansicht vom Typ `panel` – eine Abschnitts-Ansicht
(`sections`) begrenzt die Breite selbst. In der Karte zugeklappt erklärt („Volle Breite“).

## Fragezeichen und Zahnrad (ab 1.13.0, gemeinsamer Baustein `PebsLeiste`)

- Regel des Nutzers für alle peBs-Karten (30.12.2026, Muster: peBs FRITZ!Box-Infos 1.14.0): Erklärungen stehen nur hinter
  einem Fragezeichen, Einstellungen nur hinter einem Zahnrad – beide rechts außen in einer schmalen Zeile über der Karte.
  Nur die Zeichen öffnen (nicht die Zeile, kein Pfeil nach unten). Der Bereich geht direkt darunter auf: Erklärungen grün
  umrandet, Einstellungen blau (`#1976d2`), Kopf- und Fußzeile in der Rahmenfarbe mit Pfeil nach oben, beide schließen auf
  ganzer Breite. Abschnitte der Erklärungen als kräftige Balken: „Zu den Einstellungen“ (nur solange sie offen sind),
  „Zum Reiter …“ (nur der gerade offene Reiter – nicht überall dieselbe Hilfe), „Allgemein“.
- Baustein `PebsLeiste` (Block „Fragezeichen und Zahnrad (gleich in allen peBs-Karten)“, Vorlage: peBs-ha-update-ueberwachung (ab 1.3.0)) –
  unverändert übernehmen. Er hält Zeile und Bereiche in einem eigenen Knoten (`#pl`) und setzt ihn nach jedem Zeichnen an
  den Anfang des Schattenbaums: `PebsLeiste.zeichnen(this, { hilfe, einst, einstHilfe, geaendert, neu })` direkt nach
  dem Zeichnen, vor dem Anbinden der Klicks. Offen/zu: `PebsLeiste.offen(karte, name)`, `PebsLeiste.oeffnen(…)`.
- peBs Menü-Zahlen (ab 2.14.0): `pebsEinstellungenPlatz()` gibt `PebsLeiste.platz(this)` zurück – bei offenen
  Einstellungen `#pl-mz`, sonst `null`. Dort stehen die Schalter „Im Menü mitzählen“; Menü-Zahlen zeigt für die Karte kein
  eigenes Zahnrad mehr. Hat die Karte keine eigenen Einstellungen, zeigt sie das Zahnrad nur, wenn Menü-Zahlen nachfragt.
- In dieser Karte:
  - Den Reiter „Einstellungen“ gibt es nicht mehr (nicht wieder in `TABS` aufnehmen): `_tabEinstellungen()` steht ohne den Teil `erkl` im blauen Bereich, dieser Teil als „Zu den Einstellungen“ hinter dem Fragezeichen. `tab: einstellungen` in der Kartenkonfiguration und Links mit `data-tab="einstellungen"` öffnen den Bereich.
  - `_render` nimmt den Teil `erkl` aus dem Reiter heraus; `_plZeichnen()` zeigt ihn als „Zum Reiter …“, darunter `_erklAllgemein()`. `schonen: true`, weil die Karte nur Teile neu zeichnet.
  - Tests: Block „Fragezeichen und Zahnrad“ am Ende von `tests/karte_test.mjs`.
- Auf- und Zuklappen: gemeinsamer Baustein `PebsKlappen` (unverändert aus peBs News 1.10.0), eingebunden mit
  `PebsKlappen.anbinden(shadowRoot)` – Doppelpfeil rechts an jeder aufklappbaren Zeile, ganze Zeile antippbar, Zeile
  „Zuklappen“ am Ende; ausnehmen mit `data-pebs-klapp="aus"`. Keine eigene `summary::after`-Gestaltung in der Karte.
- Neue Erklärungen weiter mit `_hilfe(…)` im betroffenen Reiter schreiben – sie landen von selbst hinter dem Fragezeichen.
  Nicht wieder unten in den Reiter oder als eigenen Reiter „Hilfe“/„Einstellungen“ bauen.
- Geprüft am 30.12.2026 im Test-Browser (echtes Chrome mit nachgebautem Home Assistant: Fragezeichen, Reiterwechsel,
  Zuklappen, Platz für Menü-Zahlen übersteht das Neuzeichnen); im echten Home Assistant vom Nutzer noch nicht angesehen.

### Zeilenfarben, Version in der Kopfzeile (ab 1.13.1, Baustein `PebsLeiste` wie in peBs-ha-youtube 1.26.5)

- Aufklappbare Zeilen im grünen und blauen Bereich hinterlegt (`--pl-zeile` grau, `--pl-zeile-offen` hellgrün/hellblau, oben und „Zuklappen“ unten) und schmaler.
- Im blauen Bereich keine Trennlinien (`section`, `hr`) und kein Leerraum vor den Überschriften-Balken.
- Versionsnummer rechts in der Kopfzeile: Getter `pebsVersion` der Karte (oder `version` an `PebsLeiste.zeichnen`); eigene Versionszeilen in Erklärungen/Einstellungen entfernt.

## Groß ansehen und drucken (ab 1.14.0, gemeinsame Ansicht im peBs Assistenten)

- Wunsch des Nutzers vom 2.1.2027: „Drucken“ und Zoomen mit zwei Fingern überall, wo ein Dokument, ein Foto „oder sonst
  irgendwas“ angezeigt oder geöffnet wird. Die Ansicht liegt einmal im peBs Assistenten (ab 1.122.0,
  `frontend/pebs-ansehen.js`; Abschnitt „Gemeinsame Ansicht“ in dessen CLAUDE.md, Angaben in dessen README).
- Hier nur das Merkmal `data-pebs-ansehen` (Helfer `pebsAnsehen`, `pebsAnsehenDa`, `pebsPaperless` – gleich in allen
  peBs-Karten): Den Tipp fängt der Assistent am `document` ab, die Karte sieht ihn nicht. Ohne Assistenten bleibt alles wie
  vorher. Stelle: das Trikot (`_trikot`) – ein Tipp aufs Bild öffnet es groß, auf den Text darunter wie bisher die Webseite. Videos und Logos bewusst nicht.
- Neue Stellen, die eine Datei zeigen oder öffnen, ebenso bauen – nicht mit `window.open` auf eine Datei. Ausdrückliche
  Knöpfe „In Paperless“ und „Öffnen“ bleiben.
- Ab 1.15.0 (Wunsch des Nutzers vom 2.1.2027: auch Logos und Videos):
  - Logos und Vorschaubilder brauchen in der Karte nichts: Zwei Finger auf irgendeinem Bild öffnen die Ansicht, das macht der
    Assistent ab 1.124.0 für alle Dashboards. `data-titel` am `<img>` nennt den Titel (sonst der fette Text der Zeile).
  - Laufendes Video: Baustein `PebsVideoZoom` (Leiste unter dem Video, `.pebs-vz`). Ein iframe bekommt jede Berührung selbst,
    deshalb der Knopf „Zoomen“: Solange er an ist, liegt `.pebs-vz-flaeche` darüber. Während der Geste nur `transform`, danach
    `_fest` mit echter Größe (YouTube holt dann ein schärferes Bild). Der Zustand hängt am Element (`video.__vz`) – das HTML
    bleibt gleich, damit `_setzen` den Bereich nicht neu baut und das Video nicht von vorn beginnt.
  - Prüfen: In Playwright mit `device_scale_factor` zeigt Chrome das vergrößerte fremde iframe falsch (schwarze Fläche) – mit
    `no_viewport=True` und `--force-device-scale-factor=2` stimmt es.
