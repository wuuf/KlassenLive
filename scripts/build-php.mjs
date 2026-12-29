// Baut das Upload-Paket für Shared Hosting (PHP + MariaDB/SQLite) nach dist-php/www.
// Aufruf: npm run build:php            (Installation in der Domain-Wurzel / Subdomain)
//         KL_BASE=/klassenlive/ npm run build:php   (Installation in einem Unterordner)
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const base = (process.env.KL_BASE || '/').replace(/\/?$/, '/');
const out = path.resolve('dist-php/www');

execSync('npx vite build', { stdio: 'inherit', env: { ...process.env, KL_TARGET: 'php', KL_BASE: base } });

// PHP-API kopieren (ohne config.php und ohne Datenbank)
fs.cpSync('php/api', path.join(out, 'api'), {
  recursive: true,
  filter: (src) => !/config\.php$/.test(src) && !/\.sqlite/.test(src),
});

// Ordner für die SQLite-Datei anlegen und gegen Zugriff von außen sperren (data/ ist nicht in Git)
fs.mkdirSync(path.join(out, 'api/data'), { recursive: true });
fs.copyFileSync('php/api/lib/.htaccess', path.join(out, 'api/data/.htaccess'));

fs.writeFileSync(
  path.join(out, '.htaccess'),
  `# KlassenLive – Weiterleitungen für Apache (Hetzner Webhosting u. a.)
Options -Indexes
DirectoryIndex index.html

<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase ${base}
  # Anfragen an die API landen im Ordner api/ (eigene .htaccess)
  RewriteRule ^api/ - [L]
  # Alle anderen Adressen (z. B. /j/123456) zeigen die App
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteRule ^ index.html [L]
</IfModule>

<IfModule mod_headers.c>
  Header always set X-Content-Type-Options "nosniff"
  Header always set Referrer-Policy "no-referrer"
  Header always set X-Frame-Options "SAMEORIGIN"
  Header always set Content-Security-Policy "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; script-src 'self'; frame-ancestors 'self'"
  <FilesMatch "index\\.html$">
    Header set Cache-Control "no-cache"
  </FilesMatch>
</IfModule>
`
);

fs.copyFileSync('php/ANLEITUNG.md', path.join(path.dirname(out), 'ANLEITUNG.md'));
console.log(`\nFertig: Inhalt von dist-php/www hochladen (Installationspfad ${base}). Anleitung: dist-php/ANLEITUNG.md`);
