// Builds the browser demo into site/ (for GitHub Pages).
// DEMO ONLY: synthetic signals from on-screen buttons, no camera, no SDK,
// no API key. The real game runs in the Electron app.
import { execFileSync } from 'node:child_process';
import { mkdirSync, copyFileSync, writeFileSync, cpSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
execFileSync(process.execPath, [path.join(root, 'scripts', 'build.mjs'), '--demo'], { stdio: 'inherit' });
const site = path.join(root, 'site');
mkdirSync(path.join(site, 'dist'), { recursive: true });
copyFileSync(path.join(root, 'index.html'), path.join(site, 'index.html'));
copyFileSync(path.join(root, 'styles.css'), path.join(site, 'styles.css'));
copyFileSync(path.join(root, 'dist', 'app.bundle.js'), path.join(site, 'dist', 'app.bundle.js'));
cpSync(path.join(root, 'fonts'), path.join(site, 'fonts'), { recursive: true });
writeFileSync(path.join(site, '.nojekyll'), '');
console.log('Browser demo built in site/ (synthetic signals only).');
