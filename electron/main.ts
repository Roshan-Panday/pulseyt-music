/**
 * PulseYT Music — Main Process
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  session,
  shell,
  Tray,
  WebContents,
  WebContentsView,
} from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { AdBlockerManager } from './adblocker';
import { DiscordRpcManager } from './discord-rpc';
import { importPlaylistFromUrl } from './playlist-importer';
import { SettingsStore } from './settings-store';
import {
  AppSettings,
  AudioOutputDevice,
  AudioTelemetry,
  EqualizerStatus,
  LiveLyricPayload,
  NavState,
  PlaybackCommand,
  SleepTimerStatus,
  TrackInfo,
  WindowState,
} from './types';

const TOP_BAR_HEIGHT = 48;
const YTMUSIC_URL = 'https://music.youtube.com';

const CHROME_VERSION = process.versions.chrome || '136.0.0.0';
const CHROME_WINDOWS_UA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_VERSION} Safari/537.36`;
const FIREFOX_AUTH_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:136.0) Gecko/20100101 Firefox/136.0';

// Set clean Chrome User-Agent fallback BEFORE app.whenReady()
app.userAgentFallback = CHROME_WINDOWS_UA;

const ALLOWED_AUTH_HOSTS = new Set([
  'accounts.google.com',
  'accounts.youtube.com',
  'myaccount.google.com',
  'studio.youtube.com',
  'music.youtube.com',
  'www.youtube.com',
  'youtube.com',
  'consent.google.com',
  'consent.youtube.com',
]);

let mainWindow: BrowserWindow | null = null;
let ytMusicView: WebContentsView | null = null;
let miniPlayerWindow: BrowserWindow | null = null;
let tray: Tray | null = null;

let settingsStore: SettingsStore;
let discordRpc: DiscordRpcManager;
let adBlocker: AdBlockerManager;
let ytSessionRef: Electron.Session | null = null;

let currentTrack: TrackInfo | null = null;
let currentLiveLyric: LiveLyricPayload | null = null;
let rightPanelWidth = 0;
let isQuitting = false;
let lastTraySignature = '';
let autoOpenedMiniPlayer = false;
let rendererTelemetryWanted = true;

let equalizerStatus: EqualizerStatus = {
  state: 'bypassed',
  message: 'Equalizer is off (direct playback).',
};

let audioOutputDevices: AudioOutputDevice[] = [
  { deviceId: 'default', label: 'System Default Audio' },
];

let sleepTimerMinutes = 0;
let sleepTimerEndsAt: number | null = null;
let sleepTimerInterval: NodeJS.Timeout | null = null;

function isGoogleAuthUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'accounts.google.com' ||
      host === 'accounts.youtube.com' ||
      host === 'myaccount.google.com' ||
      host === 'consent.google.com' ||
      host === 'consent.youtube.com' ||
      /^(accounts|myaccount|consent)\.google\.[a-z.]+$/i.test(host)
    );
  } catch {
    return false;
  }
}

function isAllowedAuthOrYouTubeUrl(rawUrl: string): boolean {
  if (!rawUrl || rawUrl === 'about:blank' || rawUrl.startsWith('about:blank#')) {
    return true;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      ALLOWED_AUTH_HOSTS.has(host) ||
      host.endsWith('.googleapis.com') ||
      host.endsWith('.google.com') ||
      host.endsWith('.youtube.com') ||
      host.endsWith('.gstatic.com') ||
      /^(accounts|myaccount|consent)\.google\.[a-z.]+$/i.test(host)
    );
  } catch {
    return false;
  }
}

function getBuildAssetPath(filename: string): string {
  if (app.isPackaged) {
    const packagedPath = path.join(process.resourcesPath, 'app.asar', 'build', filename);
    if (fs.existsSync(packagedPath)) return packagedPath;
  }
  return path.join(__dirname, '..', 'build', filename);
}

function getRendererUrl(htmlFile: 'index.html' | 'mini-player.html'): {
  isDev: boolean;
  target: string;
} {
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    const cleanBase = devUrl.endsWith('/') ? devUrl.slice(0, -1) : devUrl;
    return { isDev: true, target: `${cleanBase}/${htmlFile}` };
  }
  return {
    isDev: false,
    target: path.join(__dirname, '..', 'dist', htmlFile),
  };
}

function openExternalSafely(rawUrl: string): void {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      void shell.openExternal(rawUrl);
    }
  } catch {
    // Ignore malformed URLs
  }
}

function applyContextualUserAgent(wc: WebContents, targetUrl: string): void {
  const nextUA = isGoogleAuthUrl(targetUrl) ? FIREFOX_AUTH_UA : CHROME_WINDOWS_UA;
  if (wc.getUserAgent() !== nextUA) {
    wc.setUserAgent(nextUA);
  }
}

function attachSecurityHandlers(
  wc: WebContents,
  ytSession: Electron.Session
): void {
  wc.setWindowOpenHandler(({ url, disposition }) => {
    const allowed = isAllowedAuthOrYouTubeUrl(url);
    console.log(
      `[ytmusic:window-open] url=${url} disposition=${disposition} allowed=${allowed}`
    );

    if (allowed) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 540,
          height: 700,
          show: true,
          autoHideMenuBar: true,
          backgroundColor: '#ffffff',
          webPreferences: {
            session: ytSession,
            contextIsolation: true,
            nodeIntegration: false,
            webSecurity: true,
            sandbox: true,
          },
        },
      };
    }

    console.log(`[ytmusic:window-open] BLOCKED -> external browser: ${url}`);
    openExternalSafely(url);
    return { action: 'deny' };
  });

  wc.on('did-create-window', (childWindow, details) => {
    console.log(`[ytmusic:did-create-window] url=${details.url}`);
    applyContextualUserAgent(childWindow.webContents, details.url);
    attachSecurityHandlers(childWindow.webContents, ytSession);
    childWindow.show();
    childWindow.focus();
  });

  wc.on('will-navigate', (event, url) => {
    const allowed = isAllowedAuthOrYouTubeUrl(url);
    console.log(`[ytmusic:will-navigate] url=${url} allowed=${allowed}`);
    if (!allowed) {
      console.log(`[ytmusic:will-navigate] BLOCKED -> external browser: ${url}`);
      event.preventDefault();
      openExternalSafely(url);
      return;
    }
    applyContextualUserAgent(wc, url);
  });

  wc.on('will-frame-navigate', (details) => {
    const allowed = isAllowedAuthOrYouTubeUrl(details.url);
    if (!allowed && details.isMainFrame) {
      console.log(
        `[ytmusic:will-frame-navigate] BLOCKED -> external browser: ${details.url}`
      );
      details.preventDefault();
      openExternalSafely(details.url);
      return;
    }
    if (details.isMainFrame) {
      console.log(`[ytmusic:will-frame-navigate] url=${details.url} allowed=${allowed}`);
      applyContextualUserAgent(wc, details.url);
    }
  });

  wc.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (errorCode === -3) return;
    console.error(
      `[ytmusic:did-fail-load] code=${errorCode} desc=${errorDescription} url=${validatedURL} main=${isMainFrame}`
    );
  });
}

function attachShortcuts(wc: WebContents): void {
  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const ctrlOrMeta = input.control || input.meta;
    if (ctrlOrMeta && input.shift && input.key.toLowerCase() === 'm') {
      event.preventDefault();
      sendPlaybackCommand({ type: 'set-muted' });
    } else if (ctrlOrMeta && input.shift && input.key.toLowerCase() === 'l') {
      event.preventDefault();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('shortcut:action', 'toggle-lyrics');
      }
    }
  });
}

function configureAuthHeaderRewrite(ytSession: Electron.Session): void {
  ytSession.webRequest.onBeforeSendHeaders({ urls: ['<all_urls>'] }, (details, callback) => {
    if (!isGoogleAuthUrl(details.url)) {
      callback({ requestHeaders: details.requestHeaders });
      return;
    }

    const headers: Record<string, string | string[]> = {};
    for (const [key, value] of Object.entries(details.requestHeaders)) {
      const lower = key.toLowerCase();
      if (lower.startsWith('sec-ch-ua')) {
        continue;
      }
      if (lower === 'user-agent') {
        continue;
      }
      headers[key] = value;
    }
    headers['User-Agent'] = FIREFOX_AUTH_UA;

    callback({ requestHeaders: headers });
  });
}

function configurePermissions(ytSession: Electron.Session): void {
  ytSession.setPermissionCheckHandler((_wc, permission, requestingOrigin) => {
    if (permission === 'media' || permission === ('speaker-selection' as string)) {
      return requestingOrigin.startsWith('https://music.youtube.com');
    }
    return false;
  });

  ytSession.setPermissionRequestHandler((_wc, permission, callback, details) => {
    if (permission === 'media' || permission === ('speaker-selection' as string)) {
      const allowed = (details.requestingUrl || '').startsWith('https://music.youtube.com');
      callback(allowed);
      return;
    }
    callback(false);
  });
}

function updateYtMusicBounds(): void {
  if (!mainWindow || mainWindow.isDestroyed() || !ytMusicView) return;
  const bounds = mainWindow.getContentBounds();
  const minYtWidth = 360;
  const maxRight = Math.max(0, bounds.width - minYtWidth);
  const effectiveRight = Math.min(Math.max(0, rightPanelWidth), maxRight);
  const ytWidth = Math.max(0, bounds.width - effectiveRight);
  const ytHeight = Math.max(0, bounds.height - TOP_BAR_HEIGHT);

  ytMusicView.setBounds({
    x: 0,
    y: TOP_BAR_HEIGHT,
    width: ytWidth,
    height: ytHeight,
  });
}

function emitWindowState(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const state: WindowState = {
    isMaximized: mainWindow.isMaximized(),
    isMiniPlayerOpen: Boolean(
      miniPlayerWindow && !miniPlayerWindow.isDestroyed() && miniPlayerWindow.isVisible()
    ),
  };
  mainWindow.webContents.send('window:state', state);
}

function emitNavState(): void {
  if (!mainWindow || mainWindow.isDestroyed() || !ytMusicView) return;
  const wc = ytMusicView.webContents;
  const state: NavState = {
    canGoBack: wc.navigationHistory.canGoBack(),
    canGoForward: wc.navigationHistory.canGoForward(),
    url: wc.getURL(),
  };
  mainWindow.webContents.send('nav:state', state);
}

function sendPlaybackCommand(command: PlaybackCommand): void {
  if (!ytMusicView || ytMusicView.webContents.isDestroyed()) return;
  ytMusicView.webContents.send('ytmusic:command', command);
}

function syncAudioTelemetryActive(): void {
  if (!ytMusicView || ytMusicView.webContents.isDestroyed()) return;
  const isMainVisible = Boolean(
    mainWindow &&
      !mainWindow.isDestroyed() &&
      mainWindow.isVisible() &&
      !mainWindow.isMinimized()
  );
  ytMusicView.webContents.send(
    'ytmusic:set-telemetry-active',
    isMainVisible && rendererTelemetryWanted
  );
}

function getSleepTimerStatus(): SleepTimerStatus {
  if (!sleepTimerEndsAt || sleepTimerMinutes <= 0) {
    return { minutes: 0, endsAt: null, remainingSeconds: 0 };
  }
  const remainingSeconds = Math.max(0, Math.ceil((sleepTimerEndsAt - Date.now()) / 1000));
  return {
    minutes: sleepTimerMinutes,
    endsAt: sleepTimerEndsAt,
    remainingSeconds,
  };
}

function broadcastSleepTimer(): void {
  const status = getSleepTimerStatus();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('sleep-timer:status', status);
  }
}

function setSleepTimer(minutes: number): SleepTimerStatus {
  if (sleepTimerInterval) {
    clearInterval(sleepTimerInterval);
    sleepTimerInterval = null;
  }

  if (!Number.isFinite(minutes) || minutes <= 0) {
    sleepTimerMinutes = 0;
    sleepTimerEndsAt = null;
    broadcastSleepTimer();
    return getSleepTimerStatus();
  }

  sleepTimerMinutes = Math.round(minutes);
  sleepTimerEndsAt = Date.now() + sleepTimerMinutes * 60_000;
  broadcastSleepTimer();

  sleepTimerInterval = setInterval(() => {
    if (!sleepTimerEndsAt) return;
    if (Date.now() >= sleepTimerEndsAt) {
      if (sleepTimerInterval) {
        clearInterval(sleepTimerInterval);
        sleepTimerInterval = null;
      }
      sleepTimerMinutes = 0;
      sleepTimerEndsAt = null;
      sendPlaybackCommand({ type: 'pause' });
      broadcastSleepTimer();
      return;
    }
    broadcastSleepTimer();
  }, 1000);

  return getSleepTimerStatus();
}

function showAndFocusMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
  updateYtMusicBounds();
  if (autoOpenedMiniPlayer) {
    autoOpenedMiniPlayer = false;
    createOrToggleMiniPlayer(false);
  }
}

function toggleMainWindowVisibility(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isVisible() && !mainWindow.isMinimized()) {
    mainWindow.hide();
  } else {
    showAndFocusMainWindow();
  }
}

function isPositionVisibleOnDisplay(x: number, y: number, w: number, h: number): boolean {
  const displays = screen.getAllDisplays();
  return displays.some((d) => {
    const wa = d.workArea;
    return (
      x + w > wa.x + 40 &&
      x < wa.x + wa.width - 40 &&
      y + h > wa.y + 40 &&
      y < wa.y + wa.height - 40
    );
  });
}

function createOrToggleMiniPlayer(forceShow?: boolean): void {
  if (miniPlayerWindow && !miniPlayerWindow.isDestroyed()) {
    const shouldShow = forceShow ?? !miniPlayerWindow.isVisible();
    if (shouldShow) {
      const s = settingsStore.getAll();
      miniPlayerWindow.setOpacity(s.miniPlayerOpacity);
      miniPlayerWindow.show();
      miniPlayerWindow.webContents.send('track:update', currentTrack);
      miniPlayerWindow.webContents.send('lyrics:live-line', currentLiveLyric);
      miniPlayerWindow.webContents.send('settings:changed', s);
    } else {
      miniPlayerWindow.hide();
    }
    emitWindowState();
    rebuildTrayMenu();
    return;
  }

  if (forceShow === false) return;

  const settings = settingsStore.getAll();
  const width = 420;
  const height = 148;
  const primaryWorkArea = screen.getPrimaryDisplay().workArea;

  let x = primaryWorkArea.x + primaryWorkArea.width - width - 24;
  let y = primaryWorkArea.y + primaryWorkArea.height - height - 24;

  if (
    settings.miniPlayerBounds &&
    isPositionVisibleOnDisplay(
      settings.miniPlayerBounds.x,
      settings.miniPlayerBounds.y,
      width,
      height
    )
  ) {
    x = settings.miniPlayerBounds.x;
    y = settings.miniPlayerBounds.y;
  }

  miniPlayerWindow = new BrowserWindow({
    width,
    height,
    x,
    y,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    maximizable: false,
    minimizable: false,
    skipTaskbar: true,
    alwaysOnTop: settings.miniPlayerAlwaysOnTop,
    hasShadow: false,
    icon: getBuildAssetPath('icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      sandbox: true,
    },
  });

  miniPlayerWindow.setOpacity(settings.miniPlayerOpacity);

  miniPlayerWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafely(url);
    return { action: 'deny' };
  });

  const target = getRendererUrl('mini-player.html');
  if (target.isDev) {
    void miniPlayerWindow.loadURL(target.target);
  } else {
    void miniPlayerWindow.loadFile(target.target);
  }

  miniPlayerWindow.once('ready-to-show', () => {
    const s = settingsStore.getAll();
    miniPlayerWindow?.setOpacity(s.miniPlayerOpacity);
    miniPlayerWindow?.show();
    miniPlayerWindow?.webContents.send('track:update', currentTrack);
    miniPlayerWindow?.webContents.send('lyrics:live-line', currentLiveLyric);
    miniPlayerWindow?.webContents.send('settings:changed', s);
    emitWindowState();
    rebuildTrayMenu();
  });

  miniPlayerWindow.on('moved', () => {
    if (!miniPlayerWindow || miniPlayerWindow.isDestroyed()) return;
    const [mx, my] = miniPlayerWindow.getPosition();
    settingsStore.update({ miniPlayerBounds: { x: mx, y: my } });
  });

  miniPlayerWindow.on('closed', () => {
    miniPlayerWindow = null;
    emitWindowState();
    rebuildTrayMenu();
  });
}

function rebuildTrayMenu(): void {
  if (!tray) return;
  const trackLabel = currentTrack?.title
    ? `${currentTrack.isPlaying ? 'Playing' : 'Paused'}: ${currentTrack.title.slice(0, 36)}`
    : 'PulseYT Music';
  const playLabel = currentTrack?.isPlaying ? 'Pause' : 'Play';
  const isMiniOpen = Boolean(
    miniPlayerWindow && !miniPlayerWindow.isDestroyed() && miniPlayerWindow.isVisible()
  );
  const isWinVisible = Boolean(
    mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized()
  );

  const sig = `${trackLabel}|${playLabel}|${isMiniOpen}|${isWinVisible}`;
  if (sig === lastTraySignature) return;
  lastTraySignature = sig;

  const menu = Menu.buildFromTemplate([
    { label: trackLabel, enabled: false },
    { type: 'separator' },
    {
      label: playLabel,
      click: () => sendPlaybackCommand({ type: 'play-pause' }),
    },
    {
      label: 'Next Track',
      click: () => sendPlaybackCommand({ type: 'next' }),
    },
    {
      label: 'Previous Track',
      click: () => sendPlaybackCommand({ type: 'previous' }),
    },
    { type: 'separator' },
    {
      label: isWinVisible ? 'Hide App' : 'Show App',
      click: () => toggleMainWindowVisibility(),
    },
    {
      label: isMiniOpen ? 'Hide Mini Player' : 'Show Mini Player',
      click: () => {
        autoOpenedMiniPlayer = false;
        createOrToggleMiniPlayer();
      },
    },
    { type: 'separator' },
    {
      label: 'Quit PulseYT Music',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);
  tray.setToolTip(
    currentTrack?.title
      ? `${currentTrack.title}${currentTrack.artist ? ` — ${currentTrack.artist}` : ''} | PulseYT Music`
      : 'PulseYT Music'
  );
}

function createTray(): void {
  const trayIconPath = getBuildAssetPath('tray-icon.png');
  const icon = nativeImage.createFromPath(trayIconPath);
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon);
  tray.on('click', () => showAndFocusMainWindow());
  tray.on('double-click', () => showAndFocusMainWindow());
  rebuildTrayMenu();
}

function createMainWindow(): void {
  const settings = settingsStore.getAll();
  const savedBounds = settings.windowBounds;

  const ytSession = session.fromPartition('persist:ytmusic');
  ytSessionRef = ytSession;
  ytSession.setUserAgent(CHROME_WINDOWS_UA);
  configureAuthHeaderRewrite(ytSession);
  configurePermissions(ytSession);

  if (settings.adBlockerEnabled) {
    void adBlocker.setEnabled(ytSession, true);
  }

  mainWindow = new BrowserWindow({
    width: savedBounds?.width ?? 1320,
    height: savedBounds?.height ?? 840,
    x: savedBounds?.x,
    y: savedBounds?.y,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    backgroundColor: '#09090c',
    icon: getBuildAssetPath('icon.ico'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      sandbox: true,
    },
  });

  if (savedBounds?.isMaximized) {
    mainWindow.maximize();
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafely(url);
    return { action: 'deny' };
  });
  attachShortcuts(mainWindow.webContents);

  ytMusicView = new WebContentsView({
    webPreferences: {
      session: ytSession,
      preload: path.join(__dirname, 'ytmusic-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      sandbox: true,
    },
  });

  ytMusicView.setBackgroundColor('#030303');
  mainWindow.contentView.addChildView(ytMusicView);

  ytMusicView.webContents.setUserAgent(CHROME_WINDOWS_UA);
  attachSecurityHandlers(ytMusicView.webContents, ytSession);
  attachShortcuts(ytMusicView.webContents);

  ytMusicView.webContents.on('did-navigate', (_e, url) => {
    applyContextualUserAgent(ytMusicView!.webContents, url);
    emitNavState();
  });
  ytMusicView.webContents.on('did-navigate-in-page', () => emitNavState());
  ytMusicView.webContents.on('did-finish-load', () => {
    emitNavState();
    const s = settingsStore.getAll();
    ytMusicView?.webContents.send('ytmusic:set-audio-focus', {
      enabled: s.audioFocusEnabled,
      explicit: false,
    });
    ytMusicView?.webContents.send('ytmusic:set-equalizer', s.equalizer);
    ytMusicView?.webContents.send('ytmusic:set-audio-device', s.audioOutputDeviceId);
    syncAudioTelemetryActive();
  });

  const shellTarget = getRendererUrl('index.html');
  if (shellTarget.isDev) {
    void mainWindow.loadURL(shellTarget.target);
  } else {
    void mainWindow.loadFile(shellTarget.target);
  }

  mainWindow.webContents.on('did-finish-load', () => {
    updateYtMusicBounds();
    emitWindowState();
    emitNavState();
  });

  mainWindow.webContents.on('did-fail-load', (_e, code, desc, url) => {
    if (code === -3) return;
    console.error(`[shell:did-fail-load] code=${code} desc=${desc} url=${url}`);
  });

  void ytMusicView.webContents.loadURL(YTMUSIC_URL);

  mainWindow.once('ready-to-show', () => {
    updateYtMusicBounds();
    mainWindow?.show();
    emitWindowState();
    emitNavState();
    syncAudioTelemetryActive();
  });

  mainWindow.on('resize', () => updateYtMusicBounds());
  mainWindow.on('move', () => updateYtMusicBounds());
  mainWindow.on('maximize', () => {
    updateYtMusicBounds();
    emitWindowState();
    rebuildTrayMenu();
  });
  mainWindow.on('unmaximize', () => {
    updateYtMusicBounds();
    emitWindowState();
    rebuildTrayMenu();
  });
  mainWindow.on('show', () => {
    updateYtMusicBounds();
    syncAudioTelemetryActive();
    rebuildTrayMenu();
  });
  mainWindow.on('hide', () => {
    syncAudioTelemetryActive();
    rebuildTrayMenu();
  });

  mainWindow.on('minimize', () => {
    syncAudioTelemetryActive();
    const s = settingsStore.getAll();
    if (s.minimizeToTray) {
      mainWindow?.hide();
    }
    if (s.autoMiniPlayerOnMinimize) {
      const alreadyVisible = Boolean(
        miniPlayerWindow && !miniPlayerWindow.isDestroyed() && miniPlayerWindow.isVisible()
      );
      if (!alreadyVisible) {
        autoOpenedMiniPlayer = true;
        createOrToggleMiniPlayer(true);
      }
    }
    rebuildTrayMenu();
  });

  mainWindow.on('restore', () => {
    updateYtMusicBounds();
    syncAudioTelemetryActive();
    if (autoOpenedMiniPlayer) {
      autoOpenedMiniPlayer = false;
      createOrToggleMiniPlayer(false);
    }
    rebuildTrayMenu();
  });

  const persistWindowBounds = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const isMax = mainWindow.isMaximized();
    const bounds = isMax ? mainWindow.getNormalBounds() : mainWindow.getBounds();
    settingsStore.update({
      windowBounds: {
        width: bounds.width,
        height: bounds.height,
        x: bounds.x,
        y: bounds.y,
        isMaximized: isMax,
      },
    });
  };

  mainWindow.on('close', (event) => {
    persistWindowBounds();
    const s = settingsStore.getAll();
    if (!isQuitting && s.closeToTray) {
      event.preventDefault();
      mainWindow?.hide();
      rebuildTrayMenu();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    ytMusicView = null;
  });
}

function registerIpcHandlers(): void {
  ipcMain.on('ytmusic:track-update', (event, track: TrackInfo | null) => {
    if (!ytMusicView || event.sender !== ytMusicView.webContents) return;
    currentTrack = track;
    if (!track) {
      currentLiveLyric = null;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('track:update', track);
    }
    if (miniPlayerWindow && !miniPlayerWindow.isDestroyed()) {
      miniPlayerWindow.webContents.send('track:update', track);
    }
    discordRpc.updateTrack(track);
    rebuildTrayMenu();
  });

  ipcMain.on('ytmusic:open-lyrics', (event) => {
    if (!ytMusicView || event.sender !== ytMusicView.webContents) return;
    const updated = settingsStore.update({ lyricsOpen: true });
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('settings:changed', updated);
      mainWindow.webContents.send('shortcut:action', 'open-lyrics');
    }
  });

  ipcMain.on('ytmusic:audio-focus-sync', (event, enabled: unknown) => {
    if (!ytMusicView || event.sender !== ytMusicView.webContents) return;
    if (typeof enabled !== 'boolean') return;
    const current = settingsStore.getAll();
    if (current.audioFocusEnabled === enabled) return;
    const updated = settingsStore.update({ audioFocusEnabled: enabled });
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('settings:changed', updated);
    }
    if (miniPlayerWindow && !miniPlayerWindow.isDestroyed()) {
      miniPlayerWindow.webContents.send('settings:changed', updated);
    }
  });

  ipcMain.on('ytmusic:eq-status', (event, status: EqualizerStatus) => {
    if (!ytMusicView || event.sender !== ytMusicView.webContents) return;
    equalizerStatus = status;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('eq:status', status);
    }
  });

  ipcMain.on('ytmusic:audio-telemetry', (event, data: AudioTelemetry) => {
    if (!ytMusicView || event.sender !== ytMusicView.webContents) return;
    if (
      mainWindow &&
      !mainWindow.isDestroyed() &&
      mainWindow.isVisible() &&
      !mainWindow.isMinimized()
    ) {
      mainWindow.webContents.send('audio:telemetry', data);
    }
  });

  ipcMain.on('ui:set-telemetry-wanted', (_event, wanted: unknown) => {
    rendererTelemetryWanted = Boolean(wanted);
    syncAudioTelemetryActive();
  });

  ipcMain.on('ytmusic:audio-devices', (event, devices: AudioOutputDevice[]) => {
    if (!ytMusicView || event.sender !== ytMusicView.webContents) return;
    if (Array.isArray(devices) && devices.length > 0) {
      audioOutputDevices = devices;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('audio:devices', devices);
      }
    }
  });

  ipcMain.on('ytmusic:audio-device-fallback', (event, fallbackId: string) => {
    if (!ytMusicView || event.sender !== ytMusicView.webContents) return;
    const updated = settingsStore.update({
      audioOutputDeviceId: fallbackId || 'default',
    });
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('settings:changed', updated);
    }
  });

  ipcMain.handle('ytmusic:get-runtime-config', (event) => {
    if (!ytMusicView || event.sender !== ytMusicView.webContents) {
      return {};
    }
    const s = settingsStore.getAll();
    return {
      audioFocusEnabled: s.audioFocusEnabled,
      audioOutputDeviceId: s.audioOutputDeviceId,
      equalizer: s.equalizer,
    };
  });

  ipcMain.handle('playback:play-pause', () => sendPlaybackCommand({ type: 'play-pause' }));
  ipcMain.handle('playback:play', () => sendPlaybackCommand({ type: 'play' }));
  ipcMain.handle('playback:pause', () => sendPlaybackCommand({ type: 'pause' }));
  ipcMain.handle('playback:next', () => sendPlaybackCommand({ type: 'next' }));
  ipcMain.handle('playback:previous', () => sendPlaybackCommand({ type: 'previous' }));
  ipcMain.handle('playback:seek-to', (_event, seconds: unknown) => {
    if (typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0) {
      sendPlaybackCommand({ type: 'seek-to', seconds });
    }
  });
  ipcMain.handle('playback:seek-by', (_event, delta: unknown) => {
    if (typeof delta === 'number' && Number.isFinite(delta)) {
      sendPlaybackCommand({ type: 'seek-by', delta });
    }
  });
  ipcMain.handle('playback:set-volume', (_event, volume: unknown) => {
    if (typeof volume === 'number' && Number.isFinite(volume)) {
      sendPlaybackCommand({ type: 'set-volume', volume });
    }
  });
  ipcMain.handle('playback:adjust-volume', (_event, delta: unknown) => {
    if (typeof delta === 'number' && Number.isFinite(delta)) {
      sendPlaybackCommand({ type: 'adjust-volume', delta });
    }
  });
  ipcMain.handle('playback:toggle-mute', (_event, muted: unknown) => {
    sendPlaybackCommand({
      type: 'set-muted',
      muted: typeof muted === 'boolean' ? muted : undefined,
    });
  });

  ipcMain.handle('nav:back', () => {
    if (ytMusicView?.webContents.navigationHistory.canGoBack()) {
      ytMusicView.webContents.navigationHistory.goBack();
    }
  });
  ipcMain.handle('nav:forward', () => {
    if (ytMusicView?.webContents.navigationHistory.canGoForward()) {
      ytMusicView.webContents.navigationHistory.goForward();
    }
  });
  ipcMain.handle('nav:reload', () => {
    ytMusicView?.webContents.reload();
  });
  ipcMain.handle('nav:home', () => {
    void ytMusicView?.webContents.loadURL(YTMUSIC_URL);
  });
  ipcMain.handle('ytmusic:open-url', (_event, rawUrl: unknown) => {
    if (typeof rawUrl !== 'string' || !ytMusicView) return;
    try {
      const parsed = new URL(rawUrl);
      if (
        parsed.protocol === 'https:' &&
        parsed.hostname.toLowerCase() === 'music.youtube.com'
      ) {
        void ytMusicView.webContents.loadURL(parsed.toString());
      }
    } catch {
      // Ignore malformed URLs
    }
  });
  ipcMain.handle('playlist:import-url', async (_event, rawInput: unknown) => {
    if (typeof rawInput !== 'string') {
      return {
        ok: false,
        playlistId: '',
        title: '',
        tracks: [],
        error: 'Invalid playlist URL.',
      };
    }
    return importPlaylistFromUrl(rawInput);
  });
  ipcMain.handle('nav:get-state', (): NavState => {
    if (!ytMusicView) return { canGoBack: false, canGoForward: false, url: YTMUSIC_URL };
    return {
      canGoBack: ytMusicView.webContents.navigationHistory.canGoBack(),
      canGoForward: ytMusicView.webContents.navigationHistory.canGoForward(),
      url: ytMusicView.webContents.getURL(),
    };
  });

  ipcMain.handle('track:get-current', () => currentTrack);

  ipcMain.on('ui:set-right-panel-width', (_event, width: unknown) => {
    if (typeof width === 'number' && Number.isFinite(width) && width >= 0 && width <= 900) {
      rightPanelWidth = Math.round(width);
      updateYtMusicBounds();
    }
  });

  ipcMain.handle('window:minimize', () => {
    mainWindow?.minimize();
  });
  ipcMain.handle('window:toggle-maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.handle('window:close', () => {
    mainWindow?.close();
  });
  ipcMain.handle('window:get-state', (): WindowState => ({
    isMaximized: Boolean(mainWindow?.isMaximized()),
    isMiniPlayerOpen: Boolean(
      miniPlayerWindow && !miniPlayerWindow.isDestroyed() && miniPlayerWindow.isVisible()
    ),
  }));
  ipcMain.handle('window:focus-main', () => {
    showAndFocusMainWindow();
  });

  ipcMain.handle('mini-player:toggle', () => {
    autoOpenedMiniPlayer = false;
    createOrToggleMiniPlayer();
  });
  ipcMain.handle('mini-player:close', () => {
    autoOpenedMiniPlayer = false;
    createOrToggleMiniPlayer(false);
  });
  ipcMain.handle('mini-player:set-height', (_event, height: unknown) => {
    if (
      !miniPlayerWindow ||
      miniPlayerWindow.isDestroyed() ||
      typeof height !== 'number' ||
      !Number.isFinite(height)
    ) {
      return;
    }
    const clampedHeight = Math.max(136, Math.min(200, Math.round(height)));
    const [currentWidth, currentHeight] = miniPlayerWindow.getSize();
    if (currentHeight !== clampedHeight) {
      miniPlayerWindow.setResizable(true);
      miniPlayerWindow.setSize(currentWidth, clampedHeight);
      miniPlayerWindow.setResizable(false);
    }
  });

  ipcMain.on('lyrics:live-update', (event, payload: LiveLyricPayload | null) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      return;
    }
    currentLiveLyric = payload;
    if (miniPlayerWindow && !miniPlayerWindow.isDestroyed()) {
      miniPlayerWindow.webContents.send('lyrics:live-line', payload);
    }
  });
  ipcMain.handle('lyrics:get-live', () => currentLiveLyric);

  ipcMain.handle('settings:get', () => settingsStore.getAll());
  ipcMain.handle('settings:update', (_event, partial: Partial<AppSettings>) => {
    const prev = settingsStore.getAll();
    const updated = settingsStore.update(partial);

    discordRpc.configure(updated.discordRpcEnabled, updated.discordClientId);

    if (miniPlayerWindow && !miniPlayerWindow.isDestroyed()) {
      miniPlayerWindow.setAlwaysOnTop(updated.miniPlayerAlwaysOnTop);
      miniPlayerWindow.setOpacity(updated.miniPlayerOpacity);
    }

    if (ytMusicView && !ytMusicView.webContents.isDestroyed()) {
      if (partial.audioFocusEnabled !== undefined) {
        ytMusicView.webContents.send('ytmusic:set-audio-focus', {
          enabled: updated.audioFocusEnabled,
          explicit: true,
        });
      }
      if (partial.equalizer !== undefined) {
        ytMusicView.webContents.send('ytmusic:set-equalizer', updated.equalizer);
      }
      if (partial.audioOutputDeviceId !== undefined) {
        ytMusicView.webContents.send(
          'ytmusic:set-audio-device',
          updated.audioOutputDeviceId
        );
      }
    }

    if (ytSessionRef && prev.adBlockerEnabled !== updated.adBlockerEnabled) {
      void adBlocker.setEnabled(ytSessionRef, updated.adBlockerEnabled);
    }

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('settings:changed', updated);
    }
    if (miniPlayerWindow && !miniPlayerWindow.isDestroyed()) {
      miniPlayerWindow.webContents.send('settings:changed', updated);
    }
    return updated;
  });

  ipcMain.handle('discord:get-status', () => discordRpc.getStatus());
  ipcMain.handle('eq:get-status', () => equalizerStatus);

  ipcMain.handle('audio:get-devices', () => audioOutputDevices);
  ipcMain.handle('audio:refresh-devices', () => {
    if (ytMusicView && !ytMusicView.webContents.isDestroyed()) {
      ytMusicView.webContents.send('ytmusic:refresh-audio-devices');
    }
    return audioOutputDevices;
  });
  ipcMain.handle('audio:set-device', (_event, deviceId: unknown) => {
    const cleanId =
      typeof deviceId === 'string' && deviceId.trim() ? deviceId.trim() : 'default';
    const updated = settingsStore.update({ audioOutputDeviceId: cleanId });
    if (ytMusicView && !ytMusicView.webContents.isDestroyed()) {
      ytMusicView.webContents.send('ytmusic:set-audio-device', updated.audioOutputDeviceId);
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('settings:changed', updated);
    }
    return updated.audioOutputDeviceId;
  });

  ipcMain.handle('sleep-timer:get', () => getSleepTimerStatus());
  ipcMain.handle('sleep-timer:set', (_event, minutes: unknown) => {
    const mins = typeof minutes === 'number' ? minutes : 0;
    return setSleepTimer(mins);
  });

  ipcMain.handle('auth:clear-google-cookies', async () => {
    if (!ytSessionRef) return false;
    try {
      const cookies = await ytSessionRef.cookies.get({});
      const authDomains = [
        'accounts.google.com',
        'accounts.youtube.com',
        'myaccount.google.com',
        'consent.google.com',
        'consent.youtube.com',
      ];
      for (const cookie of cookies) {
        const domain = (cookie.domain || '').replace(/^\./, '').toLowerCase();
        if (
          authDomains.some((d) => domain === d || domain.endsWith(`.${d}`)) ||
          /^(accounts|myaccount|consent)\.google\.[a-z.]+$/i.test(domain)
        ) {
          const scheme = cookie.secure ? 'https' : 'http';
          const cookieUrl = `${scheme}://${domain}${cookie.path || '/'}`;
          await ytSessionRef.cookies.remove(cookieUrl, cookie.name);
        }
      }
      console.log('[auth] Cleared Google auth cookies in persist:ytmusic');
      return true;
    } catch (err) {
      console.warn('[auth] Failed to clear Google auth cookies:', err);
      return false;
    }
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.setName('PulseYT Music');
  app.setAppUserModelId('dev.roshanpanday.pulseytmusic');

  app.on('second-instance', () => {
    showAndFocusMainWindow();
  });

  void app.whenReady().then(() => {
    settingsStore = new SettingsStore();
    discordRpc = new DiscordRpcManager();
    adBlocker = new AdBlockerManager();

    const initialSettings = settingsStore.getAll();
    discordRpc.configure(initialSettings.discordRpcEnabled, initialSettings.discordClientId);
    discordRpc.onStatusChange((status) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('discord:status', status);
      }
    });

    registerIpcHandlers();
    createMainWindow();
    createTray();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (sleepTimerInterval) {
      clearInterval(sleepTimerInterval);
      sleepTimerInterval = null;
    }
    void discordRpc?.destroy();
    tray?.destroy();
    tray = null;
  });

  app.on('window-all-closed', () => {
    if (isQuitting) {
      app.quit();
    }
  });
}
