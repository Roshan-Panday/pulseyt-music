/**
 * PulseYT Music — YouTube Music View Bridge, Audio Output & 10-Band EQ
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import { ipcRenderer } from 'electron';
import {
  AudioOutputDevice,
  AudioTelemetry,
  EqualizerSettings,
  EqualizerStatus,
  PlaybackCommand,
  TrackInfo,
} from './types';

const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const TELEMETRY_BAR_COUNT = 28;
const TELEMETRY_INTERVAL_MS = 25;

interface AudioGraph {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  filters: BiquadFilterNode[];
  compressor: DynamicsCompressorNode;
  preamp: GainNode;
  analyser: AnalyserNode;
  freqData: Uint8Array<ArrayBuffer>;
}

type SinkCapable = {
  setSinkId?: (sinkId: string) => Promise<void>;
};

const audioGraphs = new WeakMap<HTMLMediaElement, AudioGraph>();

let currentEqSettings: EqualizerSettings = {
  enabled: false,
  preset: 'flat',
  bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  preampDb: 0,
  compressorEnabled: false,
};

let currentAudioFocus = true;
let selectedAudioDeviceId = 'default';
let eqFailedForElement = false;
let lastEqStatusSig = '';
let isProgrammaticAvClick = false;
let lastAutoSwitchedSongKey = '';
let lastArtworkUrl = '';
let telemetryActive = true;
let telemetryRafId = 0;
let lastTelemetryEmitMs = 0;
let lastTelemetryWasActive = false;

function reportEqStatus(status: EqualizerStatus): void {
  const sig = `${status.state}|${status.message}`;
  if (sig === lastEqStatusSig) return;
  lastEqStatusSig = sig;
  ipcRenderer.send('ytmusic:eq-status', status);
}

function upgradeArtworkUrl(url: string): string {
  if (!url || url.startsWith('data:')) return '';
  if (url.includes('googleusercontent.com') || url.includes('ggpht.com')) {
    return url.replace(/=w\d+-h\d+[^=\s]*/i, '=w544-h544-l90-rj');
  }
  return url;
}

