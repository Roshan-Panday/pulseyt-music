/**
 * PulseYT Music — Local Library, Favorites & YT Playlist Importer
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  ExternalLink,
  Heart,
  Link2,
  ListMusic,
  Loader2,
  Music2,
  Pencil,
  Play,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  buildExportBundle,
  buildTrackPlayUrl,
  createPlaylistId,
  extractPlaylistIdFromInput,
  FAVORITES_PLAYLIST_ID,
  parseImportedBundle,
  trackInfoToPlaylistTrack,
} from '../services/localLibrary';
import { LocalPlaylist, LocalPlaylistTrack, TrackInfo } from '../shared/types';

interface LocalLibraryDrawerProps {
  currentTrack: TrackInfo | null;
  favorites: LocalPlaylistTrack[];
  playlists: LocalPlaylist[];
  selectedPlaylistId: string;
  activeQueuePlaylistId: string | null;
  autoPlayNext: boolean;
  onSelectPlaylist: (id: string) => void;
  onUpdateFavorites: (next: LocalPlaylistTrack[]) => void;
  onUpdatePlaylists: (next: LocalPlaylist[]) => void;
  onToggleAutoPlayNext: (enabled: boolean) => void;
  onPlayTrackFromPlaylist: (playlistId: string, track: LocalPlaylistTrack, index: number) => void;
  onClose: () => void;
}

function formatDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '';
  const whole = Math.floor(sec);
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const LocalLibraryDrawer: React.FC<LocalLibraryDrawerProps> = ({
  currentTrack,
  favorites,
  playlists,
  selectedPlaylistId,
  activeQueuePlaylistId,
  autoPlayNext,
  onSelectPlaylist,
  onUpdateFavorites,
  onUpdatePlaylists,
  onToggleAutoPlayNext,
  onPlayTrackFromPlaylist,
  onClose,
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState('');
  const [urlNotice, setUrlNotice] = useState('');
  const [importing, setImporting] = useState(false);

  const [creatingName, setCreatingName] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isFavoritesSelected = selectedPlaylistId === FAVORITES_PLAYLIST_ID;
  const activePlaylist = isFavoritesSelected
    ? null
    : playlists.find((p) => p.id === selectedPlaylistId) ?? playlists[0] ?? null;

  const displayedTracks: LocalPlaylistTrack[] = isFavoritesSelected
    ? favorites
    : activePlaylist?.tracks ?? [];

  const handleOpenPlaylistInPlayer = () => {
    const listId = extractPlaylistIdFromInput(urlInput);
    if (!listId) {
      setUrlError('Paste a valid YouTube or YT Music playlist URL (with list=...).');
      setUrlNotice('');
      return;
    }
    setUrlError('');
    setUrlNotice('Opened playlist in YouTube Music player.');
    void window.pulseAPI.openYtMusicUrl(
      `https://music.youtube.com/playlist?list=${encodeURIComponent(listId)}`
    );
  };

  const handleImportPlaylistToLocal = async () => {
    const listId = extractPlaylistIdFromInput(urlInput);
    if (!listId) {
      setUrlError('Paste a valid YouTube or YT Music playlist URL (with list=...).');
      setUrlNotice('');
      return;
    }

    setImporting(true);
    setUrlError('');
    setUrlNotice('');

    try {
      const result = await window.pulseAPI.importPlaylistUrl(urlInput);
      if (!result.ok || result.tracks.length === 0) {
        setUrlError(
          result.error ||
            'Could not import tracks. Make sure the playlist is Public or Unlisted (not Private).'
        );
        return;
      }

      const importedTracks: LocalPlaylistTrack[] = result.tracks.map((t) => ({
        id: t.videoId,
        videoId: t.videoId,
        title: t.title,
        artist: t.artist,
        artworkUrl: t.thumbnail || undefined,
        duration: t.duration > 0 ? t.duration : undefined,
        addedAt: Date.now(),
      }));

      const existingIdx = playlists.findIndex(
        (p) => p.sourcePlaylistId === result.playlistId
      );
      const nextId = existingIdx >= 0 ? playlists[existingIdx].id : createPlaylistId();
      const nextPlaylist: LocalPlaylist = {
        id: nextId,
        name: result.title,
        sourcePlaylistId: result.playlistId,
        createdAt:
          existingIdx >= 0 ? playlists[existingIdx].createdAt : Date.now(),
        updatedAt: Date.now(),
        tracks: importedTracks,
      };

      const nextPlaylists =
        existingIdx >= 0
          ? playlists.map((p, i) => (i === existingIdx ? nextPlaylist : p))
          : [nextPlaylist, ...playlists];

      onUpdatePlaylists(nextPlaylists);
      onSelectPlaylist(nextId);
      setUrlInput('');
      setUrlNotice(
        `Saved "${result.title}" (${importedTracks.length} track${importedTracks.length === 1 ? '' : 's'}) locally.`
      );
    } catch {
      setUrlError('Failed to import playlist. Try again or use Open in Player.');
    } finally {
      setImporting(false);
    }
  };

  const handleCreatePlaylist = (e: React.FormEvent) => {
    e.preventDefault();
    const name = creatingName.trim();
    if (!name) return;
    const newPl: LocalPlaylist = {
      id: createPlaylistId(),
      name,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      tracks: [],
    };
    onUpdatePlaylists([newPl, ...playlists]);
    onSelectPlaylist(newPl.id);
    setCreatingName('');
    setShowCreateForm(false);
  };

  const handleCommitRename = (id: string) => {
    const trimmed = renameText.trim();
    if (trimmed) {
      onUpdatePlaylists(
        playlists.map((p) =>
          p.id === id ? { ...p, name: trimmed, updatedAt: Date.now() } : p
        )
      );
    }
    setRenamingId(null);
    setRenameText('');
  };

  const handleDeletePlaylist = (id: string) => {
    const next = playlists.filter((p) => p.id !== id);
    onUpdatePlaylists(next);
    if (selectedPlaylistId === id) {
      onSelectPlaylist(FAVORITES_PLAYLIST_ID);
    }
  };

  const handleMovePlaylist = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= playlists.length) return;
    const copy = [...playlists];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onUpdatePlaylists(copy);
  };

  const handleAddCurrentSong = () => {
    if (!currentTrack?.title) return;
    const item = trackInfoToPlaylistTrack(currentTrack);

    if (isFavoritesSelected || !activePlaylist) {
      const exists = favorites.some(
        (f) =>
          f.id === item.id ||
          (item.videoId && f.videoId === item.videoId)
      );
      if (exists) {
        setUrlNotice(`"${currentTrack.title}" is already in Favorites.`);
        return;
      }
      onUpdateFavorites([item, ...favorites]);
      setUrlNotice(`Added "${currentTrack.title}" to Favorites.`);
      return;
    }

    const exists = activePlaylist.tracks.some(
      (t) =>
        t.id === item.id ||
        (item.videoId && t.videoId === item.videoId)
    );
    if (exists) {
      setUrlNotice(`"${currentTrack.title}" is already in "${activePlaylist.name}".`);
      return;
    }
    onUpdatePlaylists(
      playlists.map((p) =>
        p.id === activePlaylist.id
          ? { ...p, tracks: [item, ...p.tracks], updatedAt: Date.now() }
          : p
      )
    );
    setUrlNotice(`Added "${currentTrack.title}" to "${activePlaylist.name}".`);
  };

  const handleRemoveTrack = (trackIndex: number) => {
    if (isFavoritesSelected) {
      onUpdateFavorites(favorites.filter((_, idx) => idx !== trackIndex));
      return;
    }
    if (!activePlaylist) return;
    onUpdatePlaylists(
      playlists.map((p) =>
        p.id === activePlaylist.id
          ? {
              ...p,
              tracks: p.tracks.filter((_, idx) => idx !== trackIndex),
              updatedAt: Date.now(),
            }
          : p
      )
    );
  };

  const handleMoveTrack = (trackIndex: number, delta: -1 | 1) => {
    const target = trackIndex + delta;
    if (isFavoritesSelected) {
      if (target < 0 || target >= favorites.length) return;
      const copy = [...favorites];
      const [moved] = copy.splice(trackIndex, 1);
      copy.splice(target, 0, moved);
      onUpdateFavorites(copy);
      return;
    }
    if (!activePlaylist) return;
    if (target < 0 || target >= activePlaylist.tracks.length) return;
    const copy = [...activePlaylist.tracks];
    const [moved] = copy.splice(trackIndex, 1);
    copy.splice(target, 0, moved);
    onUpdatePlaylists(
      playlists.map((p) =>
        p.id === activePlaylist.id ? { ...p, tracks: copy, updatedAt: Date.now() } : p
      )
    );
  };

  const handleExportJson = () => {
    const json = buildExportBundle(favorites, playlists);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pulseyt-playlists-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setUrlNotice('Exported local playlists & favorites as JSON.');
  };

  const handleImportJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseImportedBundle(String(reader.result ?? ''));
      if (!parsed) {
        setUrlError('Invalid PulseYT playlist JSON file.');
        return;
      }

      if (parsed.favorites.length > 0) {
        const existingFavKeys = new Set(favorites.map((f) => f.id));
        const mergedFavs = [
          ...favorites,
          ...parsed.favorites.filter((f) => !existingFavKeys.has(f.id)),
        ];
        onUpdateFavorites(mergedFavs);
      }

      if (parsed.playlists.length > 0) {
        const existingIds = new Set(playlists.map((p) => p.id));
        const added = parsed.playlists.map((pl) =>
          existingIds.has(pl.id) ? { ...pl, id: createPlaylistId() } : pl
        );
        onUpdatePlaylists([...added, ...playlists]);
      }

      setUrlError('');
      setUrlNotice(
        `Imported ${parsed.playlists.length} playlist(s) and ${parsed.favorites.length} favorite(s).`
      );
    };
    reader.readAsText(file);
  };

  const activeTargetId = isFavoritesSelected
    ? FAVORITES_PLAYLIST_ID
    : activePlaylist?.id ?? FAVORITES_PLAYLIST_ID;

  return (
    <aside className="settings-drawer" aria-label="Local Library & Playlists">
      <div className="settings-header">
        <div>
          <h2 className="settings-title">Local Library</h2>
          <p className="settings-subtitle">
            Playlists &amp; Favorites (No login needed)
          </p>
        </div>
        <div className="lyrics-header-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={handleExportJson}
            title="Export playlists as JSON"
            aria-label="Export playlists as JSON"
          >
            <Download size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => fileInputRef.current?.click()}
            title="Import playlists from JSON"
            aria-label="Import playlists from JSON"
          >
            <Upload size={15} />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportJsonFile}
            style={{ display: 'none' }}
          />
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close Library"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="settings-content">
        {/* Open / Import YT Playlist URL */}
        <section className="settings-card">
          <div className="settings-card-title-row">
            <Link2 size={15} className="accent-icon" />
            <h3>Open / Import YT Playlist</h3>
          </div>

          <input
            type="text"
            value={urlInput}
            onChange={(e) => {
              setUrlInput(e.target.value);
              if (urlError) setUrlError('');
            }}
            placeholder="Paste YouTube or YT Music playlist URL..."
            className="text-input"
            aria-label="YouTube or YT Music playlist URL"
          />

          <div className="library-url-actions">
            <button
              type="button"
              className="secondary-btn secondary-btn--compact library-flex-btn"
              onClick={handleOpenPlaylistInPlayer}
            >
              <ExternalLink size={13} />
              <span>Open in Player</span>
            </button>
            <button
              type="button"
              className="primary-btn library-flex-btn"
              onClick={() => void handleImportPlaylistToLocal()}
              disabled={importing}
            >
              {importing ? (
                <Loader2 size={13} className="spin" />
              ) : (
                <Download size={13} />
              )}
              <span>{importing ? 'Importing…' : 'Save to Local'}</span>
            </button>
          </div>

          <p className="popover-hint">
            Works with Public &amp; Unlisted playlists (no login needed).
          </p>

          {urlError && (
            <div className="status-pill status-pill--warn">
              <span>{urlError}</span>
            </div>
          )}
          {!urlError && urlNotice && (
            <div className="status-pill status-pill--neutral">
              <span>{urlNotice}</span>
            </div>
          )}
        </section>

        {/* Playlists Selector */}
        <section className="settings-card">
          <div className="settings-card-head">
            <div className="settings-card-title-row">
              <ListMusic size={15} className="accent-icon" />
              <h3>Your Playlists</h3>
            </div>
            <button
              type="button"
              className="reset-chip"
              onClick={() => setShowCreateForm((v) => !v)}
            >
              <Plus size={11} />
              <span>New</span>
            </button>
          </div>

          {showCreateForm && (
            <form onSubmit={handleCreatePlaylist} className="client-id-row">
              <input
                type="text"
                value={creatingName}
                onChange={(e) => setCreatingName(e.target.value)}
                placeholder="Playlist name..."
                className="text-input"
                autoFocus
              />
              <button type="submit" className="primary-btn">
                Create
              </button>
            </form>
          )}

          <div className="library-playlist-list">
            <button
              type="button"
              className={`library-playlist-chip ${
                isFavoritesSelected ? 'library-playlist-chip--active' : ''
              }`}
              onClick={() => onSelectPlaylist(FAVORITES_PLAYLIST_ID)}
            >
              <span className="library-chip-left">
                <Heart size={13} fill={isFavoritesSelected ? 'currentColor' : 'none'} />
                <span>Favorites</span>
              </span>
              <span className="mono library-count">{favorites.length}</span>
            </button>

            {playlists.map((pl, idx) => {
              const selected = !isFavoritesSelected && activePlaylist?.id === pl.id;
              const isRenaming = renamingId === pl.id;
              return (
                <div
                  key={pl.id}
                  className={`library-playlist-row ${
                    selected ? 'library-playlist-row--active' : ''
                  }`}
                >
                  {isRenaming ? (
                    <form
                      className="library-rename-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleCommitRename(pl.id);
                      }}
                    >
                      <input
                        type="text"
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        className="text-input library-rename-input"
                        autoFocus
                      />
                      <button
                        type="submit"
                        className="icon-btn"
                        title="Save name"
                        aria-label="Save playlist name"
                      >
                        <Check size={13} />
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="library-playlist-select"
                        onClick={() => onSelectPlaylist(pl.id)}
                      >
                        <span className="library-playlist-name">{pl.name}</span>
                        <span className="mono library-count">{pl.tracks.length}</span>
                      </button>
                      <div className="library-row-actions">
                        {pl.sourcePlaylistId && (
                          <button
                            type="button"
                            className="icon-btn icon-btn--xs"
                            onClick={() =>
                              void window.pulseAPI.openYtMusicUrl(
                                `https://music.youtube.com/playlist?list=${encodeURIComponent(
                                  pl.sourcePlaylistId!
                                )}`
                              )
                            }
                            title="Open original YT Music playlist"
                            aria-label="Open original YT Music playlist"
                          >
                            <ExternalLink size={11} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="icon-btn icon-btn--xs"
                          onClick={() => handleMovePlaylist(idx, -1)}
                          disabled={idx === 0}
                          title="Move up"
                          aria-label="Move playlist up"
                        >
                          <ArrowUp size={11} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn--xs"
                          onClick={() => handleMovePlaylist(idx, 1)}
                          disabled={idx === playlists.length - 1}
                          title="Move down"
                          aria-label="Move playlist down"
                        >
                          <ArrowDown size={11} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn--xs"
                          onClick={() => {
                            setRenamingId(pl.id);
                            setRenameText(pl.name);
                          }}
                          title="Rename playlist"
                          aria-label="Rename playlist"
                        >
                          <Pencil size={11} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn--xs"
                          onClick={() => handleDeletePlaylist(pl.id)}
                          title="Delete playlist"
                          aria-label="Delete playlist"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Active Playlist Tracks & Auto-Play */}
        <section className="settings-card">
          <div className="settings-card-head">
            <div className="settings-card-title-row">
              <h3>{isFavoritesSelected ? 'Favorites' : activePlaylist?.name || 'Tracks'}</h3>
            </div>
            <button
              type="button"
              className="secondary-btn secondary-btn--compact"
              onClick={handleAddCurrentSong}
              disabled={!currentTrack?.title}
              title={
                currentTrack?.title
                  ? `Add "${currentTrack.title}" to this playlist`
                  : 'Play a song first to add it'
              }
            >
              <Plus size={12} />
              <span>Add Current</span>
            </button>
          </div>

          <div className="popover-toggle-row">
            <div>
              <div className="popover-label">Auto-Play Next in Local Playlist</div>
              <div className="popover-hint">
                Automatically advances to the next saved song when playing from a local playlist
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoPlayNext}
              className={`switch ${autoPlayNext ? 'switch--on' : ''}`}
              onClick={() => onToggleAutoPlayNext(!autoPlayNext)}
            >
              <span className="switch-thumb" />
            </button>
          </div>

          {displayedTracks.length === 0 ? (
            <div className="library-empty">
              <Music2 size={20} />
              <span>
                {isFavoritesSelected
                  ? 'No favorites yet. Click the heart in the Mini-Player or "Add Current" above.'
                  : 'This playlist is empty. Add the current song or import a YouTube playlist URL.'}
              </span>
            </div>
          ) : (
            <div className="library-track-list">
              {displayedTracks.map((item, idx) => {
                const isNowPlaying =
                  Boolean(currentTrack?.title) &&
                  ((item.videoId && currentTrack?.videoId === item.videoId) ||
                    (item.title.toLowerCase() === currentTrack?.title.toLowerCase() &&
                      item.artist.toLowerCase() === (currentTrack?.artist ?? '').toLowerCase()));
                const isQueueActive = activeQueuePlaylistId === activeTargetId && isNowPlaying;

                return (
                  <div
                    key={`${item.id}-${idx}`}
                    className={`library-track-row ${
                      isQueueActive || isNowPlaying ? 'library-track-row--active' : ''
                    }`}
                  >
                    <button
                      type="button"
                      className="library-track-play"
                      onClick={() => {
                        onPlayTrackFromPlaylist(activeTargetId, item, idx);
                        void window.pulseAPI.openYtMusicUrl(buildTrackPlayUrl(item));
                      }}
                      title={`Play ${item.title}`}
                    >
                      {item.artworkUrl ? (
                        <img
                          src={item.artworkUrl}
                          alt=""
                          className="library-track-art"
                        />
                      ) : (
                        <span className="library-track-art library-track-art--empty">
                          <Play size={11} />
                        </span>
                      )}
                      <span className="library-track-meta">
                        <span className="library-track-title">{item.title}</span>
                        <span className="library-track-sub">
                          {item.artist}
                          {item.duration ? ` • ${formatDuration(item.duration)}` : ''}
                        </span>
                      </span>
                    </button>

                    <div className="library-row-actions">
                      <button
                        type="button"
                        className="icon-btn icon-btn--xs"
                        onClick={() => handleMoveTrack(idx, -1)}
                        disabled={idx === 0}
                        title="Move up"
                        aria-label="Move track up"
                      >
                        <ArrowUp size={11} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn--xs"
                        onClick={() => handleMoveTrack(idx, 1)}
                        disabled={idx === displayedTracks.length - 1}
                        title="Move down"
                        aria-label="Move track down"
                      >
                        <ArrowDown size={11} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn--xs"
                        onClick={() => handleRemoveTrack(idx)}
                        title="Remove from playlist"
                        aria-label="Remove from playlist"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
};
