# Project map

This file is an orientation guide, not a substitute for the current source.
Before changing behavior, check the relevant source files and configuration.
Update this map when the architecture or verified project state changes.

## Project at a glance

- React 18 + TypeScript frontend, bundled with Vite.
- Express + Socket.IO backend in `server/index.cjs`.
- `sql.js` persistence; runtime data is stored under `data/` by default.
- Capacitor Android wrapper; the Android app uses the configured HTTPS backend.
- Package is ESM (`"type": "module"`). Root-level patch scripts may use ESM.
- TypeScript strict mode is enabled for `src/`.
- No test script is defined in `package.json`; production validation is
  `npm run build` (`tsc && vite build`).

## Main frontend flow

- `src/index.tsx` — React entry point.
- `src/App.tsx` — chooses loading, authentication, or messenger dashboard.
- `src/hooks/useAuth.ts` — checks the current session and handles login,
  registration, and logout through the API client.
- `src/AuthPage.tsx` — authentication UI.
- `src/Dashboard.tsx` — primary messenger screen, conversations, messages,
  polls, menus, voice-message interactions, and Socket.IO event subscriptions.
- `src/usePeerCall.tsx` — audio/video call state, media permissions, WebRTC peer
  connection, and call signaling handlers.
- `src/lib/api.ts` — typed API models, fetch helper, endpoint methods, and URL
  helpers. Requests include credentials.
- `src/messenger.css` and `src/index.css` — application styles.
- `src/types/` — shared content/auth types.
- `src/hooks/useContent.ts` currently contains a mock/demo content hook; it is
  not used by the `App.tsx` flow.

## Backend and data

- `server/index.cjs` creates the Express server, Socket.IO server, database
  adapter, REST routes, authentication/session checks, and call signaling.
- REST route families include authentication, conversations/messages, polls,
  forwarding, blocks, avatars, people search, and voice messages.
- Socket.IO provides presence, live message/poll updates, and call events
  (`call:start`, `call:incoming`, `call:answer`, `call:ice`, `call:end`, etc.).
- Public mode (`npm start`) serves HTTPS and an HTTP-to-HTTPS redirect.
  Development mode (`npm run dev`) starts the backend on port 7777 and Vite on
  port 3000; Vite proxies `/api` and `/socket.io` to the backend.
- `data/` contains runtime database and uploaded media; do not treat it as
  source code or include its contents in patches.
- `.env` contains local deployment configuration and may contain sensitive
  values. Do not copy its contents into documentation, logs, or patches.
  `.env.example` documents certificate-path and port variable names.

## Android

- `capacitor.config.ts`, `android/`, `.env.android`, and `ANDROID.md` cover the
  Android wrapper/build flow.
- Build command: `npm run android:apk` (builds the Android-mode frontend,
  syncs Capacitor, then runs the debug Gradle build).
- See `ANDROID.md` for prerequisites and the APK output location.

## Versions and downloads

- `version.json` is the single source of truth for the current version,
  release notes, file names, and release history. The current four-part version
  is `2.0.5.0` (`major.minor.patch.build`). The Android `files.android.versionCode`
  is also the server-enforced minimum supported Android version code.
- Android API and Socket.IO connections use the Capacitor origin and version
  code. The backend rejects missing/older Android versions with HTTP 426;
  supported frontend clients show a blocking update screen linking to
  `https://arkadyyyy.ddns.net/download`.
- `node tools/bump-version.mjs <major|minor|patch|build>` (or
  `npm run version:bump -- <level>`) updates `version.json`, `package.json`,
  the Android `versionCode`/`versionName`, and `windows/package.json`.
  `major` is for global changes, `minor` for large features, `patch` for small
  changes, and `build` for rebuilds only.
- `site/download.html` is served at `/download`; `#android` and `#windows`
  select the platform card. It reads `GET /api/version`, which also reports
  the real size/existence of each file in `site/downloads/`.
