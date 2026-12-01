import { describe, expect, it } from 'vitest';
import {
  applyPhoneticDictionary,
  buildNBestIcmPrompt,
  correctAsrNBest,
  isLengthAndNumberPreserved,
} from '../src/nlp/asrErrorCorrection';
import type { NBestHypothesis } from '../src/types/dialogue';

/**
 * Strict Tests for Module 4: N-Best Generative ASR Error Correction & ICM
 * Papers: Ma et al. (arXiv:2307.04172, 2023) & Shankar et al. (2024)
 */
describe('Module 4: N-Best Generative & ICM ASR Error Correction', () => {
  it('formats top N=5 hypotheses using Ma et al. XML tags and ICM Tanglish/Hinglish examples', () => {
    const hypotheses: NBestHypothesis[] = [
      { rank: 1, confidence: 0.85, transcript: 'LG onnara ton R thirty two 115 PSI kapasitar' },
      { rank: 2, confidence: 0.78, transcript: 'LG 1.5 ton R32 115 PSI capacitor' },
      { rank: 3, confidence: 0.70, transcript: 'el jee onnara ton' },
      { rank: 4, confidence: 0.62, transcript: 'LG 1.5 ton' },
      { rank: 5, confidence: 0.51, transcript: 'LG AC' },
    ];
    const prompt = buildNBestIcmPrompt(hypotheses);
    expect(prompt).toContain('<hypothesis1>');
    expect(prompt).toContain('<hypothesis5>');
    expect(prompt).toContain('In-Context Mixing (ICM)');
    expect(prompt).toContain('Tanglish');
    expect(prompt).toContain('Hinglish');
  });

  it('normalizes Tanglish and Hinglish HVAC jargon via deterministic ICM dictionary', () => {
    const tanglish = applyPhoneticDictionary(
      'LG onnara ton split AC R thirty two 115 p s i outdoor kapasitar maathinen aayiram ettu nooru G-Pay aama'
    );
    expect(tanglish.normalized).toContain('1.5 Ton');
    expect(tanglish.normalized).toContain('R32');
    expect(tanglish.normalized).toContain('115 PSI');
    expect(tanglish.normalized).toContain('Capacitor');
    expect(tanglish.normalized).toContain('1800');
    expect(tanglish.normalized).toContain('UPI');
    expect(tanglish.normalized).toContain('Confirm');

    const hinglish = applyPhoneticDictionary(
      'Voltas dedh ton inverter R four ten A 125 PSI PCB relay change kiya haan'
    );
    expect(hinglish.normalized).toContain('1.5 Ton');
    expect(hinglish.normalized).toContain('R410A');
    expect(hinglish.normalized).toContain('PCB Relay');
    expect(hinglish.normalized).toContain('Confirm');
  });

  it('selects the highest HVAC-domain-scoring hypothesis across N-best alternatives offline', async () => {
    const result = await correctAsrNBest(
      [
        { rank: 1, confidence: 0.81, transcript: 'el jee honor ton R32 115 PSI outdoor capacity' },
        {
          rank: 2,
          confidence: 0.79,
          transcript: 'LG onnara ton split AC R32 115 PSI outdoor kapasitar 1800 G-Pay',
        },
      ],
      { forceLocal: true }
    );

    expect(result.correctionSource).toBe('LOCAL_DICTIONARY_ICM');
    expect(result.selectedRank).toBe(2);
    expect(result.correctedText).toContain('1.5 Ton');
    expect(result.correctedText).toContain('Capacitor');
    expect(result.correctedText).toContain('UPI');
    expect(result.lengthPreserved).toBe(true);
  });

  it('enforces Ma et al. length and numeric preservation guard against hallucination/deletion', () => {
    const src = 'LG 1.5 Ton R32 115 PSI Capacitor 1800 UPI';
    // Dropped numeric slot 1800 -> rejected!
    expect(isLengthAndNumberPreserved(src, 'LG 1.5 Ton R32 115 PSI Capacitor UPI')).toBe(false);
    // Hallucinated massive expansion -> rejected!
    expect(
      isLengthAndNumberPreserved(
        src,
        'LG 1.5 Ton R32 115 PSI Capacitor 1800 UPI plus extra ten words hallucinated by model'
      )
    ).toBe(false);
    // Valid faithful correction -> accepted!
    expect(isLengthAndNumberPreserved(src, 'LG 1.5 Ton R32 115 PSI Outdoor Capacitor 1800 UPI')).toBe(
      true
    );
  });
});
