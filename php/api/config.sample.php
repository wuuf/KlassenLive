<?php
// Kopiere diese Datei nach config.php und trage deine Daten ein.
return [
    'db' => [
        // 'mysql' für MariaDB/MySQL (empfohlen bei Hetzner Webhosting) oder 'sqlite'
        'driver' => 'mysql',
        'host' => 'localhost',
        'port' => 3306,
        'name' => 'DATENBANKNAME',
        'user' => 'BENUTZER',
        'password' => 'PASSWORT',
        // nur für sqlite: Pfad zur Datenbankdatei (wird automatisch angelegt)
        // 'file' => __DIR__ . '/data/klassenlive.sqlite',
    ],
    // Nur wer diesen Code kennt, kann ein Lehrkraft-Konto anlegen. Leer lassen = jeder darf sich registrieren.
    'registration_code' => '',
    // Nur für den Notfall: Dieses Lehrkraft-Konto bekommt beim Anmelden (wieder) Administrationsrechte und wird entsperrt.
    // Normalerweise leer lassen: Das älteste Konto ist automatisch Administration. Nur die eigene Adresse eintragen.
    'admin_email' => '',
    // Adresse für QR-Code und Beitrittsleiste, z. B. 'https://live.meine-schule.de' (ohne / am Ende). null = automatisch.
    'public_url' => null,
];
