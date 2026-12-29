# KlassenLive auf Shared Hosting installieren (z. B. Hetzner Webhosting M)

Diese Variante läuft mit **PHP 8.1 oder neuer** und **MariaDB/MySQL**. Node.js wird auf dem Server nicht gebraucht.
Statt WebSockets fragen die Geräte regelmäßig beim Server nach: Die Beamer-Ansicht etwa alle 0,7 Sekunden, die Schüler-Handys etwa alle 1,5 Sekunden.

## Welches Paket?

- `klassenlive-php-subdomain.zip`: für eine eigene Subdomain oder Domain, z. B. `https://live.meine-schule.de` (empfohlen)
- `klassenlive-php-ordner-klassenlive.zip`: für einen Unterordner, z. B. `https://meine-schule.de/klassenlive`

## 1. Datenbank anlegen

1. In der konsoleH im Bereich für Datenbanken (MySQL/MariaDB) eine neue Datenbank anlegen.
2. Datenbankname, Benutzer, Passwort und Server (Host) notieren.

## 2. PHP-Version prüfen

In der konsoleH bei den PHP-Einstellungen für die (Sub-)Domain **PHP 8.1 oder neuer** auswählen (8.3 empfohlen).

## 3. Subdomain anlegen (nur beim Subdomain-Paket)

In der konsoleH eine Subdomain anlegen, z. B. `live`. Notiere dir, auf welchen Ordner sie zeigt.

## 4. Dateien hochladen

1. Das ZIP auf deinem Rechner entpacken.
2. Den **Inhalt des Ordners `www`** per FTP (z. B. mit FileZilla) hochladen:
   - beim Subdomain-Paket in den Ordner der Subdomain,
   - beim Ordner-Paket in `public_html/klassenlive/`.
3. Achte darauf, dass auch die **versteckten Dateien `.htaccess`** mit hochgeladen werden. In FileZilla: Server → Anzeige versteckter Dateien erzwingen.

## 5. Zugangsdaten eintragen

1. Auf dem Server die Datei `api/config.sample.php` kopieren und die Kopie in **`api/config.php`** umbenennen.
2. Die Datei bearbeiten:
   - `host`, `name`, `user` und `password` aus Schritt 1 eintragen.
   - Bei `registration_code` einen Code eintragen, z. B. `'lehrerzimmer2027'`. Dann können sich nur Lehrkräfte registrieren, die diesen Code kennen.
   - Bei `public_url` die Adresse eintragen, z. B. `'https://live.meine-schule.de'`. Diese Adresse erscheint dann auch im QR-Code.

3. Für Impressum und Datenschutzerklärung `api/betreiber.php` prüfen. Fehlt die Datei, `api/betreiber.sample.php` kopieren, umbenennen und ausfüllen. Ohne sie fehlen auf beiden Seiten Name und Anschrift.

## 6. HTTPS einschalten

In der konsoleH ein kostenloses SSL-Zertifikat (Let's Encrypt) für die (Sub-)Domain aktivieren. Die Menünamen können je nach konsoleH-Version leicht abweichen.

## 7. Loslegen

`https://live.meine-schule.de/registrieren` öffnen und ein Lehrkraft-Konto anlegen. Dieses erste Konto bekommt automatisch die **Administrationsrechte**. Die Tabellen in der Datenbank werden beim ersten Aufruf automatisch angelegt.

Schülerinnen und Schüler öffnen `https://live.meine-schule.de` und geben den Code ein, oder sie scannen den QR-Code.

## Nutzer verwalten

Als Administration siehst du oben im Menü den Punkt **Nutzer**. Dort kannst du:

- Konten für Kolleginnen und Kollegen anlegen. Du bekommst ein vorläufiges Passwort zum Weitergeben, die App verschickt keine E-Mails.
- vergessene Passwörter zurücksetzen,
- Konten bearbeiten, sperren oder löschen. Beim Löschen kannst du die Präsentationen und Ergebnisse übernehmen.
- weitere Personen zur Administration machen,
- die Selbstregistrierung abschalten.

Name und Passwort ändert jede Lehrkraft selbst: oben rechts auf den eigenen Namen klicken.

**Ausgesperrt?** Trage in `api/config.php` die Zeile `'admin_email' => 'deine@adresse.de',` mit der Adresse eines bestehenden Kontos ein und melde dich damit neu an. Das Konto hat dann wieder Administrationsrechte. Entferne die Zeile danach.

## Marp-Präsentationen importieren

In der Übersicht auf **Importieren** klicken und die Markdown-Datei (`.md`) auswählen. Hat die Präsentation Bilder, wähle sie mit aus oder nimm gleich den ganzen Ordner. Nach der Vorschau entsteht daraus eine normale Präsentation, die du im Editor um Abstimmungen und Wortwolken ergänzen kannst.

Eigenes CSS, Kopf- und Fußzeilen, Sprechernotizen und Bilder aus dem Internet werden nicht übernommen. PDF-, PowerPoint- und HTML-Exporte aus Marp funktionieren nicht, nimm die ursprüngliche `.md`-Datei.

## Impressum und Datenschutzerklärung

Beide Seiten sind unter `/impressum` und `/datenschutz` erreichbar und in der App verlinkt. Name, Anschrift, Hoster und Aufsichtsbehörde stehen in `api/betreiber.php`. Änderst du dort etwas, gilt es sofort.

Die Texte sind keine Rechtsberatung. Für den Einsatz im Unterricht sollte die oder der Datenschutzbeauftragte der Schule sie prüfen.

## Datenschutz

- Die App speichert keine IP-Adressen und keine personenbezogenen Daten der Schülerinnen und Schüler.
- Wer was geantwortet hat, wird beim Beenden der Sitzung gelöscht. Gespeichert bleiben nur die zusammengefassten Ergebnisse.
- **Achtung:** Der Webserver des Hosters führt eigene Zugriffsprotokolle, und diese enthalten normalerweise IP-Adressen. Prüfe in der konsoleH bei den Logfile-Einstellungen, ob du die Protokollierung abschalten oder anonymisieren kannst. Halte die Speicherdauer im Verzeichnis der Verarbeitungstätigkeiten fest. Sie muss zu `log_days` in `api/betreiber.php` passen: Hetzner löscht anonymisierte Protokolle ohne eigene Einstellung nicht.
- Hetzner hostet in Deutschland. Schließe mit Hetzner einen Auftragsverarbeitungsvertrag ab (über das Hetzner-Kundenkonto).

## Grenzen der PHP-Variante

- Neue Antworten erscheinen nach etwa 1 Sekunde auf dem Beamer, nicht sofort.
- Bei 40 Handys gehen rund 25 bis 30 kleine Anfragen pro Sekunde an den Server. Das ist für Webhosting normal. Teste es aber einmal mit einer Klasse, bevor du dich im Unterricht darauf verlässt.

## Updates

Neue Version hochladen und dabei alle Dateien überschreiben, **außer `api/config.php`**. Hast du `api/betreiber.php` auf dem Server geändert, behalte auch diese Datei. Lege vorher eine Sicherung der Datenbank an, z. B. mit dem Export in phpMyAdmin.

Neue Tabellen und Spalten legt die App beim ersten Aufruf selbst an. Beim Update auf die Version mit Nutzerverwaltung bekommt das **älteste Lehrkraft-Konto** die Administrationsrechte, alle Konten und Präsentationen bleiben erhalten.
