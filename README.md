<div align="center">

# PulseYT Music

**A sleek, login-free Windows desktop client for YouTube Music with synced lyrics, local playlists, a 10-band EQ, beat-reactive visuals, and a translucent floating mini-player.**

[![Platform](https://img.shields.io/badge/Platform-Windows%20x64-1f2937?style=flat-square&logo=windows)](https://github.com/Roshan-Panday/pulseyt-music/releases/download/v1.0.0/PulseYT.Music-Setup-1.0.0-x64.exe)
[![Electron](https://img.shields.io/badge/Electron-45-1f2937?style=flat-square&logo=electron)](https://www.electronjs.org/)
[![License](https://img.shields.io/badge/License-MIT-1f2937?style=flat-square)](./LICENSE)
[![Login](https://img.shields.io/badge/Login-No%20Login%20Required-1f2937?style=flat-square)](#known-issues--limitations)
[![Release](https://img.shields.io/badge/Release-v1.0.0-1f2937?style=flat-square)](https://github.com/Roshan-Panday/pulseyt-music/releases/tag/v1.0.0)

[![Download Windows Installer (.exe)](https://img.shields.io/badge/Download%20v1.0.0-Windows%20Installer%20(.exe)-2563eb?style=for-the-badge&logo=windows)](https://github.com/Roshan-Panday/pulseyt-music/releases/download/v1.0.0/PulseYT.Music-Setup-1.0.0-x64.exe)

*Authored by **Roshan Panday** · Unofficial Open-Source Desktop Client*

</div>

---

## Features

### Synced Lyrics & ±60s Video Offset (`LyricsEngine`)
- **Powered by LRCLIB:** Automatic duration-matched lyrics lookup with local caching (`localStorage`), manual search overlay, and click-to-seek on any synced line.
- **5 Live Animation Modes:** **Classic**, **Focus** (softly blurred surrounding lines), **Lift**, **Karaoke** (60fps progress sweep), and **Minimal** (single-line view).
- **Music-Video Sync Alignment:** Widened **±60s (`±60000ms`)** offset range, quick **`-5s` / `-0.5s` / `+0.5s` / `+5s`** jump buttons, a **`Sync to This Line`** hover button on every lyric line, and a one-click **`Shift`** banner when a music video's duration differs from studio lyrics (`>= 8s`).
- **Per-Version Timing Memory:** Cached lyrics and manual sync offsets are stored separately per `videoId` so fixing a music video never alters the studio audio timing.
- **Customizable Typography:** Adjust font size, font family, color swatches/custom picker, alignment, line spacing, and backdrop style.

### Translucent Floating Mini-Player
- **Compact Glass Overlay:** Always-on-top, draggable window with rounded album cover art (click cover art or double-click the title to restore the main window).
- **Interactive Seek Bar & Timestamps:** Click or drag smoothly with live `m:ss` timestamps and a hover preview tooltip.
- **Full Transport Controls:** `[Prev]` `[-10s]` `[Play/Pause]` `[+10s]` `[Next]` (also injected right beside Play/Pause inside YouTube Music's player bar).
- **Tap-to-Open Volume Popover:** Compact speaker button reflecting high/low/muted states with a floating slider, Mute toggle, and `%` readout.
- **1-Line Live Lyric Preview & Local Favorites:** Optional single-line synced lyric toggle (`Mic` icon, default OFF), local Heart bookmarking (`localStorage`), and a hover-only Opacity slider (`30%`–`100%`).

### Local Playlists & YT Playlist Import (No Login Required)
- **Built-In Favorites & Custom Playlists:** Synced with the Mini-Player's heart button; create, rename, delete, reorder, export, and import playlists as JSON.
- **Open or Import YouTube / YT Music Playlists:** Paste any **Public** or **Unlisted** YouTube or YouTube Music playlist URL (`youtube.com/playlist?list=...`, `music.youtube.com/playlist?list=...`, or `watch?v=...&list=...`) to **Open in Player** or **Save to Local** without signing into Google.
- **Auto-Play Next:** Optional toggle to automatically advance through tracks in your active local playlist.

### 10-Band Equalizer & Audio Output Picker
- **Web Audio API Chain:** 10-band `BiquadFilterNode` EQ (`32Hz`–`16kHz`) → optional `DynamicsCompressorNode` loudness/clarity → preamp gain (`-6dB` to `+6dB`), with 8 presets (**Flat**, **Bass Boost**, **Vocal Clarity**, **Pop**, **Rock**, **Lo-Fi Warm**, **Late Night**, **Custom**) and safe bypass/fallback.
- **Audio Output Device Picker:** Enumerates Windows playback devices (speakers, headphones, Bluetooth, virtual cables) with hot-plug updates and persisted routing.
- **Audio Cover Mode (Default):** Automatically prefers YouTube Music's Song/Audio version when available and displays crisp cover art, with a Top Bar toggle to switch to Video mode anytime.

### Beat-Reactive Visuals & Performance Mode
- **Real-Time Analyser Telemetry:** Taps an `AnalyserNode` after the 10-band EQ and pauses automatically when minimized, hidden, or paused.
- **Adaptive Album Art Glow & Canvas Visualizer:** Extracts muted colors from cover art for a subtle bass-reactive glow and offers **Off**, **Pulse**, **Bars**, and **Wave** visualizer styles.
- **Performance Mode:** One-click toggle in **Settings → Visual Effects** that disables heavy `backdrop-filter` blurs, turns off ambient glow, and caps canvas rendering to ~30 fps for older laptops and integrated graphics.

### Desktop Integration & Utilities
- **Discord Rich Presence:** Displays track, artist, artwork, and elapsed time via `@xhayper/discord-rpc` (optional; runs silently when disabled or when Discord is closed).
- **Windows System Tray & Sleep Timer:** Close/minimize to tray, tray playback controls, auto mini-player on minimize, and `15m`/`30m`/`45m`/`60m` sleep timer.
- **Optional Ad & Tracker Toggle:** Off by default; powered by `@ghostery/adblocker-electron` with `lrclib.net` and core playback APIs whitelisted.

---

## How to Install & Use

### 1. Install on Windows
1. **Direct Download:** Click [**PulseYT.Music-Setup-1.0.0-x64.exe**](https://github.com/Roshan-Panday/pulseyt-music/releases/download/v1.0.0/PulseYT.Music-Setup-1.0.0-x64.exe) to download the Windows installer directly (or view the [v1.0.0 Releases page](https://github.com/Roshan-Panday/pulseyt-music/releases/tag/v1.0.0)).
2. Double-click the downloaded `.exe` file. Because this open-source binary is unsigned, Windows Defender SmartScreen may appear on first launch — click **More info** → **Run anyway**.
3. Choose your install folder, finish the setup wizard, and launch **PulseYT Music** from the Start Menu or Desktop shortcut (works immediately with no Google sign-in required).

### 2. Play & Import Playlists (No Sign-In Needed)
1. Click the **Local Library** icon in the Top Bar.
2. Paste any **Public** or **Unlisted** YouTube / YouTube Music playlist URL at the top.
3. Click **Open in Player** to browse and play it directly inside YouTube Music, or **Save to Local** to store all tracks locally in your library.

### 3. Sync Lyrics on Music Videos
1. Open **Lyrics** from the Top Bar (or `Ctrl+Shift+L`).
2. If a music video has a long intro/outro, use the **`Shift`** button in the top mismatch banner, tap **`-5s` / `-0.5s` / `+0.5s` / `+5s`**, or hover any lyric line and click **`Sync to This Line`**.
3. Your offset (`±60s`) is saved per `videoId`, so Audio and Video versions keep separate timings.

### 4. Optional: Discord Rich Presence Setup (3 Steps)
1. Go to the [Discord Developer Portal](https://discord.com/developers/applications) → **New Application** → name it `PulseYT Music`.
2. Copy the **Application ID** from **General Information**.
3. Open **Settings** in PulseYT Music → enable **Discord Rich Presence** → paste your Application ID and click **Save**.

---

## Known Issues & Limitations

- **Google Sign-In / Sign-Up does not work inside the app:** Google blocks embedded Electron/Chromium browser sign-ins with *"This browser or app may not be secure"*. You do **not** need to sign in — playback, local playlists & favorites, public/unlisted YouTube playlist import, synced lyrics, 10-band EQ, mini-player, Discord Rich Presence, and all desktop controls work without an account.
- **Private YouTube playlists:** Private playlists cannot be fetched or played without a Google login. Set playlist visibility to **Unlisted** or **Public** to open or import them.
- **Music video vs. studio audio lyrics:** Some official music videos include spoken intros or extended scenes that shift timing compared to studio tracks. Use the `±60s` offset controls or **`Sync to This Line`** to align them once per video.
- **Windows-only & unsigned binary:** Currently packaged for Windows x64 (NSIS `.exe`). Because the installer is not code-signed, Windows SmartScreen will prompt on first run.

---

## Tech Stack & Build From Source

- **Tech Stack:** Electron 45 (`WebContentsView`, `contextIsolation`, `sandbox`), TypeScript, React 19, Vite 8, Web Audio API, LRCLIB API, Lucide Icons, `@xhayper/discord-rpc`, `@ghostery/adblocker-electron`.
- **Prerequisites:** Node.js 20+ and npm on Windows 10/11 (x64).

```bash
# 1. Clone the repository
git clone https://github.com/Roshan-Panday/pulseyt-music.git
cd pulseyt-music

# 2. Install dependencies
npm install

# 3. Run in development mode (Vite + Electron)
npm run dev

# 4. Typecheck and build production bundles
npm run typecheck
npm run build

# 5. Package Windows NSIS installer (.exe) into release/
npm run dist
```

---

## License & Disclaimer

- **License:** [MIT License](./LICENSE) — Copyright © 2026 **Roshan Panday**.
- **Disclaimer:** PulseYT Music is an unofficial, independent open-source desktop client for `https://music.youtube.com`. It is not affiliated with, endorsed by, or sponsored by Google LLC or YouTube.

---

## Support the Developer

If PulseYT Music improves your daily listening, you can support ongoing development:

- **Name:** Roshan Panday
- **UPI ID:** `tigml@ybl`
