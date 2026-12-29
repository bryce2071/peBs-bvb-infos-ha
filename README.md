# peBs BVB-Infos für Home Assistant

Alles zur ersten Herrenmannschaft von **Borussia Dortmund** in einer Karte: das **nächste Spiel** mit der wichtigsten
Frage – **Kann ich es sehen?** (Free-TV, Prime Video oder deine eigenen Abos) –, Sender und **Sendebeginn**, Anpfiff,
Stadion, Ort und Land, **direkter Vergleich** mit dem Gegner, **Live-Daten** während des Spiels, danach **Statistik,
Noten und Bewertungen**, der **beste BVB-Spieler** (auf dem Trikot oben rechts) und das **offizielle Video** der
Zusammenfassung. Dazu **Spielplan**, **Tabellen** (Bundesliga, Champions League), **Torjäger und Scorer** (Liga und nur
BVB), der komplette **Kader** mit Gesundheitszustand, **Transfers** (sicher und Gerüchte) und **News** (BVB offiziell,
kicker, alle Medien) – mit Link zu bvb.de.

*English: Everything about Borussia Dortmund's first team in one Home Assistant card: next match with "can I watch it?"
(free TV, Prime Video or your own subscriptions), channel and broadcast start, kickoff, venue and country, head-to-head,
live data, ratings, best player, official highlight video, fixtures, tables, top scorers (league and BVB only), squad
with injuries, transfers and news. German user interface.*

> **Start von Home Assistant (ab 1.9.1):** Neu geholt wird erst, wenn Home Assistant fertig gestartet ist – so hält das
> Einlesen den Start nicht auf. Ein paar Minuten danach ist alles aktuell.

## Funktionen

- **Nächstes Spiel:** Wettbewerb, Runde, Datum, Anpfiff mit Countdown, Stadion, Ort, Land, Heim/Auswärts. Großes
  Urteil **„Kann ich das Spiel sehen?“** (grün/gelb/rot) mit dem Sender und dem Beginn der Übertragung; darunter, was
  du stattdessen gratis sehen oder hören kannst (Sportschau, Sportstudio, Radio) und das **nächste Spiel, das du live
  sehen kannst**. Alle Sender mit Art (Free-TV, Prime Video, Abo, Zusammenfassung, Radio) und ✓ bei deinen Abos.
- **Zähler:** orange Zahlen an „News“ und „Letztes Spiel“ für alles, was noch nicht gelesen bzw. gesehen ist – einzeln
  oder gesammelt abhaken, 10 Minuten lang rückgängig.
- **Direkter Vergleich:** Bilanz (Siege, Remis, Niederlagen, Tore) und die letzten Duelle über alle Wettbewerbe.
- **Live:** ab 30 Minuten vor dem Anpfiff jede Minute Stand, Tore, Karten, Wechsel, Statistik und Aufstellung, roter
  LIVE-Streifen auf allen Reitern.
- **Letztes Spiel:** Ergebnis, Torschützen, Statistik, Aufstellung, **kicker-Noten und Bewertungen** aller
  BVB-Spieler, bester Spieler, Spielbericht und die **offiziellen, kostenlosen Videos** (DAZN, Sky, Sportschau, ZDF,
  Prime Video, BVB – nur ohne Login und Abo, nie Uploads von Privatleuten) direkt in der Karte, in vier Rubriken:
  **Spielzusammenfassung / Highlights, Interviews vom Spiel, Pressekonferenz nach dem Spiel, Pressekonferenz vor dem
  Spiel**. Gesucht wird **bis 3 Tage nach dem Spiel** oder bis alles da ist; **„Jetzt suchen“** startet die Suche
  sofort, **„Ausblenden“** verwirft ein unpassendes Video für immer, **„Video hinzufügen“** trägt einen Link selbst ein.
  Die letzten fünf Spiele lassen sich oben auswählen. Videos, deren Kanal das Einbetten sperrt, erscheinen als
  Vorschaubild mit Link zu YouTube. **Deutschsprachige Videos haben Vorrang** (ab 1.10.0): Gibt es eine deutsche
  Fassung, steht sie oben bzw. ersetzt die englische Pressekonferenz oder Zusammenfassung.
- **Hinzugefügt und NEU:** Über jedem Video stehen Datum und Uhrzeit, wann es dazukam (bleibt immer stehen); das
  zuletzt hinzugefügte Video trägt bis zu 7 Tage lang ein gelbes **NEU** – kommt ein neueres dazu, nur noch dieses.
- **Pressekonferenz vor dem Spiel** im Reiter „Nächstes Spiel“ (ab 4 Tagen vorher).
- **Protokoll der Claude-Läufe** (Einstellungen, zugeklappt): jeder Lauf mit Datum, Uhrzeit, Aufgabe und Ergebnistext,
  was gespeichert wurde und was nicht geklappt hat; Läufe ohne offene Aufgabe zusammengefasst.
