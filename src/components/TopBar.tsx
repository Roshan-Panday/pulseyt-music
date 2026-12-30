/**
 * PulseYT Music — Custom Top Bar
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import React from 'react';
import {
  Disc3,
  Headphones,
  ListMusic,
  Mic2,
  Minimize2,
  Minus,
  PictureInPicture2,
  Settings,
  Sliders,
  Square,
  X,
} from 'lucide-react';
import { SleepTimerStatus, TrackInfo, WindowState } from '../shared/types';

interface TopBarProps {
  track: TrackInfo | null;
  windowState: WindowState;
  isAudioFocus: boolean;
  isEqualizerActive: boolean;
  isEqualizerOpen: boolean;
  isLibraryOpen: boolean;
  isLyricsOpen: boolean;
  isSettingsOpen: boolean;
  sleepTimer: SleepTimerStatus;
  onToggleAudioFocus: () => void;
  onToggleEqualizer: () => void;
  onToggleLibrary: () => void;
  onToggleLyrics: () => void;
  onToggleSettings: () => void;
}

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const TopBar: React.FC<TopBarProps> = ({
  track,
  windowState,
  isAudioFocus,
  isEqualizerActive,
  isEqualizerOpen,
  isLibraryOpen,
  isLyricsOpen,
  isSettingsOpen,
  sleepTimer,
  onToggleAudioFocus,
  onToggleEqualizer,
  onToggleLibrary,
  onToggleLyrics,
  onToggleSettings,
}) => {
  return (
    <header className="topbar">
      <div className="topbar-left no-drag">
        <div className="brand-badge" title="PulseYT Music by Roshan Panday">
          <span className="brand-dot">
            <Disc3 size={15} className={track?.isPlaying ? 'spin-slow' : ''} />
          </span>
          <span className="brand-name">PulseYT Music</span>
        </div>
      </div>

      <div className="topbar-center" aria-hidden="true" />

      <div className="topbar-right no-drag">
        {sleepTimer.remainingSeconds > 0 && (
          <button
            type="button"
            className="sleep-chip"
            onClick={onToggleSettings}
            title="Sleep Timer active — click to adjust in Settings"
          >
            <span>Sleep {formatCountdown(sleepTimer.remainingSeconds)}</span>
          </button>
        )}

        <button
          type="button"
          className={`icon-btn ${isAudioFocus ? 'icon-btn--active' : ''}`}
          onClick={onToggleAudioFocus}
          title={
            isAudioFocus
              ? 'Audio (Cover) Mode — Click to switch to Video'
              : 'Video Mode — Click to switch to Audio (Cover)'
          }
          aria-label={
            isAudioFocus ? 'Switch to Video Mode' : 'Switch to Audio Cover Mode'
          }
          aria-pressed={isAudioFocus}
        >
          <Headphones size={15} />
        </button>

        <button
          type="button"
          className={`icon-btn ${
            isEqualizerOpen || isEqualizerActive ? 'icon-btn--active' : ''
          }`}
          onClick={onToggleEqualizer}
          title="Audio Output Device & 10-Band Equalizer"
          aria-label="Audio Output & Equalizer"
          aria-pressed={isEqualizerOpen}
        >
          <Sliders size={15} />
        </button>

        <button
          type="button"
          className={`icon-btn ${isLibraryOpen ? 'icon-btn--active' : ''}`}
          onClick={onToggleLibrary}
          title="Local Library, Favorites & YT Playlist Import"
          aria-label="Local Library"
          aria-pressed={isLibraryOpen}
        >
          <ListMusic size={15} />
        </button>

        <button
          type="button"
          className={`pill-btn ${isLyricsOpen ? 'pill-btn--active' : ''}`}
          onClick={onToggleLyrics}
          title="Toggle Synced Lyrics (Ctrl+Shift+L)"
          aria-pressed={isLyricsOpen}
        >
          <Mic2 size={14} />
          <span>Lyrics</span>
        </button>

        <button
          type="button"
          className={`icon-btn ${windowState.isMiniPlayerOpen ? 'icon-btn--active' : ''}`}
          onClick={() => void window.pulseAPI.toggleMiniPlayer()}
          title="Toggle Floating Mini-Player"
          aria-label="Toggle Floating Mini-Player"
          aria-pressed={windowState.isMiniPlayerOpen}
        >
          <PictureInPicture2 size={15} />
        </button>

        <button
          type="button"
          className={`icon-btn ${isSettingsOpen ? 'icon-btn--active' : ''}`}
          onClick={onToggleSettings}
          title="App Settings"
          aria-label="Settings"
          aria-pressed={isSettingsOpen}
        >
          <Settings size={15} />
        </button>

        <div className="window-controls" role="group" aria-label="Window controls">
          <button
            type="button"
            className="win-btn"
            onClick={() => void window.pulseAPI.minimizeWindow()}
            title="Minimize"
            aria-label="Minimize window"
          >
            <Minus size={14} />
          </button>
          <button
            type="button"
            className="win-btn"
            onClick={() => void window.pulseAPI.toggleMaximizeWindow()}
            title={windowState.isMaximized ? 'Restore' : 'Maximize'}
            aria-label={windowState.isMaximized ? 'Restore window' : 'Maximize window'}
          >
            {windowState.isMaximized ? <Minimize2 size={13} /> : <Square size={12} />}
          </button>
          <button
            type="button"
            className="win-btn win-btn--close"
            onClick={() => void window.pulseAPI.closeWindow()}
            title="Close"
            aria-label="Close window"
          >
            <X size={15} />
          </button>
        </div>
      </div>
    </header>
  );
};
