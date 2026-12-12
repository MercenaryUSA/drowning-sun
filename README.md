# Drowning Sun

An arcade shooter in Three.js: keep your lamp lit on a black ocean beneath a sinking eclipse.

```powershell
npm install
npm run build          # web version, in dist/ (open dist/index.html)
npm run desktop:dev    # desktop app, development window
npm run desktop:build  # desktop app, in release/DrowningSun/
```

The desktop app is a small Tauri 2 (Rust) window around the same game. Building it needs Rust.

## Publishing with MercPublisher

`release/DrowningSun/` is the complete game: one portable `DrowningSun.exe` and no installer. For a build profile:

| Setting | Value |
|---|---|
| Program | `node` |
| Arguments | `build-desktop.mjs` |
| Executable | `DrowningSun.exe` |

The script reads `MERC_BUILD_OUTPUT` and `MERC_BUILD_VERSION`, which MercPublisher sets. Run `npm install` once first.

Scores and settings live in `%APPDATA%\com.mercenaryinteractive.drowningsun`, never in the install folder. Don't change the app identifier after the first release, or players lose their saves.
