# Analysegrundlage und Datenmodell

## Analysierte Arbeitsmappe

Ausgangspunkt war die Arbeitsmappe `NEU Klausurkorrektur MV IQ.xlsx` mit sieben Arbeitsblättern:

- Tabelle1 – Gewichtungen und Konfiguration
- Typ 1 – Hörverstehen, Schreiben und Sprachmittlung
- Typ 2 – Schreiben und Sprachmittlung
- Typ 3 – Hörverstehen und Schreiben
- Typ 4 – Schreiben
- Tabelle2 – inhaltliches Bewertungsraster
- Tabelle3 – sprachliches Bewertungsraster

Die App übernimmt die grundlegende Rechenlogik, vermeidet jedoch die in der Tabelle vorhandenen `#DIV/0!`-Ergebnisse bei leeren Eingaben. Unvollständige Bewertungen werden als offen behandelt.

## Formellogik

### Schreiben

1. Jede Teilaufgabe wird aus drei inhaltlichen Kriterien gemittelt.
2. Die Teilaufgaben werden anhand ihrer konfigurierten Gewichte zusammengeführt.
3. Lexik und Grammatik werden jeweils aus Bandbreite und Korrektheit berechnet.
4. Textgestaltung wird aus Textaufbau und Angemessenheit berechnet.
5. Die drei Sprachkategorien werden zusammengeführt.
6. Inhalt und Sprache ergeben mit standardmäßig 40/60 das Schreibergebnis.

### Sprachmittlung

1. Drei Inhaltskriterien werden gemittelt.
2. Die Sprache wird analog zum Schreiben bewertet.
3. Inhalt und Sprache ergeben mit standardmäßig 40/60 das Ergebnis.

### Gesamtergebnis

Alle vorhandenen Kompetenzbereiche werden mit ihren Klausurgewichten zusammengeführt. Das Ergebnis wird ungerundet und auf ganze Notenpunkte gerundet ausgewiesen.

## Fachliche Ergänzungen aus den bereitgestellten Dokumenten

Die Anwendung berücksichtigt insbesondere:

- unterschiedliche Funktionen der drei Schreibteilaufgaben
- operatorbezogene Aufgabenerfüllung
- aufgabenspezifische Kriterien für Textverständnis, Analyse, Stellungnahme und gestaltendes Schreiben
- ganzheitliche sprachliche Bewertung über Lexik, Grammatik und Textgestaltung
- Hinweis, dass geringe Bandbreite nicht vollständig durch Korrektheit kompensiert werden sollte
- Bewertungseinheiten und Schwellenraster für das Hörverstehen
- frei anpassbare Teilaufgaben- und Kompetenzgewichtungen

## Lokales Datenmodell

Eine Klausur enthält:

- Metadaten
- Kompetenzbereiche und Gewichte
- Schreibkonfiguration und Teilaufgaben
- Konfiguration der Sprachmittlung
- Hörverstehensschwellen
- Prüflingsliste
- Bewertungen je Prüfling

Die Speicherung erfolgt als einzelner JSON-kompatibler Zustand in IndexedDB. Exporte sind unabhängig vom internen Speicher möglich.
