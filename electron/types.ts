/**
 * PulseYT Music — Electron Shared Types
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

export type PlaybackCommand =
  | { type: 'play-pause' }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'next' }
  | { type: 'previous' }
  | { type: 'seek-to'; seconds: number }
  | { type: 'seek-by'; delta: number }
  | { type: 'set-volume'; volume: number }
  | { type: 'adjust-volume'; delta: number }
  | { type: 'set-muted'; muted?: boolean };

export interface LiveLyricPayload {
  trackKey: string;
  text: string;
  isInstrumental?: boolean;
}

export interface AudioTelemetry {
  bassLevel: number;
  midLevel: number;
  highLevel: number;
  bars: number[];
  active: boolean;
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
  windowBounds?: {
    width: number;
    height: number;
    x?: number;
    y?: number;
    isMaximized?: boolean;
  };
  miniPlayerBounds?: {
    x: number;
    y: number;
  };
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