function parseTimeString(str: string): number {
  const parts = str.trim().split(':').map((n) => Number(n));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function getVideoElement(): HTMLVideoElement | null {
  return (
    document.querySelector<HTMLVideoElement>('video.html5-main-video') ??
    document.querySelector<HTMLVideoElement>('video')
  );
}

interface NativeAvToggleState {
  available: boolean;
  mode: 'song' | 'video' | null;
  songBtn: HTMLElement | null;
  videoBtn: HTMLElement | null;
}

function isElementVisibleAndEnabled(el: HTMLElement | null): boolean {
  if (!el) return false;
  if (
    el.hasAttribute('hidden') ||
    el.hasAttribute('disabled') ||
    el.hasAttribute('toggle-disabled') ||
    el.getAttribute('aria-disabled') === 'true'
  ) {
    return false;
  }
  const style = window.getComputedStyle(el);
  return style.display !== 'none' && style.visibility !== 'hidden';
}

function isButtonSelected(btn: HTMLElement | null): boolean {
  if (!btn) return false;
  return (
    btn.getAttribute('aria-pressed') === 'true' ||
    btn.getAttribute('aria-selected') === 'true' ||
    btn.classList.contains('iron-selected') ||
    btn.hasAttribute('checked') ||
    btn.hasAttribute('selected')
  );
}

function queryToggleButton(root: ParentNode, kind: 'song' | 'video'): HTMLElement | null {
  const selector =
    kind === 'song'
      ? '.song-button, [aria-label*="Song" i], [title*="Song" i]'
      : '.video-button, [aria-label*="Video" i], [title*="Video" i]';
  const direct = root.querySelector<HTMLElement>(selector);
  if (direct) return direct;

  const candidates = Array.from(
    root.querySelectorAll<HTMLElement>('button, tp-yt-paper-button, [role="button"]')
  );
  for (const cand of candidates) {
    const label = (cand.textContent ?? '').trim().toLowerCase();
    if (label === kind) return cand;
  }
  return null;
}

function getNativeAvToggleState(): NativeAvToggleState {
  const toggleEl =
    document.querySelector<HTMLElement>('ytmusic-player-page #player ytmusic-av-toggle') ??
    document.querySelector<HTMLElement>('ytmusic-player-page #player .av-toggle') ??
    document.querySelector<HTMLElement>('ytmusic-player ytmusic-av-toggle') ??
    document.querySelector<HTMLElement>('ytmusic-player .av-toggle') ??
    document.querySelector<HTMLElement>('ytmusic-av-toggle');

  if (toggleEl) {
    const root: ParentNode = toggleEl.shadowRoot ?? toggleEl;
    const songBtn = queryToggleButton(root, 'song') ?? queryToggleButton(toggleEl, 'song');
    const videoBtn = queryToggleButton(root, 'video') ?? queryToggleButton(toggleEl, 'video');

    const available =
      isElementVisibleAndEnabled(toggleEl) &&
      isElementVisibleAndEnabled(songBtn) &&
      isElementVisibleAndEnabled(videoBtn);

    let mode: 'song' | 'video' | null = null;
    const playbackMode = (toggleEl.getAttribute('playback-mode') ?? '').toUpperCase();
    if (playbackMode === 'ATV_PREFERRED') {
      mode = 'song';
    } else if (playbackMode === 'OMV_PREFERRED') {
      mode = 'video';
    } else if (isButtonSelected(videoBtn)) {
      mode = 'video';
    } else if (isButtonSelected(songBtn)) {
      mode = 'song';
    }

    return { available, mode, songBtn, videoBtn };
  }

  const playerRoot =
    document.querySelector<HTMLElement>('ytmusic-player-page #player') ??
    document.querySelector<HTMLElement>('ytmusic-player');
  if (!playerRoot) {
    return { available: false, mode: null, songBtn: null, videoBtn: null };
  }

  const songBtn = queryToggleButton(playerRoot, 'song');
  const videoBtn = queryToggleButton(playerRoot, 'video');
  const available = isElementVisibleAndEnabled(songBtn) && isElementVisibleAndEnabled(videoBtn);
  const mode = isButtonSelected(videoBtn)
    ? 'video'
    : isButtonSelected(songBtn)
    ? 'song'
    : null;

  return { available, mode, songBtn, videoBtn };
}

function switchNativeAvMode(target: 'song' | 'video'): boolean {
  const state = getNativeAvToggleState();
  if (!state.available) return false;
  if (state.mode === target) return true;

  const btn = target === 'song' ? state.songBtn : state.videoBtn;
  if (!btn) return false;

  isProgrammaticAvClick = true;
  btn.click();
  window.setTimeout(() => {
    isProgrammaticAvClick = false;
  }, 200);
  return true;
}

function maybeAutoSwitchToSong(track: TrackInfo | null): void {
  if (!track?.title || !currentAudioFocus) return;
  const songKey = `${track.title.trim().toLowerCase()}::${track.artist.trim().toLowerCase()}`;
  if (!songKey || songKey === lastAutoSwitchedSongKey) return;

  const av = getNativeAvToggleState();
  if (!av.available) return;

  if (av.mode === 'video') {
    lastAutoSwitchedSongKey = songKey;
    switchNativeAvMode('song');
  } else if (av.mode === 'song') {
    lastAutoSwitchedSongKey = songKey;
  }
}

function syncCoverOverlay(artworkUrl: string): void {
  const songVideo = document.querySelector<HTMLElement>('ytmusic-player #song-video');

  if (!currentAudioFocus || !artworkUrl) {
    document.documentElement.classList.remove('pulseyt-cover-ready');
    const existing = songVideo?.querySelector<HTMLImageElement>('.pulseyt-cover-overlay');
    if (existing) {
      existing.style.display = 'none';
    }
    return;
  }

  if (!songVideo) {
    document.documentElement.classList.remove('pulseyt-cover-ready');
    return;
  }

  let coverImg = songVideo.querySelector<HTMLImageElement>('.pulseyt-cover-overlay');
  if (!coverImg) {
    coverImg = document.createElement('img');
    coverImg.className = 'pulseyt-cover-overlay';
    coverImg.alt = 'Album Cover';
    coverImg.decoding = 'async';
    coverImg.addEventListener('load', () => {
      if (currentAudioFocus && coverImg && coverImg.naturalWidth > 0) {
        document.documentElement.classList.add('pulseyt-cover-ready');
      }
    });
    coverImg.addEventListener('error', () => {
      document.documentElement.classList.remove('pulseyt-cover-ready');
    });
    songVideo.appendChild(coverImg);
  }

  coverImg.style.display = '';
  if (coverImg.getAttribute('src') !== artworkUrl) {
    document.documentElement.classList.remove('pulseyt-cover-ready');
    coverImg.src = artworkUrl;
  }

  if (coverImg.complete && coverImg.naturalWidth > 0) {
    document.documentElement.classList.add('pulseyt-cover-ready');
  } else {
    document.documentElement.classList.remove('pulseyt-cover-ready');
  }
}

function applyAudioFocus(enabled: boolean, explicitUserToggle = false): void {
  currentAudioFocus = enabled;
  document.documentElement.classList.toggle('pulseyt-audio-focus', enabled);
  if (!enabled) {
    document.documentElement.classList.remove('pulseyt-cover-ready');
  }
  syncCoverOverlay(lastArtworkUrl);

  if (explicitUserToggle) {
    const track = extractTrack();
    if (track?.title) {
      lastAutoSwitchedSongKey = `${track.title.trim().toLowerCase()}::${track.artist.trim().toLowerCase()}`;
    }
    switchNativeAvMode(enabled ? 'song' : 'video');
    window.setTimeout(() => emitTrack(true), 120);
  }
}

function updateArtworkCssVar(artworkUrl: string): void {
  lastArtworkUrl = artworkUrl;
  if (artworkUrl && artworkUrl.startsWith('https://')) {
    document.documentElement.style.setProperty(
      '--pulseyt-artwork-url',
      `url("${artworkUrl.replace(/"/g, '')}")`
    );
  } else {
    document.documentElement.style.removeProperty('--pulseyt-artwork-url');
  }
  syncCoverOverlay(artworkUrl);
}

async function applySinkToTarget(
  target: SinkCapable | null | undefined,
  sinkId: string
): Promise<boolean> {
  if (!target || typeof target.setSinkId !== 'function') return false;
  try {
    await target.setSinkId(sinkId || 'default');
    return true;
  } catch {
    if (sinkId !== 'default') {
      try {
        await target.setSinkId('default');
      } catch {
        // Ignore fallback failure
      }
    }
    return false;
  }
}

async function applyOutputDeviceRouting(deviceId: string): Promise<void> {
  const targetId = deviceId || 'default';
  const video = getVideoElement();
  if (!video) return;

  const graph = audioGraphs.get(video);
  if (graph) {
    const ctxApplied = await applySinkToTarget(
      graph.ctx as unknown as SinkCapable,
      targetId
    );
    if (!ctxApplied) {
      await applySinkToTarget(video as unknown as SinkCapable, targetId);
    }
    return;
  }

  await applySinkToTarget(video as unknown as SinkCapable, targetId);
}

async function enumerateOutputDevices(
  validateSelection = true
): Promise<AudioOutputDevice[]> {
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== 'function') {
    return [{ deviceId: 'default', label: 'System Default Audio' }];
  }

  try {
    const rawDevices = await navigator.mediaDevices.enumerateDevices();
    const outputs = rawDevices.filter((d) => d.kind === 'audiooutput');
    const formatted: AudioOutputDevice[] = outputs.map((d, idx) => {
      let label = d.label?.trim() || '';
      if (!label) {
        if (d.deviceId === 'default') label = 'System Default Audio';
        else if (d.deviceId === 'communications') label = 'Communications Audio';
        else label = `Playback Device ${idx + 1}`;
      }
      return {
        deviceId: d.deviceId || 'default',
        label,
      };
    });

    if (formatted.length === 0) {
      formatted.push({ deviceId: 'default', label: 'System Default Audio' });
    }

    if (
      validateSelection &&
      selectedAudioDeviceId !== 'default' &&
      !formatted.some((d) => d.deviceId === selectedAudioDeviceId)
    ) {
      selectedAudioDeviceId = 'default';
      ipcRenderer.send('ytmusic:audio-device-fallback', 'default');
      void applyOutputDeviceRouting('default');
    }

    ipcRenderer.send('ytmusic:audio-devices', formatted);
    return formatted;
  } catch {
    const fallback = [{ deviceId: 'default', label: 'System Default Audio' }];
    ipcRenderer.send('ytmusic:audio-devices', fallback);
    return fallback;
  }
}

