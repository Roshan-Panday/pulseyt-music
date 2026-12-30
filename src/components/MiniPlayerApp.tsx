/**
 * PulseYT Music — Translucent Floating Mini-Player
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  Eye,
  Heart,
  Mic2,
  Music2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  fetchLyricsForTrack,
  getSyncOffsetForTrack,
  LYRICS_OFFSETS_STORAGE_KEY,
  parseLrc,
} from '../services/lrclib';
import { LiveLyricPayload, LrclibResult, LyricLine, TrackInfo } from '../shared/types';

const MINI_OPACITY_STORAGE_KEY = 'pulseyt:mini-opacity';
const MINI_LYRICS_STORAGE_KEY = 'pulseyt:mini-lyrics-enabled';
const LOCAL_FAVORITES_STORAGE_KEY = 'pulseyt:local-favorites:v1';

const MINI_HEIGHT_COMPACT = 148;
const MINI_HEIGHT_WITH_LYRIC = 170;

interface LocalFavoriteTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  artworkUrl?: string;
  videoId?: string;
  addedAt: number;
}

function clampOpacity(val: number): number {
  return Math.max(0.3, Math.min(1, Math.round(val * 100) / 100));
}

function readStoredOpacity(): number | null {
  try {
    const raw = localStorage.getItem(MINI_OPACITY_STORAGE_KEY);
    if (!raw) return null;
    const val = Number(raw);
    if (Number.isFinite(val)) {
      return clampOpacity(val);
    }
  } catch {
    // Ignore storage read error
  }
  return null;
}

function readStoredShowLyrics(): boolean {
  try {
    return localStorage.getItem(MINI_LYRICS_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function readLocalFavorites(): LocalFavoriteTrack[] {
  try {
    const raw = localStorage.getItem(LOCAL_FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalFavoriteTrack[]) : [];
  } catch {
    return [];
  }
}

function writeLocalFavorites(items: LocalFavoriteTrack[]): void {
  try {
    localStorage.setItem(LOCAL_FAVORITES_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota error
  }
}

function makeFavoriteId(track: TrackInfo | null): string {
  if (!track?.title) return '';
  return `${track.title.trim().toLowerCase()}::${(track.artist ?? '').trim().toLowerCase()}`;
}

function makeTrackKey(track: TrackInfo | null): string {
  if (!track?.title) return '';
  return `${track.videoId ?? ''}::${track.title}::${track.artist}::${track.album}`;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const whole = Math.floor(seconds);
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

function computeActiveLyricIndex(lines: LyricLine[], adjustedTimeMs: number): number {
  if (!lines.length) return -1;
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].timeMs <= adjustedTimeMs) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

const Seek10Icon: React.FC<{ direction: 'back' | 'forward' }> = ({ direction }) => {
  const isBack = direction === 'back';
  return (
    <svg viewBox="0 0 24 24" fill="none" className="mini-seek10-svg" aria-hidden="true">
      <path
        d={isBack ? 'M3 12a9 9 0 1 0 3-6.7L3 8' : 'M21 12a9 9 0 1 1-3-6.7L21 8'}
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={isBack ? 'M3 3v5h5' : 'M21 3v5h-5'}
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <text
        x="12"
        y="15.2"
        textAnchor="middle"
        fill="currentColor"
        fontSize="7.6"
        fontWeight="700"
        fontFamily="Segoe UI, Roboto, sans-serif"
      >
        10
      </text>
    </svg>
  );
};

export const MiniPlayerApp: React.FC = () => {
  const [track, setTrack] = useState<TrackInfo | null>(null);
  const [liveTime, setLiveTime] = useState(0);
  const [opacity, setOpacity] = useState<number>(() => readStoredOpacity() ?? 0.65);
  const [volumePct, setVolumePct] = useState<number>(100);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [imgFailed, setImgFailed] = useState(false);

  // Seek bar drag & hover state
  const [isDraggingSeek, setIsDraggingSeek] = useState(false);
  const [dragSeconds, setDragSeconds] = useState(0);
  const [hoverSeek, setHoverSeek] = useState<{ pct: number; seconds: number } | null>(null);
  const seekBarRef = useRef<HTMLDivElement | null>(null);
  const pendingSeekRef = useRef<{ seconds: number; expiresAt: number } | null>(null);

  // Volume popover state
  const [isVolumeOpen, setIsVolumeOpen] = useState(false);
  const volumeWrapRef = useRef<HTMLDivElement | null>(null);

  // Optional 1-line lyric preview state (default OFF)
  const [showLyrics, setShowLyrics] = useState<boolean>(() => readStoredShowLyrics());
  const [ipcLyric, setIpcLyric] = useState<LiveLyricPayload | null>(null);
  const [fallbackLyricsData, setFallbackLyricsData] = useState<LrclibResult | null>(null);
  const [fallbackLyricText, setFallbackLyricText] = useState<string>('');
  const [syncOffsetMs, setSyncOffsetMs] = useState<number>(0);

  // Local favorites (persisted in localStorage)
  const [favorites, setFavorites] = useState<LocalFavoriteTrack[]>(() => readLocalFavorites());

  const trackRef = useRef<TrackInfo | null>(null);
  trackRef.current = track;
  const lyricsRequestIdRef = useRef(0);

  const trackKey = makeTrackKey(track);
  const roundedDuration =
    track?.duration && Number.isFinite(track.duration) && track.duration > 0
      ? Math.round(track.duration)
      : 0;
  const trackVersionKey = track?.title
    ? `${trackKey}::${roundedDuration > 0 ? roundedDuration : 'nodur'}`
    : '';

  useEffect(() => {
    setSyncOffsetMs(getSyncOffsetForTrack(track));
  }, [trackVersionKey]);

  // Reset image error flag whenever artworkUrl changes
  useEffect(() => {
    setImgFailed(false);
  }, [track?.artworkUrl]);

  // Keep mini-player window height matched to compact / 1-line-lyric mode
  useEffect(() => {
    void window.pulseAPI.setMiniPlayerHeight(
      showLyrics ? MINI_HEIGHT_WITH_LYRIC : MINI_HEIGHT_COMPACT
    );
  }, [showLyrics]);

  // Subscribe to track, settings, and live lyric IPC
  useEffect(() => {
    const applyTrack = (next: TrackInfo | null) => {
      setTrack(next);
      if (pendingSeekRef.current && Date.now() >= pendingSeekRef.current.expiresAt) {
        pendingSeekRef.current = null;
      }
      if (next) {
        if (typeof next.volume === 'number' && Number.isFinite(next.volume)) {
          setVolumePct(Math.round(next.volume * 100));
        }
        if (typeof next.isMuted === 'boolean') {
          setIsMuted(next.isMuted);
        }
      }
    };

    void window.pulseAPI.getCurrentTrack().then(applyTrack);
    void window.pulseAPI.getLiveLyric().then(setIpcLyric);

    const storedOpacity = readStoredOpacity();
    void window.pulseAPI.getSettings().then((s) => {
      if (storedOpacity !== null) {
        setOpacity(storedOpacity);
        if (Math.abs(s.miniPlayerOpacity - storedOpacity) > 0.01) {
          void window.pulseAPI.updateSettings({ miniPlayerOpacity: storedOpacity });
        }
      } else if (typeof s.miniPlayerOpacity === 'number') {
        const clamped = clampOpacity(s.miniPlayerOpacity);
        setOpacity(clamped);
        try {
          localStorage.setItem(MINI_OPACITY_STORAGE_KEY, String(clamped));
        } catch {
          // Ignore storage error
        }
      }
    });

    const unsubTrack = window.pulseAPI.onTrackUpdate(applyTrack);
    const unsubLyric = window.pulseAPI.onLiveLyricUpdate(setIpcLyric);
    const unsubSettings = window.pulseAPI.onSettingsChange((s) => {
      if (typeof s.miniPlayerOpacity === 'number') {
        const clamped = clampOpacity(s.miniPlayerOpacity);
        setOpacity(clamped);
        try {
          localStorage.setItem(MINI_OPACITY_STORAGE_KEY, String(clamped));
        } catch {
          // Ignore storage error
        }
      }
    });

    const handleStorage = (e: StorageEvent) => {
      if (e.key === LYRICS_OFFSETS_STORAGE_KEY) {
        setSyncOffsetMs(getSyncOffsetForTrack(trackRef.current));
      } else if (e.key === LOCAL_FAVORITES_STORAGE_KEY) {
        setFavorites(readLocalFavorites());
      }
    };
    window.addEventListener('storage', handleStorage);

    return () => {
      unsubTrack();
      unsubLyric();
      unsubSettings();
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  // Close volume popover on outside click or Escape
  useEffect(() => {
    if (!isVolumeOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (
        volumeWrapRef.current &&
        !volumeWrapRef.current.contains(event.target as Node)
      ) {
        setIsVolumeOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsVolumeOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isVolumeOpen]);

  // Live playback time interpolation
  useEffect(() => {
    if (!track || !track.duration) {
      setLiveTime(0);
      return;
    }

    let rafId = 0;
    const updateClock = () => {
      if (pendingSeekRef.current && Date.now() < pendingSeekRef.current.expiresAt) {
        setLiveTime(pendingSeekRef.current.seconds);
      } else {
        pendingSeekRef.current = null;
        const elapsed = track.isPlaying
          ? Math.max(0, (Date.now() - track.updatedAt) / 1000)
          : 0;
        const current = Math.max(0, Math.min(track.duration, track.currentTime + elapsed));
        setLiveTime(current);
      }
      if (track.isPlaying) {
        rafId = requestAnimationFrame(updateClock);
      }
    };

    updateClock();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [track]);

  // Fallback LRCLIB fetch when optional 1-line lyric preview is enabled
  useEffect(() => {
    const reqId = ++lyricsRequestIdRef.current;
    setFallbackLyricsData(null);
    setFallbackLyricText('');

    if (!showLyrics || !track?.title) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const snap = trackRef.current;
      if (!snap?.title || controller.signal.aborted || reqId !== lyricsRequestIdRef.current) {
        return;
      }

      fetchLyricsForTrack(
        {
          videoId: snap.videoId,
          title: snap.title,
          artist: snap.artist,
          album: snap.album,
          duration: snap.duration,
        },
        controller.signal
      )
        .then((res) => {
          if (!controller.signal.aborted && reqId === lyricsRequestIdRef.current) {
            setFallbackLyricsData(res);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted && reqId === lyricsRequestIdRef.current) {
            setFallbackLyricsData(null);
          }
        });
    }, 150);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [showLyrics, trackVersionKey]);

  const fallbackLines = useMemo<LyricLine[]>(() => {
    if (!fallbackLyricsData?.syncedLyrics) return [];
    return parseLrc(
      fallbackLyricsData.syncedLyrics,
      track?.duration || fallbackLyricsData.duration
    );
  }, [fallbackLyricsData, track?.duration]);

  // Sync fallback lyric line when enabled
  useEffect(() => {
    if (!showLyrics) {
      setFallbackLyricText('');
      return;
    }
    if (fallbackLyricsData?.instrumental) {
      setFallbackLyricText('♪ Instrumental');
      return;
    }
    if (!fallbackLines.length) {
      setFallbackLyricText('');
      return;
    }

    const syncLine = () => {
      const t = trackRef.current;
      if (!t) return;
      const elapsedMs = t.isPlaying
        ? Math.max(0, Math.min(1200, Date.now() - t.updatedAt))
        : 0;
      const maxMs =
        t.duration > 0 ? Math.round(t.duration * 1000) : Number.MAX_SAFE_INTEGER;
      const currentMs = Math.max(0, Math.min(maxMs, Math.round(t.currentTime * 1000) + elapsedMs));
      const idx = computeActiveLyricIndex(fallbackLines, currentMs + syncOffsetMs);
      setFallbackLyricText(idx >= 0 ? fallbackLines[idx].text : '');
    };

    syncLine();
    if (!track?.isPlaying) return;

    const intervalId = window.setInterval(syncLine, 180);
    return () => window.clearInterval(intervalId);
  }, [showLyrics, fallbackLines, fallbackLyricsData?.instrumental, track, syncOffsetMs]);

  const activeLyricDisplay = useMemo(() => {
    if (!showLyrics || !track?.title) return '';
    if (ipcLyric && ipcLyric.trackKey === trackKey) {
      if (ipcLyric.isInstrumental) return '♪ Instrumental';
      if (ipcLyric.text) return ipcLyric.text;
    }
    if (fallbackLyricText) return fallbackLyricText;
    return '♪ Waiting for synced lyrics…';
  }, [showLyrics, track?.title, ipcLyric, trackKey, fallbackLyricText]);

  const favoriteId = makeFavoriteId(track);
  const isFavorited = Boolean(
    favoriteId && favorites.some((item) => item.id === favoriteId)
  );

  const handleToggleFavorite = () => {
    if (!track?.title || !favoriteId) return;
    setFavorites((prev) => {
      const exists = prev.some((item) => item.id === favoriteId);
      const next = exists
        ? prev.filter((item) => item.id !== favoriteId)
        : [
            {
              id: favoriteId,
              title: track.title,
              artist: track.artist,
              album: track.album,
              artworkUrl: track.artworkUrl,
              videoId: track.videoId,
              addedAt: Date.now(),
            },
            ...prev,
          ];
      writeLocalFavorites(next);
      return next;
    });
  };

  const handleToggleLyricsPreview = () => {
    setShowLyrics((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(MINI_LYRICS_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const handleOpacityChange = (nextPct: number) => {
    const nextVal = clampOpacity(nextPct / 100);
    setOpacity(nextVal);
    try {
      localStorage.setItem(MINI_OPACITY_STORAGE_KEY, String(nextVal));
    } catch {
      // Ignore storage error
    }
    void window.pulseAPI.updateSettings({ miniPlayerOpacity: nextVal });
  };

  const handleVolumeChange = (nextPct: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextPct)));
    setVolumePct(clamped);
    setIsMuted(clamped === 0);
    void window.pulseAPI.setVolume(clamped / 100);
  };

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    void window.pulseAPI.toggleMute(nextMuted);
  };

  const handleSeekBy = (delta: number) => {
    if (!track || track.duration <= 0) return;
    const target = Math.max(0, Math.min(track.duration, liveTime + delta));
    pendingSeekRef.current = { seconds: target, expiresAt: Date.now() + 260 };
    setLiveTime(target);
    void window.pulseAPI.seekBy(delta);
  };

  const computeSeekFromClientX = useCallback(
    (clientX: number): { pct: number; seconds: number } | null => {
      const el = seekBarRef.current;
      const duration = trackRef.current?.duration ?? 0;
      if (!el || duration <= 0) return null;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return null;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return {
        pct: ratio * 100,
        seconds: ratio * duration,
      };
    },
    []
  );

  const handleSeekPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!track || track.duration <= 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pos = computeSeekFromClientX(e.clientX);
    if (!pos) return;
    setIsDraggingSeek(true);
    setDragSeconds(pos.seconds);
    setHoverSeek(pos);
  };

  const handleSeekPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pos = computeSeekFromClientX(e.clientX);
    if (!pos) {
      setHoverSeek(null);
      return;
    }
    setHoverSeek(pos);
    if (isDraggingSeek) {
      setDragSeconds(pos.seconds);
    }
  };

  const commitSeekAt = (clientX: number) => {
    const duration = trackRef.current?.duration ?? 0;
    const pos = computeSeekFromClientX(clientX);
    const rawTarget = pos ? pos.seconds : dragSeconds;
    const clamped = duration > 0 ? Math.max(0, Math.min(duration, rawTarget)) : 0;
    setIsDraggingSeek(false);
    if (duration > 0) {
      pendingSeekRef.current = { seconds: clamped, expiresAt: Date.now() + 260 };
      setLiveTime(clamped);
      void window.pulseAPI.seekTo(clamped);
    }
  };

  const handleSeekPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingSeek) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    commitSeekAt(e.clientX);
  };

  const handleSeekPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsDraggingSeek(false);
    setHoverSeek(null);
  };

  const handleSeekKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!track || track.duration <= 0) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      handleSeekBy(-5);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      handleSeekBy(5);
    }
  };

  const duration = track?.duration ?? 0;
  const displayedTime = isDraggingSeek ? dragSeconds : liveTime;
  const progressPct =
    duration > 0
      ? Math.max(0, Math.min(100, (displayedTime / duration) * 100))
      : 0;

  const effectiveVolume = isMuted ? 0 : volumePct;
  const SpeakerIcon =
    effectiveVolume === 0 ? VolumeX : effectiveVolume <= 50 ? Volume1 : Volume2;

  return (
    <div className="mini-player-shell">
      {track?.artworkUrl && !imgFailed && (
        <div
          className="mini-player-bg"
          style={{ backgroundImage: `url(${track.artworkUrl})` }}
          aria-hidden="true"
        />
      )}
      <div className="mini-player-scrim" aria-hidden="true" />

      <div className="mini-player-main">
        <div className="mini-player-content">
          <button
            type="button"
            className="mini-art-btn no-drag"
            onClick={() => void window.pulseAPI.focusMainWindow()}
            title="Restore main window"
            aria-label="Restore main window"
          >
            {track?.artworkUrl && !imgFailed ? (
              <img
                src={track.artworkUrl}
                alt={track.title}
                className="mini-art"
                onError={() => setImgFailed(true)}
              />
            ) : (
              <div className="mini-art mini-art--empty">
                <Music2 size={20} />
              </div>
            )}
          </button>

          <div className="mini-meta">
            <div className="mini-top-row">
              <div className="mini-titles">
                <div
                  className="mini-title no-drag"
                  onDoubleClick={() => void window.pulseAPI.focusMainWindow()}
                  title={
                    track?.title
                      ? `${track.title} (double-click to restore main window)`
                      : 'Nothing Playing'
                  }
                >
                  {track?.title || 'Nothing Playing'}
                </div>
                <div className="mini-artist">
                  {track?.artist || 'PulseYT Music'}
                </div>
              </div>

              <div className="mini-window-actions no-drag">
                <button
                  type="button"
                  className="mini-icon-btn"
                  onClick={() => void window.pulseAPI.focusMainWindow()}
                  title="Restore main window"
                  aria-label="Restore main window"
                >
                  <ExternalLink size={13} />
                </button>
                <button
                  type="button"
                  className="mini-icon-btn"
                  onClick={() => void window.pulseAPI.closeMiniPlayer()}
                  title="Hide mini player"
                  aria-label="Hide mini player"
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            {showLyrics && (
              <div
                className={`mini-lyric-line ${
                  activeLyricDisplay.startsWith('♪ Waiting') ? 'mini-lyric-line--muted' : ''
                }`}
                title={activeLyricDisplay || 'No song playing'}
              >
                {track?.title ? activeLyricDisplay : 'Play a track for live lyrics'}
              </div>
            )}

            <div className="mini-controls-row no-drag">
              {/* Transport controls: [Prev] [-10s] [Play/Pause] [+10s] [Next] */}
              <div className="mini-controls">
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => void window.pulseAPI.previous()}
                  aria-label="Previous track"
                  title="Previous"
                >
                  <SkipBack size={13} />
                </button>
                <button
                  type="button"
                  className="mini-btn mini-btn--seek"
                  onClick={() => handleSeekBy(-10)}
                  disabled={!track || duration <= 0}
                  aria-label="Seek backward 10 seconds"
                  title="Back 10s"
                >
                  <Seek10Icon direction="back" />
                </button>
                <button
                  type="button"
                  className="mini-btn mini-btn--play"
                  onClick={() => void window.pulseAPI.playPause()}
                  aria-label={track?.isPlaying ? 'Pause' : 'Play'}
                  title={track?.isPlaying ? 'Pause' : 'Play'}
                >
                  {track?.isPlaying ? <Pause size={14} /> : <Play size={14} />}
                </button>
                <button
                  type="button"
                  className="mini-btn mini-btn--seek"
                  onClick={() => handleSeekBy(10)}
                  disabled={!track || duration <= 0}
                  aria-label="Seek forward 10 seconds"
                  title="Forward 10s"
                >
                  <Seek10Icon direction="forward" />
                </button>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => void window.pulseAPI.next()}
                  aria-label="Next track"
                  title="Next"
                >
                  <SkipForward size={13} />
                </button>
              </div>

              {/* Utility actions: [Heart] [Lyrics Toggle] [Speaker -> Popover] */}
              <div className="mini-utility-actions">
                <button
                  type="button"
                  className={`mini-icon-btn ${isFavorited ? 'mini-icon-btn--active' : ''}`}
                  onClick={handleToggleFavorite}
                  disabled={!track?.title}
                  aria-label={isFavorited ? 'Remove from local favorites' : 'Save to local favorites'}
                  aria-pressed={isFavorited}
                  title={isFavorited ? 'Saved in local favorites' : 'Save to local favorites'}
                >
                  <Heart size={13} fill={isFavorited ? 'currentColor' : 'none'} />
                </button>

                <button
                  type="button"
                  className={`mini-icon-btn ${showLyrics ? 'mini-icon-btn--active' : ''}`}
                  onClick={handleToggleLyricsPreview}
                  aria-label={showLyrics ? 'Hide 1-line lyric preview' : 'Show 1-line lyric preview'}
                  aria-pressed={showLyrics}
                  title={showLyrics ? 'Hide live lyric line' : 'Show live lyric line'}
                >
                  <Mic2 size={13} />
                </button>

                <div className="mini-volume-wrap" ref={volumeWrapRef}>
                  <button
                    type="button"
                    className={`mini-icon-btn ${isVolumeOpen ? 'mini-icon-btn--active' : ''}`}
                    onClick={() => setIsVolumeOpen((v) => !v)}
                    aria-label={`Volume (${effectiveVolume}%)`}
                    aria-expanded={isVolumeOpen}
                    title={`Volume: ${effectiveVolume}%`}
                  >
                    <SpeakerIcon size={13} />
                  </button>

                  {isVolumeOpen && (
                    <div
                      className="mini-volume-popover"
                      role="dialog"
                      aria-label="Volume control"
                    >
                      <button
                        type="button"
                        className="mini-icon-btn"
                        onClick={handleToggleMute}
                        aria-label={isMuted ? 'Unmute' : 'Mute'}
                        title={isMuted ? 'Unmute' : 'Mute'}
                      >
                        <SpeakerIcon size={13} />
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={effectiveVolume}
                        onChange={(e) => handleVolumeChange(Number(e.target.value))}
                        className="mini-compact-slider mini-compact-slider--vol"
                        aria-label="Volume"
                      />
                      <span className="mini-volume-val mono">{effectiveVolume}%</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Interactive Seek Bar & Timestamps */}
        <div className="mini-seek-row no-drag">
          <span className="mini-time mono">{formatTime(displayedTime)}</span>

          <div
            ref={seekBarRef}
            role="slider"
            tabIndex={0}
            aria-label="Seek track position"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(displayedTime)}
            className={`mini-seek-hit ${duration <= 0 ? 'mini-seek-hit--disabled' : ''} ${
              isDraggingSeek ? 'mini-seek-hit--dragging' : ''
            }`}
            onPointerDown={handleSeekPointerDown}
            onPointerMove={handleSeekPointerMove}
            onPointerUp={handleSeekPointerUp}
            onPointerCancel={handleSeekPointerCancel}
            onPointerLeave={() => {
              if (!isDraggingSeek) setHoverSeek(null);
            }}
            onKeyDown={handleSeekKeyDown}
          >
            {hoverSeek && duration > 0 && (
              <div
                className="mini-seek-tooltip mono"
                style={{
                  left: `${Math.max(8, Math.min(92, hoverSeek.pct))}%`,
                }}
              >
                {formatTime(hoverSeek.seconds)}
              </div>
            )}
            <div className="mini-seek-track">
              <div
                className="mini-seek-fill"
                style={{ width: `${progressPct.toFixed(2)}%` }}
              />
              {duration > 0 && (
                <div
                  className="mini-seek-thumb"
                  style={{ left: `${progressPct.toFixed(2)}%` }}
                />
              )}
            </div>
          </div>

          <span className="mini-time mini-time--right mono">{formatTime(duration)}</span>
        </div>

        {/* Hover-Only Opacity Slider (30%–100%) */}
        <div className="mini-opacity-bar no-drag">
          <Eye size={11} className="mini-opacity-icon" />
          <span className="mini-opacity-label">Opacity</span>
          <input
            type="range"
            min={30}
            max={100}
            step={1}
            value={Math.round(opacity * 100)}
            onChange={(e) => handleOpacityChange(Number(e.target.value))}
            className="mini-compact-slider mini-compact-slider--wide"
            aria-label="Mini-player transparency opacity"
          />
          <span className="mini-opacity-val mono">{Math.round(opacity * 100)}%</span>
        </div>
      </div>
    </div>
  );
};
