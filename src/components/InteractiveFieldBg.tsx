import React, { useEffect, useRef, useState } from 'react';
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

export const InteractiveFieldBg: React.FC<InteractiveFieldBgProps> = ({
  isListening,
  isTtsSpeaking,
  decision,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [coords, setCoords] = useState<{ x: number; y: number } | null>(null);

  const stateRef = useRef({
    isListening,
    isTtsSpeaking,
    vocalEnergy: decision.features.vocalBandEnergy,
    compressorEnergy: decision.features.compressorBandEnergy,
    isIntentionalBargeIn: decision.isIntentionalBargeIn,
    pointerX: -999,
    pointerY: -999,
    pointerActive: false,
  });

  stateRef.current.isListening = isListening;
  stateRef.current.isTtsSpeaking = isTtsSpeaking;
  stateRef.current.vocalEnergy = decision.features.vocalBandEnergy;
  stateRef.current.compressorEnergy = decision.features.compressorBandEnergy;
  stateRef.current.isIntentionalBargeIn = decision.isIntentionalBargeIn;

  const ripplesRef = useRef<Ripple[]>([]);

  useEffect(() => {
    if (decision.isIntentionalBargeIn && typeof window !== 'undefined') {
      ripplesRef.current.push({
        x: window.innerWidth * 0.35,
        y: 180,
        radius: 14,
        alpha: 0.36,
        tone: 'copper',
      });
    } else if (decision.features.compressorBandEnergy > 0.35 && typeof window !== 'undefined') {
      ripplesRef.current.push({
        x: window.innerWidth * 0.5,
        y: 260,
        radius: 18,
        alpha: 0.28,
        tone: 'ochre',
      });
    }
  }, [decision.timestamp, decision.isIntentionalBargeIn, decision.features.compressorBandEnergy]);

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
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const handlePointerMove = (e: PointerEvent) => {
      stateRef.current.pointerX = e.clientX;
      stateRef.current.pointerY = e.clientY;
      stateRef.current.pointerActive = true;
      setCoords({ x: Math.round(e.clientX), y: Math.round(e.clientY) });
    };

    const handlePointerLeave = () => {
      stateRef.current.pointerActive = false;
    };

    const handlePointerDown = (e: PointerEvent) => {
      ripplesRef.current.push({
        x: e.clientX,
        y: e.clientY,
        radius: 8,
        alpha: 0.24,
        tone: stateRef.current.isListening ? 'copper' : 'steel',
      });
      if (ripplesRef.current.length > 8) {
        ripplesRef.current.shift();
      }
    };

    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', handlePointerLeave);
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });

    let rafId = 0;
    let phase = 0;

    const drawFrame = () => {
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);

      const s = stateRef.current;
      phase += prefersReducedMotion ? 0 : 0.015 + (s.isListening ? 0.014 : 0) + s.vocalEnergy * 0.03;

      // 1. Subtle architectural drafting grid (32px minor / 160px major)
      const minor = 32;
      const major = 160;

      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(130, 122, 106, 0.08)';
      ctx.beginPath();
      for (let x = 0; x <= width; x += minor) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, height);
      }
      for (let y = 0; y <= height; y += minor) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(width, y + 0.5);
      }
      ctx.stroke();

      // Major intersection crosshairs
      ctx.strokeStyle = 'rgba(110, 102, 88, 0.17)';
      ctx.beginPath();
      for (let x = 0; x <= width; x += major) {
        for (let y = 0; y <= height; y += major) {
          ctx.moveTo(x - 4, y + 0.5);
          ctx.lineTo(x + 4, y + 0.5);
          ctx.moveTo(x + 0.5, y - 4);
          ctx.lineTo(x + 0.5, y + 4);
        }
      }
      ctx.stroke();

      // 2. Interactive airflow vector ticks (deflect around cursor + react to voice energy)
      const cell = 64;
      const influenceRadius = 190;
      const energyBoost = Math.min(1, s.vocalEnergy * 1.4 + s.compressorEnergy * 0.9);

      for (let x = 32; x < width; x += cell) {
        for (let y = 32; y < height; y += cell) {
          const wave = Math.sin(phase + x * 0.008 + y * 0.006);
          let angle = wave * (0.16 + energyBoost * 0.35);
          let length = 7 + energyBoost * 4;
          let alpha = 0.11 + energyBoost * 0.08;

          if (s.pointerActive) {
            const dx = x - s.pointerX;
            const dy = y - s.pointerY;
            const dist = Math.hypot(dx, dy);
            if (dist < influenceRadius && dist > 1) {
              const factor = 1 - dist / influenceRadius;
              // Tangent swirl / pressure deflection around cursor
              angle = Math.atan2(dy, dx) + Math.PI * 0.5 * factor;
              length += factor * 7;
              alpha += factor * 0.2;
            }
          }

          const vx = Math.cos(angle) * length * 0.5;
          const vy = Math.sin(angle) * length * 0.5;

          ctx.strokeStyle =
            s.compressorEnergy > 0.3 && s.vocalEnergy < 0.2
              ? `rgba(154, 107, 22, ${alpha.toFixed(3)})`
              : s.isListening || s.vocalEnergy > 0.2
                ? `rgba(43, 91, 132, ${alpha.toFixed(3)})`
                : `rgba(105, 98, 86, ${alpha.toFixed(3)})`;

          ctx.beginPath();
          ctx.moveTo(x - vx, y - vy);
          ctx.lineTo(x + vx, y + vy);
          ctx.stroke();
        }
      }

      // 3. Subtle bottom acoustic pressure baseline wave
      const baseLineY = height - 26;
      const waveAmp =
        2 +
        (s.isListening ? 4 : 0) +
        (s.isTtsSpeaking ? 5 : 0) +
        s.vocalEnergy * 18 +
        s.compressorEnergy * 14;

      ctx.beginPath();
      ctx.lineWidth = 1.25;
      ctx.strokeStyle =
        s.compressorEnergy > 0.3 && s.vocalEnergy < 0.2
          ? 'rgba(154, 107, 22, 0.24)'
          : s.isTtsSpeaking
            ? 'rgba(45, 106, 79, 0.24)'
            : 'rgba(184, 86, 39, 0.2)';

      for (let x = 0; x <= width; x += 12) {
        const y =
          baseLineY +
          Math.sin(x * 0.014 + phase * 1.8) * waveAmp * 0.6 +
          Math.cos(x * 0.032 - phase * 1.1) * waveAmp * 0.4;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // 4. Pointer / acoustic ripples
      for (let i = ripplesRef.current.length - 1; i >= 0; i -= 1) {
        const r = ripplesRef.current[i];
        r.radius += prefersReducedMotion ? 4 : 2.6;
        r.alpha *= 0.955;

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

        if (r.alpha < 0.015) {
          ripplesRef.current.splice(i, 1);
        }
      }

      if (!prefersReducedMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', handlePointerLeave);
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      <canvas ref={canvasRef} className="block h-full w-full" />
      <div className="hidden sm:flex fixed bottom-2.5 right-4 items-center gap-2 font-mono text-[10px] tracking-wider text-ink-subtle/70">
        <span>AIRFLOW GRID 32MM</span>
        <span>·</span>
        <span>
          {coords ? `XY ${coords.x},${coords.y}` : 'STANDBY'}
        </span>
      </div>
    </div>
  );
};