function ensureAudioGraph(video: HTMLVideoElement): AudioGraph | null {
  const existing = audioGraphs.get(video);
  if (existing) return existing;
  if (eqFailedForElement) return null;

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const source = ctx.createMediaElementSource(video);

    const filters: BiquadFilterNode[] = EQ_FREQUENCIES.map((freq, index) => {
      const filter = ctx.createBiquadFilter();
      if (index === 0) {
        filter.type = 'lowshelf';
      } else if (index === EQ_FREQUENCIES.length - 1) {
        filter.type = 'highshelf';
      } else {
        filter.type = 'peaking';
        filter.Q.value = 1.4;
      }
      filter.frequency.value = freq;
      filter.gain.value = 0;
      return filter;
    });

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = 0;
    compressor.knee.value = 0;
    compressor.ratio.value = 1;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.25;

    const preamp = ctx.createGain();
    preamp.gain.value = 1.0;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.8;
    const freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

    let prevNode: AudioNode = source;
    for (const filter of filters) {
      prevNode.connect(filter);
      prevNode = filter;
    }
    prevNode.connect(compressor);
    compressor.connect(preamp);
    preamp.connect(analyser);
    analyser.connect(ctx.destination);

    const graph: AudioGraph = {
      ctx,
      source,
      filters,
      compressor,
      preamp,
      analyser,
      freqData,
    };
    audioGraphs.set(video, graph);

    if (selectedAudioDeviceId && selectedAudioDeviceId !== 'default') {
      void applyOutputDeviceRouting(selectedAudioDeviceId);
    }

    return graph;
  } catch (err) {
    eqFailedForElement = true;
    console.warn('[PulseYT EQ] Fallback to direct playback:', err);
    reportEqStatus({
      state: 'cors-fallback',
      message: 'Web Audio unavailable for this stream; using direct playback.',
    });
    return null;
  }
}

function applyEqualizerToMedia(): void {
  const video = getVideoElement();
  const eq = currentEqSettings;

  if (!video) {
    reportEqStatus(
      eq.enabled
        ? { state: 'idle', message: 'Waiting for audio stream to start...' }
        : { state: 'bypassed', message: 'Equalizer is off (direct playback).' }
    );
    return;
  }

  const existing = audioGraphs.get(video);
  const shouldTapForTelemetry = telemetryActive && !video.paused && !video.ended;
  if (!eq.enabled && !existing && !shouldTapForTelemetry) {
    reportEqStatus({
      state: 'bypassed',
      message: 'Equalizer is off (direct playback).',
    });
    return;
  }

  const graph = existing ?? ensureAudioGraph(video);
  if (!graph) return;

  if (graph.ctx.state === 'suspended') {
    void graph.ctx.resume().catch(() => undefined);
  }

  const now = graph.ctx.currentTime;

  if (!eq.enabled) {
    graph.filters.forEach((f) => {
      f.gain.setTargetAtTime(0, now, 0.015);
    });
    graph.compressor.threshold.setTargetAtTime(0, now, 0.015);
    graph.compressor.knee.setTargetAtTime(0, now, 0.015);
    graph.compressor.ratio.setTargetAtTime(1, now, 0.015);
    graph.preamp.gain.setTargetAtTime(1.0, now, 0.015);
    reportEqStatus({
      state: 'bypassed',
      message: 'Equalizer bypassed (flat 0 dB).',
    });
    return;
  }

  graph.filters.forEach((f, idx) => {
    const db = eq.bands[idx] ?? 0;
    const clamped = Math.max(-12, Math.min(12, db));
    f.gain.setTargetAtTime(clamped, now, 0.015);
  });

  if (eq.compressorEnabled) {
    graph.compressor.threshold.setTargetAtTime(-18, now, 0.015);
    graph.compressor.knee.setTargetAtTime(18, now, 0.015);
    graph.compressor.ratio.setTargetAtTime(3.5, now, 0.015);
    graph.compressor.attack.setTargetAtTime(0.005, now, 0.015);
    graph.compressor.release.setTargetAtTime(0.18, now, 0.015);
  } else {
    graph.compressor.threshold.setTargetAtTime(0, now, 0.015);
    graph.compressor.knee.setTargetAtTime(0, now, 0.015);
    graph.compressor.ratio.setTargetAtTime(1, now, 0.015);
  }

  const clampedPreamp = Math.max(-6, Math.min(6, eq.preampDb));
  const linearGain = Math.min(2.0, Math.pow(10, clampedPreamp / 20));
  graph.preamp.gain.setTargetAtTime(linearGain, now, 0.015);

  reportEqStatus({
    state: 'active',
    message: eq.compressorEnabled ? 'Equalizer + Loudness active' : 'Equalizer active',
  });
}

function stopTelemetryLoop(emitZero = true): void {
  if (telemetryRafId) {
    cancelAnimationFrame(telemetryRafId);
    telemetryRafId = 0;
  }
  if (emitZero && lastTelemetryWasActive) {
    lastTelemetryWasActive = false;
    const idlePayload: AudioTelemetry = {
      bassLevel: 0,
      midLevel: 0,
      highLevel: 0,
      bars: new Array<number>(TELEMETRY_BAR_COUNT).fill(0),
      active: false,
    };
    ipcRenderer.send('ytmusic:audio-telemetry', idlePayload);
  }
}

