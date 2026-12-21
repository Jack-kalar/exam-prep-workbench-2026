import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'dist-pages');

execFileSync(process.execPath, [path.join(__dirname, 'build-exam-data.mjs')], {
  cwd: root,
  stdio: 'inherit',
});

const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
execFileSync(process.execPath, [viteBin, 'build'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, GITHUB_PAGES: '1' },
});

fs.copyFileSync(path.join(outDir, 'index.html'), path.join(outDir, '404.html'));
fs.writeFileSync(path.join(outDir, '.nojekyll'), '', 'utf8');
console.log(`GitHub Pages bundle ready in ${outDir} (index.html, 404.html, .nojekyll)`);
