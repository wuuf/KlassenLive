# KlassenLive – Interaktive Präsentationen für den Unterricht

Webbasierte Präsentationsplattform (ähnlich Mentimeter/Slido) für die Realschule: Lehrkräfte kombinieren Inhaltsfolien mit Wortwolken, Abstimmungen, Rankings und Skalen. Schülerinnen und Schüler machen ohne Konto per 6-stelligem Code oder QR-Code mit.

## Schnellstart (Mac, Windows, Linux)

Voraussetzung: **Node.js 22.13 oder neuer** (`node -v`). Download: https://nodejs.org

```bash
npm install
npm run build
npm start
```

Danach im Browser **http://localhost:3000/login** öffnen, ein Lehrkraft-Konto anlegen und loslegen.

Beim Start zeigt der Server auch die Adresse im Schulnetz an (z. B. `http://192.168.1.20:3000`). Schüler-Geräte im gleichen WLAN erreichen die App über diese Adresse. Der QR-Code in der Präsentation verweist automatisch darauf. Auf dem Mac fragt die Firewall beim ersten Start eventuell, ob eingehende Verbindungen erlaubt sind: zulassen.

Entwicklung mit Live-Reload: `npm run dev` (Frontend auf Port 5173, Server auf 3000).
Tests (simuliert eine Klasse mit 40 Teilnehmenden): `npm test`

## Funktionen

| Bereich | Umgesetzt |
| --- | --- |
| Login | Registrierung/Login für Lehrkräfte (E-Mail + Passwort, scrypt-Hash, httpOnly-Cookie). Optional Registrierungscode der Schule. |
| Nutzerverwaltung | Administration legt Konten an, bearbeitet, sperrt und löscht sie, setzt Passwörter zurück und schaltet die Selbstregistrierung an oder aus. Beim Löschen lassen sich Präsentationen und Ergebnisse übernehmen. Lehrkräfte ändern Name und Passwort unter „Mein Konto“. |
| Beitritt | 6-stelliger Code (z. B. `482 910`), QR-Code führt direkt in die Sitzung (Code vorausgefüllt), optionaler Spitzname (pro Präsentation aktivierbar) |
| Editor | Folien hinzufügen, duplizieren, löschen, per Drag & Drop sortieren; automatisches Speichern; 5 kontrastreiche Farbschemata; 4 Schriftgrößen |
| Textfolien | Titel- und Inhaltslayout, Aufzählungen (auch eingerückt), Tabellen, Code, Zitate, Links, **fett**, *kursiv*, LaTeX-Formeln (`$a^2+b^2=c^2$`), Bild per Drag & Drop |
| Import | Marp-Präsentationen und andere Markdown-Dateien (`.md`) samt Bildern, mit Vorschau. Die Umwandlung läuft im Browser. |
| Wortwolke | 1–5 Begriffe pro Person, Zeichenlimit, Zusammenfassung ohne Groß-/Kleinschreibung, häufige Begriffe groß und mittig |
| Abstimmung | 2–8 Antworten (Text und/oder Bild), Einzel-/Mehrfachauswahl, Balken- oder Tortendiagramm mit Anzahl und Prozent, Quiz-Modus mit richtiger Antwort |
| Ranking | bis zu 6 Elemente, gewichtete Punkte (Platz 1 = N Punkte), Ø-Platz |
| Skala | 1–5 Aussagen, Skala 0/1 bis 3–10 mit Beschriftung, Durchschnitt + Verteilungskurve |
| Bestenliste | Top 10 nach Quizpunkten (100 Punkte pro richtiger Antwort + Schnelligkeitsbonus) |
| Live-Steuerung | Folienwechsel synchronisiert alle Geräte, Lehrkraft-Tempo oder eigenes Tempo, Abstimmung sperren/öffnen, Countdown-Timer (sperrt automatisch), Ergebnisse aus-/einblenden mit Antwortzähler, Lösung zeigen, Folie zurücksetzen, Tastatur & Presenter-Fernbedienung (←/→, Bild↑/↓, H, L, Q, F) |
| Moderation | Begriffe per Klick in der Wolke oder über die Moderationsliste entfernen (bleiben gesperrt), Schimpfwortfilter DE/EN mit Leetspeak-Erkennung, eigene Sperrliste pro Präsentation |
| Export | Ergebnisseite mit allen Folien und finalen Diagrammen → „Als PDF speichern“ (eine Folie pro A4-Querseite) |
| Organisation | Ordner (Fach/Klasse), Vorlagen: Stimmungsbarometer, Vorwissen abfragen, Exit-Ticket, Quiz |

## Datenschutz (Privacy by Design)

- **Keine Konten für SuS**, keine personenbezogenen Daten. Wiedererkennung nur über ein zufälliges Token im `localStorage` des Browsers.
- **Keine IP-Adressen**: kein Request-Logging, Express `trust proxy` aus, Socket.io speichert nichts.
- **Datensparsamkeit**: Wer was geantwortet hat, liegt nur im Arbeitsspeicher und wird beim Beenden verworfen. In der Datenbank landen nur zusammengefasste Ergebnisse (Zählwerte, Begriffe). Spitznamen werden nie gespeichert.
- **Keine Drittanbieter**: keine CDNs, Google Fonts, Analytics oder Tracker. Strenge Content-Security-Policy.
- **Impressum und Datenschutzerklärung** unter `/impressum` und `/datenschutz`. Die Betreiberangaben stehen nicht im Repository, sondern in `php/api/betreiber.php` (Vorlage: `betreiber.sample.php`) bzw. in den `OPERATOR_*`-Variablen in `.env`.
- **Ratelimit** pro Teilnehmer-Token (12 Eingaben / 10 s) und für Login-Versuche.
- Lehrkräfte können gespeicherte Ergebnisse jederzeit löschen.
- **Hosting**: Für den Einsatz über das Schulnetz hinaus auf einem Server in Deutschland/EU betreiben (z. B. Hetzner, IONOS, Schulträger-Rechenzentrum) – mit HTTPS (Reverse-Proxy wie Caddy oder nginx) und `COOKIE_SECURE=true`. Vor dem Einsatz Datenschutzbeauftragte:n der Schule einbinden (Verzeichnis der Verarbeitungstätigkeiten).

