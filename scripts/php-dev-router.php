<?php
// Nur zum lokalen Testen mit "php -S": bildet die .htaccess-Regeln nach.
$base = rtrim(getenv('KL_BASE') ?: '/', '/');
$uri = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if (str_starts_with($uri, $base . '/api/')) { require __DIR__ . '/../dist-php/www/api/index.php'; return true; }
$file = __DIR__ . '/../dist-php/www' . substr($uri, strlen($base));
if ($uri !== $base . '/' && is_file($file)) {
    $types = ['js' => 'text/javascript', 'css' => 'text/css', 'svg' => 'image/svg+xml', 'woff2' => 'font/woff2', 'woff' => 'font/woff', 'ttf' => 'font/ttf', 'png' => 'image/png'];
    header('Content-Type: ' . ($types[pathinfo($file, PATHINFO_EXTENSION)] ?? 'application/octet-stream'));
    readfile($file);
    return true;
}
header('Content-Type: text/html; charset=utf-8');
readfile(__DIR__ . '/../dist-php/www/index.html');
