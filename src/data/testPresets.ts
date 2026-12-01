import type { AcousticFeatures, NBestHypothesis, SlotName } from '../types/dialogue';

export interface SimulationPreset {
  id: 'preset-1-tanglish' | 'preset-2-hinglish-noisy' | 'preset-3-barge-in-edit' | 'preset-4-conservative-guard';
  title: string;
  badge: string;
  description: string;
  streamingFrames: string[];
  hypotheses: NBestHypothesis[];
  asrConfidence: number;
  acousticProfile: 'CLEAN_SPEECH' | 'COMPRESSOR_SPIKE_THEN_SPEECH' | 'BARGE_IN_VOCAL' | 'AMBIGUOUS_CHATTER';
  groundTruth: Partial<Record<SlotName, string | number | boolean>>;
}

export const SIMULATION_PRESETS: SimulationPreset[] = [
  {
    id: 'preset-1-tanglish',
    title: '1. Clean Tanglish',
    badge: 'Tanglish + ICM',
    description:
      'LG onnara ton split AC, R32 115 PSI, outdoor kapasitar maathinen, 1800 GPay pannanga.',
    streamingFrames: [
      'LG onnara',
      'LG onnara ton split',
      'LG onnara ton split AC R thirty two',
      'LG onnara ton split AC, R32 gas 115',
      'LG onnara ton split AC, R32 gas 115 PSI top-up pannen,',
      'LG onnara ton split AC, R32 gas 115 PSI top-up pannen, outdoor kapasitar maathinen,',
      'LG onnara ton split AC, R32 gas 115 PSI top-up pannen, outdoor kapasitar maathinen, customer 1800 GPay pannanga.',
    ],
    hypotheses: [
      {
        rank: 1,
        confidence: 0.87,
        transcript:
          'LG onnara ton split AC, R32 gas 115 PSI top-up pannen, outdoor kapasitar maathinen, customer 1800 GPay pannanga',
      },
      {
        rank: 2,
        confidence: 0.81,
        transcript:
          'el jee onnara ton split AC, R thirty two gas 115 PSI top up pannen, outdoor capacitor maathinen, customer 1800 G-Pay pannanga',
      },
      {
        rank: 3,
        confidence: 0.74,
        transcript:
          'LG one and half ton split AC R32 115 PSI outdoor capacity maathinen customer 1800 Google Pay',
      },
      {
        rank: 4,
        confidence: 0.68,
        transcript: 'LG honor ton split AC R32 115 PSI outdoor capacitor 1800 GPay',
      },
      {
        rank: 5,
        confidence: 0.59,
        transcript: 'LG onnara ton AC 115 PSI capacitor 1800',
      },
    ],
    asrConfidence: 0.91,
    acousticProfile: 'CLEAN_SPEECH',
    groundTruth: {
      brand: 'LG',
      tonnage: '1.5 Ton',
      acType: 'Split AC',
      refrigerant: 'R32',
      pressurePsi: 115,
      partReplaced: 'Outdoor Capacitor',
      serviceChargeInr: 1800,
      paymentMode: 'UPI',
      warrantyFlag: true,
    },
  },
  {
    id: 'preset-2-hinglish-noisy',
    title: '2. Noisy Hinglish + Missing ₹',
    badge: 'Compressor Noise',
    description:
      'High <250Hz compressor noise + Voltas dedh ton inverter, R410A 125 PSI, PCB relay change kiya.',
    streamingFrames: [
      'Voltas dedh',
      'Voltas dedh ton inverter,',
      'Voltas dedh ton inverter, R410A 125',
      'Voltas dedh ton inverter, R410A 125 PSI, PCB relay',
      'Voltas dedh ton inverter, R410A 125 PSI, PCB relay change kiya',
    ],
    hypotheses: [
      {
        rank: 1,
        confidence: 0.82,
        transcript: 'Voltas dedh ton inverter, R410A 125 PSI, PCB relay change kiya',
      },
      {
        rank: 2,
        confidence: 0.76,
        transcript: 'voltass date ton inverter R four ten A 125 PSI peeceebee relay change kiya',
      },
      {
        rank: 3,
        confidence: 0.69,
        transcript: 'Voltas 1.5 ton inverter R410A 125 PSI PCB relay change',
      },
      {
        rank: 4,
        confidence: 0.61,
        transcript: 'Voltas dedh ton R410A 125 PCB relay',
      },
      {
        rank: 5,
        confidence: 0.52,
        transcript: 'Voltas inverter 125 PSI relay',
      },
    ],
    asrConfidence: 0.84,
    acousticProfile: 'COMPRESSOR_SPIKE_THEN_SPEECH',
    groundTruth: {
      brand: 'Voltas',
      tonnage: '1.5 Ton',
      acType: 'Inverter Split AC',
      refrigerant: 'R410A',
      pressurePsi: 125,
      partReplaced: 'PCB Relay',
      warrantyFlag: true,
    },
  },
  {
    id: 'preset-3-barge-in-edit',
    title: '3. Mid-Readback Barge-In',
    badge: 'Localized Patch',
    description:
      'Interrupts active TTS confirmation mid-sentence with "Change gas to 120 PSI" -> patches only PSI.',
    streamingFrames: ['Change gas', 'Change gas to', 'Change gas to 120', 'Change gas to 120 PSI'],
    hypotheses: [
      { rank: 1, confidence: 0.93, transcript: 'Change gas to 120 PSI' },
      { rank: 2, confidence: 0.84, transcript: 'Change gas 120 p s i' },
      { rank: 3, confidence: 0.72, transcript: 'Change gas to 120' },
      { rank: 4, confidence: 0.61, transcript: 'Changes to 120 PSI' },
      { rank: 5, confidence: 0.5, transcript: 'gas 120 PSI' },
    ],
    asrConfidence: 0.93,
    acousticProfile: 'BARGE_IN_VOCAL',
    groundTruth: {
      brand: 'LG',
      tonnage: '1.5 Ton',
      acType: 'Split AC',
      refrigerant: 'R32',
      pressurePsi: 120,
      partReplaced: 'Outdoor Capacitor',
      serviceChargeInr: 1800,
      paymentMode: 'UPI',
      warrantyFlag: true,
    },
  },
  {
    id: 'preset-4-conservative-guard',
    title: '4. Final Commit Guard',
    badge: 'Safety Block',
    description:
      'Injects ambiguous low-confidence chatter during FINAL_COMMIT -> blocks billing & asks disambiguation.',
    streamingFrames: [
      'uh wait',
      'uh wait maybe cancel',
      'uh wait maybe cancel or send background chatter',
    ],
    hypotheses: [
      {
        rank: 1,
        confidence: 0.58,
        transcript: 'uh wait maybe cancel or send background chatter',
      },
      {
        rank: 2,
        confidence: 0.52,
        transcript: 'wait cancel or send',
      },
      {
        rank: 3,
        confidence: 0.45,
        transcript: 'cancel send maybe',
      },
      {
        rank: 4,
        confidence: 0.39,
        transcript: 'uh background noise',
      },
      {
        rank: 5,
        confidence: 0.31,
        transcript: 'wait',
      },
    ],
    asrConfidence: 0.58,
    acousticProfile: 'AMBIGUOUS_CHATTER',
    groundTruth: {},
  },
];

