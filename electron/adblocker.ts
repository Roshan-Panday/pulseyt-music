/**
 * PulseYT Music — Optional Ad & Tracker Filter
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import { app, Session } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ElectronBlocker } from '@ghostery/adblocker-electron';

const SAFE_BYPASS_HOSTS = [
  'accounts.google.com',
  'accounts.youtube.com',
  'myaccount.google.com',
  'consent.google.com',
  'consent.youtube.com',
  'oauth2.googleapis.com',
  'play.google.com',
  'apis.google.com',
  'gds.google.com',
  'lrclib.net',
  'yt3.ggpht.com',
  'lh3.googleusercontent.com',
];

function shouldBypassAdblocker(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();

    if (
      SAFE_BYPASS_HOSTS.some((h) => host === h || host.endsWith(`.${h}`)) ||
      /^(accounts|myaccount|consent)\.google\.[a-z.]+$/i.test(host) ||
      host.endsWith('.googlevideo.com') ||
      host.endsWith('.gstatic.com')
    ) {
      return true;
    }

    // Never interfere with core YouTube Music playback, browse, auth, or account APIs
    if (host === 'music.youtube.com' || host === 'www.youtube.com') {
      const p = parsed.pathname;
      if (
        p.startsWith('/youtubei/v1/player') ||
        p.startsWith('/youtubei/v1/next') ||
        p.startsWith('/youtubei/v1/browse') ||
        p.startsWith('/youtubei/v1/search') ||
        p.startsWith('/youtubei/v1/account') ||
        p.startsWith('/youtubei/v1/music') ||
        p.startsWith('/signin') ||
        p === '/'
      ) {
        return true;
      }
    }

    return false;
  } catch {
    return false;
  }
}

export class AdBlockerManager {
  private blocker: ElectronBlocker | null = null;
  private initPromise: Promise<ElectronBlocker | null> | null = null;
  private enabled = false;

  private async ensureBlocker(): Promise<ElectronBlocker | null> {
    if (this.blocker) return this.blocker;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        const cachePath = path.join(app.getPath('userData'), 'adblocker-engine.bin');
        const engine = await ElectronBlocker.fromPrebuiltAdsAndTracking(fetch, {
          path: cachePath,
          read: fs.readFile,
          write: fs.writeFile,
        });

        const baseBeforeRequest = engine.onBeforeRequest.bind(engine);
        engine.onBeforeRequest = (details, callback) => {
          if (shouldBypassAdblocker(details.url)) {
            callback({ cancel: false });
            return;
          }
          baseBeforeRequest(details, callback);
        };

        const baseHeadersReceived = engine.onHeadersReceived.bind(engine);
        engine.onHeadersReceived = (details, callback) => {
          if (shouldBypassAdblocker(details.url)) {
            callback({ cancel: false });
            return;
          }
          baseHeadersReceived(details, callback);
        };

        this.blocker = engine;
        return engine;
      } catch (err) {
        console.warn('[AdBlocker] Failed to initialize adblocker:', err);
        return null;
      } finally {
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  async setEnabled(ytSession: Session, enabled: boolean): Promise<void> {
    this.enabled = enabled;
    if (enabled) {
      const engine = await this.ensureBlocker();
      if (!engine || !this.enabled) return;
      if (!engine.isBlockingEnabled(ytSession)) {
        engine.enableBlockingInSession(ytSession);
        console.log('[AdBlocker] Enabled tracker/ad reduction for persist:ytmusic');
      }
    } else if (this.blocker && this.blocker.isBlockingEnabled(ytSession)) {
      this.blocker.disableBlockingInSession(ytSession);
      console.log('[AdBlocker] Disabled tracker/ad reduction');
    }
  }
}
