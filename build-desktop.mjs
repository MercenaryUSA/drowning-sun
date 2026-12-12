// Builds the desktop game into one folder, with no installer:  node build-desktop.mjs [output folder]
// MercPublisher passes the folder and version as MERC_BUILD_OUTPUT and MERC_BUILD_VERSION.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = import.meta.dirname, fallback = join(root, 'release', 'DrowningSun');
const out = resolve(process.argv[2] || process.env.MERC_BUILD_OUTPUT || fallback), version = process.env.MERC_BUILD_VERSION;
const args = [join(root, 'node_modules/@tauri-apps/cli/tauri.js'), 'build', '--no-bundle'];
if (version) args.push('--config', JSON.stringify({ version }));
execFileSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
if (out === fallback) rmSync(out, { recursive: true, force: true }); // only ever clean our own folder
mkdirSync(out, { recursive: true });
copyFileSync(join(root, 'src-tauri/target/release/DrowningSun.exe'), join(out, 'DrowningSun.exe'));
console.log('Desktop build ready: ' + out);
