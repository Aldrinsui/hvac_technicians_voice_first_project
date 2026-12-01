import { describe, expect, it } from 'vitest';
import {
  BARGE_IN_THRESHOLD,
  ContextualBargeInClassifier,
  detectExpectedBargeInKeyword,
  extractAcousticFeaturesFromBins,
} from '../src/voice/bargeInClassifier';
import { synthesizeSpectrumBins } from '../src/data/testPresets';
import type { BargeInContext } from '../src/types/dialogue';

/**
 * Strict Tests for Module 2: Contextual Acoustic Barge-In Classifier & Noise Rejection
 * Paper: Bekal, Srinivasan, Ronanki, Bodapati, & Kirchhoff (Interspeech 2022)
 */
describe('Module 2: ContextualBargeInClassifier (Bekal et al., Interspeech 2022)', () => {
  const confirmationTtsContext: BargeInContext = {
    phase: 'CONFIRMATION',
    isTtsSpeaking: true,
    hasExpectedKeyword: false,
    keywordMatched: null,
  };

  it('rejects AC outdoor compressor hum (50-250 Hz high energy, low flux) below 0.72 threshold', () => {
    const classifier = new ContextualBargeInClassifier();

    let lastDecision = classifier.classifyFromBuffers(
      synthesizeSpectrumBins('COMPRESSOR_HUM', 0),
      48000,
      2048,
      confirmationTtsContext
    );

    // Feed multiple steady-state compressor frames
    for (let step = 1; step <= 5; step += 1) {
      lastDecision = classifier.classifyFromBuffers(
        synthesizeSpectrumBins('COMPRESSOR_HUM', step),
        48000,
        2048,
        confirmationTtsContext
      );
      expect(lastDecision.isIntentionalBargeIn).toBe(false);
      expect(lastDecision.bargeInScore).toBeLessThan(BARGE_IN_THRESHOLD);
    }

    expect(lastDecision.features.compressorBandEnergy).toBeGreaterThan(
      lastDecision.features.vocalBandEnergy
    );
    expect(lastDecision.features.vocalToNoiseRatio).toBeLessThan(1.0);
    expect(classifier.getStats().suppressedNoiseCount).toBeGreaterThanOrEqual(5);
    expect(classifier.getStats().validBargeInCount).toBe(0);
  });

  it('rejects steady-state drilling / horn drone (mid-band energy but zero temporal modulation)', () => {
    const classifier = new ContextualBargeInClassifier();
    const fftSize = 2048;
    const sampleRate = 48000;
    const binHz = sampleRate / fftSize;

    // Constant unmodulated 600 Hz + 1200 Hz mechanical drone across frames
    const constantDrone = new Float32Array(fftSize / 2);
    for (let i = 1; i < constantDrone.length; i += 1) {
      const f = i * binHz;
      if ((f >= 560 && f <= 640) || (f >= 1160 && f <= 1240)) {
        constantDrone[i] = 0.5;
      } else if (f >= 60 && f <= 200) {
        constantDrone[i] = 0.2;
      }
    }

    let decision = classifier.classifyFromBuffers(
      constantDrone,
      sampleRate,
      fftSize,
      confirmationTtsContext
    );
    for (let i = 0; i < 6; i += 1) {
      decision = classifier.classifyFromBuffers(
        constantDrone,
        sampleRate,
        fftSize,
        confirmationTtsContext
      );
    }

    // Spectral flux collapses to ~0 for steady-state drone -> must stay < 0.72
    expect(decision.features.spectralFlux).toBeLessThan(0.15);
    expect(decision.isIntentionalBargeIn).toBe(false);
    expect(decision.bargeInScore).toBeLessThan(BARGE_IN_THRESHOLD);
  });

  it('accepts modulated human vocal formants (300-3400 Hz) during active TTS as intentional barge-in', () => {
    const classifier = new ContextualBargeInClassifier();
    const kw = detectExpectedBargeInKeyword('Change gas to 120 PSI');
    const ctx: BargeInContext = {
      phase: 'CONFIRMATION',
      isTtsSpeaking: true,
      hasExpectedKeyword: kw.hasExpectedKeyword,
      keywordMatched: kw.keywordMatched,
    };

    // Frame 0 (low phase of syllable) -> Frame 1 (syllable peak -> high spectral flux)
    classifier.classifyFromBuffers(synthesizeSpectrumBins('HUMAN_SPEECH', 1), 48000, 2048, ctx);
    const decision = classifier.classifyFromBuffers(
      synthesizeSpectrumBins('HUMAN_SPEECH', 2),
      48000,
      2048,
      ctx
    );

    expect(decision.features.vocalToNoiseRatio).toBeGreaterThan(2.0);
    expect(decision.features.spectralFlux).toBeGreaterThan(0.35);
    expect(decision.bargeInScore).toBeGreaterThanOrEqual(BARGE_IN_THRESHOLD);
    expect(decision.isIntentionalBargeIn).toBe(true);
    expect(classifier.getStats().validBargeInCount).toBeGreaterThanOrEqual(1);
  });

  it('enforces conservative contextual prior during FINAL_COMMIT against ambiguous chatter', () => {
    const classifier = new ContextualBargeInClassifier();
    const finalCommitCtx: BargeInContext = {
      phase: 'FINAL_COMMIT',
      isTtsSpeaking: true,
      hasExpectedKeyword: false,
      keywordMatched: null,
    };

    classifier.classifyFromBuffers(
      synthesizeSpectrumBins('AMBIGUOUS_CHATTER', 0),
      48000,
      2048,
      finalCommitCtx
    );
    const decision = classifier.classifyFromBuffers(
      synthesizeSpectrumBins('AMBIGUOUS_CHATTER', 1),
      48000,
      2048,
      finalCommitCtx
    );

    expect(decision.isIntentionalBargeIn).toBe(false);
    expect(decision.bargeInScore).toBeLessThan(BARGE_IN_THRESHOLD);
  });

  it('extracts accurate vocal-to-compressor ratio from FFT bins (fftSize=2048)', () => {
    const compBins = synthesizeSpectrumBins('COMPRESSOR_HUM', 0);
    const speechBins = synthesizeSpectrumBins('HUMAN_SPEECH', 0);

    const compFeat = extractAcousticFeaturesFromBins(compBins, 48000, 2048, null);
    const speechFeat = extractAcousticFeaturesFromBins(speechBins, 48000, 2048, null);

    expect(speechFeat.features.vocalToNoiseRatio).toBeGreaterThan(
      compFeat.features.vocalToNoiseRatio * 5
    );
  });
});
