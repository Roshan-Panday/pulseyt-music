/**
 * PulseYT Music — Local Favorites & Playlists Storage Service
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import { LocalPlaylist, LocalPlaylistTrack, TrackInfo } from '../shared/types';

export const LOCAL_FAVORITES_KEY = 'pulseyt:local-favorites:v1';
export const LOCAL_PLAYLISTS_KEY = 'pulseyt:local-playlists:v1';
export const AUTO_PLAY_LOCAL_KEY = 'pulseyt:auto-play-local-playlist:v1';
export const FAVORITES_PLAYLIST_ID = '__favorites__';

const ALLOWED_YT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);

export function extractPlaylistIdFromInput(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (/^[A-Za-z0-9_-]{10,128}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    if (!ALLOWED_YT_HOSTS.has(parsed.hostname.toLowerCase())) {
      return null;
    }
    const listId = parsed.searchParams.get('list')?.trim() ?? '';
    if (/^[A-Za-z0-9_-]{8,128}$/.test(listId)) {
      return listId;
    }
    return null;
  } catch {
    return null;
  }
}

export function makeTrackKeyId(track: {
  videoId?: string;
  title: string;
  artist: string;
}): string {
  const titleNorm = track.title.trim().toLowerCase();
  const artistNorm = track.artist.trim().toLowerCase();
  if (titleNorm) {
    return `${titleNorm}::${artistNorm}`;
  }
  return track.videoId?.trim() || `${Date.now()}`;
}

export function trackInfoToPlaylistTrack(track: TrackInfo): LocalPlaylistTrack {
  return {
    id: makeTrackKeyId(track),
    videoId: track.videoId,
    title: track.title,
    artist: track.artist || 'Unknown Artist',
    album: track.album || undefined,
    artworkUrl: track.artworkUrl || undefined,
    duration: track.duration > 0 ? track.duration : undefined,
    addedAt: Date.now(),
  };
}

export function loadLocalFavorites(): LocalPlaylistTrack[] {
  try {
    const raw = localStorage.getItem(LOCAL_FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalPlaylistTrack[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalFavorites(items: LocalPlaylistTrack[]): void {
  try {
    localStorage.setItem(LOCAL_FAVORITES_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalPlaylists(): LocalPlaylist[] {
  try {
    const raw = localStorage.getItem(LOCAL_PLAYLISTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as LocalPlaylist[]).filter(
      (p) => p && typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.tracks)
    );
  } catch {
    return [];
  }
}

export function saveLocalPlaylists(playlists: LocalPlaylist[]): void {
  try {
    localStorage.setItem(LOCAL_PLAYLISTS_KEY, JSON.stringify(playlists));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadAutoPlayLocalNext(): boolean {
  try {
    return localStorage.getItem(AUTO_PLAY_LOCAL_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveAutoPlayLocalNext(enabled: boolean): void {
  try {
    localStorage.setItem(AUTO_PLAY_LOCAL_KEY, String(enabled));
  } catch {
    // Ignore storage errors
  }
}

export function createPlaylistId(): string {
  return `pl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function buildExportBundle(
  favorites: LocalPlaylistTrack[],
  playlists: LocalPlaylist[]
): string {
  return JSON.stringify(
    {
      app: 'PulseYT Music',
      version: 1,
      exportedAt: new Date().toISOString(),
      favorites,
      playlists,
    },
    null,
    2
  );
}

export function parseImportedBundle(rawJson: string): {
  favorites: LocalPlaylistTrack[];
  playlists: LocalPlaylist[];
} | null {
  try {
    const parsed = JSON.parse(rawJson) as {
      favorites?: unknown;
      playlists?: unknown;
    };
    if (!parsed || typeof parsed !== 'object') return null;

    const sanitizeTrack = (item: unknown): LocalPlaylistTrack | null => {
      if (!item || typeof item !== 'object') return null;
      const t = item as Partial<LocalPlaylistTrack>;
      if (typeof t.title !== 'string' || !t.title.trim()) return null;
      return {
        id:
          typeof t.id === 'string' && t.id
            ? t.id
            : makeTrackKeyId({
                videoId: typeof t.videoId === 'string' ? t.videoId : undefined,
                title: t.title,
                artist: typeof t.artist === 'string' ? t.artist : '',
              }),
        videoId: typeof t.videoId === 'string' && t.videoId.trim() ? t.videoId.trim() : undefined,
        title: t.title.trim(),
        artist:
          typeof t.artist === 'string' && t.artist.trim()
            ? t.artist.trim()
            : 'Unknown Artist',
        album: typeof t.album === 'string' ? t.album : undefined,
        artworkUrl: typeof t.artworkUrl === 'string' ? t.artworkUrl : undefined,
        duration:
          typeof t.duration === 'number' && Number.isFinite(t.duration) && t.duration > 0
            ? t.duration
            : undefined,
        addedAt: typeof t.addedAt === 'number' ? t.addedAt : Date.now(),
      };
    };

    const favorites = Array.isArray(parsed.favorites)
      ? parsed.favorites.map(sanitizeTrack).filter((t): t is LocalPlaylistTrack => t !== null)
      : [];

    const playlists: LocalPlaylist[] = [];
    if (Array.isArray(parsed.playlists)) {
      for (const pl of parsed.playlists) {
        if (!pl || typeof pl !== 'object') continue;
        const p = pl as Partial<LocalPlaylist>;
        if (typeof p.name !== 'string' || !p.name.trim()) continue;
        const tracks = Array.isArray(p.tracks)
          ? p.tracks.map(sanitizeTrack).filter((t): t is LocalPlaylistTrack => t !== null)
          : [];
        playlists.push({
          id:
            typeof p.id === 'string' && p.id.trim()
              ? p.id.trim()
              : createPlaylistId(),
          name: p.name.trim(),
          sourcePlaylistId:
            typeof p.sourcePlaylistId === 'string' && p.sourcePlaylistId.trim()
              ? p.sourcePlaylistId.trim()
              : undefined,
          createdAt: typeof p.createdAt === 'number' ? p.createdAt : Date.now(),
          updatedAt: Date.now(),
          tracks,
        });
      }
    }

    if (!favorites.length && !playlists.length && !Array.isArray(parsed.playlists)) {
      return null;
    }

    return { favorites, playlists };
  } catch {
    return null;
  }
}

export function buildTrackPlayUrl(track: LocalPlaylistTrack): string {
  if (track.videoId) {
    return `https://music.youtube.com/watch?v=${encodeURIComponent(track.videoId)}`;
  }
  const q = [track.title, track.artist].filter(Boolean).join(' ');
  return `https://music.youtube.com/search?q=${encodeURIComponent(q)}`;
}
