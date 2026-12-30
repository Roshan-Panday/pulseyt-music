/**
 * PulseYT Music — Main Renderer Shell
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { EqualizerDrawer } from './components/EqualizerDrawer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LocalLibraryDrawer } from './components/LocalLibraryDrawer';
import { LyricsPanel } from './components/LyricsPanel';
import { SettingsDrawer } from './components/SettingsDrawer';
import { TopBar } from './components/TopBar';
import { useVisualEffects } from './hooks/useVisualEffects';
import {
  buildTrackPlayUrl,
  FAVORITES_PLAYLIST_ID,
  loadAutoPlayLocalNext,
  loadLocalFavorites,
  loadLocalPlaylists,
  LOCAL_FAVORITES_KEY,
  saveAutoPlayLocalNext,
  saveLocalFavorites,
  saveLocalPlaylists,
} from './services/localLibrary';
import {
  AppSettings,
  AudioOutputDevice,
  AudioTelemetry,
  DiscordStatusPayload,
  EqualizerSettings,
  EqualizerStatus,
  LocalPlaylist,
  LocalPlaylistTrack,
  SleepTimerStatus,
  TrackInfo,
  WindowState,
} from './shared/types';
import {
  AmbientPalette,
  extractMutedPalette,
  NEUTRAL_FALLBACK_PALETTE,
} from './utils/colorExtractor';

const RIGHT_PANEL_WIDTH = 440;

type ActiveUtilityDrawer = 'library' | 'equalizer' | 'settings' | null;

const DEFAULT_SETTINGS: AppSettings = {
  discordRpcEnabled: false,
  discordClientId: '',
  minimizeToTray: false,
  closeToTray: true,
  miniPlayerAlwaysOnTop: true,
  autoMiniPlayerOnMinimize: true,
  miniPlayerOpacity: 0.65,
  lyricsOpen: true,
  audioFocusEnabled: true,
  adBlockerEnabled: false,
  audioOutputDeviceId: 'default',
  equalizer: {
    enabled: false,
    preset: 'flat',
    bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    preampDb: 0,
    compressorEnabled: false,
  },
};

export const App: React.FC = () => {
  const [track, setTrack] = useState<TrackInfo | null>(null);
  const [windowState, setWindowState] = useState<WindowState>({
    isMaximized: false,
    isMiniPlayerOpen: false,
  });
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [discordStatus, setDiscordStatus] = useState<DiscordStatusPayload>({
    status: 'disabled',
    message: 'Discord Rich Presence is turned off.',
  });
  const [eqStatus, setEqStatus] = useState<EqualizerStatus>({
    state: 'bypassed',
    message: 'Equalizer is off (direct playback).',
  });
  const [outputDevices, setOutputDevices] = useState<AudioOutputDevice[]>([
    { deviceId: 'default', label: 'System Default Audio' },
  ]);
  const [sleepTimer, setSleepTimer] = useState<SleepTimerStatus>({
    minutes: 0,
    endsAt: null,
    remainingSeconds: 0,
  });
  const [activeDrawer, setActiveDrawer] = useState<ActiveUtilityDrawer>(null);
  const [favorites, setFavorites] = useState<LocalPlaylistTrack[]>(() =>
    loadLocalFavorites()
  );
  const [playlists, setPlaylists] = useState<LocalPlaylist[]>(() =>
    loadLocalPlaylists()
  );
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string>(
    FAVORITES_PLAYLIST_ID
  );
  const [autoPlayNext, setAutoPlayNext] = useState<boolean>(() =>
    loadAutoPlayLocalNext()
  );
  const [activeQueue, setActiveQueue] = useState<{
    playlistId: string;
    index: number;
  } | null>(null);
  const lastEndedHandledRef = useRef<string>('');
  const { visualEffects, updateVisualEffects } = useVisualEffects();
  const [ambientPalette, setAmbientPalette] = useState<AmbientPalette>(
    NEUTRAL_FALLBACK_PALETTE
  );

  const telemetryRef = useRef<AudioTelemetry>({
    bassLevel: 0,
    midLevel: 0,
    highLevel: 0,
    bars: new Array<number>(28).fill(0),
    active: false,
  });
  const shellRef = useRef<HTMLDivElement | null>(null);

  const handleUpdateSettings = useCallback(async (partial: Partial<AppSettings>) => {
    const next = await window.pulseAPI.updateSettings(partial);
    setSettings(next);
  }, []);

  const handleToggleLyrics = useCallback(() => {
    if (activeDrawer !== null) {
      setActiveDrawer(null);
      if (!settings.lyricsOpen) {
        void handleUpdateSettings({ lyricsOpen: true });
      }
      return;
    }
    void handleUpdateSettings({ lyricsOpen: !settings.lyricsOpen });
  }, [activeDrawer, settings.lyricsOpen, handleUpdateSettings]);

  useEffect(() => {
    void window.pulseAPI.getCurrentTrack().then(setTrack);
    void window.pulseAPI.getWindowState().then(setWindowState);
    void window.pulseAPI.getSettings().then(setSettings);
    void window.pulseAPI.getDiscordStatus().then(setDiscordStatus);
    void window.pulseAPI.getEqualizerStatus().then(setEqStatus);
    void window.pulseAPI.getAudioOutputDevices().then(setOutputDevices);
    void window.pulseAPI.getSleepTimer().then(setSleepTimer);

    const unsubTrack = window.pulseAPI.onTrackUpdate(setTrack);
    const unsubWin = window.pulseAPI.onWindowState(setWindowState);
    const unsubSettings = window.pulseAPI.onSettingsChange(setSettings);
    const unsubDiscord = window.pulseAPI.onDiscordStatus(setDiscordStatus);
    const unsubEq = window.pulseAPI.onEqualizerStatus(setEqStatus);
    const unsubDevices = window.pulseAPI.onAudioOutputDevices(setOutputDevices);
    const unsubSleep = window.pulseAPI.onSleepTimerUpdate(setSleepTimer);
    const unsubTelemetry =
      window.pulseAPI?.onAudioTelemetry?.((data) => {
        telemetryRef.current = data;
      }) ?? (() => undefined);
    const unsubShortcut = window.pulseAPI.onShortcutAction((action) => {
      if (action === 'toggle-lyrics') {
        handleToggleLyrics();
      } else if (action === 'open-lyrics') {
        setActiveDrawer(null);
      } else if (action === 'toggle-mute') {
        void window.pulseAPI.toggleMute();
      }
    });

    return () => {
      unsubTrack();
      unsubWin();
      unsubSettings();
      unsubDiscord();
      unsubEq();
      unsubDevices();
      unsubSleep();
      unsubTelemetry();
      unsubShortcut();
    };
  }, [handleToggleLyrics]);

  const effectiveBeatGlow =
    visualEffects.beatGlowEnabled && !visualEffects.performanceMode;

  useEffect(() => {
    document.documentElement.classList.toggle(
      'pulseyt-perf-mode',
      visualEffects.performanceMode
    );
  }, [visualEffects.performanceMode]);

  // Tell main process whether audio analyser telemetry is needed
  useEffect(() => {
    const wanted =
      visualEffects.visualizerStyle !== 'off' || effectiveBeatGlow;
    window.pulseAPI?.setTelemetryWanted?.(wanted);
  }, [visualEffects.visualizerStyle, effectiveBeatGlow]);

  // Extract 2-3 dominant muted colors from active album art
  useEffect(() => {
    let cancelled = false;
    void extractMutedPalette(track?.artworkUrl)
      .then((palette) => {
        if (!cancelled) {
          setAmbientPalette(palette);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAmbientPalette(NEUTRAL_FALLBACK_PALETTE);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [track?.artworkUrl]);

  // Modulate subtle ambient edge pulse from bassLevel without React re-renders
  useEffect(() => {
    const el = shellRef.current;
    if (!el) return;

    const resetVars = () => {
      el.style.setProperty('--beat-glow-opacity', effectiveBeatGlow ? '0.42' : '0');
      el.style.setProperty('--beat-glow-scale', '1');
    };

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!effectiveBeatGlow || !track?.isPlaying || reducedMotion) {
      resetVars();
      return;
    }

    let rafId = 0;
    let smoothedBass = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      rafId = 0;
      if (document.hidden) return;
      const dt = Math.min(0.05, Math.max(0.008, (now - lastTime) / 1000));
      lastTime = now;

      const t = telemetryRef.current;
      const targetBass = t.active ? t.bassLevel : 0;
      smoothedBass += (targetBass - smoothedBass) * Math.min(1, dt * 11);

      const amp = visualEffects.beatIntensity;
      const clampedPulse = Math.max(0, Math.min(1, smoothedBass * (0.45 + amp * 0.75)));
      const opacity = 0.36 + clampedPulse * 0.28;
      const scale = 1 + clampedPulse * 0.055;

      el.style.setProperty('--beat-glow-opacity', opacity.toFixed(3));
      el.style.setProperty('--beat-glow-scale', scale.toFixed(3));
      rafId = requestAnimationFrame(loop);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(loop);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    if (!document.hidden) {
      rafId = requestAnimationFrame(loop);
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (rafId) cancelAnimationFrame(rafId);
      resetVars();
    };
  }, [effectiveBeatGlow, visualEffects.beatIntensity, track?.isPlaying]);

  // Sync favorites if updated from the floating Mini-Player
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_FAVORITES_KEY) {
        setFavorites(loadLocalFavorites());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Auto-Play Next in Local Playlist when active track ends
  useEffect(() => {
    if (!autoPlayNext || !activeQueue || !track) return;
    const endedNow = Boolean(track.ended);
    if (!endedNow) {
      lastEndedHandledRef.current = '';
      return;
    }

    const sig = `${activeQueue.playlistId}:${activeQueue.index}:${track.videoId ?? track.title}`;
    if (lastEndedHandledRef.current === sig) return;
    lastEndedHandledRef.current = sig;

    const list =
      activeQueue.playlistId === FAVORITES_PLAYLIST_ID
        ? favorites
        : playlists.find((p) => p.id === activeQueue.playlistId)?.tracks ?? [];

    if (!list.length) return;
    const nextIdx = activeQueue.index + 1;
    if (nextIdx >= list.length) {
      setActiveQueue(null);
      return;
    }

    const nextItem = list[nextIdx];
    setActiveQueue({ playlistId: activeQueue.playlistId, index: nextIdx });
    void window.pulseAPI.openYtMusicUrl(buildTrackPlayUrl(nextItem));
  }, [track, autoPlayNext, activeQueue, favorites, playlists]);

  const isRightPanelOpen = activeDrawer !== null || settings.lyricsOpen;

  useEffect(() => {
    window.pulseAPI.setRightPanelWidth(isRightPanelOpen ? RIGHT_PANEL_WIDTH : 0);
  }, [isRightPanelOpen]);

  const handleToggleEqualizer = useCallback(() => {
    setActiveDrawer((prev) => (prev === 'equalizer' ? null : 'equalizer'));
  }, []);

  const handleToggleLibrary = useCallback(() => {
    setActiveDrawer((prev) => (prev === 'library' ? null : 'library'));
  }, []);

  const handleToggleSettings = useCallback(() => {
    setActiveDrawer((prev) => (prev === 'settings' ? null : 'settings'));
  }, []);

  const handleUpdateFavorites = useCallback((next: LocalPlaylistTrack[]) => {
    setFavorites(next);
    saveLocalFavorites(next);
  }, []);

  const handleUpdatePlaylists = useCallback((next: LocalPlaylist[]) => {
    setPlaylists(next);
    saveLocalPlaylists(next);
  }, []);

  const handleToggleAutoPlayNext = useCallback((enabled: boolean) => {
    setAutoPlayNext(enabled);
    saveAutoPlayLocalNext(enabled);
  }, []);

  const handlePlayTrackFromPlaylist = useCallback(
    (playlistId: string, _track: LocalPlaylistTrack, index: number) => {
      setActiveQueue({ playlistId, index });
      lastEndedHandledRef.current = '';
    },
    []
  );

  const handleToggleAudioFocus = useCallback(() => {
    void handleUpdateSettings({ audioFocusEnabled: !settings.audioFocusEnabled });
  }, [settings.audioFocusEnabled, handleUpdateSettings]);

  const handleEqualizerChange = useCallback(
    (nextEq: EqualizerSettings) => {
      void handleUpdateSettings({ equalizer: nextEq });
    },
    [handleUpdateSettings]
  );

  const handleSelectDevice = useCallback((deviceId: string) => {
    void window.pulseAPI.setAudioOutputDevice(deviceId).then((appliedId) => {
      setSettings((prev) => ({ ...prev, audioOutputDeviceId: appliedId }));
    });
  }, []);

  const handleRefreshDevices = useCallback(() => {
    void window.pulseAPI.refreshAudioOutputDevices().then(setOutputDevices);
  }, []);

  const handleSetSleepTimer = useCallback(async (minutes: number) => {
    const next = await window.pulseAPI.setSleepTimer(minutes);
    setSleepTimer(next);
  }, []);

  const shellStyle = {
    '--ambient-c1': ambientPalette[0],
    '--ambient-c2': ambientPalette[1],
    '--ambient-c3': ambientPalette[2],
  } as React.CSSProperties;

  return (
    <div ref={shellRef} className="app-shell" style={shellStyle}>
      {effectiveBeatGlow && (
        <div className="app-ambient-edge" aria-hidden="true" />
      )}
      <TopBar
        track={track}
        windowState={windowState}
        isAudioFocus={settings.audioFocusEnabled}
        isEqualizerActive={settings.equalizer.enabled}
        isEqualizerOpen={activeDrawer === 'equalizer'}
        isLibraryOpen={activeDrawer === 'library'}
        isLyricsOpen={settings.lyricsOpen && activeDrawer === null}
        isSettingsOpen={activeDrawer === 'settings'}
        sleepTimer={sleepTimer}
        onToggleAudioFocus={handleToggleAudioFocus}
        onToggleEqualizer={handleToggleEqualizer}
        onToggleLibrary={handleToggleLibrary}
        onToggleLyrics={handleToggleLyrics}
        onToggleSettings={handleToggleSettings}
      />

      <main className="main-workspace">
        <div className="ytmusic-host-spacer" aria-hidden="true" />

        {isRightPanelOpen && (
          <div
            className="right-drawer-host"
            style={{ width: `${RIGHT_PANEL_WIDTH}px` }}
          >
            {activeDrawer === 'library' ? (
              <ErrorBoundary name="Local Library">
                <LocalLibraryDrawer
                  currentTrack={track}
                  favorites={favorites}
                  playlists={playlists}
                  selectedPlaylistId={selectedPlaylistId}
                  activeQueuePlaylistId={activeQueue?.playlistId ?? null}
                  autoPlayNext={autoPlayNext}
                  onSelectPlaylist={setSelectedPlaylistId}
                  onUpdateFavorites={handleUpdateFavorites}
                  onUpdatePlaylists={handleUpdatePlaylists}
                  onToggleAutoPlayNext={handleToggleAutoPlayNext}
                  onPlayTrackFromPlaylist={handlePlayTrackFromPlaylist}
                  onClose={() => setActiveDrawer(null)}
                />
              </ErrorBoundary>
            ) : activeDrawer === 'settings' ? (
              <ErrorBoundary name="Settings">
                <SettingsDrawer
                  settings={settings}
                  visualEffects={visualEffects}
                  discordStatus={discordStatus}
                  sleepTimer={sleepTimer}
                  outputDevices={outputDevices}
                  onUpdateSettings={handleUpdateSettings}
                  onUpdateVisualEffects={updateVisualEffects}
                  onSelectDevice={handleSelectDevice}
                  onRefreshDevices={handleRefreshDevices}
                  onSetSleepTimer={handleSetSleepTimer}
                  onOpenEqualizer={() => setActiveDrawer('equalizer')}
                  onClose={() => setActiveDrawer(null)}
                />
              </ErrorBoundary>
            ) : activeDrawer === 'equalizer' ? (
              <ErrorBoundary name="Equalizer">
                <EqualizerDrawer
                  equalizer={settings.equalizer}
                  status={eqStatus}
                  outputDevices={outputDevices}
                  selectedDeviceId={settings.audioOutputDeviceId}
                  onSelectDevice={handleSelectDevice}
                  onRefreshDevices={handleRefreshDevices}
                  onChange={handleEqualizerChange}
                  onClose={() => setActiveDrawer(null)}
                />
              </ErrorBoundary>
            ) : (
              <ErrorBoundary name="Lyrics">
                <LyricsPanel
                  track={track}
                  visualEffects={visualEffects}
                  ambientPalette={ambientPalette}
                  telemetryRef={telemetryRef}
                  onSwitchToAudio={() =>
                    void handleUpdateSettings({ audioFocusEnabled: true })
                  }
                  onClose={() => void handleUpdateSettings({ lyricsOpen: false })}
                />
              </ErrorBoundary>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
