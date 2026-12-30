/**
 * PulseYT Music — Cookie-Free YouTube / YT Music Playlist Importer
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import { ImportedPlaylistResult, ImportedPlaylistTrack } from './types';

const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36';

const ALLOWED_YT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);

export function extractYoutubePlaylistId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (/^[A-Za-z0-9_-]{10,128}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(withProto);
    if (!ALLOWED_YT_HOSTS.has(url.hostname.toLowerCase())) {
      return null;
    }
    const listId = url.searchParams.get('list')?.trim() ?? '';
    if (/^[A-Za-z0-9_-]{8,128}$/.test(listId)) {
      return listId;
    }
    return null;
  } catch {
    return null;
  }
}

function readTextField(field: unknown): string {
  if (!field || typeof field !== 'object') return '';
  const obj = field as { simpleText?: unknown; runs?: Array<{ text?: unknown }> };
  if (typeof obj.simpleText === 'string') {
    return obj.simpleText.trim();
  }
  if (Array.isArray(obj.runs)) {
    return obj.runs
      .map((r) => (typeof r?.text === 'string' ? r.text : ''))
      .join('')
      .trim();
  }
  return '';
}

function parseDurationText(str: string): number {
  const parts = str
    .trim()
    .split(':')
    .map((n) => Number(n));
  if (!parts.length || parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function normalizeThumbnail(rawUrl: string, videoId: string): string {
  if (rawUrl) {
    const clean = rawUrl.startsWith('//') ? `https:${rawUrl}` : rawUrl;
    if (clean.startsWith('https://')) {
      return clean;
    }
  }
  return videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '';
}

function extractYtInitialData(html: string): Record<string, unknown> | null {
  const markers = [
    'var ytInitialData = ',
    'window["ytInitialData"] = ',
    'ytInitialData = ',
  ];

  for (const marker of markers) {
    const markerIdx = html.indexOf(marker);
    if (markerIdx === -1) continue;

    const jsonStart = html.indexOf('{', markerIdx + marker.length);
    if (jsonStart === -1) continue;

    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = jsonStart; i < html.length; i++) {
      const ch = html[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (inString) {
        if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;
        if (depth === 0) {
          const slice = html.slice(jsonStart, i + 1);
          try {
            const parsed = JSON.parse(slice);
            return parsed && typeof parsed === 'object'
              ? (parsed as Record<string, unknown>)
              : null;
          } catch {
            break;
          }
        }
      }
    }
  }
  return null;
}

function collectPlaylistData(root: Record<string, unknown>): {
  title: string;
  tracks: ImportedPlaylistTrack[];
  alertMessages: string[];
} {
  let title = '';
  const tracks: ImportedPlaylistTrack[] = [];
  const seenVideoIds = new Set<string>();
  const alertMessages: string[] = [];
  const visited = new Set<unknown>();

  const meta = root.metadata as
    | { playlistMetadataRenderer?: { title?: string } }
    | undefined;
  if (typeof meta?.playlistMetadataRenderer?.title === 'string') {
    title = meta.playlistMetadataRenderer.title.trim();
  }

  const walk = (node: unknown, depth: number): void => {
    if (!node || typeof node !== 'object' || depth > 40 || visited.has(node)) return;
    visited.add(node);

    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
      return;
    }

    const obj = node as Record<string, unknown>;

    if (!title && obj.playlistHeaderRenderer && typeof obj.playlistHeaderRenderer === 'object') {
      const header = obj.playlistHeaderRenderer as { title?: unknown };
      const t = readTextField(header.title);
      if (t) title = t;
    }

    if (obj.alertRenderer && typeof obj.alertRenderer === 'object') {
      const msg = readTextField((obj.alertRenderer as { text?: unknown }).text);
      if (msg) alertMessages.push(msg);
    }

    const renderer =
      (obj.playlistVideoRenderer as Record<string, unknown> | undefined) ??
      (obj.playlistPanelVideoRenderer as Record<string, unknown> | undefined);

    if (renderer && typeof renderer === 'object') {
      const videoId =
        typeof renderer.videoId === 'string' ? renderer.videoId.trim() : '';
      if (videoId && !seenVideoIds.has(videoId)) {
        const trackTitle = readTextField(renderer.title);
        const artist =
          readTextField(renderer.shortBylineText) ||
          readTextField(renderer.longBylineText) ||
          'Unknown Artist';
        const thumbs = (
          renderer.thumbnail as { thumbnails?: Array<{ url?: string }> } | undefined
        )?.thumbnails;
        const bestThumb =
          Array.isArray(thumbs) && thumbs.length > 0
            ? thumbs[thumbs.length - 1]?.url ?? ''
            : '';
        const lenSec = Number(renderer.lengthSeconds);
        const duration =
          Number.isFinite(lenSec) && lenSec > 0
            ? lenSec
            : parseDurationText(readTextField(renderer.lengthText));

        if (trackTitle) {
          seenVideoIds.add(videoId);
          tracks.push({
            videoId,
            title: trackTitle,
            artist: artist.replace(/\s*-\s*Topic$/i, '').trim() || 'Unknown Artist',
            thumbnail: normalizeThumbnail(bestThumb, videoId),
            duration,
          });
        }
      }
    }

    for (const val of Object.values(obj)) {
      if (val && typeof val === 'object') {
        walk(val, depth + 1);
      }
    }
  };

  walk(root, 0);

  if (!title) {
    const micro = root.microformat as
      | { microformatDataRenderer?: { title?: string } }
      | undefined;
    if (typeof micro?.microformatDataRenderer?.title === 'string') {
      title = micro.microformatDataRenderer.title.replace(/\s*-\s*YouTube$/i, '').trim();
    }
  }

  return { title, tracks, alertMessages };
}

export async function importPlaylistFromUrl(
  rawInput: string
): Promise<ImportedPlaylistResult> {
  const playlistId = extractYoutubePlaylistId(rawInput);
  if (!playlistId) {
    return {
      ok: false,
      playlistId: '',
      title: '',
      tracks: [],
      error:
        'Please paste a valid YouTube or YouTube Music playlist URL containing list=...',
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const targetUrl = `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}&hl=en`;
    const res = await fetch(targetUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': CHROME_UA,
        'Accept-Language': 'en-US,en;q=0.9',
        Accept: 'text/html,application/xhtml+xml',
        Cookie: 'SOCS=CAI;',
      },
    });

    if (!res.ok) {
      return {
        ok: false,
        playlistId,
        title: '',
        tracks: [],
        error: `YouTube returned status ${res.status}. Make sure the playlist is Public or Unlisted.`,
      };
    }

    const html = await res.text();
    const initialData = extractYtInitialData(html);
    if (!initialData) {
      return {
        ok: false,
        playlistId,
        title: '',
        tracks: [],
        error:
          'Could not read playlist metadata. Make sure the playlist is Public or Unlisted (not Private).',
      };
    }

    const parsed = collectPlaylistData(initialData);
    if (parsed.tracks.length === 0) {
      const hint = parsed.alertMessages[0];
      return {
        ok: false,
        playlistId,
        title: parsed.title || 'Imported Playlist',
        tracks: [],
        error: hint
          ? `${hint} Try setting the playlist visibility to Public or Unlisted.`
          : 'No playable tracks found. Private or empty playlists cannot be imported without login — use Public or Unlisted.',
      };
    }

    return {
      ok: true,
      playlistId,
      title: parsed.title || `Playlist (${playlistId.slice(0, 8)})`,
      tracks: parsed.tracks,
    };
  } catch (err) {
    const message =
      (err as Error).name === 'AbortError'
        ? 'Timed out while fetching the playlist.'
        : 'Unable to fetch playlist right now. Check your internet connection.';
    return {
      ok: false,
      playlistId,
      title: '',
      tracks: [],
      error: message,
    };
  } finally {
    clearTimeout(timeout);
  }
}
