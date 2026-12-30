/**
 * PulseYT Music — Audio Output Picker & 10-Band Equalizer UI
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import React from 'react';
import {
  CheckCircle2,
  CircleAlert,
  RefreshCw,
  RotateCcw,
  Sliders,
  Volume2,
  X,
} from 'lucide-react';
import {
  AudioOutputDevice,
  EqPresetId,
  EqualizerSettings,
  EqualizerStatus,
} from '../shared/types';

interface EqualizerDrawerProps {
  equalizer: EqualizerSettings;
  status: EqualizerStatus;
  outputDevices: AudioOutputDevice[];
  selectedDeviceId: string;
  onSelectDevice: (deviceId: string) => void;
  onRefreshDevices: () => void;
  onChange: (next: EqualizerSettings) => void;
  onClose: () => void;
}

const BAND_LABELS = ['32', '64', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];

export interface PresetDefinition {
  id: Exclude<EqPresetId, 'custom'>;
  label: string;
  bands: number[];
  preampDb: number;
  compressorEnabled: boolean;
}

export const EQ_PRESETS: PresetDefinition[] = [
  {
    id: 'flat',
    label: 'Flat',
    bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    preampDb: 0,
    compressorEnabled: false,
  },
  {
    id: 'bass-boost',
    label: 'Bass Boost',
    bands: [6, 5, 4, 2, 0, 0, 0, 0, 0, 0],
    preampDb: -1,
    compressorEnabled: false,
  },
  {
    id: 'vocal-clarity',
    label: 'Crisp / Vocal',
    bands: [-2, -1, 0, 1, 2, 2, 4, 5, 3, 1],
    preampDb: 0,
    compressorEnabled: false,
  },
  {
    id: 'pop',
    label: 'Pop',
    bands: [-1, 1, 3, 3, 1, -1, 1, 3, 3, 2],
    preampDb: 0,
    compressorEnabled: false,
  },
  {
    id: 'rock',
    label: 'Rock',
    bands: [4, 3, 1, -1, -2, 0, 2, 4, 4, 3],
    preampDb: 0,
    compressorEnabled: false,
  },
  {
    id: 'lofi-warm',
    label: 'Lo-Fi / Warm',
    bands: [2, 3, 2, 1, 1, 0, -2, -4, -6, -7],
    preampDb: 0,
    compressorEnabled: false,
  },
  {
    id: 'late-night',
    label: 'Late Night',
    bands: [1, 2, 1, 0, 0, 1, 1, -1, -3, -4],
    preampDb: 1,
    compressorEnabled: true,
  },
];

export const EqualizerDrawer: React.FC<EqualizerDrawerProps> = ({
  equalizer,
  status,
  outputDevices,
  selectedDeviceId,
  onSelectDevice,
  onRefreshDevices,
  onChange,
  onClose,
}) => {
  const handleSelectPreset = (preset: PresetDefinition) => {
    onChange({
      ...equalizer,
      enabled: preset.id === 'flat' ? equalizer.enabled : true,
      preset: preset.id,
      bands: [...preset.bands],
      preampDb: preset.preampDb,
      compressorEnabled: preset.compressorEnabled,
    });
  };

  const handleBandChange = (index: number, value: number) => {
    const nextBands = [...equalizer.bands];
    nextBands[index] = value;
    onChange({
      ...equalizer,
      preset: 'custom',
      bands: nextBands,
    });
  };

  const handleReset = () => {
    onChange({
      enabled: false,
      preset: 'flat',
      bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      preampDb: 0,
      compressorEnabled: false,
    });
  };

  const statusTone =
    status.state === 'active'
      ? 'status-pill--ok'
      : status.state === 'cors-fallback'
      ? 'status-pill--warn'
      : 'status-pill--neutral';

  return (
    <aside className="settings-drawer" aria-label="Audio Output and Equalizer">
      <div className="settings-header">
        <div>
          <h2 className="settings-title">Audio Output &amp; EQ</h2>
          <p className="settings-subtitle">Playback Device &amp; 10-Band Enhancer</p>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={onClose}
          aria-label="Close Equalizer"
        >
          <X size={16} />
        </button>
      </div>

      <div className="settings-content">
        {/* Audio Output Device Picker */}
        <section className="settings-card">
          <div className="settings-card-head">
            <div className="settings-card-title-row">
              <Volume2 size={16} className="accent-icon" />
              <h3>Audio Output Device</h3>
            </div>
            <button
              type="button"
              className="reset-chip"
              onClick={onRefreshDevices}
              title="Refresh connected audio devices"
            >
              <RefreshCw size={11} />
              <span>Refresh</span>
            </button>
          </div>

          <select
            value={selectedDeviceId}
            onChange={(e) => onSelectDevice(e.target.value)}
            className="select-input"
            aria-label="Select audio output device"
          >
            {outputDevices.map((dev) => (
              <option key={dev.deviceId} value={dev.deviceId}>
                {dev.label}
              </option>
            ))}
          </select>
          <p className="field-hint">
            Switch between speakers, headphones, Bluetooth headsets, or virtual
            audio cables without restarting playback.
          </p>
        </section>

        <section className="settings-card">
          <div className="settings-card-head">
            <div className="settings-card-title-row">
              <Sliders size={16} className="accent-icon" />
              <h3>Master Equalizer</h3>
            </div>
            <div className="eq-head-actions">
              <button
                type="button"
                className="reset-chip"
                onClick={handleReset}
                title="Reset EQ to flat 0 dB and turn off"
              >
                <RotateCcw size={11} />
                <span>Reset</span>
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={equalizer.enabled}
                className={`switch ${equalizer.enabled ? 'switch--on' : ''}`}
                onClick={() =>
                  onChange({ ...equalizer, enabled: !equalizer.enabled })
                }
              >
                <span className="switch-thumb" />
              </button>
            </div>
          </div>

          <div className={`status-pill ${statusTone}`}>
            {status.state === 'active' ? (
              <CheckCircle2 size={13} />
            ) : (
              <CircleAlert size={13} />
            )}
            <span>{status.message}</span>
          </div>
        </section>

        {/* Presets */}
        <section className="settings-card">
          <div className="popover-row">
            <span className="popover-label">Audio Mode Preset</span>
            <span className="popover-value">
              {equalizer.preset === 'custom'
                ? 'Custom'
                : EQ_PRESETS.find((p) => p.id === equalizer.preset)?.label ?? 'Flat'}
            </span>
          </div>
          <div className="eq-preset-grid">
            {EQ_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`eq-preset-pill ${
                  equalizer.preset === preset.id ? 'eq-preset-pill--active' : ''
                }`}
                onClick={() => handleSelectPreset(preset)}
              >
                {preset.label}
              </button>
            ))}
            <span
              className={`eq-preset-pill eq-preset-pill--tag ${
                equalizer.preset === 'custom' ? 'eq-preset-pill--active' : ''
              }`}
            >
              Custom
            </span>
          </div>
        </section>

        {/* 10-Band Vertical Sliders */}
        <section className="settings-card">
          <div className="popover-row">
            <span className="popover-label">10-Band Frequency EQ</span>
            <span className="popover-value">-12 dB to +12 dB</span>
          </div>

          <div className={`eq-sliders-grid ${!equalizer.enabled ? 'eq-sliders-grid--dim' : ''}`}>
            {BAND_LABELS.map((label, idx) => {
              const val = equalizer.bands[idx] ?? 0;
              return (
                <div key={label} className="eq-band-col">
                  <span className="eq-db-readout mono">
                    {val > 0 ? `+${val}` : val}
                  </span>
                  <div className="eq-vslider-wrap">
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={val}
                      onChange={(e) => handleBandChange(idx, Number(e.target.value))}
                      className="eq-vslider"
                      aria-label={`${label} Hz gain`}
                    />
                  </div>
                  <span className="eq-freq-label">{label}</span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Preamp & Compressor */}
        <section className="settings-card">
          <div className="popover-section">
            <div className="popover-row">
              <label htmlFor="eq-preamp-slider" className="popover-label">
                Preamp Gain
              </label>
              <span className="popover-value mono">
                {equalizer.preampDb > 0
                  ? `+${equalizer.preampDb}`
                  : equalizer.preampDb}{' '}
                dB
              </span>
            </div>
            <input
              id="eq-preamp-slider"
              type="range"
              min={-6}
              max={6}
              step={0.5}
              value={equalizer.preampDb}
              onChange={(e) =>
                onChange({
                  ...equalizer,
                  preset: 'custom',
                  preampDb: Number(e.target.value),
                })
              }
              className="range-input"
            />
          </div>

          <div className="popover-toggle-row">
            <div>
              <div className="popover-label">Crispness / Loudness Compressor</div>
              <div className="popover-hint">
                Gently balances quiet and loud passages without clipping
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={equalizer.compressorEnabled}
              className={`switch ${equalizer.compressorEnabled ? 'switch--on' : ''}`}
              onClick={() =>
                onChange({
                  ...equalizer,
                  preset: 'custom',
                  compressorEnabled: !equalizer.compressorEnabled,
                })
              }
            >
              <span className="switch-thumb" />
            </button>
          </div>
        </section>
      </div>
    </aside>
  );
};
