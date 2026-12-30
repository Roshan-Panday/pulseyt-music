/**
 * PulseYT Music — Shell & Mini-Player Preload
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import { contextBridge, ipcRenderer } from 'electron';
import {
  AppSettings,
  AudioOutputDevice,
  AudioTelemetry,
  DiscordStatusPayload,
  EqualizerStatus,
  ImportedPlaylistResult,
  LiveLyricPayload,
  NavState,
  SleepTimerStatus,
  TrackInfo,
  WindowState,
} from './types';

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

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const pulseAPI: PulseAPI = {
  playPause: () => ipcRenderer.invoke('playback:play-pause'),
  play: () => ipcRenderer.invoke('playback:play'),
  pause: () => ipcRenderer.invoke('playback:pause'),
  next: () => ipcRenderer.invoke('playback:next'),
  previous: () => ipcRenderer.invoke('playback:previous'),
  seekTo: (seconds: number) => ipcRenderer.invoke('playback:seek-to', seconds),
  seekBy: (deltaSeconds: number) => ipcRenderer.invoke('playback:seek-by', deltaSeconds),
  setVolume: (volume: number) => ipcRenderer.invoke('playback:set-volume', volume),
  adjustVolume: (delta: number) => ipcRenderer.invoke('playback:adjust-volume', delta),
  toggleMute: (muted?: boolean) => ipcRenderer.invoke('playback:toggle-mute', muted),

  navBack: () => ipcRenderer.invoke('nav:back'),
  navForward: () => ipcRenderer.invoke('nav:forward'),
  navReload: () => ipcRenderer.invoke('nav:reload'),
  navHome: () => ipcRenderer.invoke('nav:home'),
  openYtMusicUrl: (url: string) => ipcRenderer.invoke('ytmusic:open-url', url),
  importPlaylistUrl: (playlistUrlOrId: string) =>
    ipcRenderer.invoke('playlist:import-url', playlistUrlOrId),
  getNavState: () => ipcRenderer.invoke('nav:get-state'),
  onNavState: (cb) => subscribe<NavState>('nav:state', cb),

  getCurrentTrack: () => ipcRenderer.invoke('track:get-current'),
  onTrackUpdate: (cb) => subscribe<TrackInfo | null>('track:update', cb),

  setRightPanelWidth: (width: number) => ipcRenderer.send('ui:set-right-panel-width', width),

  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('window:toggle-maximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),
  getWindowState: () => ipcRenderer.invoke('window:get-state'),
  onWindowState: (cb) => subscribe<WindowState>('window:state', cb),

  toggleMiniPlayer: () => ipcRenderer.invoke('mini-player:toggle'),
  closeMiniPlayer: () => ipcRenderer.invoke('mini-player:close'),
  setMiniPlayerHeight: (height: number) => ipcRenderer.invoke('mini-player:set-height', height),
  focusMainWindow: () => ipcRenderer.invoke('window:focus-main'),

  sendLiveLyric: (payload: LiveLyricPayload | null) =>
    ipcRenderer.send('lyrics:live-update', payload),
  getLiveLyric: () => ipcRenderer.invoke('lyrics:get-live'),
  onLiveLyricUpdate: (cb) => subscribe<LiveLyricPayload | null>('lyrics:live-line', cb),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (partial) => ipcRenderer.invoke('settings:update', partial),
  onSettingsChange: (cb) => subscribe<AppSettings>('settings:changed', cb),

  getDiscordStatus: () => ipcRenderer.invoke('discord:get-status'),
  onDiscordStatus: (cb) => subscribe<DiscordStatusPayload>('discord:status', cb),

  getEqualizerStatus: () => ipcRenderer.invoke('eq:get-status'),
  onEqualizerStatus: (cb) => subscribe<EqualizerStatus>('eq:status', cb),

  setTelemetryWanted: (wanted: boolean) => ipcRenderer.send('ui:set-telemetry-wanted', wanted),
  onAudioTelemetry: (cb) => subscribe<AudioTelemetry>('audio:telemetry', cb),

  getAudioOutputDevices: () => ipcRenderer.invoke('audio:get-devices'),
  refreshAudioOutputDevices: () => ipcRenderer.invoke('audio:refresh-devices'),
  setAudioOutputDevice: (deviceId: string) => ipcRenderer.invoke('audio:set-device', deviceId),
  onAudioOutputDevices: (cb) => subscribe<AudioOutputDevice[]>('audio:devices', cb),

  getSleepTimer: () => ipcRenderer.invoke('sleep-timer:get'),
  setSleepTimer: (minutes) => ipcRenderer.invoke('sleep-timer:set', minutes),
  onSleepTimerUpdate: (cb) => subscribe<SleepTimerStatus>('sleep-timer:status', cb),

  clearGoogleAuthCookies: () => ipcRenderer.invoke('auth:clear-google-cookies'),
  onShortcutAction: (cb) =>
    subscribe<'toggle-mute' | 'toggle-lyrics' | 'open-lyrics'>('shortcut:action', cb),
};

contextBridge.exposeInMainWorld('pulseAPI', pulseAPI);