## Variante für Shared Hosting (PHP + MariaDB)

Für Webhosting ohne Node.js (z. B. Hetzner Webhosting M) gibt es eine PHP-Variante mit gleicher Oberfläche. Statt WebSockets fragen die Geräte regelmäßig nach (Polling, ca. 1 s Verzögerung).

```bash
npm run build:php                          # Paket für Domain/Subdomain → dist-php/www
KL_BASE=/klassenlive/ npm run build:php    # Paket für einen Unterordner
npm run test:php                           # Test mit 40 simulierten Teilnehmenden (SQLite)
```

Installationsanleitung: [php/ANLEITUNG.md](php/ANLEITUNG.md). Code: `php/api/` (PHP 8.1+, PDO MySQL/MariaDB oder SQLite).

## Betrieb auf einem Server

```bash
cp .env.example .env    # PUBLIC_URL, REGISTRATION_CODE, COOKIE_SECURE setzen
docker build -t klassenlive .
docker run -d -p 3000:3000 -v klassenlive-data:/data --env-file .env klassenlive
```

Beispiel Caddy als HTTPS-Proxy:

```
klassenlive.meine-schule.de {
  reverse_proxy localhost:3000
  log { output discard }
}
```

## Technik

- **Frontend**: React 19, Vite, Tailwind CSS 4, eigene SVG/CSS-Diagramme (animiert), eigenes Wortwolken-Layout, KaTeX, `qrcode`
- **Echtzeit**: Socket.io (WebSockets, Fallback Long-Polling), Updates gebündelt alle 80 ms → im Test < 200 ms Latenz
- **Backend**: Node.js + Express 5
- **Datenbank**: SQLite (eingebaut in Node 22, `node:sqlite`) – keine Installation nötig. Laufende Sitzungen liegen im Arbeitsspeicher (statt Redis).

Abweichung vom PRD-Vorschlag: SQLite statt PostgreSQL + Redis, damit die App ohne Datenbankserver auf einem Lehrer-Mac oder kleinen Schulserver läuft. Für mehrere Server-Instanzen (sehr viele Schulen) wären PostgreSQL und der Socket.io-Redis-Adapter der nächste Schritt.

## Projektstruktur

```
server/
  index.js       REST-API, Auslieferung des Frontends
  auth.js        Lehrkraft-Login, eigenes Konto
  admin.js       Nutzerverwaltung (nur Administration)
  live.js        Live-Sitzungen, Socket.io-Ereignisse, Auswertung
  slides.js      Folienmodell, Validierung, Vorlagen
  profanity.js   Schimpfwortfilter
  db.js          SQLite-Schema
  test/          Integrationstest (40 Teilnehmende)
client/src/
  pages/         Beitritt, Teilnahme, Login, Übersicht, Editor, Präsentation, Ergebnisse
  components/    Folienansicht, Diagramme, Wortwolke, QR-Code
```

## Nutzerverwaltung

Das erste Konto einer neuen Installation bekommt die Rolle **Administration**. Bei einer bestehenden Installation übernimmt sie beim Update das älteste Konto. Die Verwaltung liegt unter `/app/nutzer`.

Neue Konten und zurückgesetzte Passwörter bekommen ein vorläufiges Passwort, das nur einmal angezeigt wird und bei der ersten Anmeldung geändert werden muss. E-Mails verschickt die App nicht.

Kommt niemand mehr in die Administration, `ADMIN_EMAIL` (Node) bzw. `admin_email` in `api/config.php` (PHP) auf die Adresse eines bestehenden Kontos setzen. Es bekommt die Rechte bei der nächsten Anmeldung. Danach den Eintrag wieder entfernen.

## Import aus Marp

Übersicht → **Importieren**, dann die `.md`-Datei mit ihren Bildern oder den ganzen Ordner wählen. Der Parser liegt in `client/src/lib/marp.js`.

- Übernommen: Folientrenner, `headingDivider`, Titel, Untertitel, Listen, Tabellen, Code, Zitate, Links, Formeln, lokale Bilder (auch `![bg]`).
- Jede Folie hat Platz für ein Bild. Weitere Bilder derselben Folie kommen auf Folgefolien.
- Farbschema: `gaia` wird zu „Sand“, `class: invert` zu „Dunkel“, alles andere zu „Hell“.
- Nicht übernommen: eigenes CSS, Hintergrundfarben, Kopf- und Fußzeilen, Sprechernotizen und Bilder aus dem Internet (Datenschutz).
- PDF-, PowerPoint- und HTML-Exporte aus Marp lassen sich nicht importieren.

## Noch offen / Ideen

- Single Sign-On über Schul-Identitätsprovider (BayernCloud Schule, IServ, MNS+) – benötigt OIDC-Zugangsdaten des jeweiligen Anbieters
- Passwort-Zurücksetzen per E-Mail (benötigt SMTP-Server)
- Direkter PDF-Download ohne Druckdialog
