/**
 * PulseYT Music — LRCLIB Lyrics Client, Strict LRC Parser & Per-Version Cache
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import { LrclibResult, LyricLine } from '../shared/types';

const LRCLIB_BASE = 'https://lrclib.net/api';
const LYRICS_CACHE_KEY = 'pulseyt:lyrics-cache:v2';
export const LYRICS_OFFSETS_STORAGE_KEY = 'pulseyt:lyrics-offsets:v1';
const MAX_CACHE_ENTRIES = 80;
const MAX_OFFSET_ENTRIES = 200;

export interface TrackLyricsQuery {
  videoId?: string;
  title: string;
  artist: string;
  album?: string;
  duration?: number;
}

interface CachedLyricsEntry {
  key: string;
  result: LrclibResult;
  cachedAt: number;
}

interface StoredOffsetEntry {
  offsetMs: number;
  updatedAt: number;
}

export function makeLyricsVersionKey(track: {
  videoId?: string;
  title?: string;
  artist?: string;
  duration?: number;
}): string {
  const vid = track.videoId?.trim();
  if (vid) {
    return `vid:${vid}`;
  }
  const title = (track.title ?? '').trim().toLowerCase();
  const artist = (track.artist ?? '').trim().toLowerCase();
  if (!title) return '';
  const roundedDur =
    typeof track.duration === 'number' && Number.isFinite(track.duration) && track.duration > 0
      ? Math.round(track.duration)
      : 0;
  return `meta:${artist}::${title}::${roundedDur}`;
}

function readCache(): CachedLyricsEntry[] {
  try {
    const raw = localStorage.getItem(LYRICS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CachedLyricsEntry[]) : [];
  } catch {
    return [];
  }
}

function writeCache(entries: CachedLyricsEntry[]): void {
  try {
    localStorage.setItem(LYRICS_CACHE_KEY, JSON.stringify(entries.slice(0, MAX_CACHE_ENTRIES)));
  } catch {
    // Ignore storage quota errors
  }
}

export function clampSyncOffsetMs(offsetMs: unknown): number {
  if (typeof offsetMs !== 'number' || !Number.isFinite(offsetMs)) return 0;
  return Math.max(-60000, Math.min(60000, Math.round(offsetMs / 100) * 100));
}

function readOffsetsMap(): Record<string, StoredOffsetEntry> {
  try {
    const raw = localStorage.getItem(LYRICS_OFFSETS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, StoredOffsetEntry>)
      : {};
  } catch {
    return {};
  }
}

function writeOffsetsMap(map: Record<string, StoredOffsetEntry>): void {
  try {
    const entries = Object.entries(map)
      .sort((a, b) => (b[1]?.updatedAt ?? 0) - (a[1]?.updatedAt ?? 0))
      .slice(0, MAX_OFFSET_ENTRIES);
    localStorage.setItem(
      LYRICS_OFFSETS_STORAGE_KEY,
      JSON.stringify(Object.fromEntries(entries))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function getSyncOffsetForTrack(
  track: { videoId?: string; title?: string; artist?: string; duration?: number } | null
): number {
  if (!track) return 0;
  const key = makeLyricsVersionKey(track);
  if (!key) return 0;
  const map = readOffsetsMap();
  const hit = map[key];
  if (hit && typeof hit.offsetMs === 'number') {
    return clampSyncOffsetMs(hit.offsetMs);
  }
  return 0;
}

export function setSyncOffsetForTrack(
  track: { videoId?: string; title?: string; artist?: string; duration?: number } | null,
  offsetMs: number
): number {
  const clamped = clampSyncOffsetMs(offsetMs);
  if (!track) return clamped;
  const key = makeLyricsVersionKey(track);
  if (!key) return clamped;
  const map = readOffsetsMap();
  if (clamped === 0) {
    delete map[key];
  } else {
    map[key] = { offsetMs: clamped, updatedAt: Date.now() };
  }
  writeOffsetsMap(map);
  return clamped;
}

export function getCachedLyricsForTrack(query: TrackLyricsQuery): LrclibResult | null {
  if (!query.title.trim()) return null;
  const key = makeLyricsVersionKey(query);
  if (!key) return null;
  const entries = readCache();
  const idx = entries.findIndex((e) => e.key === key);
  if (idx === -1) return null;
  const hit = entries[idx];
  entries.splice(idx, 1);
  entries.unshift({ ...hit, cachedAt: Date.now() });
  writeCache(entries);
  return hit.result;
}

export function setCachedLyricsForTrack(
  query: TrackLyricsQuery,
  result: LrclibResult
): void {
  if (!query.title.trim()) return;
  const key = makeLyricsVersionKey(query);
  if (!key) return;
  const entries = readCache().filter((e) => e.key !== key);
  entries.unshift({ key, result, cachedAt: Date.now() });
  writeCache(entries);
}

export function cleanTrackTitle(title: string, artistHint?: string): string {
  let cleaned = title
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s*\|.*$/g, '')
    .replace(
      /\s*[\(\[](?:official\s*(?:music\s*)?(?:video|audio|lyric\s*video|visualizer|hd|4k)?|full\s*(?:music\s*)?(?:video|audio)|lyric\s*video|lyrics?|audio|visualizer|hd|4k|remastered(?:\s*\d+)?|explicit|clean|slowed(?:\s*\+\s*reverb)?|sped\s*up)[\)\]]/gi,
      ''
    )
    .replace(/\s*[\(\[](?:feat\.?|ft\.?|with)\s+[^\)\]]+[\)\]]/gi, '')
    .replace(/\s+(?:feat\.?|ft\.?)\s+[^-–|(\[]+$/gi, '')
    .replace(/\s*[-–]\s*(?:official\s*(?:music\s*)?(?:video|audio)|lyric\s*video|lyrics?|audio|visualizer)$/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (artistHint) {
    const cleanArt = cleanArtistName(artistHint).toLowerCase();
    const dashParts = cleaned.split(/\s+[-–]\s+/);
    if (dashParts.length === 2 && cleanArt && dashParts[0].toLowerCase().includes(cleanArt)) {
      cleaned = dashParts[1].trim();
    }
  }

  return cleaned || title.trim();
}

export function cleanArtistName(artist: string): string {
  return artist
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .split(/\s*(?:,|&|feat\.?|ft\.?|×|\sx\s)\s*/i)[0]
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/\bVEVO\b/gi, '')
    .replace(/\bOfficial\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseLrc(lrcText: string, trackDuration?: number): LyricLine[] {
  const lines: Array<{ timeMs: number; text: string }> = [];
  const rawLines = lrcText.split(/\r?\n/);
  const timestampRegex = /\[\s*(\d{1,3})\s*:\s*(\d{1,2})(?:\s*[.:]\s*(\d{1,3}))?\s*\]/g;

  for (const rawLine of rawLines) {
    const timestampsMs: number[] = [];
    let match: RegExpExecArray | null;
    timestampRegex.lastIndex = 0;

    while ((match = timestampRegex.exec(rawLine)) !== null) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const fracRaw = match[3] ?? '';
      let fracMs = 0;
      if (fracRaw.length === 1) fracMs = Number(fracRaw) * 100;
      else if (fracRaw.length === 2) fracMs = Number(fracRaw) * 10;
      else if (fracRaw.length >= 3) fracMs = Number(fracRaw.slice(0, 3));

      const totalMs = Math.round((minutes * 60 + seconds) * 1000 + fracMs);
      if (Number.isFinite(totalMs) && totalMs >= 0) {
        timestampsMs.push(totalMs);
      }
    }

    if (timestampsMs.length === 0) continue;

    const text = rawLine.replace(timestampRegex, '').replace(/\s+/g, ' ').trim();
    if (!text) continue;

    for (const timeMs of timestampsMs) {
      lines.push({ timeMs, text });
    }
  }

  // Strictly sort ascending by millisecond timestamp
  lines.sort((a, b) => a.timeMs - b.timeMs);

  const trackDurationMs =
    typeof trackDuration === 'number' && Number.isFinite(trackDuration) && trackDuration > 0
      ? Math.round(trackDuration * 1000)
      : 0;

  return lines.map((line, index) => {
    const next = lines[index + 1];
    const fallbackEndMs =
      trackDurationMs > line.timeMs ? trackDurationMs : line.timeMs + 5000;
    const endTimeMs = next
      ? Math.max(line.timeMs + 250, next.timeMs)
      : fallbackEndMs;
    return {
      id: `${index}-${line.timeMs}`,
      timeMs: line.timeMs,
      endTimeMs,
      time: line.timeMs / 1000,
      endTime: endTimeMs / 1000,
      text: line.text,
    };
  });
}

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  const res = await fetch(url, {
    signal,
    headers: {
      Accept: 'application/json',
    },
  });
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) {
    throw new Error(`LRCLIB error (${res.status})`);
  }
  return (await res.json()) as T;
}

