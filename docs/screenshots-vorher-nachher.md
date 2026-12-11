# Screenshots: vorher und nachher

Diese Seite beschreibt, wie Vorher-Nachher-Bilder für Änderungen an der Oberfläche entstehen.
Sie gilt für Pull Requests am Haben-Repo und für Entwürfe, die vor dem Bau gezeigt werden.

## Wann Bilder nötig sind

Sobald sich etwas Sichtbares ändert: Layout, Abstände, Farben, neue oder verschobene Felder,
Zustände von Karten, Fehlermeldungen. Reine Backend-Änderungen brauchen keine Bilder.

Ohne Bilder an sichtbaren Änderungen wird nicht gemergt.

## Wo die Bilder liegen

Nicht im Code-Repo, sondern im Bilder-Repo `Speicherstadt/haben-bilder`.

- Für einen Pull Request: Ordner `pr-<nummer>/`
- Für ein Issue oder einen Entwurf ohne PR: Ordner `issue-<nummer>/`

Dateinamen nach dem Muster:

```
<ansicht>-<hell|dunkel>-<desktop|handy>-<vorher|nachher>.png
```

Zum Beispiel `belegliste-hell-desktop-vorher.png`.

Verlinkt wird immer auf einen festen Commit, nicht auf `main`:

```
https://raw.githubusercontent.com/Speicherstadt/haben-bilder/<commit>/pr-<nummer>/<datei>.png
```

So bleiben die Bilder zu dem Stand passend, den die Beschreibung beschreibt. Vor dem Eintragen in
die PR-Beschreibung jede Roh-Adresse einmal aufrufen und `200` erwarten.

Handy-Aufnahmen nicht als Markdown-Bild einbinden, sonst stehen sie in voller Breite im Text.
Stattdessen `<img src="…" width="375" alt="…">`. Desktop-Aufnahmen dürfen normal als Bild rein.

## Wie aufgenommen wird

Zwei Läufe, ein Arbeitsbaum:

1. Vorher: `git checkout --detach origin/main`
2. Nachher: zurück auf den Kopf des Pull Requests

Beide Läufe brauchen dieselben Testdaten, sonst sind die Bilder nicht vergleichbar. Ausgabe je
Stand in einen eigenen Ordner, und den Ordner vorher leeren, damit keine alten Bilder mitwandern.

Aufnahmegrößen: Desktop 1280 Pixel breit, bei Listen zusätzlich Handy 375 × 812.

### Der Modus

Hell und dunkel schaltet die Anwendung über den Eintrag `haben-modus` im lokalen Speicher des
Browsers, danach neu laden. `prefers-color-scheme` allein genügt nicht, Standard ist hell.

Der Wert ist `hell` beziehungsweise `dunkel`, das Attribut am `html`-Element heißt aber `light`
beziehungsweise `dark`. Wer auf den deutschen Wert prüft, bekommt „unexpected value light".

Nach dem Neuladen also prüfen:

```
await expect(page.locator("html")).toHaveAttribute("data-mode", modus === "hell" ? "light" : "dark")
```

### Die Gegenprobe

Zwei Bilder, die byte-gleich sind, sind kein Zufall: dann hat der Umschalter nicht gegriffen und
das dunkle Bild ist in Wahrheit hell. Das fällt auf dem Vorschaubild niemandem auf, dem Maintainer
schon. Deshalb die beiden Dateien vergleichen, bevor sie hochgehen.

Dasselbe gilt für die Breite: Die echten Pixel aus dem PNG-Kopf gegen die Sollbreite halten, nicht
auf das Layout schauen.

### Was aufgenommen wird

Den Ausschnitt, nicht die ganze Seite. Die Seite ist über 2500 Pixel hoch, das Neue steht klein
zwischen Formularen. Ändert sich eine Karte oder eine Zeile, genau dieses Element aufnehmen.

Nur erfundene Testdaten. Nie echte Belege, Steuernummern, IBANs oder Firmennamen. Jedes fertige
Bild vor dem Hochladen ansehen und genau darauf prüfen; ein Bild mit echten Daten im öffentlichen
Repo ist nicht mehr zurückzuholen.

### Feste Zeitstempel

Zustände wie ein Backup-Status lesen eine Tabelle, die sonst ein Hintergrundlauf füllt. Diese
Zeilen im Test direkt einfügen, statt auf einen echten Lauf zu warten.

Zeitstempel dabei absolut setzen, nicht relativ. Mit `now() - interval` steht in Vorher und
Nachher eine andere Uhrzeit, und man muss im Text erklären, warum sich die Bilder unterscheiden.

## Der Entwurf vor dem Bau

Verlangt der Maintainer Bilder, bevor gebaut wird, gibt es noch keinen Bildschirm zum Abgreifen.
Dann eine HTML-Skizze in der Formularsprache des Repos bauen, mit kopflosem Chrome als PNG
rendern, jedes Bild ansehen und in `issue-<nummer>/` ablegen. Das kommt als Kommentar ans Issue,
nicht in eine PR-Beschreibung.

## Häufige Fehler

**Erst laden, dann Größe setzen.** Über eine entfernte Browser-Verbindung wird eine beim Anlegen
gesetzte Fenstergröße ignoriert und beim Laden auf 800 × 600 zurückgeworfen. Deshalb erst
navigieren, dann die Größe setzen, dann prüfen.

**Der erste Lauf eines kalten Baums scheitert.** Solange die Abhängigkeiten erst optimiert werden,
läuft die Einrichtung in einen Zeitablauf, die Seite bleibt auf dem Formular stehen. Denselben Lauf
unverändert wiederholen, bevor irgendetwas debuggt wird.

**Ein zweiter Arbeitsbaum hat keine Abhängigkeiten.** Ein frisch angelegter Baum bringt kein
`node_modules` mit. Entweder einen schon benutzten Baum nehmen oder die Abhängigkeiten hart
verlinken.

**Nicht in einen Baum greifen, in dem jemand arbeitet.** Vor dem ersten Wechsel prüfen, ob dort
noch ein Test- oder Aufnahmelauf läuft.

**Wegwerf-Dateien wieder wegräumen.** Testdatei und eigene Aufnahme-Konfiguration nach den Läufen
aus allen benutzten Bäumen löschen, damit sie nicht in einem Commit landen.

## Die Prüfliste vor dem Eintragen

- zwei Läufe, gleiche Testdaten, getrennte Ausgabeordner
- Dateinamen nach dem Muster, nichts Altes im Ordner
- hell und dunkel unterscheiden sich messbar
- Breite stimmt in den echten Pixeln
- jedes Bild angesehen, keine echten Daten
- Roh-Adressen auf festen Commit, jede einmal mit `200` belegt
- Handy-Bilder mit fester Breite eingebunden
