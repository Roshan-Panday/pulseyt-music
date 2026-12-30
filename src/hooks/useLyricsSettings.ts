/**
 * PulseYT Music — Lyrics Settings Hook
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clampSyncOffsetMs,
  getSyncOffsetForTrack,
  makeLyricsVersionKey,
  setSyncOffsetForTrack,
} from '../services/lrclib';
import { LyricsFontFamily, LyricsSettings, TrackInfo } from '../shared/types';

const STORAGE_KEY = 'pulseyt:lyrics-settings:v1';

export const DEFAULT_LYRICS_SETTINGS: LyricsSettings = {
  animationMode: 'spotify',
  fontSizePx: 20,
  fontFamily: 'sans',
  textColor: '#ffffff',
  alignment: 'left',
  lineSpacing: 'spacious',
  backgroundStyle: 'artwork-blur',
  blurInactiveLines: false,
  syncOffsetMs: 0,
};

const VALID_FAMILIES = new Set<LyricsFontFamily>([
  'sans',
  'geometric',
  'serif',
  'mono',
  'rounded',
]);

function migrateFontSize(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(14, Math.min(36, Math.round(raw)));
  }
  switch (raw) {
    case 'small':
      return 17;
    case 'large':
      return 24;
    case 'xl':
      return 28;
    default:
      return 20;
  }
}

function sanitizeColor(color: unknown): string {
  if (typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color.trim())) {
    return color.trim().toLowerCase();
  }
  return '#ffffff';
}

function loadLyricsSettings(): LyricsSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LYRICS_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<LyricsSettings> & { fontSize?: unknown };
    return {
      ...DEFAULT_LYRICS_SETTINGS,
      ...parsed,
      fontSizePx: migrateFontSize(parsed.fontSizePx ?? parsed.fontSize),
      fontFamily: VALID_FAMILIES.has(parsed.fontFamily as LyricsFontFamily)
        ? (parsed.fontFamily as LyricsFontFamily)
        : 'sans',
      textColor: sanitizeColor(parsed.textColor),
      syncOffsetMs: 0,
    };
  } catch {
    return { ...DEFAULT_LYRICS_SETTINGS };
  }
}

export function useLyricsSettings(track?: TrackInfo | null) {
  const [settings, setSettings] = useState<LyricsSettings>(() => ({
    ...loadLyricsSettings(),
    syncOffsetMs: getSyncOffsetForTrack(track ?? null),
  }));

  const trackRef = useRef<TrackInfo | null>(track ?? null);
  trackRef.current = track ?? null;

  const trackVersionKey = track ? makeLyricsVersionKey(track) : '';

  // Reload per-version sync offset whenever the active Audio/Video version or track changes
  useEffect(() => {
    const versionOffset = getSyncOffsetForTrack(trackRef.current);
    setSettings((prev) =>
      prev.syncOffsetMs === versionOffset ? prev : { ...prev, syncOffsetMs: versionOffset }
    );
  }, [trackVersionKey]);

  // Persist global visual settings (without overwriting per-track syncOffsetMs)
  useEffect(() => {
    try {
      const { syncOffsetMs: _ignored, ...visualPrefs } = settings;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(visualPrefs));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  const updateSettings = useCallback((partial: Partial<LyricsSettings>) => {
    setSettings((prev) => {
      const nextOffset =
        partial.syncOffsetMs !== undefined
          ? setSyncOffsetForTrack(trackRef.current, partial.syncOffsetMs)
          : prev.syncOffsetMs;

      return {
        ...prev,
        ...partial,
        fontSizePx:
          partial.fontSizePx !== undefined
            ? Math.max(14, Math.min(36, Math.round(partial.fontSizePx)))
            : prev.fontSizePx,
        textColor:
          partial.textColor !== undefined
            ? sanitizeColor(partial.textColor)
            : prev.textColor,
        syncOffsetMs: clampSyncOffsetMs(nextOffset),
      };
    });
  }, []);

  const resetSyncOffset = useCallback(() => {
    const resetVal = setSyncOffsetForTrack(trackRef.current, 0);
    setSettings((prev) => ({ ...prev, syncOffsetMs: resetVal }));
  }, []);

  return { settings, updateSettings, resetSyncOffset };
}