function isTightDurationSynced(
  item: LrclibResult | null,
  targetDuration?: number
): boolean {
  if (!item || !item.syncedLyrics) return false;
  if (!targetDuration || targetDuration <= 0 || !item.duration || item.duration <= 0) {
    return true;
  }
  return Math.abs(item.duration - targetDuration) <= 3;
}

function normalizeCmp(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function pickBestResult(
  results: LrclibResult[],
  targetDuration?: number,
  expectedTitle?: string,
  expectedArtist?: string
): LrclibResult | null {
  if (!results.length) return null;

  const deduped = new Map<number, LrclibResult>();
  for (const item of results) {
    if (item && (item.syncedLyrics || item.plainLyrics || item.instrumental)) {
      deduped.set(item.id, item);
    }
  }

  const normTitle = expectedTitle ? normalizeCmp(cleanTrackTitle(expectedTitle, expectedArtist)) : '';
  const normArtist = expectedArtist ? normalizeCmp(cleanArtistName(expectedArtist)) : '';

  const scored = Array.from(deduped.values())
    .map((item) => {
      let score = 0;
      if (item.syncedLyrics) score += 160;
      else if (item.plainLyrics) score += 35;
      else if (item.instrumental) score += 25;

      // Strong duration match priority (<= 3s preferred heavily)
      if (targetDuration && targetDuration > 0 && item.duration > 0) {
        const diff = Math.abs(item.duration - targetDuration);
        if (diff <= 1.5) score += 120;
        else if (diff <= 3) score += 95;
        else if (diff <= 5) score += 40;
        else if (diff <= 10) score += 10;
        else score -= Math.min(110, diff * 2.2);
        score -= diff * 0.6;
      }

      // Title & artist sanity bonus
      if (normTitle) {
        const itemTitle = normalizeCmp(item.trackName || '');
        if (itemTitle === normTitle) score += 30;
        else if (itemTitle.includes(normTitle) || normTitle.includes(itemTitle)) score += 15;
      }
      if (normArtist) {
        const itemArtist = normalizeCmp(item.artistName || '');
        if (itemArtist === normArtist) score += 25;
        else if (itemArtist.includes(normArtist) || normArtist.includes(itemArtist)) score += 12;
      }

      return { item, score };
    })
    .sort((a, b) => b.score - a.score);

  return scored[0]?.item ?? null;
}

export async function fetchLyricsForTrack(
  track: TrackLyricsQuery,
  signal?: AbortSignal
): Promise<LrclibResult | null> {
  const rawTitle = track.title.replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\u00A0/g, ' ').trim();
  const rawArtist = track.artist.replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\u00A0/g, ' ').trim();
  if (!rawTitle) return null;

  const query: TrackLyricsQuery = {
    videoId: track.videoId,
    title: rawTitle,
    artist: rawArtist,
    album: track.album,
    duration: track.duration,
  };

  const cached = getCachedLyricsForTrack(query);
  if (cached) {
    return cached;
  }

  const cleanedTitle = cleanTrackTitle(rawTitle, rawArtist);
  const cleanedArtist = cleanArtistName(rawArtist);
  const candidates: LrclibResult[] = [];

  // 1. Exact /api/get attempt
  if (rawArtist) {
    const params = new URLSearchParams({
      track_name: rawTitle,
      artist_name: rawArtist,
    });
    if (track.album?.trim()) {
      params.set('album_name', track.album.trim());
    }
    if (track.duration && track.duration > 0) {
      params.set('duration', String(Math.round(track.duration)));
    }

    const exact = await fetchJson<LrclibResult>(`${LRCLIB_BASE}/get?${params.toString()}`, signal);
    if (exact && isTightDurationSynced(exact, track.duration)) {
      setCachedLyricsForTrack(query, exact);
      return exact;
    }
    if (exact && (exact.syncedLyrics || exact.plainLyrics || exact.instrumental)) {
      candidates.push(exact);
    }
  }

  // 2. Cleaned title / artist /api/get attempt
  if (cleanedArtist && (cleanedTitle !== rawTitle || cleanedArtist !== rawArtist)) {
    const cleanParams = new URLSearchParams({
      track_name: cleanedTitle,
      artist_name: cleanedArtist,
    });
    if (track.duration && track.duration > 0) {
      cleanParams.set('duration', String(Math.round(track.duration)));
    }
    const cleanHit = await fetchJson<LrclibResult>(
      `${LRCLIB_BASE}/get?${cleanParams.toString()}`,
      signal
    );
    if (cleanHit && isTightDurationSynced(cleanHit, track.duration)) {
      setCachedLyricsForTrack(query, cleanHit);
      return cleanHit;
    }
    if (cleanHit && (cleanHit.syncedLyrics || cleanHit.plainLyrics || cleanHit.instrumental)) {
      candidates.push(cleanHit);
    }
  }

  // 3. Search by cleaned track_name & artist_name and score by closest duration
  const searchParams = new URLSearchParams({
    track_name: cleanedTitle || rawTitle,
  });
  if (cleanedArtist) {
    searchParams.set('artist_name', cleanedArtist);
  }
  const searchResults = await fetchJson<LrclibResult[]>(
    `${LRCLIB_BASE}/search?${searchParams.toString()}`,
    signal
  );
  if (searchResults?.length) {
    candidates.push(...searchResults);
  }

  const bestSoFar = pickBestResult(candidates, track.duration, rawTitle, rawArtist);
  if (bestSoFar && isTightDurationSynced(bestSoFar, track.duration)) {
    setCachedLyricsForTrack(query, bestSoFar);
    return bestSoFar;
  }

  // 4. Broad q search fallback when no tight-duration synced match was found yet
  const broadQuery = [cleanedTitle || rawTitle, cleanedArtist].filter(Boolean).join(' ');
  const broadResults = await fetchJson<LrclibResult[]>(
    `${LRCLIB_BASE}/search?${new URLSearchParams({ q: broadQuery }).toString()}`,
    signal
  );
  if (broadResults?.length) {
    candidates.push(...broadResults);
  }

  const finalBest = pickBestResult(candidates, track.duration, rawTitle, rawArtist);
  if (finalBest) {
    setCachedLyricsForTrack(query, finalBest);
  }
  return finalBest;
}

export async function searchLyricsManual(
  query: string,
  signal?: AbortSignal
): Promise<LrclibResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const results = await fetchJson<LrclibResult[]>(
    `${LRCLIB_BASE}/search?${new URLSearchParams({ q: trimmed }).toString()}`,
    signal
  );
  return (results ?? []).filter(
    (r) => Boolean(r.syncedLyrics || r.plainLyrics || r.instrumental)
  );
}
