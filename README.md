# VayuLog — Voice-First HVAC Job-Card & Warranty Logger

**VayuLog** is a real-time, voice-first field service workbench engineered for Indian AC/HVAC technicians logging repairs hands-free over Bluetooth neckbands on noisy rooftops, balconies, and utility rooms.

Built with **React 18**, **TypeScript**, **Web Audio API**, **Web Speech API**, and **Tailwind CSS**, VayuLog handles code-mixed **Tanglish**, **Hinglish**, and **Indian English (`en-IN`)** utterances while filtering out low-frequency compressor hum (`50–250 Hz`), preserving transactional job state across mid-sentence TTS barge-ins, and automating post-job **WhatsApp customer receipts**, **van spare-parts stock deduction**, and **OEM distributor warranty claims**.

---

## Why VayuLog? (Problem Statement)

Standard voice assistants fail on HVAC service sites for four structural reasons:
1. **Acoustic False Triggers:** Rooftop condensers, compressors (`50–250 Hz`), angle grinders (`>3.5 kHz`), and street horns continuously trigger naive VAD/barge-in detectors during TTS readbacks.
2. **Premature Turn Cutoffs:** Technicians pause mid-sentence while reading a manifold gauge (`"R32 topped up to..."` → pause → `"...115 PSI"`). Fixed silence timeouts cut them off mid-slot.
3. **Code-Mixed ASR Drift:** Speech recognition frequently mangles regional HVAC vocabulary (`onnara ton`, `dedh ton`, `kapasitar`, `peeceebee relay`, `GPay pannanga`).
4. **Destructive Interruptions:** Interrupting a confirmation readback often resets or corrupts already-captured slots, forcing technicians to repeat the entire job log.

VayuLog solves these through six research-backed modules decoupled from an interactive, daylight-readable field workbench UI.

---

## System Architecture

```mermaid
flowchart TD
    subgraph Ingress["1. Audio & Speech Ingress (src/voice/speechController.ts)"]
        MIC["Bluetooth Mic / Web Audio API<br/>AnalyserNode (fftSize=2048)"]
        ASR["Web Speech API (en-IN)<br/>interimResults=true, maxAlternatives=5"]
        UI_IN["Manual Input / Tap-to-Patch / Presets"]
    end

    subgraph Signal["2. Real-Time Signal & Streaming Layer"]
        M1["Module 1: Incremental Stability Buffer<br/>K=2 Token Agreement + Edit Overhead<br/>(src/voice/incrementalBuffer.ts)"]
        M2["Module 2: Contextual Acoustic Barge-In Classifier<br/>50-250Hz vs 300-3400Hz vs 3.5-8kHz + Flux + Crest<br/>Gate: bargeInScore >= 0.72<br/>(src/voice/bargeInClassifier.ts)"]
        M3["Module 3: Dynamic Syntactic Endpointing<br/>750 ms Complete | 1300 ms Neutral | 2200 ms Hold<br/>(src/voice/turnTaking.ts)"]
    end

    subgraph NLU["3. Code-Mixed N-Best Correction & Slot Extraction"]
        M4["Module 4: N-Best XML + ICM Error Correction<br/>Top-5 Hypotheses + Length & Numeric Guards<br/>Gemini API or Offline Phonetic Scorer<br/>(src/nlp/asrErrorCorrection.ts)"]
        M6["Module 6: Typed Slot Extractor<br/>Confidence Bounded by ASR + F1 Evaluator<br/>(src/nlp/slotExtractor.ts)"]
    end

    subgraph Core["4. Decoupled Dialogue Engine & Persistence"]
        M5["Module 5: 4-Phase Barge-In FSM<br/>Decoupled stableJobCardState & instantaneousResponsePlan<br/>(src/state/dialogueEngine.ts)"]
        STORE["Local Persistence & Side Effects<br/>Van Stock Deduction · Warranty Queue · Telemetry<br/>(src/state/inventoryStore.ts)"]
    end

    subgraph UI["5. Daylight Field Workbench UI (src/App.tsx)"]
        HDR["Voice Dispatch Console & FSM Stepper<br/>(ListeningHeader.tsx)"]
        SPEC["18-Band Acoustic Spectrum Analyzer<br/>(AcousticBargeInMeter.tsx)"]
        CARD["Interactive Tap-to-Patch Job Sheet<br/>(JobCardView.tsx)"]
        DRAW["Van Stock, Telemetry & WhatsApp Receipt<br/>(Drawers & Modals)"]
    end

    MIC --> M2
    ASR --> M1
    ASR --> M3
    M1 -->|"Stable + Tail Snapshot"| HDR
    M3 -->|"Adaptive TRP Timer"| M4
    UI_IN --> M4

    M2 -->|"Intentional Barge-In (>= 0.72)"| M5
    M2 -->|"Spectral Telemetry"| SPEC
    M4 -->|"Corrected Transcript + Diff"| M6
    M6 -->|"Slots, Confidence & Intent"| M5

    M5 -->|"SpeechSynthesis TTS"| HDR
    M5 -->|"Immutable Job Slots"| CARD
    M5 -->|"On Explicit Confirm"| STORE
    STORE --> DRAW
```

