// Assemble dist/: a self-contained static site that works from any host or by double-clicking.
import { copyFileSync } from 'node:fs';
copyFileSync('index.html', 'dist/index.html');
console.log('dist/ ready');