function computeAudioTelemetry(graph: AudioGraph): AudioTelemetry | null {
  try {
    graph.analyser.getByteFrequencyData(graph.freqData);
  } catch {
    return null;
  }

  const data = graph.freqData;
  const len = data.length;
  if (len === 0) return null;

  // Low bins (~32–125Hz / sub-bass punch)
  const bassRaw =
    (data[0] * 1.15 + (data[1] ?? 0) * 1.0 + (data[2] ?? 0) * 0.65) / (255 * 2.8);
  const bassLevel = Math.max(0, Math.min(1, Math.pow(bassRaw, 0.92)));

  let midSum = 0;
  const midStart = Math.min(3, len);
  const midEnd = Math.min(15, len);
  for (let i = midStart; i < midEnd; i++) midSum += data[i];
  const midLevel =
    midEnd > midStart ? Math.max(0, Math.min(1, midSum / ((midEnd - midStart) * 255))) : 0;

  let highSum = 0;
  const highStart = Math.min(15, len);
  const highEnd = Math.min(58, len);
  for (let i = highStart; i < highEnd; i++) highSum += data[i];
  const highLevel =
    highEnd > highStart
      ? Math.max(0, Math.min(1, highSum / ((highEnd - highStart) * 255)))
      : 0;

  const maxUsefulBin = Math.min(68, len - 1);
  const bars: number[] = new Array<number>(TELEMETRY_BAR_COUNT);
  for (let b = 0; b < TELEMETRY_BAR_COUNT; b++) {
    const t0 = b / TELEMETRY_BAR_COUNT;
    const t1 = (b + 1) / TELEMETRY_BAR_COUNT;
    const idx0 = Math.floor(Math.pow(t0, 1.35) * maxUsefulBin);
    const idx1 = Math.max(idx0 + 1, Math.floor(Math.pow(t1, 1.35) * maxUsefulBin));
    let sum = 0;
    let count = 0;
    for (let k = idx0; k <= Math.min(idx1, maxUsefulBin); k++) {
      sum += data[k];
      count++;
    }
    const avg = count > 0 ? sum / (count * 255) : 0;
    bars[b] = Math.max(0, Math.min(1, Math.round(avg * 1000) / 1000));
  }

  return {
    bassLevel: Math.round(bassLevel * 1000) / 1000,
    midLevel: Math.round(midLevel * 1000) / 1000,
    highLevel: Math.round(highLevel * 1000) / 1000,
    bars,
    active: true,
  };
}

function syncTelemetryLoop(): void {
  if (!telemetryActive || document.hidden) {
    stopTelemetryLoop(true);
    return;
  }

  const video = getVideoElement();
  if (!video || video.paused || video.ended) {
    stopTelemetryLoop(true);
    return;
  }

  const graph = audioGraphs.get(video) ?? ensureAudioGraph(video);
  if (!graph) {
    stopTelemetryLoop(true);
    return;
  }

  if (graph.ctx.state === 'suspended') {
    void graph.ctx.resume().catch(() => undefined);
  }

  if (telemetryRafId) return;

  const tick = (now: number) => {
    telemetryRafId = 0;
    if (!telemetryActive || document.hidden) {
      stopTelemetryLoop(true);
      return;
    }

    const activeVideo = getVideoElement();
    if (!activeVideo || activeVideo.paused || activeVideo.ended) {
      stopTelemetryLoop(true);
      return;
    }

    const activeGraph = audioGraphs.get(activeVideo);
    if (!activeGraph) {
      stopTelemetryLoop(true);
      return;
    }

    if (now - lastTelemetryEmitMs >= TELEMETRY_INTERVAL_MS) {
      lastTelemetryEmitMs = now;
      const payload = computeAudioTelemetry(activeGraph);
      if (payload) {
        lastTelemetryWasActive = true;
        ipcRenderer.send('ytmusic:audio-telemetry', payload);
      }
    }

    telemetryRafId = requestAnimationFrame(tick);
  };

  telemetryRafId = requestAnimationFrame(tick);
}

function extractTrack(): TrackInfo | null {
  const playerBar = document.querySelector('ytmusic-player-bar');
  const video = getVideoElement();

  const titleEl =
    playerBar?.querySelector<HTMLElement>('.title.style-scope.ytmusic-player-bar') ??
    playerBar?.querySelector<HTMLElement>('yt-formatted-string.title');
  const title = titleEl?.textContent?.trim() ?? '';

  if (!title) {
    return null;
  }

  const bylineEl =
    playerBar?.querySelector<HTMLElement>('.byline.style-scope.ytmusic-player-bar') ??
    playerBar?.querySelector<HTMLElement>('yt-formatted-string.byline');

  let artist = '';
  let album = '';

  if (bylineEl) {
    const rawByline = (bylineEl.textContent ?? '').replace(/\s+/g, ' ').trim();
    const segments = rawByline
      .split('•')
      .map((s) => s.trim())
      .filter(Boolean);

    if (segments.length >= 1) {
      artist = segments[0];
    }
    if (segments.length >= 2) {
      const second = segments[1];
      if (!/^\d[\d.,KMB\s]*(views|likes|plays)/i.test(second)) {
        album = second;
      }
    }
  }

  let videoId: string | undefined;
  try {
    const urlObj = new URL(window.location.href);
    videoId = urlObj.searchParams.get('v') ?? undefined;
  } catch {
    videoId = undefined;
  }

  const thumbEl =
    playerBar?.querySelector<HTMLImageElement>('img.image.style-scope.ytmusic-player-bar') ??
    playerBar?.querySelector<HTMLImageElement>('.thumbnail-image-wrapper img');
  const songImageEl = document.querySelector<HTMLImageElement>('ytmusic-player #song-image img');
  const rawThumb =
    upgradeArtworkUrl(thumbEl?.src ?? '') ||
    upgradeArtworkUrl(songImageEl?.src ?? '') ||
    (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '');
  const artworkUrl = rawThumb;
  updateArtworkCssVar(artworkUrl);

  let currentTime = video && Number.isFinite(video.currentTime) ? video.currentTime : 0;
  let duration = video && Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;

  if (duration === 0) {
    const timeInfoText =
      playerBar?.querySelector<HTMLElement>('.time-info')?.textContent ?? '';
    const match = timeInfoText.match(/([\d:]+)\s*\/\s*([\d:]+)/);
    if (match) {
      if (currentTime === 0) currentTime = parseTimeString(match[1]);
      duration = parseTimeString(match[2]);
    }
  }

  const playBtn = playerBar?.querySelector<HTMLElement>('#play-pause-button');
  const ariaLabel = (
    playBtn?.getAttribute('aria-label') ??
    playBtn?.getAttribute('title') ??
    ''
  ).toLowerCase();
  const isPlaying = video
    ? !video.paused && !video.ended
    : ariaLabel.includes('pause');

  const av = getNativeAvToggleState();
  const isVideoVersion =
    av.available && av.mode ? av.mode === 'video' : !currentAudioFocus;

  return {
    title,
    artist,
    album,
    artworkUrl,
    duration,
    currentTime,
    isPlaying,
    ended: video ? video.ended : false,
    volume: video && Number.isFinite(video.volume) ? video.volume : 1,
    isMuted: video ? video.muted : false,
    videoId,
    isVideoVersion,
    hasNativeAvToggle: av.available,
    updatedAt: Date.now(),
  };
}

