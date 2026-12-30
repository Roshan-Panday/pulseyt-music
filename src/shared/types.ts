/**
 * PulseYT Music — Renderer & Lyrics Types
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

export interface TrackInfo {
  title: string;
  artist: string;
  album: string;
  artworkUrl: string;
  duration: number;
  currentTime: number;
  isPlaying: boolean;
  ended?: boolean;
  volume?: number;
  isMuted?: boolean;
  videoId?: string;
  isVideoVersion?: boolean;
  hasNativeAvToggle?: boolean;
  updatedAt: number;
}

export type EqPresetId =
  | 'flat'
  | 'bass-boost'
  | 'vocal-clarity'
  | 'pop'
  | 'rock'
  | 'lofi-warm'
  | 'late-night'
  | 'custom';

export interface EqualizerSettings {
  enabled: boolean;
  preset: EqPresetId;
  bands: number[];
  preampDb: number;
  compressorEnabled: boolean;
}

export interface EqualizerStatus {
  state: 'idle' | 'active' | 'bypassed' | 'cors-fallback';
  message: string;
}

export interface AudioOutputDevice {
  deviceId: string;
  label: string;
}

export interface SleepTimerStatus {
  minutes: number;
  endsAt: number | null;
  remainingSeconds: number;
}

export interface AppSettings {
  discordRpcEnabled: boolean;
  discordClientId: string;
  minimizeToTray: boolean;
  closeToTray: boolean;
  miniPlayerAlwaysOnTop: boolean;
  autoMiniPlayerOnMinimize: boolean;
  miniPlayerOpacity: number;
  lyricsOpen: boolean;
  audioFocusEnabled: boolean;
  adBlockerEnabled: boolean;
  audioOutputDeviceId: string;
  equalizer: EqualizerSettings;
}

export type DiscordRpcStatus =
  | 'disabled'
  | 'no-client-id'
  | 'invalid-client-id'
  | 'connecting'
  | 'connected'
  | 'waiting-for-discord'
  | 'error';

export interface DiscordStatusPayload {
  status: DiscordRpcStatus;
  message: string;
}

export interface NavState {
  canGoBack: boolean;
  canGoForward: boolean;
  url: string;
}

export interface WindowState {
  isMaximized: boolean;
  isMiniPlayerOpen: boolean;
}

export interface LiveLyricPayload {
  trackKey: string;
  text: string;
  isInstrumental?: boolean;
}

export interface ImportedPlaylistTrack {
  videoId: string;
  title: string;
  artist: string;
  thumbnail: string;
  duration: number;
}

export interface ImportedPlaylistResult {
  ok: boolean;
  playlistId: string;
  title: string;
  tracks: ImportedPlaylistTrack[];
  error?: string;
}

export interface LocalPlaylistTrack {
  id: string;
  videoId?: string;
  title: string;
  artist: string;
  album?: string;
  artworkUrl?: string;
  duration?: number;
  addedAt: number;
}

export interface LocalPlaylist {
  id: string;
  name: string;
  sourcePlaylistId?: string;
  createdAt: number;
  updatedAt: number;
  tracks: LocalPlaylistTrack[];
}

export type VisualizerStyle = 'off' | 'pulse' | 'bars' | 'wave';

export interface VisualEffectsSettings {
  visualizerStyle: VisualizerStyle;
  beatGlowEnabled: boolean;
  beatIntensity: number;
  performanceMode: boolean;
}

export interface AudioTelemetry {
  bassLevel: number;
  midLevel: number;
  highLevel: number;
  bars: number[];
  active: boolean;
}

export interface PulseAPI {
  playPause: () => Promise<void>;
  play: () => Promise<void>;
  pause: () => Promise<void>;
  next: () => Promise<void>;
  previous: () => Promise<void>;
  seekTo: (seconds: number) => Promise<void>;
  seekBy: (deltaSeconds: number) => Promise<void>;
  setVolume: (volume: number) => Promise<void>;
  adjustVolume: (delta: number) => Promise<void>;
  toggleMute: (muted?: boolean) => Promise<void>;

  navBack: () => Promise<void>;
  navForward: () => Promise<void>;
  navReload: () => Promise<void>;
  navHome: () => Promise<void>;
  openYtMusicUrl: (url: string) => Promise<void>;
  importPlaylistUrl: (playlistUrlOrId: string) => Promise<ImportedPlaylistResult>;
  getNavState: () => Promise<NavState>;
  onNavState: (cb: (state: NavState) => void) => () => void;

  getCurrentTrack: () => Promise<TrackInfo | null>;
  onTrackUpdate: (cb: (track: TrackInfo | null) => void) => () => void;

  setRightPanelWidth: (width: number) => void;

  minimizeWindow: () => Promise<void>;
  toggleMaximizeWindow: () => Promise<void>;
  closeWindow: () => Promise<void>;
  getWindowState: () => Promise<WindowState>;
  onWindowState: (cb: (state: WindowState) => void) => () => void;

  toggleMiniPlayer: () => Promise<void>;
  closeMiniPlayer: () => Promise<void>;
  setMiniPlayerHeight: (height: number) => Promise<void>;
  focusMainWindow: () => Promise<void>;

  sendLiveLyric: (payload: LiveLyricPayload | null) => void;
  getLiveLyric: () => Promise<LiveLyricPayload | null>;
  onLiveLyricUpdate: (cb: (payload: LiveLyricPayload | null) => void) => () => void;

  getSettings: () => Promise<AppSettings>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>;
  onSettingsChange: (cb: (settings: AppSettings) => void) => () => void;

  getDiscordStatus: () => Promise<DiscordStatusPayload>;
  onDiscordStatus: (cb: (status: DiscordStatusPayload) => void) => () => void;

  getEqualizerStatus: () => Promise<EqualizerStatus>;
  onEqualizerStatus: (cb: (status: EqualizerStatus) => void) => () => void;

  setTelemetryWanted: (wanted: boolean) => void;
  onAudioTelemetry: (cb: (data: AudioTelemetry) => void) => () => void;

  getAudioOutputDevices: () => Promise<AudioOutputDevice[]>;
  refreshAudioOutputDevices: () => Promise<AudioOutputDevice[]>;
  setAudioOutputDevice: (deviceId: string) => Promise<string>;
  onAudioOutputDevices: (cb: (devices: AudioOutputDevice[]) => void) => () => void;

  getSleepTimer: () => Promise<SleepTimerStatus>;
  setSleepTimer: (minutes: number) => Promise<SleepTimerStatus>;
  onSleepTimerUpdate: (cb: (status: SleepTimerStatus) => void) => () => void;

  clearGoogleAuthCookies: () => Promise<boolean>;
  onShortcutAction: (cb: (action: 'toggle-mute' | 'toggle-lyrics' | 'open-lyrics') => void) => () => void;
}

declare global {
  interface Window {
    pulseAPI: PulseAPI;
  }
}

export type LyricsAnimationMode = 'spotify' | 'focus' | 'lift' | 'karaoke' | 'minimal';
export type LyricsFontFamily = 'sans' | 'geometric' | 'serif' | 'mono' | 'rounded';
export type LyricsAlignment = 'left' | 'center';
export type LyricsSpacing = 'cozy' | 'spacious';
export type LyricsBackground = 'solid' | 'artwork-blur' | 'glass';

export interface LyricsSettings {
  animationMode: LyricsAnimationMode;
  fontSizePx: number;
  fontFamily: LyricsFontFamily;
  textColor: string;
  alignment: LyricsAlignment;
  lineSpacing: LyricsSpacing;
  backgroundStyle: LyricsBackground;
  blurInactiveLines: boolean;
  syncOffsetMs: number;
}

export interface LyricLine {
  id: string;
  timeMs: number;
  endTimeMs: number;
  time: number;
  endTime: number;
  text: string;
}

export interface LrclibResult {
  id: number;
  trackName: string;
  artistName: string;
  albumName: string;
  duration: number;
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
}