/**
 * Generates physically realistic FFT magnitude bins (sampleRate = 48000, fftSize = 2048)
 * for rooftop AC compressor hum vs. human speech formants.
 */
export function synthesizeSpectrumBins(
  kind: 'COMPRESSOR_HUM' | 'HUMAN_SPEECH' | 'AMBIGUOUS_CHATTER',
  frameStep = 0
): Float32Array {
  const fftSize = 2048;
  const sampleRate = 48000;
  const binHz = sampleRate / fftSize; // ~23.4375 Hz
  const bins = new Float32Array(fftSize / 2);

  if (kind === 'COMPRESSOR_HUM') {
    // Strong 60–220 Hz mechanical hum with minimal temporal modulation
    for (let i = 1; i < bins.length; i += 1) {
      const freq = i * binHz;
      if (freq >= 55 && freq <= 230) {
        bins[i] = 0.62 + 0.02 * Math.sin(frameStep * 0.2);
      } else if (freq >= 300 && freq <= 3400) {
        bins[i] = 0.06;
      }
    }
    return bins;
  }

  if (kind === 'HUMAN_SPEECH') {
    // Syllabic human speech formants (F1 ~450-800 Hz, F2 ~1200-2400 Hz) with strong modulation
    const mod = frameStep % 2 === 0 ? 1.0 : 0.32;
    for (let i = 1; i < bins.length; i += 1) {
      const freq = i * binHz;
      if (freq >= 55 && freq <= 230) {
        bins[i] = 0.12; // moderate ambient rooftop floor
      } else if (freq >= 350 && freq <= 2800) {
        const formantBoost =
          (freq >= 420 && freq <= 850) || (freq >= 1150 && freq <= 2350) ? 0.52 : 0.25;
        bins[i] = formantBoost * mod;
      }
    }
    return bins;
  }

  // AMBIGUOUS_CHATTER: low SNR, mixed band energy, weak modulation
  const chatterMod = frameStep % 2 === 0 ? 0.72 : 0.56;
  for (let i = 1; i < bins.length; i += 1) {
    const freq = i * binHz;
    if (freq >= 60 && freq <= 240) {
      bins[i] = 0.28;
    } else if (freq >= 320 && freq <= 2600) {
      bins[i] = 0.24 * chatterMod;
    }
  }
  return bins;
}

export const IDLE_ACOUSTIC_FEATURES: AcousticFeatures = {
  vocalBandEnergy: 0.02,
  compressorBandEnergy: 0.05,
  vocalToNoiseRatio: 0.4,
  spectralFlux: 0.04,
  rmsEnergy: 0.04,
};