let lastSignature = '';
let lastEmitMs = 0;

function emitTrack(force = false): void {
  const track = extractTrack();
  maybeAutoSwitchToSong(track);
  const now = Date.now();

  if (!track) {
    if (lastSignature !== 'none') {
      lastSignature = 'none';
      lastEmitMs = now;
      ipcRenderer.send('ytmusic:track-update', null);
    }
    return;
  }

  const signature = `${track.videoId ?? ''}|${track.title}|${track.artist}|${track.album}|${track.artworkUrl}|${track.isPlaying}|${Boolean(track.ended)}|${Math.round(track.duration)}|${Math.round((track.volume ?? 1) * 100)}|${track.isMuted}|${track.isVideoVersion}|${track.hasNativeAvToggle}`;
  const stateChanged = signature !== lastSignature;
  const timeToHeartbeat = now - lastEmitMs >= (track.isPlaying ? 240 : 900);

  if (force || stateChanged || timeToHeartbeat) {
    lastSignature = signature;
    lastEmitMs = now;
    ipcRenderer.send('ytmusic:track-update', track);
  }
}

function executePlaybackCommand(cmd: PlaybackCommand): void {
  const playerBar = document.querySelector('ytmusic-player-bar');
  const video = getVideoElement();

  switch (cmd.type) {
    case 'play-pause': {
      const btn = playerBar?.querySelector<HTMLElement>('#play-pause-button');
      if (btn) {
        btn.click();
      } else if (video) {
        if (video.paused) void video.play();
        else video.pause();
      }
      setTimeout(() => emitTrack(true), 60);
      break;
    }
    case 'play': {
      if (video && video.paused) {
        const btn = playerBar?.querySelector<HTMLElement>('#play-pause-button');
        if (btn) btn.click();
        else void video.play();
        setTimeout(() => emitTrack(true), 60);
      }
      break;
    }
    case 'pause': {
      if (video && !video.paused) {
        const btn = playerBar?.querySelector<HTMLElement>('#play-pause-button');
        if (btn) btn.click();
        else video.pause();
        setTimeout(() => emitTrack(true), 60);
      }
      break;
    }
    case 'next': {
      const btn =
        playerBar?.querySelector<HTMLElement>('.next-button') ??
        document.querySelector<HTMLElement>('ytmusic-player-bar tp-yt-paper-icon-button.next-button');
      btn?.click();
      setTimeout(() => emitTrack(true), 120);
      break;
    }
    case 'previous': {
      const btn =
        playerBar?.querySelector<HTMLElement>('.previous-button') ??
        document.querySelector<HTMLElement>('ytmusic-player-bar tp-yt-paper-icon-button.previous-button');
      btn?.click();
      setTimeout(() => emitTrack(true), 120);
      break;
    }
    case 'seek-to': {
      if (video && Number.isFinite(cmd.seconds)) {
        const trackDur =
          Number.isFinite(video.duration) && video.duration > 0
            ? video.duration
            : extractTrack()?.duration ?? 0;
        const clamped =
          trackDur > 0
            ? Math.max(0, Math.min(cmd.seconds, trackDur))
            : Math.max(0, cmd.seconds);
        video.currentTime = clamped;
        emitTrack(true);
      }
      break;
    }
    case 'seek-by': {
      if (video && Number.isFinite(cmd.delta)) {
        const trackDur =
          Number.isFinite(video.duration) && video.duration > 0
            ? video.duration
            : extractTrack()?.duration ?? 0;
        const current = Number.isFinite(video.currentTime) ? video.currentTime : 0;
        const target = current + cmd.delta;
        const clamped =
          trackDur > 0
            ? Math.max(0, Math.min(target, trackDur))
            : Math.max(0, target);
        video.currentTime = clamped;
        emitTrack(true);
      }
      break;
    }
    case 'set-volume': {
      if (video && Number.isFinite(cmd.volume)) {
        const clamped = Math.max(0, Math.min(1, cmd.volume));
        video.volume = clamped;
        if (clamped > 0 && video.muted) {
          video.muted = false;
        }
        emitTrack(true);
      }
      break;
    }
    case 'adjust-volume': {
      if (video && Number.isFinite(cmd.delta)) {
        const nextVol = Math.max(0, Math.min(1, video.volume + cmd.delta));
        video.volume = nextVol;
        if (nextVol > 0 && video.muted) {
          video.muted = false;
        }
        emitTrack(true);
      }
      break;
    }
    case 'set-muted': {
      if (video) {
        video.muted = typeof cmd.muted === 'boolean' ? cmd.muted : !video.muted;
        emitTrack(true);
      }
      break;
    }
  }
}

let boundVideo: HTMLVideoElement | null = null;

function attachObservers(): void {
  const video = getVideoElement();
  if (video && video !== boundVideo) {
    boundVideo = video;
    eqFailedForElement = false;
    const onStateEvent = () => emitTrack(true);
    video.addEventListener('play', () => {
      applyEqualizerToMedia();
      if (selectedAudioDeviceId && selectedAudioDeviceId !== 'default') {
        void applyOutputDeviceRouting(selectedAudioDeviceId);
      }
      syncTelemetryLoop();
      emitTrack(true);
    });
    video.addEventListener('pause', () => {
      syncTelemetryLoop();
      onStateEvent();
    });
    video.addEventListener('seeked', onStateEvent);
    video.addEventListener('loadedmetadata', () => {
      applyEqualizerToMedia();
      if (selectedAudioDeviceId && selectedAudioDeviceId !== 'default') {
        void applyOutputDeviceRouting(selectedAudioDeviceId);
      }
      syncTelemetryLoop();
      emitTrack(true);
    });
    video.addEventListener('durationchange', onStateEvent);
    video.addEventListener('ended', () => {
      syncTelemetryLoop();
      onStateEvent();
    });
    video.addEventListener('volumechange', onStateEvent);
    applyEqualizerToMedia();
    syncTelemetryLoop();
    if (selectedAudioDeviceId && selectedAudioDeviceId !== 'default') {
      void applyOutputDeviceRouting(selectedAudioDeviceId);
    }
  }
}