---

## 4-Phase Barge-In Finite State Machine (Module 5)

Per **Dhaval Hemant Shah**, VayuLog enforces **strict state decoupling** between:
- `stableJobCardState` — transactional job slots (`brand`, `tonnage`, `acType`, `refrigerant`, `pressurePsi`, `partReplaced`, `serviceChargeInr`, `paymentMode`, `warrantyFlag`), per-slot confidence scores, and `lastPatchedSlots`.
- `instantaneousResponsePlan` — ephemeral TTS synthesis queue (`IDLE`, `SPEAKING`, `INTERRUPTED`, `COMPLETED`).

Cancelling TTS via `handleIntentionalBargeInPreemption()` immediately aborts `window.speechSynthesis` and records reaction latency (`ms`), while guaranteeing **zero mutation** to `stableJobCardState`.

```mermaid
stateDiagram-v2
    [*] --> CAPTURE: New Job Card

    CAPTURE --> CAPTURE: Missing required slot<br/>(brand / pressurePsi / serviceChargeInr)<br/>Targeted slice follow-up prompt
    CAPTURE --> CONFIRMATION: All 3 required slots >= 0.75 confidence<br/>Short interruptible readback (< 15 words)

    CONFIRMATION --> CONFIGURATION: Barge-in + PATCH_EDIT<br/>(e.g. "Change gas to 120 PSI")<br/>Localized JSON patch + delta readback
    CONFIGURATION --> CONFIRMATION: Patch applied<br/>Await "Confirm" or further edit

    CONFIRMATION --> FINAL_COMMIT: Ambiguous or low-confidence input
    CONFIRMATION --> [*]: Explicit "Confirm" / "Aama" / "Haan"<br/>Commit receipt, stock & warranty

    FINAL_COMMIT --> FINAL_COMMIT: Conservative Guard Active<br/>(confidence < 0.85 or AMBIGUOUS)<br/>Blocks auto-billing; asks disambiguation
    FINAL_COMMIT --> [*]: Explicit Confirm or Cancel Bill
```

---

## Acoustic Barge-In & Noise Rejection Pipeline (Module 2)

Implemented in `src/voice/bargeInClassifier.ts` based on **Bekal et al. (Interspeech 2022)**, the classifier processes real-time FFT magnitude frames (`sampleRate = 48000 Hz`, `fftSize = 2048`, `binHz ≈ 23.44 Hz`):

```mermaid
flowchart LR
    FFT["FFT Bins (1024 bins)"] --> B1["50–250 Hz<br/>Compressor Hum Energy"]
    FFT --> B2["300–3400 Hz<br/>Vocal Formants + Spectral Flux + Crest Ratio"]
    FFT --> B3["3500–8000 Hz<br/>Grinder / Drill High-Freq Energy"]

    B1 --> RATIO["Vocal-to-Noise Ratio<br/>vocal / (compressor + 0.8 * highFreq + 0.015)"]
    B2 --> RATIO
    B3 --> RATIO

    B2 --> PENALTY["Tonal Horn Penalty (Crest > 7.5)<br/>+ Continuity Gate (>= 2 frames or keyword)"]
    RATIO --> SCORE["Fused Context + Acoustic Score<br/>0.68 * acoustic + 0.32 * context"]
    PENALTY --> SCORE
    CTX["Dialogue Context<br/>(Phase Prior + TTS Active + Barge-In Keyword)"] --> SCORE

    SCORE -->|"bargeInScore >= 0.72"| PREEMPT["Intentional Speech -> Cancel TTS"]
    SCORE -->|"bargeInScore < 0.72"| GUARD["Noise Guard -> Suppress & Log Telemetry"]
```