- `npm run release:android` builds the APK and copies it to
  `site/downloads/<name>.apk`. `npm run release:windows` builds NSIS
  installers in `windows/dist` and copies both `*-setup.exe` files to
  `site/downloads/`.
- `windows/package.json` configures an assisted NSIS installer:
  `perMachine: false` with `selectPerMachineByDefault: true` (the install-mode
  page defaults to all users), `allowToChangeInstallationDirectory: true`,
  `createDesktopShortcut: true`, `createStartMenuShortcut: true`.
  `packElevateHelper: false` keeps electron-builder's `elevate.exe` out of the
  installer because antivirus engines often flag it; `runAfterFinish: false`
  avoids the helper. The default folder is `C:\Program Files\niti-windows`;
  the user can change it on the directory page. `windows/installer.nsh` forces
  the 32-bit installer to `C:\Program Files` on 64-bit Windows instead of
  `Program Files (x86)`.
- URLs returned by `/api/version` append the file's modification time (`?v=<mtime-base36>`)\n  so a rebuilt file with the same name never gets served stale from browsers or\n  CDNs; `/downloads/*.exe` and `*.apk` send `Cache-Control: no-cache` since\n  installer names are reused between rebuilds.\n- `site/downloads/SHA256SUMS.txt` lists SHA-256 hashes of the installers/APK,\n  linked from `/download` so users can verify what they downloaded.\n- Server restarted (PID 16324 → new node PID; checked via `start-messenger.vbs`).\n- Windows installers are not code-signed yet, so SmartScreen and some antivirus
  engines can warn about an unknown publisher. The biggest heuristic trigger
  (`elevate.exe`) is no longer packed. A real fix requires a code-signing
  certificate (OV/EV) or Azure Trusted Signing; electron-builder signs
  automatically when `CSC_LINK` and `CSC_KEY_PASSWORD` are set before
  `npm run release:windows`.
- `windows/main.cjs` is a minimal Electron shell for
  `https://arkadyyyy.ddns.net/` with context isolation, no Node integration,
  and external links opened in the default browser.
- `tools/collect-release.mjs` copies build artifacts to their versioned names
  from `version.json`; `site/downloads/` is served statically at `/downloads`.
- Release `2.0.4.0` (2026-11-21): Android APK 3.7 MB, Windows x64 installer
  97.1 MB, Windows x86 installer 84.9 MB. The x64 installer was installed to
  `C:\Program Files\niti-windows`; the public desktop shortcut `Нити`,
  Start Menu shortcut, and uninstaller entry were verified, and the installed
  app launched successfully (window title «Нити — свой круг общения»).
- Release `2.0.5.0` (2026-11-27): Android APK 3.66 MB, version code 2000500;
  Android REST and Socket.IO requests below this code are rejected. The update
  screen links to `/download`. Windows installers remain at `2.0.4.0`.
- The ia32 build passes `--config.win.signAndEditExecutable=false` because
  Windows briefly locks the freshly extracted 32-bit Electron executable during
  resource editing (`EBUSY`). The NSIS installer still receives the «Нити»
  icon, product name, and version metadata; the inner executable is not shown
  to users. Keep this flag in `windows/package.json` for repeatable x86 builds.
- `site/review.html` is served at `/review`: a review form with name, rating
  (1–5) and text. API: `GET /api/reviews` returns the latest 200 reviews
  (newest first); `POST /api/reviews` accepts `{name, rating, text}`,
  validates the text (required, max 2000 chars), caps names at 100 chars, and
  stores reviews in `data/reviews.json`. Reviews are public; the page shows
  the most recent 30.

## Public domain migration status

- The production domain is now configured as `arkadyyyy.ddns.net` in the
  server, `.env`, Android build environment, and Android instructions.
- On 2026-11-11, WACS issued a certificate for exactly `arkadyyyy.ddns.net`.
  The certificate and matching private key were verified; it is valid through
  2027-02-09. PEM files are under `F:\certificates\arkadyyyy`; the private key
  is not included in this repository.
