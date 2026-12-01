import React, { useEffect, useRef } from 'react';
import type { BargeInDecision } from '../types/dialogue';

interface InteractiveFieldBgProps {
  isListening: boolean;
  isTtsSpeaking: boolean;
  decision: BargeInDecision;
}

interface Ripple {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  tone: 'copper' | 'steel' | 'ochre';
}

const GRID_BG_STYLE: React.CSSProperties = {
  backgroundImage: [
    'linear-gradient(to right, rgba(130, 122, 106, 0.085) 1px, transparent 1px)',
    'linear-gradient(to bottom, rgba(130, 122, 106, 0.085) 1px, transparent 1px)',
    'linear-gradient(to right, rgba(110, 102, 88, 0.11) 1px, transparent 1px)',
    'linear-gradient(to bottom, rgba(110, 102, 88, 0.11) 1px, transparent 1px)',
  ].join(','),
  backgroundSize: '32px 32px, 32px 32px, 160px 160px, 160px 160px',
};

const InteractiveFieldBgInner: React.FC<InteractiveFieldBgProps> = ({
  isListening,
  isTtsSpeaking,
  decision,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const coordRef = useRef<HTMLSpanElement | null>(null);
  const wakeRef = useRef<(() => void) | null>(null);

  const stateRef = useRef({
    isListening,
    isTtsSpeaking,
    vocalEnergy: decision.features.vocalBandEnergy,
    compressorEnergy: decision.features.compressorBandEnergy,
    isIntentionalBargeIn: decision.isIntentionalBargeIn,
    pointerX: -999,
    pointerY: -999,
    pointerActive: false,
    lastActiveAt: 0,
  });

  stateRef.current.isListening = isListening;
  stateRef.current.isTtsSpeaking = isTtsSpeaking;
  stateRef.current.vocalEnergy = decision.features.vocalBandEnergy;
  stateRef.current.compressorEnergy = decision.features.compressorBandEnergy;
  stateRef.current.isIntentionalBargeIn = decision.isIntentionalBargeIn;

  const ripplesRef = useRef<Ripple[]>([]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (decision.isIntentionalBargeIn) {
      ripplesRef.current.push({
        x: window.innerWidth * 0.35,
        y: 180,
        radius: 14,
        alpha: 0.34,
        tone: 'copper',
      });
    } else if (decision.features.compressorBandEnergy > 0.35) {
      ripplesRef.current.push({
        x: window.innerWidth * 0.5,
        y: 260,
        radius: 18,
        alpha: 0.26,
        tone: 'ochre',
      });
    }
    stateRef.current.lastActiveAt = performance.now();
    wakeRef.current?.();
  }, [decision.timestamp, decision.isIntentionalBargeIn, decision.features.compressorBandEnergy]);

  useEffect(() => {
    if (isListening || isTtsSpeaking) {
      stateRef.current.lastActiveAt = performance.now();
      wakeRef.current?.();
    }
  }, [isListening, isTtsSpeaking]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (
      !canvas ||
      typeof window === 'undefined' ||
      (typeof navigator !== 'undefined' && navigator.userAgent.toLowerCase().includes('jsdom'))
    ) {
      return;
    }

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.25);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
      stateRef.current.lastActiveAt = performance.now();
      startLoop();
    };

    let rafId = 0;
    let running = false;
    let phase = 0;

    const drawFrame = (now: number) => {
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);

      const s = stateRef.current;
      const energyBoost = Math.min(1, s.vocalEnergy * 1.4 + s.compressorEnergy * 0.9);
      phase += prefersReducedMotion ? 0 : 0.018 + (s.isListening ? 0.014 : 0) + s.vocalEnergy * 0.03;

      // 1. Batched airflow vector ticks (single path draw call for near-zero CPU overhead)
      const cell = 72;
      const influenceRadius = 175;
      const influenceSq = influenceRadius * influenceRadius;

      ctx.lineWidth = 1;
      ctx.strokeStyle =
        s.compressorEnergy > 0.3 && s.vocalEnergy < 0.2
          ? 'rgba(154, 107, 22, 0.2)'
          : s.isListening || s.vocalEnergy > 0.2
            ? 'rgba(43, 91, 132, 0.2)'
            : 'rgba(105, 98, 86, 0.14)';

      ctx.beginPath();
      for (let x = 36; x < width; x += cell) {
        for (let y = 36; y < height; y += cell) {
          const wave = Math.sin(phase + x * 0.008 + y * 0.006);
          let angle = wave * (0.15 + energyBoost * 0.3);
          let length = 7 + energyBoost * 3.5;

          if (s.pointerActive) {
            const dx = x - s.pointerX;
            const dy = y - s.pointerY;
            const distSq = dx * dx + dy * dy;
            if (distSq < influenceSq && distSq > 4) {
              const dist = Math.sqrt(distSq);
              const factor = 1 - dist / influenceRadius;
              angle = Math.atan2(dy, dx) + Math.PI * 0.5 * factor;
              length += factor * 6.5;
            }
          }

          const halfLen = length * 0.5;
          const vx = Math.cos(angle) * halfLen;
          const vy = Math.sin(angle) * halfLen;
          ctx.moveTo(x - vx, y - vy);
          ctx.lineTo(x + vx, y + vy);
        }
      }
      ctx.stroke();

      // 2. Subtle bottom acoustic baseline wave
      const baseLineY = height - 24;
      const waveAmp =
        2 +
        (s.isListening ? 4 : 0) +
        (s.isTtsSpeaking ? 5 : 0) +
        s.vocalEnergy * 16 +
        s.compressorEnergy * 12;

      ctx.beginPath();
      ctx.lineWidth = 1.25;
      ctx.strokeStyle =
        s.compressorEnergy > 0.3 && s.vocalEnergy < 0.2
          ? 'rgba(154, 107, 22, 0.24)'
          : s.isTtsSpeaking
            ? 'rgba(45, 106, 79, 0.24)'
            : 'rgba(184, 86, 39, 0.2)';

      for (let x = 0; x <= width; x += 18) {
        const y =
          baseLineY +
          Math.sin(x * 0.014 + phase * 1.8) * waveAmp * 0.6 +
          Math.cos(x * 0.032 - phase * 1.1) * waveAmp * 0.4;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // 3. Expanding click / acoustic ripples
      for (let i = ripplesRef.current.length - 1; i >= 0; i -= 1) {
        const r = ripplesRef.current[i];
        r.radius += prefersReducedMotion ? 5 : 2.8;
        r.alpha *= 0.94;

        const rgb =
          r.tone === 'copper'
            ? '184, 86, 39'
            : r.tone === 'ochre'
              ? '154, 107, 22'
              : '43, 91, 132';

        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${rgb}, ${r.alpha.toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        if (r.alpha < 0.018) {
          ripplesRef.current.splice(i, 1);
        }
      }

      // Sleep automatically when idle to keep CPU at 0%
      const keepAnimating =
        !prefersReducedMotion &&
        (s.isListening ||
          s.isTtsSpeaking ||
          ripplesRef.current.length > 0 ||
          now - s.lastActiveAt < 650);

      if (keepAnimating) {
        rafId = window.requestAnimationFrame(drawFrame);
      } else {
        running = false;
      }
    };

    const startLoop = () => {
      if (running) return;
      running = true;
      rafId = window.requestAnimationFrame(drawFrame);
    };

    wakeRef.current = startLoop;

    const handlePointerMove = (e: PointerEvent) => {
      stateRef.current.pointerX = e.clientX;
      stateRef.current.pointerY = e.clientY;
      stateRef.current.pointerActive = true;
      stateRef.current.lastActiveAt = performance.now();
      if (coordRef.current) {
        coordRef.current.textContent = `XY ${Math.round(e.clientX)},${Math.round(e.clientY)}`;
      }
      startLoop();
    };

    const handlePointerLeave = () => {
      stateRef.current.pointerActive = false;
      if (coordRef.current) {
        coordRef.current.textContent = 'STANDBY';
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      ripplesRef.current.push({
        x: e.clientX,
        y: e.clientY,
        radius: 8,
        alpha: 0.24,
        tone: stateRef.current.isListening ? 'copper' : 'steel',
      });
      if (ripplesRef.current.length > 6) {
        ripplesRef.current.shift();
      }
      stateRef.current.lastActiveAt = performance.now();
      startLoop();
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', handlePointerLeave);
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });

    return () => {
      wakeRef.current = null;
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', handlePointerLeave);
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, []);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={GRID_BG_STYLE}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
      <div className="hidden sm:flex fixed bottom-2.5 right-4 items-center gap-2 font-mono text-[10px] tracking-wider text-ink-subtle/75">
        <span>AIRFLOW GRID 32MM</span>
        <span>·</span>
        <span ref={coordRef}>STANDBY</span>
      </div>
    </div>
  );
};

export const InteractiveFieldBg = React.memo(InteractiveFieldBgInner);
