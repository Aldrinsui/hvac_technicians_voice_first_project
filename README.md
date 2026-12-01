# VayuLog — Voice-First Job-Card & Warranty Logger for Indian HVAC Technicians

VayuLog is a mobile-first, outdoor high-contrast React + TypeScript + Tailwind CSS web application designed for Indian AC/HVAC technicians speaking code-mixed **Tanglish**, **Hinglish**, and **Indian English** over noisy rooftops and Bluetooth neckbands.

## Core Architecture (6 Modules)

1. **Module 1 (`src/voice/incrementalBuffer.ts`) — Streaming ASR & Incremental Stability Buffer**
   - Token-level prefix stability buffer (`K = 2` consecutive interim frames) separating `stableText` from dimmed `unstableTail` and tracking **Edit Overhead**.
2. **Module 2 (`src/voice/bargeInClassifier.ts`) — Contextual Acoustic Barge-In Classifier**
   - Web Audio API `AnalyserNode` (`fftSize = 2048`) computing Vocal Band Energy Ratio (`300–3400 Hz` / `50–250 Hz`) + Spectral Flux fused with Dialogue Context (`bargeInScore >= 0.72` gate). Rejects AC compressor hum and steady drilling spikes as `Suppressed Noise Events`.
3. **Module 3 (`src/voice/turnTaking.ts`) — Dynamic Turn-Taking & Syntactic Endpointing**
   - Adaptive turn-relevance silence window extending incomplete cues (`topped up to`, `paid`, `aana`, `aur`, bare numbers) to `2200 ms` and fast-endpointing complete slot phrases (`via GPay`, `115 PSI`, `Confirm`, `Aama`, `Haan`) at `750 ms`.
4. **Module 4 (`src/nlp/asrErrorCorrection.ts`) — N-Best Generative ASR Error Correction & ICM**
   - Top `N = 5` XML hypothesis prompt (`<hypothesis1>`..`<hypothesis5>`) + Tanglish/Hinglish In-Context Mixing (ICM) examples, length & numeric preservation guards, and a deterministic offline phonetic/domain scorer.
5. **Module 5 (`src/state/dialogueEngine.ts`) — State Decoupling & 4-Phase Barge-In FSM**
   - Strict decoupling between `stableJobCardState` and `instantaneousResponsePlan`, Speech-Over-Synthesis Priority (`speechSynthesis.cancel()`), localized JSON patching in `CONFIGURATION`, `< 15`-word interruptible readbacks in `CONFIRMATION`, and Conservative Intervention Policy (`confidence < 0.85` / ambiguous speech guard) in `FINAL_COMMIT`.
6. **Module 6 (`src/nlp/slotExtractor.ts` & `src/components/TelemetryDrawer.tsx`) — Slot Extraction & Telemetry**
   - Typed JSON slot extraction, targeted missing-slice prompting, live TCR, Slot-Filling F1, Barge-In Latency, and ASR diff telemetry.

## Quick Start

```bash
npm install
cp .env.example .env   # Optional: set VITE_GEMINI_API_KEY
npm run dev
```

## Verification

```bash
npm run typecheck
npm test
npm run build
```
