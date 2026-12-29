<?php
// Datenbank: MySQL/MariaDB oder SQLite (je nach config.php). Legt die Tabellen beim ersten Aufruf an.
declare(strict_types=1);

function db(): PDO {
    static $pdo = null;
    if ($pdo) return $pdo;
    $cfg = config();
    if (($cfg['db']['driver'] ?? 'sqlite') === 'mysql') {
        $c = $cfg['db'];
        $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $c['host'], $c['port'] ?? 3306, $c['name']);
        $pdo = new PDO($dsn, $c['user'], $c['password'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
    } else {
        $file = $cfg['db']['file'] ?? (__DIR__ . '/../data/klassenlive.sqlite');
        if (!is_dir(dirname($file))) mkdir(dirname($file), 0750, true);
        $pdo = new PDO('sqlite:' . $file, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
        $pdo->exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
    }
    migrate($pdo);
    return $pdo;
}

function is_mysql(): bool { return db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql'; }

function migrate(PDO $pdo): void {
    $mysql = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql';
    $big = $mysql ? 'LONGTEXT' : 'TEXT';
    $engine = $mysql ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : '';
    try {
        $v = (int) $pdo->query('SELECT v FROM kl_meta LIMIT 1')->fetchColumn();
        if ($v >= 2) return;
    } catch (Throwable $e) { /* noch keine Tabellen */ }
    $pdo->exec("CREATE TABLE IF NOT EXISTS kl_meta (v INT NOT NULL)$engine");
    $pdo->exec("CREATE TABLE IF NOT EXISTS teachers (
        id VARCHAR(64) PRIMARY KEY, email VARCHAR(190) NOT NULL UNIQUE, name VARCHAR(100) NOT NULL,
        pw_hash VARCHAR(255) NOT NULL, created_at BIGINT NOT NULL)$engine");
    $pdo->exec("CREATE TABLE IF NOT EXISTS auth_sessions (
        token_hash CHAR(64) PRIMARY KEY, teacher_id VARCHAR(64) NOT NULL, expires_at BIGINT NOT NULL)$engine");
    $pdo->exec("CREATE TABLE IF NOT EXISTS presentations (
        id VARCHAR(64) PRIMARY KEY, teacher_id VARCHAR(64) NOT NULL, title VARCHAR(255) NOT NULL,
        folder VARCHAR(100) NOT NULL DEFAULT '', data $big NOT NULL, created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL)$engine");
    // Nur aggregierte Ergebnisse. state ist nur gesetzt, solange die Sitzung läuft.
    $pdo->exec("CREATE TABLE IF NOT EXISTS live_sessions (
        id VARCHAR(64) PRIMARY KEY, code CHAR(6) NOT NULL, presentation_id VARCHAR(64), teacher_id VARCHAR(64) NOT NULL,
        title VARCHAR(255) NOT NULL, snapshot $big NOT NULL, results $big NOT NULL, state $big,
        version BIGINT NOT NULL DEFAULT 1, pversion BIGINT NOT NULL DEFAULT 1,
        participants INT NOT NULL DEFAULT 0, started_at BIGINT NOT NULL, ended_at BIGINT, last_activity BIGINT NOT NULL)$engine");
    // Teilnehmende einer laufenden Sitzung (gehashtes Zufallstoken, keine IP). Wird beim Beenden gelöscht.
    $pdo->exec("CREATE TABLE IF NOT EXISTS live_participants (
        session_id VARCHAR(64) NOT NULL, token_hash CHAR(64) NOT NULL, nick VARCHAR(40) NOT NULL,
        answers $big NOT NULL, score INT NOT NULL DEFAULT 0, hits $big NOT NULL, last_seen BIGINT NOT NULL,
        PRIMARY KEY (session_id, token_hash))$engine");
    $pdo->exec("CREATE TABLE IF NOT EXISTS login_attempts (k CHAR(64) NOT NULL, ts BIGINT NOT NULL)$engine");
    foreach ([
        'CREATE INDEX idx_pres_teacher ON presentations (teacher_id)',
        'CREATE INDEX idx_live_teacher ON live_sessions (teacher_id)',
        'CREATE INDEX idx_live_code ON live_sessions (code, ended_at)',
        'CREATE INDEX idx_login_k ON login_attempts (k)',
    ] as $sql) { try { $pdo->exec($sql); } catch (Throwable $e) { /* existiert schon */ } }
    // Version 2: Nutzerverwaltung. Bestehende Konten bleiben erhalten.
    foreach ([
        "ALTER TABLE teachers ADD COLUMN role VARCHAR(20) NOT NULL DEFAULT 'teacher'",
        'ALTER TABLE teachers ADD COLUMN active INT NOT NULL DEFAULT 1',
        'ALTER TABLE teachers ADD COLUMN must_change_pw INT NOT NULL DEFAULT 0',
    ] as $sql) { try { $pdo->exec($sql); } catch (Throwable $e) { /* existiert schon */ } }
    $pdo->query('SELECT role, active, must_change_pw FROM teachers LIMIT 1')->fetchAll(); // bricht ab, falls die Spalten fehlen
    $pdo->exec("CREATE TABLE IF NOT EXISTS kl_settings (k VARCHAR(50) PRIMARY KEY, v VARCHAR(255) NOT NULL)$engine");
    // Gibt es noch keine Administration, übernimmt das älteste Konto.
    if (!$pdo->query("SELECT id FROM teachers WHERE role = 'admin' LIMIT 1")->fetch()) {
        $first = $pdo->query('SELECT id FROM teachers ORDER BY created_at, id LIMIT 1')->fetch();
        if ($first) $pdo->prepare("UPDATE teachers SET role = 'admin' WHERE id = ?")->execute([$first['id']]);
    }
    $pdo->exec('DELETE FROM kl_meta');
    $pdo->exec('INSERT INTO kl_meta (v) VALUES (2)');
}

function q(string $sql, array $params = []): PDOStatement {
    $st = db()->prepare($sql);
    $st->execute($params);
    return $st;
}

function setting(string $k, string $default): string {
    $r = q('SELECT v FROM kl_settings WHERE k = ?', [$k])->fetch();
    return $r ? $r['v'] : $default;
}

function set_setting(string $k, string $v): void {
    with_lock(function () use ($k, $v) {
        q('DELETE FROM kl_settings WHERE k = ?', [$k]);
        q('INSERT INTO kl_settings (k, v) VALUES (?, ?)', [$k, $v]);
    });
}

/** Führt $fn mit gesperrter Zeile der Live-Sitzung aus (gegen gleichzeitige Schreibzugriffe von 40 Geräten). */
function with_lock(callable $fn) {
    $pdo = db();
    if (is_mysql()) $pdo->beginTransaction();
    else $pdo->exec('BEGIN IMMEDIATE');
    try {
        $res = $fn();
        if (is_mysql()) $pdo->commit(); else $pdo->exec('COMMIT');
        return $res;
    } catch (Throwable $e) {
        try { if (is_mysql()) $pdo->rollBack(); else $pdo->exec('ROLLBACK'); } catch (Throwable $e2) {}
        throw $e;
    }
}
