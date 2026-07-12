# KlausurWerk

Serverlose Webanwendung zur Planung, kriterialen Bewertung und Auswertung von Klausuren in Englisch und Französisch.

## Funktionen

- Klausuren aus vier Vorlagen oder frei anlegen
- Kompetenzbereiche und Gewichtungen anpassen
- proportionale Neugewichtung aus dem Standard 20/55/25
- Schreibteilaufgaben, Operatoren, Aufgabenarten und Erwartungshorizonte verwalten
- Bewertung von Inhalt und Sprache auf der Skala 0–15
- Hörverstehen aus Bewertungseinheiten automatisch in Notenpunkte umrechnen
- Prüflinge und mehrere Klausuren lokal verwalten
- Plausibilitätshinweise, Kursstatistik und Notenpunktverteilung
- Export als JSON, CSV und echte `.xlsx`-Arbeitsmappe
- druckoptimierte Einzelgutachten und Kursübersichten zum Speichern als PDF
- lokale Speicherung in IndexedDB, kein Konto und kein Server
- installierbar und nach dem ersten Laden offline nutzbar

## Datenschutz

Die Anwendung überträgt keine Klausur- oder Schülerdaten. Alles wird im Browser des verwendeten Geräts gespeichert. Das Löschen der Website-Daten kann die lokalen Daten entfernen. Regelmäßige JSON-Sicherungen werden dringend empfohlen.

Bei gemeinsam genutzten Geräten sollten Prüfungsnummern statt Klarnamen verwendet werden.

## Lokal starten

Ein direkter Doppelklick auf `index.html` kann wegen der JavaScript-Module und des Browserspeichers eingeschränkt sein. Starte deshalb einen kleinen lokalen Webserver:

```bash
python3 -m http.server 8080
```

Danach im Browser öffnen:

```text
http://localhost:8080
```

## GitHub Pages veröffentlichen

1. Neuen GitHub-Repository anlegen.
2. Alle Dateien dieses Ordners in die Wurzel des Repositorys hochladen.
3. Unter **Settings → Pages** als Quelle **Deploy from a branch** auswählen.
4. Branch `main` und Ordner `/ (root)` auswählen.
5. Die von GitHub angezeigte Pages-Adresse öffnen.

Es ist kein Build-Schritt erforderlich.

## Bewertungslogik

### Standardvorlagen

- Typ 1: Hörverstehen 20 %, Schreiben 55 %, Sprachmittlung 25 %
- Typ 2: Schreiben 65 %, Sprachmittlung 35 %
- Typ 3: Hörverstehen 30 %, Schreiben 70 %
- Typ 4: Schreiben 100 %

Die Gewichte können verändert oder aus dem Verhältnis 20/55/25 proportional neu berechnet werden.

### Schreiben

- Inhalt standardmäßig 40 %
- Sprache standardmäßig 60 %
- Teilaufgaben standardmäßig 20/40/40
- Inhalt je Teilaufgabe aus drei Kriterien
- Sprache aus Lexik, Grammatik und Textgestaltung

### Sprachmittlung

- Inhalt standardmäßig 40 %
- Sprache standardmäßig 60 %

### Hörverstehen

Die erreichten Bewertungseinheiten werden prozentual berechnet und über das hinterlegte Schwellenraster in Notenpunkte umgewandelt.

## Wichtiger Hinweis

KlausurWerk ist ein inoffizielles Hilfsmittel. Landesrechtliche, schulinterne und aufgabenspezifische Vorgaben haben Vorrang. Die fachliche Letztentscheidung verbleibt bei der bewertenden Lehrkraft.

## Lizenz

MIT – siehe `LICENSE`.
python3 -m http.server 8080

