import { describe, expect, it } from 'vitest';
import { IncrementalStabilityBuffer } from '../src/voice/incrementalBuffer';

/**
 * Strict Tests for Module 1: Streaming ASR & Incremental Stability Buffer
 * Paper: Addlesee, Yu, & Eshghi (COLING 2020)
 */
describe('Module 1: IncrementalStabilityBuffer (Addlesee et al., COLING 2020)', () => {
  it('keeps trailing tokens in unstableTail until unchanged across K=2 consecutive interim frames', () => {
    const buffer = new IncrementalStabilityBuffer(2);

    // Frame 1: no token has K=2 agreement yet -> all in unstableTail
    const f1 = buffer.ingestFrame('LG onnara ton', false);
    expect(f1.stableText).toBe('');
    expect(f1.unstableTail).toBe('LG onnara ton');
    expect(f1.editOverhead).toBe(0);

    // Frame 2: prefix "LG onnara ton" matches Frame 1 (K=2 achieved); "split" is new
    const f2 = buffer.ingestFrame('LG onnara ton split', false);
    expect(f2.stableText).toBe('LG onnara ton');
    expect(f2.unstableTail).toBe('split');
    expect(f2.editOverhead).toBe(0);
  });

  it('tracks Edit Overhead when ASR flickers/revises tokens before stabilization', () => {
    const buffer = new IncrementalStabilityBuffer(2);

    buffer.ingestFrame('LG honor ton', false);
    // ASR revises "honor" -> "onnara" and keeps "LG"
    const f2 = buffer.ingestFrame('LG onnara ton', false);
    expect(f2.stableText).toBe('LG');
    expect(f2.unstableTail).toBe('onnara ton');
    expect(f2.editOverhead).toBeGreaterThanOrEqual(1);

    // Next frame stabilizes "onnara ton"
    const f3 = buffer.ingestFrame('LG onnara ton split AC', false);
    expect(f3.stableText).toBe('LG onnara ton');
    expect(f3.unstableTail).toBe('split AC');
  });

  it('immediately promotes all remaining tokens on isFinal=true', () => {
    const buffer = new IncrementalStabilityBuffer(2);
    buffer.ingestFrame('Voltas dedh', false);
    const fin = buffer.ingestFrame('Voltas dedh ton inverter', true);
    expect(fin.stableText).toBe('Voltas dedh ton inverter');
    expect(fin.unstableTail).toBe('');
  });

  it('resets state cleanly between utterances', () => {
    const buffer = new IncrementalStabilityBuffer(2);
    buffer.ingestFrame('LG 1.5 Ton', true);
    buffer.reset();
    const afterReset = buffer.getSnapshot();
    expect(afterReset.stableText).toBe('');
    expect(afterReset.unstableTail).toBe('');
    expect(afterReset.editOverhead).toBe(0);
    expect(afterReset.frameCount).toBe(0);
  });
});