- The new certificate was issued using HTTP-01 after TCP 80 became reachable.
  At verification time on 2026-11-11, DNS resolved to `5.251.203.171`.
  Dynamic DNS may change; verify the current DNS answer if the site is
  unreachable.
- Production server was started with the new configuration. Local TLS 1.3
  handshake and app response succeeded; public HTTP returned 308 to the new
  HTTPS URL. Public TCP 80 is reachable, but public TCP 443 failed the probe,
  so external HTTPS access still requires fixing the main router's TCP 443
  forward to the PC's current address.
- On 2026-11-11, the user switched the Mercusys MR50G to Access Point mode.
  Windows now reports PC IPv4 `192.168.1.9` and gateway/DHCP server
  `192.168.1.1`; MR50G reports upstream address `192.168.1.8`. The required
  public forwards should now be configured on the Kazakhtelecom main router
  directly to `192.168.1.9` (TCP 80 and TCP 443). The PC address should be
  reserved in DHCP.
- After the network mode change, the messenger process was restarted and
  verified listening on local TCP 80/443; local `/api/health` returned 200.
  Windows Firewall rules now allow inbound TCP 80 and TCP 443. Public TCP 443
  was still unreachable before the main-router forwarding was updated.
- WACS has a renewal entry for the new domain, but no scheduled renewal task
  was configured during issuance. Also, the HTTP-01 SelfHosting challenge
  needs TCP 80 free, so its renewal behavior must be addressed before relying
  on unattended renewal while the messenger server is running.
- `npm run build` and `npm run android:sync` both succeeded after migration.
- Supabase browser config is read from `.env` using
  `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (legacy
  `VITE_PUBLIC_...` aliases are also accepted).
  Verified on 2026-11-17 that these are the only Supabase variables currently
  present; the key is a publishable key, not a server secret.
  The Auth settings endpoint accepted the configured publishable key during a
  direct check. The PostgREST root is not used to enumerate tables; do not put
  a secret/service-role key in a `VITE_` variable.
- The standalone `/app` and `/test-supabase` pages have been removed; these
  paths return HTTP 404.
- On 2026-11-14 the network was flattened to a single NAT: the Mercusys MR50G
  was switched from router mode to **Access Point mode**. The PC now gets its
  address directly from the Kazakhtelecom router (`192.168.1.1`), currently
  `192.168.1.9`. The intermediate `192.168.0.x` network no longer exists, and
  the MR50G port-forwarding rules are therefore unused.
- Port forwarding for the messenger must be configured on the **Kazakhtelecom
  router at `192.168.1.1`** (not on the MR50G): external TCP 80 and TCP 443 to
  the PC's `192.168.1.x` address. Verified on 2026-11-14 that the public IP
  `5.251.203.171` matches DNS and that `https://arkadyyyy.ddns.net` responds
  once forwarding is in place.
- The KTC router admin UI is not reachable from the WAN side (TCP 80/443/8080
  time out; ICMP works). Configure it from a device on its own LAN.
- The PC address is assigned by DHCP; reserve `192.168.1.9` for it on the KTC
  router so the forwards keep working after a reboot.
- Old `fallingmine.ddns.net` mentions remain in historical patch archives and
  validation snapshots; do not apply those older patches to the migrated
  project.

## Patch workflow and current verified state

- Patch-related files are in the project root, `tools/`, `patch-output/`, and
  `https-patch/`. Inspect each patch's own instructions and expected source
  before running it; patches may target older project versions.
- The project root has `patch.js`, but it is an older profile UI patch, not a
  general patch executor. No `patch-executor.js` is present in the current
  project root listing.
- `tools/react_audio_video_calls_fix_11/` contains a patch script and
  instructions, but the corresponding ZIP is not present in `tools/`.
- At the time this map was written, the current call Socket.IO setup in
  `src/Dashboard.tsx` and `server/index.cjs` does **not** specify
  `transports: ['websocket']`; the fix_11 script's changes are therefore not
  reflected in those source files. A patch file's presence is not proof it was
  applied.
