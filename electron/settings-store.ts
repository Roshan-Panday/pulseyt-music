/**
 * PulseYT Music — Local Settings Store
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { AppSettings, EqualizerSettings } from './types';

export const DEFAULT_EQUALIZER: EqualizerSettings = {
  enabled: false,
  preset: 'flat',
  bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  preampDb: 0,
  compressorEnabled: false,
};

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
  equalizer: { ...DEFAULT_EQUALIZER, bands: [...DEFAULT_EQUALIZER.bands] },
};

function clampOpacity(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0.65;
  return Math.max(0.2, Math.min(1, Math.round(value * 100) / 100));
}

function sanitizeEqualizer(eq?: Partial<EqualizerSettings>): EqualizerSettings {
  const bands = Array.isArray(eq?.bands) && eq.bands.length === 10
    ? eq.bands.map((b) =>
        typeof b === 'number' && Number.isFinite(b)
          ? Math.max(-12, Math.min(12, Math.round(b * 2) / 2))
          : 0
      )
    : [...DEFAULT_EQUALIZER.bands];

  const preampDb =
    typeof eq?.preampDb === 'number' && Number.isFinite(eq.preampDb)
      ? Math.max(-6, Math.min(6, Math.round(eq.preampDb * 2) / 2))
      : 0;

  return {
    enabled: Boolean(eq?.enabled),
    preset: eq?.preset ?? 'flat',
    bands,
    preampDb,
    compressorEnabled: Boolean(eq?.compressorEnabled),
  };
}

export class SettingsStore {
  private filePath: string;
  private settings: AppSettings;

  constructor() {
    const userDataDir = app.getPath('userData');
    fs.mkdirSync(userDataDir, { recursive: true });
    this.filePath = path.join(userDataDir, 'settings.json');
    this.settings = this.load();
  }

  private load(): AppSettings {
    try {
      if (!fs.existsSync(this.filePath)) {
        return {
          ...DEFAULT_SETTINGS,
          equalizer: { ...DEFAULT_EQUALIZER, bands: [...DEFAULT_EQUALIZER.bands] },
        };
      }
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        miniPlayerOpacity: clampOpacity(parsed.miniPlayerOpacity),
        audioOutputDeviceId:
          typeof parsed.audioOutputDeviceId === 'string' && parsed.audioOutputDeviceId.trim()
            ? parsed.audioOutputDeviceId.trim()
            : 'default',
        equalizer: sanitizeEqualizer(parsed.equalizer),
        discordClientId:
          typeof parsed.discordClientId === 'string'
            ? parsed.discordClientId.trim()
            : '',
      };
    } catch {
      return {
        ...DEFAULT_SETTINGS,
        equalizer: { ...DEFAULT_EQUALIZER, bands: [...DEFAULT_EQUALIZER.bands] },
      };
    }
  }

  private save(): void {
    try {
      fs.writeFileSync(
        this.filePath,
        JSON.stringify(this.settings, null, 2),
        'utf-8'
      );
    } catch (err) {
      console.error('[SettingsStore] Failed to save settings:', err);
    }
  }

  getAll(): AppSettings {
    return {
      ...this.settings,
      equalizer: {
        ...this.settings.equalizer,
        bands: [...this.settings.equalizer.bands],
      },
    };
  }

  update(partial: Partial<AppSettings>): AppSettings {
    const next: AppSettings = {
      ...this.settings,
      ...partial,
      equalizer: partial.equalizer
        ? sanitizeEqualizer(partial.equalizer)
        : this.settings.equalizer,
    };
    if (typeof next.discordClientId === 'string') {
      next.discordClientId = next.discordClientId.trim();
    }
    if (!next.audioOutputDeviceId) {
      next.audioOutputDeviceId = 'default';
    }
    next.miniPlayerOpacity = clampOpacity(next.miniPlayerOpacity);
    this.settings = next;
    this.save();
    return this.getAll();
  }
}