---

## Research-to-Module Mapping

| Module | File | Research Basis | Core Mechanism & Key Constants |
| :--- | :--- | :--- | :--- |
| **M1: Incremental Stability Buffer** | `src/voice/incrementalBuffer.ts` | Addlesee, Yu, & Eshghi (COLING 2020) | Prefix agreement tracker promoting tokens from `unstableTail` to `stableText` after `K = 2` identical interim frames; counts token revisions as **Edit Overhead**. |
| **M2: Acoustic Barge-In Classifier** | `src/voice/bargeInClassifier.ts` | Bekal et al. (Interspeech 2022) | Dual/tri-band spectral energy + half-wave L1 spectral flux + crest-ratio horn guard fused with dialogue priors (`BARGE_IN_THRESHOLD = 0.72`). |
| **M3: Dynamic Turn-Taking** | `src/voice/turnTaking.ts` | Skantze (CSL 2020) | Syntactic Turn-Relevance Place (TRP) classifier: `2200 ms` hold on incomplete cues (`topped up to`, `aana`, `aur`, bare numbers), `1300 ms` neutral mid-card hold, `750 ms` fast endpoint on complete slot/payment closures. |
| **M4: N-Best ASR Correction & ICM** | `src/nlp/asrErrorCorrection.ts` | Ma et al. (2023) & Shankar et al. (2024) | Top `N = 5` XML hypothesis prompt (`<hypothesis1>..5`) + Tanglish/Hinglish In-Context Mixing dictionary (`onnara ton` → `1.5 Ton`, `kapasitar` → `Capacitor`, `aayiram ettu nooru` → `1800`) with bidirectional length & numeric-preservation guards. |
| **M5: State Decoupling & FSM** | `src/state/dialogueEngine.ts` | Dhaval Hemant Shah | 4-phase FSM (`CAPTURE`, `CONFIGURATION`, `CONFIRMATION`, `FINAL_COMMIT`), `< 15`-word interruptible readbacks, localized JSON slot patching, and `FINAL_COMMIT_CONFIDENCE_FLOOR = 0.85`. |
| **M6: Slot Extraction & Telemetry** | `src/nlp/slotExtractor.ts`, `src/state/inventoryStore.ts` | Qin et al. (2023) & Yang et al. (2025) | Deterministic + optional Gemini JSON slot extraction, ASR-bounded per-slot confidence (`SLOT_CONFIDENCE_THRESHOLD = 0.75`), missing-slice recovery, Slot-Filling F1, and TCR telemetry. |

---

## Field Workbench UI & Interactive Controls

Designed specifically for **outdoor daylight legibility** (zero dark neon glare), using a warm architectural blueprint/service-ticket palette (`#F4F1EA` paper, `#FCFBF8` cards, `#1D232A` charcoal ink, copper/steel/sage industrial accents):

- **Interactive Airflow & Acoustic Canvas (`src/components/InteractiveFieldBg.tsx`):** Subtle `32px` drafting grid with pointer-reactive airflow vectors, click/barge-in pressure ripples, and a live acoustic baseline trace coupled to mic & spectral energy.
- **Voice Dispatch Console (`src/components/ListeningHeader.tsx`):** Hands-free `en-IN` mic toggle, 4-phase FSM stepper, one-tap **Quick Say** chips, live `K=2` buffer with TRP progress meter, and collapsible N-Best ICM correction diff.
- **Tap-to-Patch Service Sheet (`src/components/JobCardView.tsx`):** Click any slot card (Brand & Tonnage, Refrigerant & PSI, Part Replaced, Service Charge, Payment Mode, Warranty) to open an inline quick-patch editor (`-5`/`+5` PSI stepper, slider, brand/part/₹ presets) that feeds directly through the NLP/FSM pipeline.
- **18-Band Spectrum Analyzer (`src/components/AcousticBargeInMeter.tsx`):** Hover-inspectable frequency bars (`60 Hz – 3.2 kHz`) with **Test Vocal Frame** and **Test Compressor Spike** triggers.
- **Ground-Truth Simulation Presets (`src/components/PresetSimulatorBar.tsx`):** 4 realistic scenarios (`1. Clean Tanglish`, `2. Noisy Hinglish + Missing ₹`, `3. Mid-Readback Barge-In`, `4. Final Commit Guard`) streaming frame-by-frame through Modules 1–6.
- **Drawers & Post-Commit Workflows:** Searchable **Van Stock & Warranty Queue** (`src/components/VanInventoryDrawer.tsx`), **Research Evaluation Telemetry** with F1 trend chart & event filters (`src/components/TelemetryDrawer.tsx`), and **WhatsApp Customer Receipt Modal** (`src/components/WhatsAppReceiptModal.tsx`).

