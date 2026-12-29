<?php
// Angaben zum Betreiber für Impressum und Datenschutzerklärung.
// Kopiere diese Datei nach betreiber.php und trage deine Daten ein. betreiber.php gehört nicht ins öffentliche Git-Repository.
return [
    'name' => 'Vorname Nachname',
    // Ladungsfähige Anschrift, eine Zeile je Eintrag (kein Postfach)
    'address' => ['Straße 1', '12345 Ort', 'Deutschland'],
    'email' => 'name@example.org',
    // Freier Zusatz im Impressum, z. B. 'Privates, nicht-kommerzielles Angebot.'
    'note' => '',
    // Hoster, Serverstandort und Auftragsverarbeitung, als ganzer Satz
    'hosting' => '',
    // Anbieter des E-Mail-Postfachs, z. B. 'Hetzner Online GmbH'
    'mail_provider' => '',
    // Nach wie vielen Tagen löscht der Hoster die Zugriffsprotokolle? Muss zur Einstellung beim Hoster passen. null = keine Angabe
    'log_days' => null,
    // Zuständige Datenschutz-Aufsichtsbehörde
    'authority' => '',
];