- The current source was verified with `npm run build` on 2026-11-05; the
  build succeeded. This does not verify live server startup, network access, or
  a real two-user call.

## Supabase mirror and unattended startup

- Local `data/messenger.sqlite` remains the source of truth. `server/supabase-sync.cjs`
  mirrors profiles, conversations, messages, polls, blocks, settings, avatars,
  and voice files into the `public.niti_*` Supabase tables.
- Mirror text and file bytes are encrypted with AES-256-GCM using
  `DATA_ENCRYPTION_KEY` from `.env`. Values are stored as `v1.<iv>.<tag>.<data>`
  and are unreadable without that key. Keep `.env` safe and backed up separately.
- The browser never receives the service-role key. Supabase mirror tables have
  RLS enabled and privileges revoked from `anon` and `authenticated`; only the
  server-side service role can access them.
- The former `/app` upload page and `/test-supabase` diagnostics page are not
  served by the application.
- Unattended startup: the Startup-folder shortcut `Нити (сервер).lnk` runs
  `start-messenger.vbs`, which hides a `cmd` window and starts
  `start-messenger.cmd`, which in turn runs the production server on TCP 80/443.
- `NitiWatchdog` runs every five minutes, verifies TCP 443, restarts the server
  if it is missing or stuck, and appends events to `data/watchdog.log`.
- `NitiBackup` runs daily at 04:00 and writes `niti-data-*.zip` backups to
  `C:\Users\Admin\Desktop\javaskirept-backups`, keeping the eight newest archives.
- Both scheduled tasks launch through `tools/run-hidden.vbs` (`wscript.exe`), so
  they never open a visible console window. Do not point the tasks directly at
  `powershell.exe`, or a console will flash on every run.
- Server stdout/stderr logs are appended to
  `%TEMP%\niti-server.out.log` and `%TEMP%\niti-server.err.log`.
- Telegram polling bot удалён: его исходник, launcher и ярлык из папки
  автозагрузки удалены. Файлы состояния и лога оставлены без изменений.

## Windows 10 / Windows 11 (переносимая установка)

- `start-messenger.cmd`, `start-messenger.vbs`, `tools/run-hidden.vbs`,
  `tools/backup.ps1`, `tools/watchdog.ps1` и `tools/install-windows.ps1`
  используют пути относительно папки проекта — их можно скопировать на другой
  компьютер с Windows 10 или Windows 11.
- Все PowerShell-скрипты проверены под Windows PowerShell 5.1 (стандартный
  `powershell.exe` на Windows 10 и 11) и сохранены в UTF-8 с BOM.
- `tools/install-windows.ps1` одной командой создаёт ярлык автозапуска в папке
  «Автозагрузка» и задачи `NitiBackup` (ежедневно 04:00) и `NitiWatchdog`
  (каждые 5 минут). Запуск:
  `powershell -ExecutionPolicy Bypass -File tools\install-windows.ps1`
- Требуется Node.js 20+ в PATH. Пути к сертификатам в `.env` индивидуальны для
  каждой машины — установщик предупредит, если файлы не найдены.
- При обновлении Windows 10 → 11 (на месте) папка проекта, ярлык и задачи
  сохраняются. На новой машине скопируй папку проекта, `.env` и файлы
  сертификатов, затем запусти установщик.
- Linux: код сервера уже кроссплатформенный (пути через `path`, `process.cwd()`),
  скрипты запуска/автозапуска для Linux будут добавлены отдельно.

## Working rules for future changes

1. Treat the current source and configuration as authoritative; older chat
   summaries and patch descriptions are clues only.
2. Before editing, inspect only the files involved and confirm their current
   contents and patch preconditions.
3. Keep changes narrow, preserve unrelated work, and do not expose secrets.
4. Validate with the smallest relevant check; for frontend/type changes, start
   with `npm run build`.
5. Update this map only when a verified structural or workflow fact changes.
