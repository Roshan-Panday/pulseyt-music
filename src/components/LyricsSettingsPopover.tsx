/**
 * PulseYT Music — Lyrics Customization Popover
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import React from 'react';
import {
  AlignCenter,
  AlignLeft,
  Minus,
  Plus,
  RotateCcw,
} from 'lucide-react';
import {
  LyricsBackground,
  LyricsFontFamily,
  LyricsSettings,
} from '../shared/types';

interface LyricsSettingsPopoverProps {
  settings: LyricsSettings;
  onUpdate: (partial: Partial<LyricsSettings>) => void;
  onResetOffset: () => void;
  onClose: () => void;
}

const FONT_FAMILY_OPTIONS: Array<{ id: LyricsFontFamily; label: string }> = [
  { id: 'sans', label: 'Sans' },
  { id: 'geometric', label: 'Modern' },
  { id: 'serif', label: 'Serif' },
  { id: 'mono', label: 'Mono' },
  { id: 'rounded', label: 'Soft' },
];

const COLOR_SWATCHES = [
  { label: 'Pure White', hex: '#ffffff' },
  { label: 'Warm Cream', hex: '#f5e6c8' },
  { label: 'Ice Blue', hex: '#bae6fd' },
  { label: 'Soft Mint', hex: '#bbf7d0' },
  { label: 'Amber Gold', hex: '#fde68a' },
  { label: 'Lavender', hex: '#ddd6fe' },
];

const BG_OPTIONS: Array<{ value: LyricsBackground; label: string }> = [
  { value: 'solid', label: 'Solid Dark' },
  { value: 'artwork-blur', label: 'Art Blur' },
  { value: 'glass', label: 'Clean Glass' },
];

export const LyricsSettingsPopover: React.FC<LyricsSettingsPopoverProps> = ({
  settings,
  onUpdate,
  onResetOffset,
  onClose,
}) => {
  return (
    <div
      className="lyrics-popover"
      role="dialog"
      aria-label="Lyrics customization"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="popover-header">
        <span className="popover-title">Lyrics Appearance</span>
        <button
          type="button"
          className="popover-done-btn"
          onClick={onClose}
        >
          Done
        </button>
      </div>

      {/* Font Size Slider */}
      <div className="popover-section">
        <div className="popover-row">
          <label htmlFor="lyrics-font-slider" className="popover-label">
            Font Size
          </label>
          <span className="popover-value mono">{settings.fontSizePx} px</span>
        </div>
        <input
          id="lyrics-font-slider"
          type="range"
          min={14}
          max={36}
          step={1}
          value={settings.fontSizePx}
          onChange={(e) => onUpdate({ fontSizePx: Number(e.target.value) })}
          className="range-input"
        />
      </div>

      {/* Font Type */}
      <div className="popover-section">
        <span className="popover-label">Font Type</span>
        <div className="segmented-control">
          {FONT_FAMILY_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`seg-btn ${settings.fontFamily === opt.id ? 'seg-btn--active' : ''}`}
              onClick={() => onUpdate({ fontFamily: opt.id })}
              aria-pressed={settings.fontFamily === opt.id}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Lyric Color */}
      <div className="popover-section">
        <div className="popover-row">
          <span className="popover-label">Lyric Color</span>
          <span className="popover-value mono">{settings.textColor.toUpperCase()}</span>
        </div>
        <div className="color-swatch-row">
          {COLOR_SWATCHES.map((swatch) => {
            const active = settings.textColor.toLowerCase() === swatch.hex;
            return (
              <button
                key={swatch.hex}
                type="button"
                className={`color-swatch ${active ? 'color-swatch--active' : ''}`}
                style={{ backgroundColor: swatch.hex }}
                onClick={() => onUpdate({ textColor: swatch.hex })}
                title={swatch.label}
                aria-label={`Set lyric color to ${swatch.label}`}
                aria-pressed={active}
              />
            );
          })}
          <label
            className="color-picker-chip"
            title="Pick custom lyric color"
          >
            <input
              type="color"
              value={settings.textColor}
              onChange={(e) => onUpdate({ textColor: e.target.value })}
              aria-label="Custom lyric color"
              className="color-input-native"
            />
            <span>Custom</span>
          </label>
        </div>
      </div>

      {/* Alignment & Line Spacing */}
      <div className="popover-grid-2">
        <div className="popover-section">
          <span className="popover-label">Alignment</span>
          <div className="segmented-control">
            <button
              type="button"
              className={`seg-btn ${settings.alignment === 'left' ? 'seg-btn--active' : ''}`}
              onClick={() => onUpdate({ alignment: 'left' })}
              aria-pressed={settings.alignment === 'left'}
            >
              <AlignLeft size={13} />
              <span>Left</span>
            </button>
            <button
              type="button"
              className={`seg-btn ${settings.alignment === 'center' ? 'seg-btn--active' : ''}`}
              onClick={() => onUpdate({ alignment: 'center' })}
              aria-pressed={settings.alignment === 'center'}
            >
              <AlignCenter size={13} />
              <span>Center</span>
            </button>
          </div>
        </div>

        <div className="popover-section">
          <span className="popover-label">Line Spacing</span>
          <div className="segmented-control">
            <button
              type="button"
              className={`seg-btn ${settings.lineSpacing === 'cozy' ? 'seg-btn--active' : ''}`}
              onClick={() => onUpdate({ lineSpacing: 'cozy' })}
              aria-pressed={settings.lineSpacing === 'cozy'}
            >
              Cozy
            </button>
            <button
              type="button"
              className={`seg-btn ${settings.lineSpacing === 'spacious' ? 'seg-btn--active' : ''}`}
              onClick={() => onUpdate({ lineSpacing: 'spacious' })}
              aria-pressed={settings.lineSpacing === 'spacious'}
            >
              Spacious
            </button>
          </div>
        </div>
      </div>

      {/* Background Style */}
      <div className="popover-section">
        <span className="popover-label">Background Style</span>
        <div className="segmented-control">
          {BG_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`seg-btn ${settings.backgroundStyle === opt.value ? 'seg-btn--active' : ''}`}
              onClick={() => onUpdate({ backgroundStyle: opt.value })}
              aria-pressed={settings.backgroundStyle === opt.value}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Blur Inactive Lines Toggle */}
      <div className="popover-toggle-row">
        <div>
          <div className="popover-label">Blur Inactive Lines</div>
          <div className="popover-hint">Softly defocus surrounding lines</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.blurInactiveLines}
          className={`switch ${settings.blurInactiveLines ? 'switch--on' : ''}`}
          onClick={() => onUpdate({ blurInactiveLines: !settings.blurInactiveLines })}
        >
          <span className="switch-thumb" />
        </button>
      </div>

      {/* Sync Offset */}
      <div className="popover-section">
        <div className="popover-row">
          <span className="popover-label">Sync Offset</span>
          <div className="offset-actions">
            <span className="popover-value mono">
              {settings.syncOffsetMs > 0 ? `+${settings.syncOffsetMs}` : settings.syncOffsetMs} ms
            </span>
            <button
              type="button"
              className="reset-chip"
              onClick={onResetOffset}
              disabled={settings.syncOffsetMs === 0}
              title="Reset sync offset to 0ms"
            >
              <RotateCcw size={11} />
              <span>Reset</span>
            </button>
          </div>
        </div>

        <div className="offset-controls">
          <button
            type="button"
            className="offset-step-btn"
            onClick={() => onUpdate({ syncOffsetMs: settings.syncOffsetMs - 100 })}
            disabled={settings.syncOffsetMs <= -60000}
            aria-label="Decrease offset by 100ms"
          >
            <Minus size={13} />
          </button>
          <input
            type="range"
            min={-60000}
            max={60000}
            step={100}
            value={settings.syncOffsetMs}
            onChange={(e) => onUpdate({ syncOffsetMs: Number(e.target.value) })}
            className="range-input"
            aria-label="Sync offset milliseconds"
          />
          <button
            type="button"
            className="offset-step-btn"
            onClick={() => onUpdate({ syncOffsetMs: settings.syncOffsetMs + 100 })}
            disabled={settings.syncOffsetMs >= 60000}
            aria-label="Increase offset by 100ms"
          >
            <Plus size={13} />
          </button>
        </div>
        <div className="offset-quick-row">
          {[-5000, -500, 500, 5000].map((delta) => (
            <button
              key={delta}
              type="button"
              className="reset-chip"
              onClick={() => onUpdate({ syncOffsetMs: settings.syncOffsetMs + delta })}
              disabled={
                delta < 0
                  ? settings.syncOffsetMs <= -60000
                  : settings.syncOffsetMs >= 60000
              }
            >
              {delta > 0 ? `+${delta / 1000}s` : `${delta / 1000}s`}
            </button>
          ))}
        </div>
        <div className="popover-hint">
          Range ±60s. Positive shifts lyrics earlier; negative delays lyrics.
        </div>
      </div>
    </div>
  );
};