function injectPulseStyles(): void {
  if (!document.head || document.getElementById('pulseyt-ytm-injected-style')) return;
  const style = document.createElement('style');
  style.id = 'pulseyt-ytm-injected-style';
  style.textContent = `
    html:not(.pulseyt-show-raw-yt-lyrics) ytmusic-section-list-renderer[page-type="MUSIC_PAGE_TYPE_TRACK_LYRICS"] ytmusic-description-shelf-renderer,
    html:not(.pulseyt-show-raw-yt-lyrics) ytmusic-section-list-renderer[page-type="MUSIC_PAGE_TYPE_TRACK_LYRICS"] ytmusic-message-renderer {
      display: none !important;
    }

    .pulseyt-lyrics-placeholder {
      margin: 24px 16px;
      padding: 20px 18px;
      border-radius: 14px;
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid rgba(255, 255, 255, 0.12);
      color: #f5f5f7;
      text-align: center;
      font-family: 'Segoe UI', Roboto, sans-serif;
    }
    .pulseyt-lyrics-placeholder h3 {
      margin: 0 0 6px;
      font-size: 15px;
      font-weight: 600;
    }
    .pulseyt-lyrics-placeholder p {
      margin: 0 0 14px;
      font-size: 12.5px;
      line-height: 1.45;
      color: rgba(255, 255, 255, 0.65);
    }
    .pulseyt-lyrics-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      justify-content: center;
    }
    .pulseyt-lyrics-btn-primary {
      height: 34px;
      padding: 0 16px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.24);
      background: rgba(255, 255, 255, 0.14);
      color: #fff;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .pulseyt-lyrics-btn-primary:hover {
      background: rgba(255, 255, 255, 0.24);
    }
    .pulseyt-lyrics-btn-secondary {
      height: 34px;
      padding: 0 14px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      background: transparent;
      color: rgba(255, 255, 255, 0.72);
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }
    .pulseyt-lyrics-btn-secondary:hover {
      background: rgba(255, 255, 255, 0.08);
      color: #fff;
    }

    .pulseyt-cover-overlay {
      display: none;
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: contain;
      background: #0c0c10;
      border-radius: 12px;
      pointer-events: none;
      z-index: 15;
    }

    html.pulseyt-audio-focus.pulseyt-cover-ready ytmusic-player #song-video {
      position: relative !important;
    }
    html.pulseyt-audio-focus.pulseyt-cover-ready ytmusic-player #song-video .pulseyt-cover-overlay {
      display: block !important;
    }
    html.pulseyt-audio-focus.pulseyt-cover-ready #movie_player video.html5-main-video {
      opacity: 0 !important;
      pointer-events: none !important;
    }

    html:not(.pulseyt-audio-focus) ytmusic-player #song-video,
    html:not(.pulseyt-audio-focus) ytmusic-player #song-video .html5-video-container,
    html:not(.pulseyt-audio-focus) #movie_player video.html5-main-video {
      opacity: 1 !important;
      visibility: visible !important;
    }
    html:not(.pulseyt-audio-focus) ytmusic-player #song-video .pulseyt-cover-overlay {
      display: none !important;
    }

    ytmusic-nav-bar .left-content ytmusic-logo,
    ytmusic-nav-bar .left-content a.ytmusic-nav-bar img,
    ytmusic-nav-bar .left-content a.ytmusic-nav-bar picture,
    ytmusic-nav-bar .left-content a.ytmusic-nav-bar svg:not(.pulseyt-nav-logo-svg),
    ytmusic-nav-bar .left-content .logo {
      display: none !important;
    }

    ytmusic-nav-bar .left-content a.ytmusic-nav-bar,
    ytmusic-nav-bar .left-content a[href="/"] {
      display: inline-flex !important;
      align-items: center !important;
      text-decoration: none !important;
    }

    .pulseyt-nav-brand {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 4px 10px 4px 4px;
      border-radius: 9px;
      color: #f5f5f7;
      font-family: 'Segoe UI Variable', 'Segoe UI', Roboto, sans-serif;
      font-size: 15px;
      font-weight: 700;
      letter-spacing: -0.02em;
      line-height: 1;
      white-space: nowrap;
      user-select: none;
      transition: background-color 0.15s ease;
    }

    .pulseyt-nav-brand:hover {
      background: rgba(255, 255, 255, 0.08);
    }

    .pulseyt-nav-logo-badge {
      width: 24px;
      height: 24px;
      border-radius: 7px;
      background: rgba(255, 255, 255, 0.12);
      border: 1px solid rgba(255, 255, 255, 0.22);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      flex-shrink: 0;
    }

    .pulseyt-nav-logo-svg {
      width: 14px;
      height: 14px;
      display: block;
    }

    .pulseyt-seek-btn {
      width: 34px;
      height: 34px;
      margin: 0 2px;
      padding: 0;
      border: none;
      border-radius: 50%;
      background: transparent;
      color: rgba(255, 255, 255, 0.86);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      vertical-align: middle;
      transition: background-color 0.15s ease, color 0.15s ease, transform 0.12s ease;
    }
    .pulseyt-seek-btn:hover {
      background: rgba(255, 255, 255, 0.1);
      color: #ffffff;
    }
    .pulseyt-seek-btn:active {
      transform: scale(0.92);
    }
    .pulseyt-seek-btn svg {
      width: 20px;
      height: 20px;
      display: block;
      pointer-events: none;
    }
  `;
  document.head.appendChild(style);
}

