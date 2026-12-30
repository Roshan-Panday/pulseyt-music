/**
 * PulseYT Music — Settings Drawer
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CircleAlert,
  ExternalLink,
  Gamepad2,
  Headphones,
  Info,
  KeyRound,
  Monitor,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import {
  AppSettings,
  AudioOutputDevice,
  DiscordStatusPayload,
  SleepTimerStatus,
  VisualEffectsSettings,
  VisualizerStyle,
} from '../shared/types';

interface SettingsDrawerProps {
  settings: AppSettings;
  visualEffects: VisualEffectsSettings;
  discordStatus: DiscordStatusPayload;
  sleepTimer: SleepTimerStatus;
  outputDevices: AudioOutputDevice[];
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onUpdateVisualEffects: (partial: Partial<VisualEffectsSettings>) => void;
  onSelectDevice: (deviceId: string) => void;
  onRefreshDevices: () => void;
  onSetSleepTimer: (minutes: number) => Promise<void>;
  onOpenEqualizer: () => void;
  onClose: () => void;
}

const VISUALIZER_STYLES: Array<{ id: VisualizerStyle; label: string }> = [
  { id: 'off', label: 'Off' },
  { id: 'pulse', label: 'Pulse' },
  { id: 'bars', label: 'Bars' },
  { id: 'wave', label: 'Wave' },
];

const SLEEP_OPTIONS = [0, 15, 30, 45, 60];

function formatRemaining(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  settings,
  visualEffects,
  discordStatus,
  sleepTimer,
  outputDevices,
  onUpdateSettings,
  onUpdateVisualEffects,
  onSelectDevice,
  onRefreshDevices,
  onSetSleepTimer,
  onOpenEqualizer,
  onClose,
}) => {
  const [clientIdInput, setClientIdInput] = useState(settings.discordClientId);
  const [savedNotice, setSavedNotice] = useState(false);
  const [clearedAuthMsg, setClearedAuthMsg] = useState('');

  useEffect(() => {
    setClientIdInput(settings.discordClientId);
  }, [settings.discordClientId]);

  const handleSaveClientId = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateSettings({ discordClientId: clientIdInput.trim() });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  const handleClearGoogleCookies = async () => {
    const ok = await window.pulseAPI.clearGoogleAuthCookies();
    setClearedAuthMsg(
      ok
        ? 'Google auth cookies cleared. Click Sign in in YouTube Music.'
        : 'Could not clear cookies right now.'
    );
    setTimeout(() => setClearedAuthMsg(''), 3500);
  };

  const statusTone =
    discordStatus.status === 'connected'
      ? 'status-pill--ok'
      : discordStatus.status === 'invalid-client-id' || discordStatus.status === 'error'
      ? 'status-pill--warn'
      : 'status-pill--neutral';

  return (
    <aside className="settings-drawer" aria-label="App Settings">
      <div className="settings-header">
        <div>
          <h2 className="settings-title">Settings</h2>
          <p className="settings-subtitle">PulseYT Music Preferences</p>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={onClose}
          aria-label="Close Settings"
        >
          <X size={16} />
        </button>
      </div>

      <div className="settings-content">
        {/* Audio Output & Playback */}
        <section className="settings-card">
          <div className="settings-card-title-row">
            <Headphones size={16} className="accent-icon" />
            <h3>Audio &amp; Playback</h3>
          </div>

          <div className="popover-section">
            <div className="popover-row">
              <span className="popover-label">
                <Volume2 size={13} className="inline-icon" /> Audio Output Device
              </span>
              <button
                type="button"
                className="reset-chip"
                onClick={onRefreshDevices}
              >
                <RefreshCw size={11} />
                <span>Refresh</span>
              </button>
            </div>
            <select
              value={settings.audioOutputDeviceId}
              onChange={(e) => onSelectDevice(e.target.value)}
              className="select-input"
              aria-label="Audio output device"
            >
              {outputDevices.map((dev) => (
                <option key={dev.deviceId} value={dev.deviceId}>
                  {dev.label}
                </option>
              ))}
            </select>
          </div>

          <div className="popover-toggle-row">
            <div>
              <div className="popover-label">Audio Cover Mode (Default)</div>
              <div className="popover-hint">
                Defaults to YouTube Music&apos;s Song/Audio version and shows album art. Turn off to switch to Video mode.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.audioFocusEnabled}
              className={`switch ${settings.audioFocusEnabled ? 'switch--on' : ''}`}
              onClick={() =>
                void onUpdateSettings({
                  audioFocusEnabled: !settings.audioFocusEnabled,
                })
              }
            >
              <span className="switch-thumb" />
            </button>
          </div>

          <div className="popover-toggle-row">
            <div>
              <div className="popover-label">10-Band Equalizer &amp; Enhancer</div>
              <div className="popover-hint">
                {settings.equalizer.enabled
                  ? `Active (${settings.equalizer.preset})`
                  : 'Currently bypassed (Flat)'}
              </div>
            </div>
            <button
              type="button"
              className="secondary-btn secondary-btn--compact"
              onClick={onOpenEqualizer}
            >
              <Sliders size={13} />
              <span>Open EQ</span>
            </button>
          </div>
        </section>

        {/* Visual Effects */}
        <section className="settings-card">
          <div className="settings-card-title-row">
            <Sparkles size={16} className="accent-icon" />
            <h3>Visual Effects</h3>
          </div>

          <div className="popover-section">
            <span className="popover-label">Visualizer Style</span>
            <div className="segmented-control" role="radiogroup" aria-label="Visualizer style">
              {VISUALIZER_STYLES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={visualEffects.visualizerStyle === item.id}
                  className={`seg-btn ${
                    visualEffects.visualizerStyle === item.id ? 'seg-btn--active' : ''
                  }`}
                  onClick={() => onUpdateVisualEffects({ visualizerStyle: item.id })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="popover-toggle-row">
            <div>
              <div className="popover-label">Beat-Reactive Ambient Glow</div>
              <div className="popover-hint">
                {visualEffects.performanceMode
                  ? 'Paused while Performance Mode is active'
                  : 'Adapts backdrop colors from cover art and subtly pulses with bass'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={visualEffects.beatGlowEnabled && !visualEffects.performanceMode}
              disabled={visualEffects.performanceMode}
              className={`switch ${
                visualEffects.beatGlowEnabled && !visualEffects.performanceMode
                  ? 'switch--on'
                  : ''
              }`}
              onClick={() =>
                onUpdateVisualEffects({
                  beatGlowEnabled: !visualEffects.beatGlowEnabled,
                })
              }
            >
              <span className="switch-thumb" />
            </button>
          </div>

          <div className="popover-section">
            <div className="popover-row">
              <label htmlFor="beat-intensity-slider" className="popover-label">
                Beat Intensity
              </label>
              <span className="popover-value mono">
                {visualEffects.beatIntensity <= 0.35
                  ? 'Subtle'
                  : visualEffects.beatIntensity >= 0.78
                  ? 'Dynamic'
                  : 'Balanced'}{' '}
                ({Math.round(visualEffects.beatIntensity * 100)}%)
              </span>
            </div>
            <input
              id="beat-intensity-slider"
              type="range"
              min={20}
              max={100}
              step={5}
              value={Math.round(visualEffects.beatIntensity * 100)}
              onChange={(e) =>
                onUpdateVisualEffects({
                  beatIntensity: Number(e.target.value) / 100,
                })
              }
              className="range-input"
            />
            <div className="slider-ticks">
              <span>Subtle</span>
              <span>Dynamic</span>
            </div>
          </div>

          <div className="popover-toggle-row">
            <div>
              <div className="popover-label">Performance Mode</div>
              <div className="popover-hint">
                Disables backdrop blurs, ambient glow, and caps visualizer to ~30 fps for older hardware
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={visualEffects.performanceMode}
              className={`switch ${visualEffects.performanceMode ? 'switch--on' : ''}`}
              onClick={() =>
                onUpdateVisualEffects({
                  performanceMode: !visualEffects.performanceMode,
                })
              }
            >
              <span className="switch-thumb" />
            </button>
          </div>
        </section>

        {/* Sleep Timer */}
        <section className="settings-card">
          <div className="settings-card-head">
            <div className="settings-card-title-row">
              <Moon size={16} className="accent-icon" />
              <h3>Sleep Timer</h3>
            </div>
            {sleepTimer.remainingSeconds > 0 && (
              <span className="popover-value mono">
                {formatRemaining(sleepTimer.remainingSeconds)} left
              </span>
            )}
          </div>
          <p className="settings-desc">
            Automatically pauses playback when the timer finishes.
          </p>
          <div className="segmented-control">
            {SLEEP_OPTIONS.map((mins) => {
              const active =
                mins === 0
                  ? sleepTimer.remainingSeconds === 0
                  : sleepTimer.minutes === mins && sleepTimer.remainingSeconds > 0;
              return (
                <button
                  key={mins}
                  type="button"
                  className={`seg-btn ${active ? 'seg-btn--active' : ''}`}
                  onClick={() => void onSetSleepTimer(mins)}
                >
                  {mins === 0 ? 'Off' : `${mins}m`}
                </button>
              );
            })}
          </div>
        </section>

        {/* Google Sign-In Troubleshooting & Ad Blocker */}
        <section className="settings-card">
          <div className="settings-card-head">
            <div className="settings-card-title-row">
              <ShieldCheck size={16} className="accent-icon" />
              <h3>Reduce Ads &amp; Trackers</h3>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.adBlockerEnabled}
              className={`switch ${settings.adBlockerEnabled ? 'switch--on' : ''}`}
              onClick={() =>
                void onUpdateSettings({
                  adBlockerEnabled: !settings.adBlockerEnabled,
                })
              }
            >
              <span className="switch-thumb" />
            </button>
          </div>
          <p className="settings-desc">
            Optional filter powered by Ghostery Adblocker on the YouTube Music
            session. Google login, playback APIs, and LRCLIB lyrics are always
            whitelisted.
          </p>

          <div className="popover-toggle-row">
            <div>
              <div className="popover-label">Google Sign-In Reset</div>
              <div className="popover-hint">
                Clear only cached accounts.google.com session cookies if login shows a stale error
              </div>
            </div>
            <button
              type="button"
              className="secondary-btn secondary-btn--compact"
              onClick={() => void handleClearGoogleCookies()}
            >
              <KeyRound size={13} />
              <span>Clear Auth</span>
            </button>
          </div>
          {clearedAuthMsg && (
            <div className="status-pill status-pill--neutral">
              <span>{clearedAuthMsg}</span>
            </div>
          )}
        </section>

        {/* Discord Rich Presence */}
        <section className="settings-card">
          <div className="settings-card-head">
            <div className="settings-card-title-row">
              <Gamepad2 size={16} className="accent-icon" />
              <h3>Discord Rich Presence</h3>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.discordRpcEnabled}
              className={`switch ${settings.discordRpcEnabled ? 'switch--on' : ''}`}
              onClick={() =>
                void onUpdateSettings({
                  discordRpcEnabled: !settings.discordRpcEnabled,
                })
              }
            >
              <span className="switch-thumb" />
            </button>
          </div>

          <p className="settings-desc">
            Show your current song, artist, album art, and elapsed time on your
            Discord profile. Works silently even if Discord is closed.
          </p>

          <div className={`status-pill ${statusTone}`}>
            {discordStatus.status === 'connected' ? (
              <CheckCircle2 size={13} />
            ) : (
              <CircleAlert size={13} />
            )}
            <span>{discordStatus.message}</span>
          </div>

          <form onSubmit={(e) => void handleSaveClientId(e)} className="client-id-form">
            <label htmlFor="discord-client-id" className="field-label">
              Discord Application Client ID
            </label>
            <div className="client-id-row">
              <input
                id="discord-client-id"
                type="text"
                inputMode="numeric"
                value={clientIdInput}
                onChange={(e) => setClientIdInput(e.target.value)}
                placeholder="e.g. 1234567890123456789"
                className="text-input mono"
              />
              <button type="submit" className="primary-btn">
                {savedNotice ? 'Saved' : 'Save'}
              </button>
            </div>
            <p className="field-hint">
              Stored locally on your PC only — never committed to Git. Create a
              free app in the{' '}
              <a
                href="https://discord.com/developers/applications"
                target="_blank"
                rel="noreferrer"
                className="inline-link"
              >
                Discord Developer Portal <ExternalLink size={11} />
              </a>{' '}
              and paste its Application ID here.
            </p>
          </form>
        </section>

        {/* System Tray & Mini-Player */}
        <section className="settings-card">
          <div className="settings-card-title-row">
            <Monitor size={16} className="accent-icon" />
            <h3>Windows Tray &amp; Mini-Player</h3>
          </div>

          <div className="settings-toggle-list">
            <div className="popover-toggle-row">
              <div>
                <div className="popover-label">Close to System Tray</div>
                <div className="popover-hint">
                  Keep music playing in background when closing the window
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.closeToTray}
                className={`switch ${settings.closeToTray ? 'switch--on' : ''}`}
                onClick={() =>
                  void onUpdateSettings({ closeToTray: !settings.closeToTray })
                }
              >
                <span className="switch-thumb" />
              </button>
            </div>

            <div className="popover-toggle-row">
              <div>
                <div className="popover-label">Minimize to System Tray</div>
                <div className="popover-hint">
                  Hide taskbar button when minimized
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.minimizeToTray}
                className={`switch ${settings.minimizeToTray ? 'switch--on' : ''}`}
                onClick={() =>
                  void onUpdateSettings({
                    minimizeToTray: !settings.minimizeToTray,
                  })
                }
              >
                <span className="switch-thumb" />
              </button>
            </div>

            <div className="popover-toggle-row">
              <div>
                <div className="popover-label">Auto-Show Mini-Player on Minimize</div>
                <div className="popover-hint">
                  Pop up the translucent mini-player overlay automatically when minimizing
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.autoMiniPlayerOnMinimize}
                className={`switch ${settings.autoMiniPlayerOnMinimize ? 'switch--on' : ''}`}
                onClick={() =>
                  void onUpdateSettings({
                    autoMiniPlayerOnMinimize: !settings.autoMiniPlayerOnMinimize,
                  })
                }
              >
                <span className="switch-thumb" />
              </button>
            </div>

            <div className="popover-toggle-row">
              <div>
                <div className="popover-label">Mini-Player Always on Top</div>
                <div className="popover-hint">
                  Keep floating mini-player above other windows
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.miniPlayerAlwaysOnTop}
                className={`switch ${settings.miniPlayerAlwaysOnTop ? 'switch--on' : ''}`}
                onClick={() =>
                  void onUpdateSettings({
                    miniPlayerAlwaysOnTop: !settings.miniPlayerAlwaysOnTop,
                  })
                }
              >
                <span className="switch-thumb" />
              </button>
            </div>

            <div className="popover-section">
              <div className="popover-row">
                <label htmlFor="mini-opacity-slider" className="popover-label">
                  Mini-Player Opacity
                </label>
                <span className="popover-value mono">
                  {Math.round(settings.miniPlayerOpacity * 100)}%
                </span>
              </div>
              <input
                id="mini-opacity-slider"
                type="range"
                min={20}
                max={100}
                step={5}
                value={Math.round(settings.miniPlayerOpacity * 100)}
                onChange={(e) =>
                  void onUpdateSettings({
                    miniPlayerOpacity: Number(e.target.value) / 100,
                  })
                }
                className="range-input"
              />
            </div>
          </div>
        </section>

        {/* About */}
        <section className="settings-card settings-card--muted">
          <div className="settings-card-title-row">
            <Info size={16} className="accent-icon" />
            <h3>About PulseYT Music</h3>
          </div>
          <p className="settings-desc">
            Open-source Windows desktop client for YouTube Music built with
            Electron WebContentsView, Vite, React, and TypeScript.
          </p>
          <p className="about-meta">
            Version 1.0.0 · MIT License · Unofficial client · Authored by Roshan Panday
          </p>
        </section>
      </div>
    </aside>
  );
};
