/**
 * PulseYT Music — Discord Rich Presence Manager
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import { Client } from '@xhayper/discord-rpc';
import { DiscordStatusPayload, TrackInfo } from './types';

type StatusListener = (payload: DiscordStatusPayload) => void;

const CLIENT_ID_REGEX = /^\d{17,21}$/;
const RETRY_INTERVAL_MS = 15_000;

export class DiscordRpcManager {
  private client: Client | null = null;
  private enabled = false;
  private clientId = '';
  private currentTrack: TrackInfo | null = null;
  private status: DiscordStatusPayload = {
    status: 'disabled',
    message: 'Discord Rich Presence is turned off.',
  };
  private retryTimer: NodeJS.Timeout | null = null;
  private isConnecting = false;
  private listeners = new Set<StatusListener>();
  private lastActivityKey = '';

  onStatusChange(listener: StatusListener): () => void {
    this.listeners.add(listener);
    listener(this.status);
    return () => this.listeners.delete(listener);
  }

  getStatus(): DiscordStatusPayload {
    return { ...this.status };
  }

  private setStatus(status: DiscordStatusPayload['status'], message: string): void {
    if (this.status.status === status && this.status.message === message) return;
    this.status = { status, message };
    for (const listener of this.listeners) {
      listener(this.status);
    }
  }

  configure(enabled: boolean, clientId: string): void {
    const cleanId = clientId.trim();
    const configChanged = this.enabled !== enabled || this.clientId !== cleanId;
    this.enabled = enabled;
    this.clientId = cleanId;

    if (!configChanged) return;

    this.clearRetryTimer();
    void this.teardownClient().then(() => {
      if (!this.enabled) {
        this.setStatus('disabled', 'Discord Rich Presence is turned off.');
        return;
      }
      if (!this.clientId) {
        this.setStatus(
          'no-client-id',
          'Paste your Discord Application Client ID in Settings to connect.'
        );
        return;
      }
      if (!CLIENT_ID_REGEX.test(this.clientId)) {
        this.setStatus(
          'invalid-client-id',
          'Client ID should be a 17-21 digit numeric Discord Application ID.'
        );
        return;
      }
      void this.connect();
    });
  }

  updateTrack(track: TrackInfo | null): void {
    this.currentTrack = track;
    if (!this.enabled || !this.client || !this.client.user) return;
    void this.pushActivity();
  }

  private clearRetryTimer(): void {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private scheduleRetry(): void {
    this.clearRetryTimer();
    if (!this.enabled || !CLIENT_ID_REGEX.test(this.clientId)) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.enabled && !this.client && !this.isConnecting) {
        void this.connect();
      }
    }, RETRY_INTERVAL_MS);
  }

  private async teardownClient(): Promise<void> {
    this.lastActivityKey = '';
    const existing = this.client;
    this.client = null;
    if (!existing) return;
    try {
      await existing.user?.clearActivity().catch(() => undefined);
      await existing.destroy().catch(() => undefined);
    } catch {
      // Ignore cleanup errors when Discord is already closed
    }
  }

  private async connect(): Promise<void> {
    if (this.isConnecting || !this.enabled || !CLIENT_ID_REGEX.test(this.clientId)) {
      return;
    }
    this.isConnecting = true;
    this.setStatus('connecting', 'Connecting to local Discord client...');

    const rpc = new Client({ clientId: this.clientId });

    rpc.on('ready', () => {
      if (this.client !== rpc) return;
      this.isConnecting = false;
      this.setStatus('connected', 'Connected to Discord');
      void this.pushActivity();
    });

    rpc.on('disconnected', () => {
      if (this.client !== rpc) return;
      this.client = null;
      this.isConnecting = false;
      this.lastActivityKey = '';
      if (this.enabled) {
        this.setStatus(
          'waiting-for-discord',
          'Discord desktop app not detected. Waiting to reconnect...'
        );
        this.scheduleRetry();
      }
    });

    this.client = rpc;

    try {
      await rpc.login();
    } catch {
      if (this.client === rpc) {
        this.client = null;
      }
      this.isConnecting = false;
      if (this.enabled) {
        this.setStatus(
          'waiting-for-discord',
          'Discord desktop app is closed or unavailable. Will retry automatically.'
        );
        this.scheduleRetry();
      }
    }
  }

  private async pushActivity(): Promise<void> {
    const rpc = this.client;
    if (!rpc || !rpc.user) return;

    const track = this.currentTrack;
    if (!track || !track.title) {
      if (this.lastActivityKey !== 'idle') {
        this.lastActivityKey = 'idle';
        try {
          await rpc.user.clearActivity();
        } catch {
          // Ignore transient IPC errors
        }
      }
      return;
    }

    const details = track.title.slice(0, 128);
    const state = (track.artist ? `by ${track.artist}` : 'YouTube Music').slice(0, 128);
    const artwork =
      track.artworkUrl && track.artworkUrl.startsWith('https://')
        ? track.artworkUrl
        : undefined;

    const bucketedTime = Math.floor(track.currentTime / 5);
    const activityKey = `${details}|${state}|${artwork ?? ''}|${track.isPlaying}|${
      track.isPlaying ? bucketedTime : 'paused'
    }`;

    if (activityKey === this.lastActivityKey) return;
    this.lastActivityKey = activityKey;

    const nowSec = Math.floor(Date.now() / 1000);
    const startTimestamp =
      track.isPlaying && track.currentTime >= 0
        ? nowSec - Math.floor(track.currentTime)
        : undefined;
    const endTimestamp =
      track.isPlaying && track.duration > 0 && startTimestamp !== undefined
        ? startTimestamp + Math.floor(track.duration)
        : undefined;

    try {
      await rpc.user.setActivity({
        type: 2, // Listening
        details,
        state,
        largeImageKey: artwork,
        largeImageText: (track.album || 'PulseYT Music').slice(0, 128),
        smallImageText: track.isPlaying ? 'Playing' : 'Paused',
        startTimestamp,
        endTimestamp,
      });
    } catch {
      // Ignore activity update errors if Discord disconnects mid-call
    }
  }

  async destroy(): Promise<void> {
    this.enabled = false;
    this.clearRetryTimer();
    await this.teardownClient();
  }
}
