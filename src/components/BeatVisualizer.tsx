/**
 * PulseYT Music — Beat-Reactive Canvas Visualizer
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import React, { useEffect, useRef } from 'react';
import { AudioTelemetry, VisualizerStyle } from '../shared/types';
import { AmbientPalette } from '../utils/colorExtractor';

interface BeatVisualizerProps {
  styleMode: VisualizerStyle;
  intensity: number;
  palette: AmbientPalette;
  telemetryRef: React.MutableRefObject<AudioTelemetry>;
  isPlaying: boolean;
  maxFps?: number;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(255, 255, 255, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  // Blend softly toward crisp silver-white so bars/waves stay clean on dark glass
  const mixR = Math.round(r * 0.42 + 232 * 0.58);
  const mixG = Math.round(g * 0.42 + 235 * 0.58);
  const mixB = Math.round(b * 0.42 + 245 * 0.58);
  return `rgba(${mixR}, ${mixG}, ${mixB}, ${alpha})`;
}

export const BeatVisualizer: React.FC<BeatVisualizerProps> = ({
  styleMode,
  intensity,
  palette,
  telemetryRef,
  isPlaying,
  maxFps = 60,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ styleMode, intensity, palette, isPlaying, maxFps });
  propsRef.current = { styleMode, intensity, palette, isPlaying, maxFps };

  useEffect(() => {
    if (styleMode === 'off') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    let width = 0;
    let height = 0;
    let dpr = Math.min(2, window.devicePixelRatio || 1);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const smoothedBars = new Array<number>(28).fill(0);
    let smoothedBass = 0;
    let smoothedMid = 0;
    let phase = 0;
    let rafId = 0;
    let lastTime = performance.now();

    const drawBars = (c1: string, c2: string, alphaBase: number) => {
      const count = smoothedBars.length;
      const horizontalPad = 24;
      const usableW = Math.max(40, width - horizontalPad * 2);
      const slotW = usableW / count;
      const barW = Math.max(2.5, Math.min(6, slotW * 0.52));
      const maxH = Math.min(68, height * 0.24);
      const bottomY = height - 2;

      const grad = ctx.createLinearGradient(0, bottomY - maxH, 0, bottomY);
      grad.addColorStop(0, hexToRgba(c1, alphaBase * 0.95));
      grad.addColorStop(1, hexToRgba(c2, alphaBase * 0.22));
      ctx.fillStyle = grad;

      for (let i = 0; i < count; i++) {
        const val = smoothedBars[i];
        const barH = Math.max(2, val * maxH);
        const x = horizontalPad + i * slotW + (slotW - barW) / 2;
        const y = bottomY - barH;
        const radius = Math.min(barW / 2, barH / 2);

        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, [radius, radius, 1, 1]);
        ctx.fill();
      }
    };

    const drawWave = (c1: string, c2: string, alphaBase: number, gain: number) => {
      const baseY = height - 28;
      const ampMax = Math.min(34, height * 0.14) * (0.45 + gain * 0.65);

      const renderRibbon = (
        freqMul: number,
        phaseOffset: number,
        opacity: number,
        lineWidth: number,
        colorHex: string
      ) => {
        ctx.beginPath();
        const steps = 42;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const x = t * width;
          const binIdx = Math.min(
            smoothedBars.length - 1,
            Math.floor(t * (smoothedBars.length - 1))
          );
          const energy = smoothedBars[binIdx] * 0.72 + smoothedMid * 0.28;
          const envelope = Math.sin(t * Math.PI);
          const wave =
            Math.sin(t * Math.PI * freqMul + phase + phaseOffset) *
            ampMax *
            (0.18 + energy * 1.15) *
            envelope;
          const y = baseY - wave;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = hexToRgba(colorHex, opacity);
        ctx.lineWidth = lineWidth;
        ctx.lineCap = 'round';
        ctx.stroke();
      };

      renderRibbon(3.2, 0, alphaBase * 0.35, 3.2, c2);
      renderRibbon(4.5, 1.35, alphaBase * 0.8, 1.6, c1);
    };

    const drawPulse = (c1: string, c2: string, alphaBase: number, gain: number) => {
      const cx = width * 0.5;
      const cy = height * 0.46;
      const minDim = Math.min(width, height);
      const radius = minDim * (0.34 + smoothedBass * 0.22 * gain);

      const radial = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
      radial.addColorStop(0, hexToRgba(c1, alphaBase * (0.36 + smoothedBass * 0.32)));
      radial.addColorStop(0.55, hexToRgba(c2, alphaBase * 0.14));
      radial.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.fillStyle = radial;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();

      // Crisp subtle concentric ring
      if (smoothedBass > 0.03) {
        ctx.beginPath();
        ctx.arc(cx, cy, radius * 0.58, 0, Math.PI * 2);
        ctx.strokeStyle = hexToRgba(c1, alphaBase * (0.14 + smoothedBass * 0.22));
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    };

    const renderFrame = (now: number) => {
      rafId = 0;
      try {
        const {
          styleMode: activeStyle,
          intensity: activeIntensity,
          palette: activePalette,
          isPlaying: playing,
          maxFps: fpsCap,
        } = propsRef.current;

        if (activeStyle === 'off' || document.hidden) {
          ctx.clearRect(0, 0, width, height);
          return;
        }

        const minIntervalMs = fpsCap > 0 && fpsCap < 60 ? 1000 / fpsCap : 0;
        if (minIntervalMs > 0 && now - lastTime < minIntervalMs - 1) {
          rafId = requestAnimationFrame(renderFrame);
          return;
        }

        const dt = Math.min(0.08, Math.max(0.008, (now - lastTime) / 1000));
        lastTime = now;

        const t = telemetryRef.current;
        const isActive = playing && t.active;
        const gain = 0.45 + activeIntensity * 0.85;
        const lerpRate = Math.min(1, dt * 16);

        const targetBass = isActive ? Math.min(1, t.bassLevel * gain) : 0;
        const targetMid = isActive ? Math.min(1, t.midLevel * gain) : 0;
        smoothedBass += (targetBass - smoothedBass) * lerpRate;
        smoothedMid += (targetMid - smoothedMid) * lerpRate;

        let maxBar = smoothedBass;
        for (let i = 0; i < smoothedBars.length; i++) {
          const raw = isActive ? Math.min(1, (t.bars[i] ?? 0) * gain) : 0;
          smoothedBars[i] += (raw - smoothedBars[i]) * lerpRate;
          if (smoothedBars[i] > maxBar) maxBar = smoothedBars[i];
        }

        phase += dt * (1.8 + smoothedBass * 2.4);

        ctx.clearRect(0, 0, width, height);
        const alphaBase = 0.26 + activeIntensity * 0.34;

        if (activeStyle === 'bars') {
          drawBars(activePalette[0], activePalette[1], alphaBase);
        } else if (activeStyle === 'wave') {
          drawWave(activePalette[0], activePalette[1], alphaBase, activeIntensity);
        } else if (activeStyle === 'pulse') {
          drawPulse(activePalette[0], activePalette[1], alphaBase, activeIntensity);
        }

        // Pause rendering automatically once paused & settled to zero
        if (playing || maxBar > 0.005) {
          rafId = requestAnimationFrame(renderFrame);
        } else {
          ctx.clearRect(0, 0, width, height);
        }
      } catch (err) {
        console.warn('[BeatVisualizer] Render error:', err);
      }
    };

    const startIfNeeded = () => {
      if (rafId || document.hidden || propsRef.current.styleMode === 'off') return;
      lastTime = performance.now();
      rafId = requestAnimationFrame(renderFrame);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (propsRef.current.isPlaying) {
        startIfNeeded();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    startIfNeeded();

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      ro.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [styleMode, isPlaying, telemetryRef]);

  if (styleMode === 'off') return null;

  return (
    <canvas
      ref={canvasRef}
      className="beat-visualizer-canvas"
      aria-hidden="true"
    />
  );
};