- **Sofort-Start:** „Aktualisieren“ ruft die eigenen Quellen ab und startet zusätzlich die geplante Claude-Aufgabe,
  wenn etwas offen ist (einmal einen API-Token der Aufgabe in der Karte eintragen).
- **Trikot oben rechts:** das aktuelle Heimtrikot mit **Name und Rückennummer des besten BVB-Spielers** im letzten
  Spiel (das Bild wird nur von der offiziellen Seite geladen, nicht kopiert).
- **Spielplan** aller Wettbewerbe mit „sehbar?“ je Spiel, **Tabellen** (Bundesliga mit Zonen, Champions-League-
  Ligaphase), **Torjäger und Scorer** (Bundesliga und nur BVB).
- **Kader:** alle Profis mit Rückennummer, Alter, Nation, Einsätzen, Toren, Vorlagen, Vertrag und **Gesundheitszustand**
  (fit, angeschlagen, verletzt mit voraussichtlicher Rückkehr, gesperrt …), Suche mit ✕, Sortierung, Filter.
- **Transfers:** sichere Wechsel und Gerüchte, Zu- und Abgänge, mit Ablöse, Vertragsdauer, Alter, Herkunft, Position,
  Zeitpunkt, Wahrscheinlichkeit und Quelle.
- **News:** was der BVB selbst veröffentlicht, kicker und alle Medien, alle 30 Minuten; oben die wichtigsten Meldungen.
- **Weitergeben:** Kopieren, Teilen, Als Aufgabe (peBs Familienaufgaben) und Claude fragen (peBs Assistent) – wie in
  allen peBs-Karten. Texte und Zahlen lassen sich markieren und kopieren.
- Jeder Reiter hat unten **zugeklappte Erklärungen**.

## Woher kommen die Daten?

| Quelle | Was | Wie oft |
|---|---|---|
| OpenLigaDB (frei, ohne Anmeldung) | Bundesliga-Spielplan, Ergebnisse, Tabelle, Torschützen, Vergleich | 30 min, am Spieltag 5 min |
| ESPN (frei) | Live-Stand, Ereignisse, Statistik, Aufstellung | während des Spiels jede Minute |
| Google News, kicker (RSS) | News | 30 min |
| YouTube (RSS der offiziellen Kanäle) | Zusammenfassung, Interviews, Pressekonferenzen | nach dem Spiel alle 10 min (höchstens 3 Tage), vor dem Spiel ab 4 Tagen |
| YouTube (oEmbed) | Darf das Video eingebettet werden? Titel und Kanal | für neue Videos alle 10 min |
| Claude-Aufgabe (geplant) | Sender und Sendebeginn, CL/Pokal/Testspiele, Kader mit Gesundheit, Transfers, Noten, bester Spieler, Video, CL-Tabelle, Scorer, Trikot | täglich die Sender der nächsten zwei Spiele, Verletzte und Gesperrte, wichtigste News; wöchentlich der ganze Spielplan; nach einem Spiel die Zahlen im Kader; Transfers im Januar und Juni–August täglich, sonst wöchentlich; Nachbereitung bis 3 Tage nach dem Spiel; ohne offene Aufgabe endet der Lauf sofort; zusätzlich per „Aktualisieren“ |

Solange die Recherche einen Sender noch nicht bestätigt hat, schätzt die Integration nach den deutschen TV-Rechten
(Bundesliga 2025–2029, Champions League bis 2026/27, DFB-Pokal) und schreibt „vermutlich“ dazu.

## Installation

1. Marketplace (HACS) → Benutzerdefiniertes Repository `bryce2071/peBs-ha-bvb-infos`, Kategorie Integration →
   herunterladen, Home Assistant neu starten.
2. Einstellungen → Geräte & Dienste → Integration hinzufügen → **peBs BVB-Infos** (nichts einzugeben).
3. Karte auf ein Dashboard (wird automatisch geladen, keine Ressource nötig):

```yaml
type: custom:pebs-bvb-karte
# tab: spiel        # Start-Reiter: spiel, letztes, spielplan, tabellen, torjaeger, kader, transfers, news, einstellungen
# titel: BVB
```

4. In der Karte unter **Einstellungen** deine Abos wählen (Standard: Free-TV und Prime Video).
5. **Claude-Aufgabe** anlegen (z. B. alle 2 Stunden von 07:41 bis 23:41 Uhr) mit dem kurzen Text aus
   `custom_components/pebs_bvb/anweisung/aufgabe.md` (steht auch in der Karte unter Einstellungen). Die ausführliche
   Arbeitsanweisung holt sich die Aufgabe bei jedem Lauf von der Integration (`pebs_bvb.anweisung`) – nach Updates
   muss nichts neu eingefügt werden.
