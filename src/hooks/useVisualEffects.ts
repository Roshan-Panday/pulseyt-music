/**
 * PulseYT Music — Visual Effects Settings Hook
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import { useCallback, useEffect, useState } from 'react';
import { VisualEffectsSettings, VisualizerStyle } from '../shared/types';

const VISUAL_EFFECTS_STORAGE_KEY = 'pulseyt:visual-effects:v1';

const VALID_STYLES = new Set<VisualizerStyle>(['off', 'pulse', 'bars', 'wave']);

export const DEFAULT_VISUAL_EFFECTS: VisualEffectsSettings = {
  visualizerStyle: 'pulse',
  beatGlowEnabled: true,
  beatIntensity: 0.55,
  performanceMode: false,
};

function clampIntensity(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    return DEFAULT_VISUAL_EFFECTS.beatIntensity;
  }
  return Math.max(0.2, Math.min(1, Math.round(val * 100) / 100));
}

function loadVisualEffects(): VisualEffectsSettings {
  try {
    const raw = localStorage.getItem(VISUAL_EFFECTS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_VISUAL_EFFECTS };
    const parsed = JSON.parse(raw) as Partial<VisualEffectsSettings>;
    return {
      visualizerStyle: VALID_STYLES.has(parsed.visualizerStyle as VisualizerStyle)
        ? (parsed.visualizerStyle as VisualizerStyle)
        : DEFAULT_VISUAL_EFFECTS.visualizerStyle,
      beatGlowEnabled:
        typeof parsed.beatGlowEnabled === 'boolean'
          ? parsed.beatGlowEnabled
          : DEFAULT_VISUAL_EFFECTS.beatGlowEnabled,
      beatIntensity: clampIntensity(parsed.beatIntensity),
      performanceMode:
        typeof parsed.performanceMode === 'boolean'
          ? parsed.performanceMode
          : DEFAULT_VISUAL_EFFECTS.performanceMode,
    };
  } catch {
    return { ...DEFAULT_VISUAL_EFFECTS };
  }
}

export function useVisualEffects() {
  const [visualEffects, setVisualEffects] = useState<VisualEffectsSettings>(() =>
    loadVisualEffects()
  );

  useEffect(() => {
    try {
      localStorage.setItem(VISUAL_EFFECTS_STORAGE_KEY, JSON.stringify(visualEffects));
    } catch {
      // Ignore storage quota errors
    }
  }, [visualEffects]);

  const updateVisualEffects = useCallback(
    (partial: Partial<VisualEffectsSettings>) => {
      setVisualEffects((prev) => ({
        ...prev,
        ...partial,
        visualizerStyle:
          partial.visualizerStyle && VALID_STYLES.has(partial.visualizerStyle)
            ? partial.visualizerStyle
            : prev.visualizerStyle,
        beatIntensity:
          partial.beatIntensity !== undefined
            ? clampIntensity(partial.beatIntensity)
            : prev.beatIntensity,
      }));
    },
    []
  );

  return { visualEffects, updateVisualEffects };
}
