/**
 * PulseYT Music — Manual LRCLIB Search Overlay
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import React, { useEffect, useState } from 'react';
import { Check, Loader2, Search, X } from 'lucide-react';
import { LrclibResult } from '../shared/types';
import { searchLyricsManual } from '../services/lrclib';

interface LyricsSearchPanelProps {
  initialQuery: string;
  selectedId?: number;
  onSelect: (result: LrclibResult) => void;
  onClose: () => void;
}

function formatDuration(seconds: number): string {
  if (!seconds || !Number.isFinite(seconds)) return '--:--';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const LyricsSearchPanel: React.FC<LyricsSearchPanelProps> = ({
  initialQuery,
  selectedId,
  onSelect,
  onClose,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<LrclibResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const runSearch = async (searchTerm: string, signal?: AbortSignal) => {
    const trimmed = searchTerm.trim();
    if (!trimmed) {
      setResults([]);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const hits = await searchLyricsManual(trimmed, signal);
      setResults(hits);
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setError('Could not search LRCLIB right now.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void runSearch(initialQuery, controller.signal);
    return () => controller.abort();
  }, [initialQuery]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(query);
  };

  return (
    <div className="lyrics-search-overlay" role="dialog" aria-label="Search LRCLIB lyrics">
      <div className="lyrics-search-header">
        <div>
          <h3 className="lyrics-search-title">Manual Lyrics Search</h3>
          <p className="lyrics-search-subtitle">Powered by LRCLIB</p>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={onClose}
          aria-label="Close manual search"
        >
          <X size={16} />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="lyrics-search-form">
        <div className="search-input-wrap">
          <Search size={14} className="search-input-icon" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Song title or artist..."
            className="search-input"
            autoFocus
          />
        </div>
        <button type="submit" className="search-submit-btn" disabled={loading}>
          {loading ? <Loader2 size={14} className="spin" /> : 'Search'}
        </button>
      </form>

      <div className="lyrics-search-results">
        {error && <div className="search-empty">{error}</div>}
        {!error && loading && results.length === 0 && (
          <div className="search-empty">
            <Loader2 size={18} className="spin" />
            <span>Searching LRCLIB...</span>
          </div>
        )}
        {!error && !loading && results.length === 0 && (
          <div className="search-empty">No matching lyrics found. Try another query.</div>
        )}
        {results.map((item) => {
          const isSelected = item.id === selectedId;
          return (
            <button
              key={item.id}
              type="button"
              className={`search-result-card ${isSelected ? 'search-result-card--selected' : ''}`}
              onClick={() => onSelect(item)}
            >
              <div className="search-result-main">
                <div className="search-result-track">{item.trackName}</div>
                <div className="search-result-meta">
                  <span>{item.artistName}</span>
                  {item.albumName && <span>• {item.albumName}</span>}
                  <span>• {formatDuration(item.duration)}</span>
                </div>
              </div>
              <div className="search-result-badges">
                {item.syncedLyrics ? (
                  <span className="badge badge--synced">Synced</span>
                ) : item.instrumental ? (
                  <span className="badge">Instrumental</span>
                ) : (
                  <span className="badge">Plain</span>
                )}
                {isSelected && <Check size={14} className="selected-check" />}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