6. Optional **Sofort-Start** – er braucht eine Aufgabe mit **API-Auslöser**: auf claude.ai/code/routines die Aufgabe
   bearbeiten → beim Auslöser auf + → API → Token generieren. Gibt es dort kein „+“ (Aufgaben, die Claude im Chat
   angelegt hat, kennen nur den Zeitplan), eine eigene Sofort-Aufgabe anlegen: *Neu* → *Manuell einrichten*, derselbe
   kurze Text, nur Auslöser **API**, ein Repository auswählen, als Connector nur ha-mcp. Token und Adresse
   (`…/routines/trig_…/fire`) **derselben** Aufgabe in der Karte unter Einstellungen → „Sofort-Start der
   Claude-Aufgabe“ eintragen – ein Token gilt nur für seine Aufgabe, ein leeres Feld lässt den bisherigen Wert stehen.
   Der Token geht nur über die Websocket-Verbindung (`pebs_bvb/sofort`, nur Admins) an Home Assistant, wird getrennt
   von den Daten gespeichert und nie angezeigt.

## Dienste

| Dienst | Zweck |
|---|---|
| `pebs_bvb.anweisung` | Für die Claude-Aufgabe: ausführliche Arbeitsanweisung dieser Version |
| `pebs_bvb.offene_recherche` | Für die Claude-Aufgabe: was jetzt zu recherchieren ist (tag, tv, nachbereitung) mit Kontext; `alles: true` erzwingt alles |
| `pebs_bvb.recherche_speichern` | Für die Claude-Aufgabe: Recherche speichern (`daten`: spiele, vergleich, kader, transfers, tabellen, torjaeger, spielbericht, trikot, youtube_kanaele, news_highlights); antwortet mit gespeicherten Teilen und Fehlern |
| `pebs_bvb.aktualisieren` | OpenLigaDB, ESPN, News und Videos sofort abrufen (`teil`); mit `claude: true` zusätzlich die Claude-Aufgabe starten, wenn etwas offen ist (braucht den Sofort-Start) |
| `pebs_bvb.video_ausblenden` | Video nicht mehr zeigen und nie wieder vorschlagen: mit `url` genau dieses (auch Interview oder Pressekonferenz), sonst die Zusammenfassung des Spiels (`key`, leer = letztes); die Suche läuft weiter |
| `pebs_bvb.video_hinzufuegen` | Frei abrufbares Video (`url`) zu einem Spiel eintragen: `art` zusammenfassung, interview, pk_nach oder pk_vor; `key` leer = letztes Spiel (bei pk_vor das nächste); optional `titel` |
| `pebs_bvb.gelesen` | Als gelesen abhaken: `eintraege` (Kennungen) oder `alle: news` / `alle: letztes`; `rueckgaengig: true` nimmt das letzte Abhaken 10 Minuten lang zurück |
| `pebs_bvb.einstellungen` | Abos (`free_tv`, `prime`, `sky`, `dazn`, `magenta`, `rtlplus`) und Anzeige des Zeitplans |

## Sensoren

- `sensor.pebs_bvb_naechstes_spiel` – Anpfiff (Zeitstempel) mit Gegner, Wettbewerb, Ort, Land, Sendern, Sendebeginn
- `sensor.pebs_bvb_sehbar` – ja / vielleicht / nein / unbekannt mit den Sendern
- `sensor.pebs_bvb_tabellenplatz` – Bundesliga-Platz mit Punkten und Toren
- `sensor.pebs_bvb_letztes_spiel` – Ergebnis mit Gegner, bestem Spieler und Video
- `sensor.pebs_bvb_ungelesene_news` – ungelesene News, mit den neuesten Titeln; `sofort_fehler` nennt den Grund, wenn die Claude-Aufgabe nicht starten konnte
- `sensor.pebs_bvb_neu_letztes_spiel` – Neues bei den letzten fünf Spielen (Videos, Noten, Bericht …)

## Hinweise

- Inoffiziell, keine Verbindung zu Borussia Dortmund, der DFL oder den Sendern. Logos, Trikotbilder und Videos werden
  nur von den offiziellen Seiten geladen bzw. eingebettet.
- Lizenz: MIT

## Lizenz

MIT – siehe [LICENSE](LICENSE).

## Haftungsausschluss

Privates Hobbyprojekt – kostenlos und ohne Gewähr. Die Nutzung erfolgt auf eigene Gefahr; prüfe Ergebnisse und
Einstellungen selbst, bevor du dich darauf verlässt.

*Private hobby project, provided free of charge and without any warranty – use at your own risk.*