function createSeekButton(direction: 'back' | 'forward'): HTMLButtonElement {
  const isBack = direction === 'back';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `pulseyt-seek-btn ${isBack ? 'pulseyt-seek-btn--back' : 'pulseyt-seek-btn--forward'}`;
  btn.title = isBack ? 'Seek backward 10 seconds' : 'Seek forward 10 seconds';
  btn.setAttribute('aria-label', isBack ? 'Seek backward 10 seconds' : 'Seek forward 10 seconds');

  const svgNs = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNs, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');

  const arc = document.createElementNS(svgNs, 'path');
  arc.setAttribute(
    'd',
    isBack
      ? 'M3 12a9 9 0 1 0 3-6.7L3 8'
      : 'M21 12a9 9 0 1 1-3-6.7L21 8'
  );
  arc.setAttribute('stroke', 'currentColor');
  arc.setAttribute('stroke-width', '1.85');
  arc.setAttribute('stroke-linecap', 'round');
  arc.setAttribute('stroke-linejoin', 'round');

  const arrow = document.createElementNS(svgNs, 'path');
  arrow.setAttribute('d', isBack ? 'M3 3v5h5' : 'M21 3v5h-5');
  arrow.setAttribute('stroke', 'currentColor');
  arrow.setAttribute('stroke-width', '1.85');
  arrow.setAttribute('stroke-linecap', 'round');
  arrow.setAttribute('stroke-linejoin', 'round');

  const label = document.createElementNS(svgNs, 'text');
  label.setAttribute('x', '12');
  label.setAttribute('y', '15');
  label.setAttribute('text-anchor', 'middle');
  label.setAttribute('fill', 'currentColor');
  label.setAttribute('font-size', '7.6');
  label.setAttribute('font-weight', '700');
  label.setAttribute('font-family', 'Segoe UI, Roboto, sans-serif');
  label.textContent = '10';

  svg.appendChild(arc);
  svg.appendChild(arrow);
  svg.appendChild(label);
  btn.appendChild(svg);

  btn.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    executePlaybackCommand({ type: 'seek-by', delta: isBack ? -10 : 10 });
  });

  return btn;
}

function syncPlayerBarSeekControls(): void {
  const playerBar = document.querySelector('ytmusic-player-bar');
  const playBtn = playerBar?.querySelector<HTMLElement>('#play-pause-button');
  const container = playBtn?.parentElement;
  if (!playBtn || !container) return;

  const existingBack = container.querySelector<HTMLButtonElement>('.pulseyt-seek-btn--back');
  const existingForward = container.querySelector<HTMLButtonElement>('.pulseyt-seek-btn--forward');

  if (!existingBack) {
    container.insertBefore(createSeekButton('back'), playBtn);
  } else if (existingBack.nextElementSibling !== playBtn) {
    container.insertBefore(existingBack, playBtn);
  }

  if (!existingForward) {
    container.insertBefore(createSeekButton('forward'), playBtn.nextSibling);
  } else if (existingForward.previousElementSibling !== playBtn) {
    container.insertBefore(existingForward, playBtn.nextSibling);
  }
}

function createPulseNavBrand(): HTMLSpanElement {
  const brand = document.createElement('span');
  brand.className = 'pulseyt-nav-brand';

  const badge = document.createElement('span');
  badge.className = 'pulseyt-nav-logo-badge';

  const svgNs = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNs, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('pulseyt-nav-logo-svg');

  const outerRing = document.createElementNS(svgNs, 'circle');
  outerRing.setAttribute('cx', '12');
  outerRing.setAttribute('cy', '12');
  outerRing.setAttribute('r', '9.2');
  outerRing.setAttribute('stroke', 'currentColor');
  outerRing.setAttribute('stroke-width', '2');

  const centerDot = document.createElementNS(svgNs, 'circle');
  centerDot.setAttribute('cx', '12');
  centerDot.setAttribute('cy', '12');
  centerDot.setAttribute('r', '2.5');
  centerDot.setAttribute('fill', 'currentColor');

  const arc = document.createElementNS(svgNs, 'path');
  arc.setAttribute('d', 'M12 6.2a5.8 5.8 0 0 1 5.8 5.8');
  arc.setAttribute('stroke', 'currentColor');
  arc.setAttribute('stroke-width', '1.8');
  arc.setAttribute('stroke-linecap', 'round');

  svg.appendChild(outerRing);
  svg.appendChild(centerDot);
  svg.appendChild(arc);
  badge.appendChild(svg);

  const label = document.createElement('span');
  label.textContent = 'PulseYT';

  brand.appendChild(badge);
  brand.appendChild(label);
  return brand;
}

function syncNavBrandReplacement(): void {
  const leftContent = document.querySelector<HTMLElement>('ytmusic-nav-bar .left-content');
  if (!leftContent) return;

  const homeLink =
    leftContent.querySelector<HTMLAnchorElement>('a.ytmusic-nav-bar') ??
    leftContent.querySelector<HTMLAnchorElement>('a[href="/"]');
  if (!homeLink) return;

  // Remove any stray duplicates outside homeLink
  const allBrands = Array.from(leftContent.querySelectorAll<HTMLElement>('.pulseyt-nav-brand'));
  for (const el of allBrands) {
    if (!homeLink.contains(el)) {
      el.remove();
    }
  }

  if (homeLink.querySelector('.pulseyt-nav-brand')) {
    return;
  }

  homeLink.setAttribute('title', 'PulseYT Music Home');
  homeLink.setAttribute('aria-label', 'PulseYT Music Home');
  homeLink.appendChild(createPulseNavBrand());
}

function syncLyricsTabBridge(): void {
  const lyricsSection = document.querySelector<HTMLElement>(
    'ytmusic-section-list-renderer[page-type="MUSIC_PAGE_TYPE_TRACK_LYRICS"]'
  );
  if (!lyricsSection) return;

  if (!lyricsSection.querySelector('.pulseyt-lyrics-placeholder')) {
    const card = document.createElement('div');
    card.className = 'pulseyt-lyrics-placeholder';

    const title = document.createElement('h3');
    title.textContent = 'PulseYT Synced Lyrics';

    const desc = document.createElement('p');
    desc.textContent =
      'Showing PulseYT’s customizable synced lyrics engine instead of static lyrics.';

    const actions = document.createElement('div');
    actions.className = 'pulseyt-lyrics-actions';

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'pulseyt-lyrics-btn-primary';
    openBtn.textContent = 'Open Synced Lyrics';
    openBtn.addEventListener('click', () => {
      ipcRenderer.send('ytmusic:open-lyrics');
    });

    const rawToggleBtn = document.createElement('button');
    rawToggleBtn.type = 'button';
    rawToggleBtn.className = 'pulseyt-lyrics-btn-secondary';
    const updateRawBtnLabel = () => {
      const showingRaw = document.documentElement.classList.contains(
        'pulseyt-show-raw-yt-lyrics'
      );
      rawToggleBtn.textContent = showingRaw
        ? 'Hide raw YT lyrics'
        : 'Show raw YT lyrics';
    };
    updateRawBtnLabel();
    rawToggleBtn.addEventListener('click', () => {
      document.documentElement.classList.toggle('pulseyt-show-raw-yt-lyrics');
      updateRawBtnLabel();
    });

    actions.appendChild(openBtn);
    actions.appendChild(rawToggleBtn);
    card.appendChild(title);
    card.appendChild(desc);
    card.appendChild(actions);
    lyricsSection.prepend(card);
  }
}

