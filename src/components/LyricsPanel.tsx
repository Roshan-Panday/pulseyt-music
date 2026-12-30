/**
 * PulseYT Music — Synced LyricsEngine Panel
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LocateFixed,
  Loader2,
  Music2,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { useLyricsSettings } from '../hooks/useLyricsSettings';
import { fetchLyricsForTrack, parseLrc, setCachedLyricsForTrack } from '../services/lrclib';
import {
  AudioTelemetry,
  LrclibResult,
  LyricLine,
  LyricsAnimationMode,
  LyricsFontFamily,
  TrackInfo,
  VisualEffectsSettings,
} from '../shared/types';
import { AmbientPalette, NEUTRAL_FALLBACK_PALETTE } from '../utils/colorExtractor';
import { BeatVisualizer } from './BeatVisualizer';
import { ErrorBoundary } from './ErrorBoundary';
import { LyricsSearchPanel } from './LyricsSearchPanel';
import { LyricsSettingsPopover } from './LyricsSettingsPopover';

interface LyricsPanelProps {
  track: TrackInfo | null;
  visualEffects: VisualEffectsSettings;
  ambientPalette?: AmbientPalette;
  telemetryRef: React.MutableRefObject<AudioTelemetry>;
  onSwitchToAudio?: () => void;
  onClose: () => void;
}

const ANIMATION_MODES: Array<{ id: LyricsAnimationMode; label: string; title: string }> = [
  { id: 'spotify', label: 'Classic', title: 'Classic Scroll' },
  { id: 'focus', label: 'Focus', title: 'Blur Focus' },
  { id: 'lift', label: 'Lift', title: 'Fade & Lift' },
  { id: 'karaoke', label: 'Karaoke', title: 'Progress Fill' },
  { id: 'minimal', label: 'Minimal', title: 'Single Line' },
];

const FONT_FAMILY_STACKS: Record<LyricsFontFamily, string> = {
  sans: "'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif",
  geometric: "'Bahnschrift', 'Segoe UI', system-ui, sans-serif",
  serif: "'Georgia', 'Cambria', 'Times New Roman', serif",
  mono: "'Cascadia Code', 'Consolas', monospace",
  rounded: "'Trebuchet MS', 'Segoe UI', sans-serif",
};

function formatOffsetBadge(ms: number): string {
  const sign = ms > 0 ? '+' : '';
  if (Math.abs(ms) >= 1000) {
    return `${sign}${(ms / 1000).toFixed(1)}s`;
  }
  return `${sign}${ms}ms`;
}
function computeActiveIndex(lines: LyricLine[], adjustedTimeMs: number): number {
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

export const LyricsPanel: React.FC<LyricsPanelProps> = ({
  track,
  visualEffects,
  ambientPalette = NEUTRAL_FALLBACK_PALETTE,
  telemetryRef,
  onSwitchToAudio,
  onClose,
}) => {
  const { settings, updateSettings, resetSyncOffset } = useLyricsSettings(track);

  const [lyricsData, setLyricsData] = useState<LrclibResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isUserScrolling, setIsUserScrolling] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const trackRef = useRef<TrackInfo | null>(track);
  const offsetRef = useRef(settings.syncOffsetMs);
  const requestIdRef = useRef(0);
  const lastLiveTimeMsRef = useRef<number>(0);
  const lastSyncVersionRef = useRef<string>('');

  trackRef.current = track;
  offsetRef.current = settings.syncOffsetMs;

  const trackKey = track?.title
    ? `${track.videoId ?? ''}::${track.title}::${track.artist}::${track.album}`
    : '';
  const roundedDuration =
    track?.duration && Number.isFinite(track.duration) && track.duration > 0
      ? Math.round(track.duration)
      : 0;
  const trackVersionKey = track?.title
    ? `${trackKey}::${roundedDuration > 0 ? roundedDuration : 'nodur'}`
    : '';

  // Fetch lyrics automatically when track or Audio/Video version (videoId/duration) changes
  useEffect(() => {
    const reqId = ++requestIdRef.current;
    setIsUserScrolling(false);
    setActiveIndex(-1);
    setLyricsData(null);
    lastLiveTimeMsRef.current = 0;
    lastSyncVersionRef.current = trackVersionKey;

    if (!track?.title) {
      setError('');
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError('');

    const timer = window.setTimeout(() => {
      const snapshot = trackRef.current;
      if (!snapshot?.title || controller.signal.aborted || reqId !== requestIdRef.current) {
        return;
      }

      fetchLyricsForTrack(
        {
          videoId: snapshot.videoId,
          title: snapshot.title,
          artist: snapshot.artist,
          album: snapshot.album,
          duration: snapshot.duration,
        },
        controller.signal
      )
        .then((result) => {
          if (!controller.signal.aborted && reqId === requestIdRef.current) {
            setLyricsData(result);
          }
        })
        .catch((err) => {
          if (
            (err as Error).name !== 'AbortError' &&
            reqId === requestIdRef.current
          ) {
            setError('Unable to reach LRCLIB lyrics service.');
            setLyricsData(null);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted && reqId === requestIdRef.current) {
            setLoading(false);
          }
        });
    }, 140);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [trackVersionKey]);

  const syncedLines = useMemo<LyricLine[]>(() => {
    if (!lyricsData?.syncedLyrics) return [];
    return parseLrc(lyricsData.syncedLyrics, track?.duration || lyricsData.duration);
  }, [lyricsData, track?.duration]);

  const plainLines = useMemo<string[]>(() => {
    if (!lyricsData?.plainLyrics) return [];
    return lyricsData.plainLyrics.split(/\r?\n/);
  }, [lyricsData]);

  const syncOnce = useCallback(() => {
    if (!syncedLines.length) {
      setActiveIndex(-1);
      return;
    }
    const t = trackRef.current;
    if (!t) return;

    const elapsedMs = t.isPlaying
      ? Math.max(0, Math.min(1200, Date.now() - t.updatedAt))
      : 0;
    const maxDurationMs =
      t.duration > 0 ? Math.round(t.duration * 1000) : Number.MAX_SAFE_INTEGER;
    let liveTimeMs = Math.max(
      0,
      Math.min(maxDurationMs, Math.round(t.currentTime * 1000) + elapsedMs)
    );

    // Prevent micro-jitter backwards steps between 250ms IPC heartbeats while playing;
    // real seeks (>= 350ms delta) or pauses snap immediately.
    if (t.isPlaying && lastSyncVersionRef.current === trackVersionKey) {
      const deltaMs = liveTimeMs - lastLiveTimeMsRef.current;
      if (deltaMs < 0 && Math.abs(deltaMs) < 350) {
        liveTimeMs = lastLiveTimeMsRef.current;
      }
    }
    lastLiveTimeMsRef.current = liveTimeMs;

    const adjustedTimeMs = liveTimeMs + offsetRef.current;
    const nextIdx = computeActiveIndex(syncedLines, adjustedTimeMs);

    setActiveIndex((prev) => (prev !== nextIdx ? nextIdx : prev));

    if (nextIdx >= 0) {
      const activeEl = lineRefs.current[nextIdx];
      if (activeEl) {
        const line = syncedLines[nextIdx];
        const spanMs = Math.max(250, line.endTimeMs - line.timeMs);
        const pct = Math.max(
          0,
          Math.min(100, ((adjustedTimeMs - line.timeMs) / spanMs) * 100)
        );
        activeEl.style.setProperty('--karaoke-progress', `${pct.toFixed(2)}%`);
      }
    }
  }, [syncedLines, trackVersionKey]);

  // Immediate resync on seek, pause, or offset change
  useEffect(() => {
    syncOnce();
  }, [syncOnce, track?.currentTime, track?.updatedAt, track?.isPlaying, settings.syncOffsetMs]);

  // Stable 60fps loop while playing (never torn down every 240ms)
  useEffect(() => {
    if (!syncedLines.length || !track?.isPlaying) {
      return;
    }

    let rafId = 0;
    const loop = () => {
      syncOnce();
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [syncedLines, track?.isPlaying, syncOnce]);

  const scrollLineToCenter = useCallback((index: number) => {
    const container = scrollContainerRef.current;
    const targetEl = lineRefs.current[index];
    if (!container || !targetEl) return;

    const containerRect = container.getBoundingClientRect();
    const targetRect = targetEl.getBoundingClientRect();
    const delta =
      targetRect.top - containerRect.top - containerRect.height / 2 + targetRect.height / 2;
    const nextTop = Math.max(0, container.scrollTop + delta);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    container.scrollTo({
      top: nextTop,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  }, []);

  // Broadcast active synced lyric line for the mini-player's optional 1-line preview
  useEffect(() => {
    if (!trackKey) {
      window.pulseAPI.sendLiveLyric(null);
      return;
    }
    const text =
      activeIndex >= 0 && syncedLines[activeIndex]
        ? syncedLines[activeIndex].text
        : '';
    window.pulseAPI.sendLiveLyric({
      trackKey,
      text,
      isInstrumental: Boolean(lyricsData?.instrumental),
    });
  }, [trackKey, activeIndex, syncedLines, lyricsData?.instrumental]);

  // Smooth auto-scroll when active line changes
  useEffect(() => {
    if (
      isUserScrolling ||
      activeIndex < 0 ||
      settings.animationMode === 'minimal'
    ) {
      return;
    }
    scrollLineToCenter(activeIndex);
  }, [activeIndex, isUserScrolling, settings.animationMode, scrollLineToCenter]);

  const handleSyncToCurrent = useCallback(() => {
    setIsUserScrolling(false);
    if (activeIndex >= 0) {
      scrollLineToCenter(activeIndex);
    }
  }, [activeIndex, scrollLineToCenter]);

  const handleLineClick = useCallback(
    (lineTime: number) => {
      const seekTarget = Math.max(0, lineTime - settings.syncOffsetMs / 1000);
      setIsUserScrolling(false);
      void window.pulseAPI.seekTo(seekTarget);
    },
    [settings.syncOffsetMs]
  );

  const handleSyncToLine = useCallback(
    (lineTimeMs: number) => {
      const t = trackRef.current;
      if (!t) return;
      const elapsedMs = t.isPlaying
        ? Math.max(0, Math.min(1200, Date.now() - t.updatedAt))
        : 0;
      const maxDurationMs =
        t.duration > 0 ? Math.round(t.duration * 1000) : Number.MAX_SAFE_INTEGER;
      const currentTrackTimeMs = Math.max(
        0,
        Math.min(maxDurationMs, Math.round(t.currentTime * 1000) + elapsedMs)
      );
      const offsetMs = lineTimeMs - currentTrackTimeMs;
      setIsUserScrolling(false);
      updateSettings({ syncOffsetMs: offsetMs });
    },
    [updateSettings]
  );

  const handleManualUserScrollIntent = useCallback(() => {
    if (syncedLines.length > 0 && settings.animationMode !== 'minimal') {
      setIsUserScrolling(true);
    }
  }, [syncedLines.length, settings.animationMode]);

  const bgClass = `lyrics-panel--bg-${settings.backgroundStyle}`;
  const alignClass = `lyrics-align-${settings.alignment}`;
  const spacingClass = `lyrics-spacing-${settings.lineSpacing}`;

  const durationDiffSec =
    !loading &&
    syncedLines.length > 0 &&
    track?.duration &&
    track.duration > 0 &&
    lyricsData?.duration &&
    lyricsData.duration > 0
      ? Math.round(track.duration - lyricsData.duration)
      : 0;
  const hasLargeMismatch = Math.abs(durationDiffSec) >= 8;
  const hasVideoModerateMismatch =
    Boolean(track?.isVideoVersion) && Math.abs(durationDiffSec) > 4 && !hasLargeMismatch;
  const suggestedShiftSec = Math.max(-60, Math.min(60, -durationDiffSec));

  const dynamicBodyStyle = {
    '--lyric-size': `${settings.fontSizePx}px`,
    '--lyric-active-size': `${Math.round(settings.fontSizePx * 1.2)}px`,
    '--lyric-line-height': settings.fontSizePx >= 26 ? '1.34' : '1.42',
    '--lyric-font-family': FONT_FAMILY_STACKS[settings.fontFamily],
    '--lyric-color': settings.textColor,
  } as React.CSSProperties;

  return (
    <aside
      className={`lyrics-panel ${bgClass}`}
      aria-label="Synced Lyrics"
      onClick={() => {
        if (isPopoverOpen) setIsPopoverOpen(false);
      }}
    >
      {/* Album Art Ambient Backdrop + Beat-Reactive Glow + Canvas Visualizer */}
      {settings.backgroundStyle === 'artwork-blur' &&
        track?.artworkUrl &&
        !visualEffects.performanceMode && (
          <div
            className="lyrics-backdrop-art"
            style={{ backgroundImage: `url(${track.artworkUrl})` }}
            aria-hidden="true"
          />
        )}
      {visualEffects.beatGlowEnabled && !visualEffects.performanceMode && (
        <div className="lyrics-ambient-glow" aria-hidden="true" />
      )}
      <div className="lyrics-backdrop-scrim" aria-hidden="true" />
      <ErrorBoundary fallback={null} name="Visualizer">
        <BeatVisualizer
          styleMode={visualEffects.visualizerStyle}
          intensity={visualEffects.beatIntensity}
          palette={ambientPalette}
          telemetryRef={telemetryRef}
          isPlaying={Boolean(track?.isPlaying)}
          maxFps={visualEffects.performanceMode ? 30 : 60}
        />
      </ErrorBoundary>

      {/* Header */}
      <div className="lyrics-header">
        <div className="lyrics-header-top">
          <div className="lyrics-header-title-wrap">
            <span className="lyrics-kicker">Lyrics</span>
            {track?.title && (
              <span className="lyrics-track-label" title={`${track.title} — ${track.artist}`}>
                {track.title}
                {track.artist ? ` · ${track.artist}` : ''}
              </span>
            )}
          </div>

          <div className="lyrics-header-actions">
            <button
              type="button"
              className={`icon-btn ${isSearchOpen ? 'icon-btn--active' : ''}`}
              onClick={() => {
                setIsPopoverOpen(false);
                setIsSearchOpen((v) => !v);
              }}
              title="Manual lyrics search"
              aria-label="Search lyrics manually"
            >
              <Search size={15} />
            </button>

            <button
              type="button"
              className={`icon-btn ${isPopoverOpen ? 'icon-btn--active' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setIsSearchOpen(false);
                setIsPopoverOpen((v) => !v);
              }}
              title="Customize font size, font type, color & sync"
              aria-label="Customize lyrics"
            >
              <SlidersHorizontal size={15} />
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              title="Hide Lyrics"
              aria-label="Hide Lyrics"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Switchable Live Animation Mode Pills */}
        <div className="mode-pill-row" role="tablist" aria-label="Lyrics animation mode">
          {ANIMATION_MODES.map((mode) => (
            <button
              key={mode.id}
              type="button"
              role="tab"
              aria-selected={settings.animationMode === mode.id}
              title={mode.title}
              className={`mode-pill ${
                settings.animationMode === mode.id ? 'mode-pill--active' : ''
              }`}
              onClick={() => updateSettings({ animationMode: mode.id })}
            >
              {mode.label}
            </button>
          ))}
        </div>

        {/* Music video / duration mismatch banner & quick ±5s / ±0.5s nudges */}
        {(hasLargeMismatch || hasVideoModerateMismatch) && (
          <div
            className="lyrics-video-mismatch-bar lyrics-video-mismatch-bar--stacked"
            title={`Playing (${Math.round(track!.duration)}s) vs LRCLIB lyrics (${Math.round(lyricsData!.duration)}s)`}
          >
            <div className="lyrics-mismatch-top">
              <span className="lyrics-mismatch-label">
                {hasLargeMismatch
                  ? `Music video duration differs (${durationDiffSec > 0 ? `+${durationDiffSec}` : durationDiffSec}s)`
                  : 'Video version • duration differs'}
              </span>
              <div className="lyrics-mismatch-actions">
                {hasLargeMismatch && (
                  <button
                    type="button"
                    className="lyrics-mismatch-btn lyrics-mismatch-btn--primary"
                    onClick={() =>
                      updateSettings({ syncOffsetMs: suggestedShiftSec * 1000 })
                    }
                    title={`Shift lyrics timing by ${suggestedShiftSec > 0 ? `+${suggestedShiftSec}` : suggestedShiftSec}s`}
                  >
                    Shift {suggestedShiftSec > 0 ? `+${suggestedShiftSec}` : suggestedShiftSec}s
                  </button>
                )}
                {settings.syncOffsetMs !== 0 && (
                  <button
                    type="button"
                    className="lyrics-mismatch-btn"
                    onClick={resetSyncOffset}
                    title="Reset sync offset to 0s"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            <div className="lyrics-mismatch-actions lyrics-mismatch-actions--wrap">
              <button
                type="button"
                className="lyrics-mismatch-btn"
                onClick={() =>
                  updateSettings({ syncOffsetMs: settings.syncOffsetMs - 5000 })
                }
                disabled={settings.syncOffsetMs <= -60000}
                title="Delay lyrics by 5s"
              >
                -5s
              </button>
              <button
                type="button"
                className="lyrics-mismatch-btn"
                onClick={() =>
                  updateSettings({ syncOffsetMs: settings.syncOffsetMs - 500 })
                }
                disabled={settings.syncOffsetMs <= -60000}
                title="Delay lyrics by 0.5s"
              >
                -0.5s
              </button>
              <button
                type="button"
                className="lyrics-mismatch-btn"
                onClick={() =>
                  updateSettings({ syncOffsetMs: settings.syncOffsetMs + 500 })
                }
                disabled={settings.syncOffsetMs >= 60000}
                title="Advance lyrics by 0.5s"
              >
                +0.5s
              </button>
              <button
                type="button"
                className="lyrics-mismatch-btn"
                onClick={() =>
                  updateSettings({ syncOffsetMs: settings.syncOffsetMs + 5000 })
                }
                disabled={settings.syncOffsetMs >= 60000}
                title="Advance lyrics by 5s"
              >
                +5s
              </button>
              {track?.hasNativeAvToggle && onSwitchToAudio && (
                <button
                  type="button"
                  className="lyrics-mismatch-btn lyrics-mismatch-btn--primary"
                  onClick={onSwitchToAudio}
                  title="Switch to Audio (Song) version"
                >
                  Switch to Audio
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Customization Popover */}
      {isPopoverOpen && (
        <LyricsSettingsPopover
          settings={settings}
          onUpdate={updateSettings}
          onResetOffset={resetSyncOffset}
          onClose={() => setIsPopoverOpen(false)}
        />
      )}

      {/* Manual Search Overlay */}
      {isSearchOpen && (
        <LyricsSearchPanel
          initialQuery={[track?.title, track?.artist].filter(Boolean).join(' ')}
          selectedId={lyricsData?.id}
          onSelect={(result) => {
            if (track?.title) {
              setCachedLyricsForTrack(
                {
                  videoId: track.videoId,
                  title: track.title,
                  artist: track.artist ?? '',
                  duration: track.duration,
                },
                result
              );
            }
            setLyricsData(result);
            setIsSearchOpen(false);
            setIsUserScrolling(false);
          }}
          onClose={() => setIsSearchOpen(false)}
        />
      )}

      {/* Lyrics Body */}
      <div
        ref={scrollContainerRef}
        style={dynamicBodyStyle}
        className={`lyrics-body ${alignClass} ${spacingClass}`}
        onWheel={handleManualUserScrollIntent}
        onTouchMove={handleManualUserScrollIntent}
        onPointerDown={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          if (e.clientX >= rect.right - 16) {
            handleManualUserScrollIntent();
          }
        }}
      >
        {!track?.title ? (
          <div className="lyrics-empty-state">
            <div className="lyrics-empty-icon">
              <Music2 size={28} />
            </div>
            <h4>Play a song on YouTube Music</h4>
            <p>Synced lyrics will appear automatically as soon as playback starts.</p>
          </div>
        ) : loading ? (
          <div className="lyrics-empty-state">
            <Loader2 size={26} className="spin" />
            <h4>Finding lyrics…</h4>
            <p>Checking LRCLIB for synced timestamps</p>
          </div>
        ) : error ? (
          <div className="lyrics-empty-state">
            <h4>Couldn&apos;t load lyrics</h4>
            <p>{error}</p>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => setIsSearchOpen(true)}
            >
              <Search size={14} />
              <span>Search Manually</span>
            </button>
          </div>
        ) : lyricsData?.instrumental ? (
          <div className="lyrics-empty-state">
            <div className="lyrics-empty-icon">
              <Sparkles size={26} />
            </div>
            <h4>Instrumental Track</h4>
            <p>Sit back and enjoy the music.</p>
          </div>
        ) : syncedLines.length > 0 ? (
          settings.animationMode === 'minimal' ? (
            <div className="lyrics-minimal-stage">
              <div className="lyrics-minimal-card">
                {activeIndex >= 0 ? (
                  <>
                    <button
                      type="button"
                      className="lyric-line lyric-line--active lyric-line--minimal-current"
                      onClick={() => handleLineClick(syncedLines[activeIndex].time)}
                    >
                      {syncedLines[activeIndex].text}
                    </button>
                    {syncedLines[activeIndex + 1] && (
                      <button
                        type="button"
                        className="lyric-line lyric-line--minimal-next"
                        onClick={() =>
                          handleLineClick(syncedLines[activeIndex + 1].time)
                        }
                      >
                        {syncedLines[activeIndex + 1].text}
                      </button>
                    )}
                  </>
                ) : (
                  <div className="lyrics-minimal-waiting">
                    <span className="pulse-dots">•••</span>
                    <button
                      type="button"
                      className="lyric-line lyric-line--minimal-next"
                      onClick={() => handleLineClick(syncedLines[0].time)}
                    >
                      {syncedLines[0].text}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className={`lyrics-list lyrics-mode-${settings.animationMode}`}>
              <div className="lyrics-top-pad" aria-hidden="true" />
              {syncedLines.map((line, index) => {
                const isActive = index === activeIndex;
                const isPast = activeIndex >= 0 && index < activeIndex;
                const shouldBlur =
                  !isActive &&
                  (settings.animationMode === 'focus' || settings.blurInactiveLines);

                return (
                  <div
                    key={line.id}
                    className={`lyric-line-row ${isActive ? 'lyric-line-row--active' : ''}`}
                  >
                    <button
                      ref={(el) => {
                        lineRefs.current[index] = el;
                      }}
                      type="button"
                      onClick={() => handleLineClick(line.time)}
                      className={[
                        'lyric-line',
                        isActive ? 'lyric-line--active' : '',
                        isPast ? 'lyric-line--past' : '',
                        shouldBlur ? 'lyric-line--blurred' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      aria-current={isActive ? 'true' : undefined}
                    >
                      <span className="lyric-line-text">{line.text}</span>
                    </button>
                    <button
                      type="button"
                      className="lyric-sync-here-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSyncToLine(line.timeMs);
                      }}
                      title="Align lyrics so this line plays right now"
                    >
                      Sync to This Line
                    </button>
                  </div>
                );
              })}
              <div className="lyrics-bottom-pad" aria-hidden="true" />
            </div>
          )
        ) : plainLines.length > 0 ? (
          <div className="lyrics-plain-wrap">
            <div className="plain-badge">Unsynced lyrics</div>
            <div className="lyrics-plain-list">
              {plainLines.map((line, i) => (
                <p key={i} className={line.trim() ? 'plain-line' : 'plain-break'}>
                  {line || '\u00A0'}
                </p>
              ))}
            </div>
          </div>
        ) : (
          <div className="lyrics-empty-state">
            <div className="lyrics-empty-icon">
              <Music2 size={26} />
            </div>
            <h4>No lyrics found</h4>
            <p>We couldn&apos;t find an automatic match for this track on LRCLIB.</p>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => setIsSearchOpen(true)}
            >
              <Search size={14} />
              <span>Search LRCLIB</span>
            </button>
          </div>
        )}
      </div>

      {/* Floating Sync to Current Line Pill */}
      {isUserScrolling &&
        syncedLines.length > 0 &&
        settings.animationMode !== 'minimal' && (
          <button
            type="button"
            className="sync-floating-btn"
            onClick={handleSyncToCurrent}
          >
            <LocateFixed size={14} />
            <span>Sync to current line</span>
          </button>
        )}

      {/* Subtle Footer Attribution */}
      {lyricsData && (
        <div className="lyrics-footer">
          <span>
            {syncedLines.length > 0 ? 'Synced' : 'Plain'} · LRCLIB
            {settings.syncOffsetMs !== 0
              ? ` · Offset ${formatOffsetBadge(settings.syncOffsetMs)}`
              : ''}
          </span>
          <button
            type="button"
            className="footer-link-btn"
            onClick={() => setIsSearchOpen(true)}
          >
            Wrong lyrics?
          </button>
        </div>
      )}
    </aside>
  );
};