---

## Project Structure

```text
├── index.html
├── tailwind.config.js
├── src/
│   ├── App.tsx                             # Main workbench orchestration & pipeline wiring
│   ├── index.css                           # Daylight workbench surface tokens
│   ├── types/dialogue.ts                   # Core FSM, slot, acoustic & telemetry types
│   ├── data/testPresets.ts                 # 4 evaluation presets + synthetic FFT generator
│   ├── voice/
│   │   ├── speechController.ts             # Web Speech API + Web Audio AnalyserNode bridge
│   │   ├── incrementalBuffer.ts            # Module 1: K=2 prefix stability & Edit Overhead
│   │   ├── bargeInClassifier.ts            # Module 2: Contextual spectral barge-in gate
│   │   └── turnTaking.ts                   # Module 3: Syntactic TRP endpointing
│   ├── nlp/
│   │   ├── asrErrorCorrection.ts           # Module 4: N-Best XML + ICM error correction
│   │   └── slotExtractor.ts                # Module 6: Slot extraction & F1 evaluation
│   ├── state/
│   │   ├── dialogueEngine.ts               # Module 5: Decoupled 4-phase barge-in FSM
│   │   └── inventoryStore.ts               # LocalStorage persistence, stock & warranty claims
│   └── components/
│       ├── InteractiveFieldBg.tsx          # Pointer & acoustic reactive blueprint canvas
│       ├── ListeningHeader.tsx             # Mic console, FSM stepper, K=2 buffer & TTS bar
│       ├── AcousticBargeInMeter.tsx        # 18-band FFT analyzer & 0.72 gate meter
│       ├── JobCardView.tsx                 # Interactive tap-to-patch job-card worksheet
│       ├── PresetSimulatorBar.tsx          # Ground-truth scenario runner
│       ├── VanInventoryDrawer.tsx          # Live van stock, warranty claims & job history
│       ├── TelemetryDrawer.tsx             # TCR, F1 chart, latency & filtered event log
│       └── WhatsAppReceiptModal.tsx        # Receipt preview, copy & wa.me dispatch
└── tests/
    ├── module1_incrementalBuffer.test.ts
    ├── module2_bargeInNoiseHandling.test.ts
    ├── module3_turnTaking.test.ts
    ├── module4_asrErrorCorrection.test.ts
    ├── module5_dialogueBargeInFsm.test.ts
    ├── module6_slotFillingAndPresets.test.ts
    └── appIntegration.test.tsx
```

---

## Quick Start

### Prerequisites
- **Node.js** `>= 18` and **npm**
- Chrome or Edge recommended for live `Web Speech API` (`SpeechRecognition` `en-IN`) + `Web Audio API` microphone input; all presets, manual commands, and tap-to-patch controls also work completely offline in any modern browser.

### Setup & Run

```bash
npm install
cp .env.example .env   # Optional: set VITE_GEMINI_API_KEY for live Gemini N-Best & slot calls
npm run dev
```

When `VITE_GEMINI_API_KEY` is omitted, Modules 4 and 6 automatically run on the built-in deterministic Tanglish/Hinglish ICM phonetic dictionary and slot extractor without external network dependencies.

---

## Scripts & Verification

```bash
npm run typecheck   # TypeScript strict check (tsc --noEmit)
npm test            # Run Vitest unit & UI integration suite
npm run build       # Production TypeScript + Vite bundle
```