const isYouTubeMusicHost =
  window.location.hostname === 'music.youtube.com';

if (isYouTubeMusicHost) {
  ipcRenderer.on('ytmusic:command', (_event, cmd: PlaybackCommand) => {
    executePlaybackCommand(cmd);
  });

  ipcRenderer.on(
    'ytmusic:set-audio-focus',
    (_event, payload: boolean | { enabled: boolean; explicit?: boolean }) => {
      if (typeof payload === 'boolean') {
        applyAudioFocus(payload, true);
      } else if (payload && typeof payload.enabled === 'boolean') {
        applyAudioFocus(payload.enabled, Boolean(payload.explicit));
      }
    }
  );

  ipcRenderer.on('ytmusic:set-equalizer', (_event, eq: EqualizerSettings) => {
    currentEqSettings = eq;
    applyEqualizerToMedia();
  });

  ipcRenderer.on('ytmusic:set-audio-device', (_event, deviceId: string) => {
    selectedAudioDeviceId = deviceId || 'default';
    void applyOutputDeviceRouting(selectedAudioDeviceId);
  });

  ipcRenderer.on('ytmusic:refresh-audio-devices', () => {
    void enumerateOutputDevices(true);
  });

  ipcRenderer.on('ytmusic:set-telemetry-active', (_event, active: boolean) => {
    telemetryActive = Boolean(active);
    if (telemetryActive) {
      applyEqualizerToMedia();
      syncTelemetryLoop();
    } else {
      stopTelemetryLoop(true);
    }
  });

  document.addEventListener('visibilitychange', () => {
    syncTelemetryLoop();
  });

  window.addEventListener('DOMContentLoaded', () => {
    injectPulseStyles();
    applyAudioFocus(currentAudioFocus);

    void ipcRenderer
      .invoke('ytmusic:get-runtime-config')
      .then(
        (cfg: {
          audioFocusEnabled?: boolean;
          audioOutputDeviceId?: string;
          equalizer?: EqualizerSettings;
        }) => {
          if (typeof cfg?.audioFocusEnabled === 'boolean') {
            applyAudioFocus(cfg.audioFocusEnabled);
          }
          if (typeof cfg?.audioOutputDeviceId === 'string') {
            selectedAudioDeviceId = cfg.audioOutputDeviceId || 'default';
            void applyOutputDeviceRouting(selectedAudioDeviceId);
          }
          if (cfg?.equalizer) {
            currentEqSettings = cfg.equalizer;
            applyEqualizerToMedia();
          }
        }
      )
      .catch(() => undefined);

    attachObservers();
    void enumerateOutputDevices(true);

    if (navigator.mediaDevices && typeof navigator.mediaDevices.addEventListener === 'function') {
      navigator.mediaDevices.addEventListener('devicechange', () => {
        void enumerateOutputDevices(true);
      });
    }

    if (document.body) {
      const observer = new MutationObserver(() => {
        attachObservers();
        syncNavBrandReplacement();
        syncPlayerBarSeekControls();
        syncLyricsTabBridge();
        emitTrack(false);
      });

      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: [
          'src',
          'aria-label',
          'title',
          'aria-selected',
          'aria-pressed',
          'playback-mode',
          'toggle-disabled',
        ],
      });
    }

    document.addEventListener(
      'click',
      (event) => {
        const target = event.target as HTMLElement | null;

        // Sync if the user manually clicks YouTube Music's native Song/Video toggle
        if (!isProgrammaticAvClick && target) {
          const avState = getNativeAvToggleState();
          if (avState.available) {
            const clickedSong =
              avState.songBtn && (target === avState.songBtn || avState.songBtn.contains(target));
            const clickedVideo =
              avState.videoBtn && (target === avState.videoBtn || avState.videoBtn.contains(target));
            if (clickedVideo) {
              const current = extractTrack();
              if (current?.title) {
                lastAutoSwitchedSongKey = `${current.title.trim().toLowerCase()}::${current.artist.trim().toLowerCase()}`;
              }
              applyAudioFocus(false, false);
              ipcRenderer.send('ytmusic:audio-focus-sync', false);
              window.setTimeout(() => emitTrack(true), 120);
            } else if (clickedSong) {
              applyAudioFocus(true, false);
              ipcRenderer.send('ytmusic:audio-focus-sync', true);
              window.setTimeout(() => emitTrack(true), 120);
            }
          }
        }

        const tab = target?.closest('tp-yt-paper-tab');
        if (!tab) return;
        const inPlayerPage = Boolean(tab.closest('ytmusic-player-page'));
        if (!inPlayerPage) return;

        const label = (tab.textContent ?? '').trim().toLowerCase();
        if (label === 'lyrics') {
          const showingRaw = document.documentElement.classList.contains(
            'pulseyt-show-raw-yt-lyrics'
          );
          ipcRenderer.send('ytmusic:open-lyrics');
          if (!showingRaw) {
            event.preventDefault();
            event.stopPropagation();
          }
        }
      },
      true
    );

    setInterval(() => {
      attachObservers();
      syncNavBrandReplacement();
      syncPlayerBarSeekControls();
      emitTrack(false);
    }, 250);

    syncNavBrandReplacement();
    syncPlayerBarSeekControls();
    syncLyricsTabBridge();
    emitTrack(true);
  });
}
