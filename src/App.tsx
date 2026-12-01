import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  IDLE_ACOUSTIC_FEATURES,
  SIMULATION_PRESETS,
  synthesizeSpectrumBins,
  type SimulationPreset,
} from './data/testPresets';
import {
  detectIndianLanguageFromText,
  getIndianLanguageProfile,
  INDIAN_LANGUAGES,
  type IndianLanguageCode,
} from './data/indianLanguages';
import { correctAsrNBest } from './nlp/asrErrorCorrection';
import {
  LLM_PROVIDER_PRESETS,
  loadLlmConfig,
  runLlmConversationalTurn,
  saveLlmConfig,
  testLlmConnection,
} from './nlp/llmEngine';
import { computeSlotFillingF1, extractSlotsWithFallback } from './nlp/slotExtractor';
import {
  createInitialDialogueEngineState,
  handleIntentionalBargeInPreemption,
  processTurnInDialogueEngine,
  type DialogueEngineState,
} from './state/dialogueEngine';
import {
  appendTelemetryEvent,
  commitJobCardSideEffects,
  hydrateStoresFromIndexedDb,
  loadCompletedJobs,
  loadCustomLexicon,
  loadInventory,
  loadTelemetry,
  loadWarrantyQueue,
  resetAllLocalStores,
  saveCustomLexicon,
  saveInventory,
  saveTelemetry,
  saveWarrantyQueue,
} from './state/inventoryStore';
import {
  flushOfflineSyncQueue,
  loadSyncQueueFromDb,
  loadSyncQueueSync,
} from './state/offlineSyncDb';
import type {
  AsrCorrectionResult,
  BargeInDecision,
  CompletedJobCard,
  ConversationTurn,
  CustomLexiconEntry,
  EndpointingDecision,
  IncrementalBufferSnapshot,
  LlmEngineConfig,
  NameplateParseResult,
  NBestHypothesis,
  OfflineSyncRecord,
  SlotName,
  TelemetryState,
  VanInventoryItem,
  WarrantyClaim,
} from './types/dialogue';
import { BluetoothHeadsetController } from './voice/bluetoothHeadset';
import {
  BARGE_IN_THRESHOLD,
  ContextualBargeInClassifier,
  detectExpectedBargeInKeyword,
} from './voice/bargeInClassifier';
import { IncrementalStabilityBuffer } from './voice/incrementalBuffer';
import {
  DEFAULT_VOICE_SETTINGS,
  SpeechController,
  type DspTelemetrySnapshot,
  type VoiceSettings,
} from './voice/speechController';
import { evaluateSyntacticEndpointing } from './voice/turnTaking';
import { AcousticBargeInMeter } from './components/AcousticBargeInMeter';
import { InteractiveFieldBg } from './components/InteractiveFieldBg';
import { JobCardView } from './components/JobCardView';
import { LexiconModal } from './components/LexiconModal';
import { ListeningHeader } from './components/ListeningHeader';
import { NameplateOcrModal } from './components/NameplateOcrModal';
import { PresetSimulatorBar } from './components/PresetSimulatorBar';
import { TelemetryDrawer } from './components/TelemetryDrawer';
import { VanInventoryDrawer } from './components/VanInventoryDrawer';
import { WhatsAppReceiptModal } from './components/WhatsAppReceiptModal';

const INITIAL_BUFFER_SNAPSHOT: IncrementalBufferSnapshot = {
  stableText: '',
  unstableTail: '',
  editOverhead: 0,
  totalTokensCommitted: 0,
  frameCount: 0,
};

const INITIAL_ENDPOINTING: EndpointingDecision = {
  silenceWindowMs: 1300,
  status: 'NEUTRAL',
  matchedCue: null,
  reason: 'Waiting for speech stream',
};

const INITIAL_BARGE_IN_DECISION: BargeInDecision = {
  bargeInScore: 0,
  isIntentionalBargeIn: false,
  threshold: BARGE_IN_THRESHOLD,
  reason: 'Standby — rooftop noise classifier ready',
  acousticScore: 0,
  contextScore: 0,
  features: IDLE_ACOUSTIC_FEATURES,
  timestamp: Date.now(),
};

const VOICE_SETTINGS_KEY = 'vayulog_voice_settings_v1';

function loadVoiceSettings(): VoiceSettings {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return DEFAULT_VOICE_SETTINGS;
    }
    const raw = window.localStorage.getItem(VOICE_SETTINGS_KEY);
    if (!raw) return DEFAULT_VOICE_SETTINGS;
    return { ...DEFAULT_VOICE_SETTINGS, ...(JSON.parse(raw) as Partial<VoiceSettings>) };
  } catch {
    return DEFAULT_VOICE_SETTINGS;
  }
}

export function App() {
  const [engineState, setEngineState] = useState<DialogueEngineState>(() =>
    createInitialDialogueEngineState()
  );
  const engineStateRef = useRef<DialogueEngineState>(engineState);
  engineStateRef.current = engineState;

  const [isListening, setIsListening] = useState(false);
  const [micNotice, setMicNotice] = useState<string | null>(null);
  const [bufferSnapshot, setBufferSnapshot] =
    useState<IncrementalBufferSnapshot>(INITIAL_BUFFER_SNAPSHOT);
  const [endpointing, setEndpointing] = useState<EndpointingDecision>(INITIAL_ENDPOINTING);
  const [acousticDecision, setAcousticDecision] =
    useState<BargeInDecision>(INITIAL_BARGE_IN_DECISION);
  const [lastCorrection, setLastCorrection] = useState<AsrCorrectionResult | null>(null);
  const [conversationTurns, setConversationTurns] = useState<ConversationTurn[]>([]);
  const conversationTurnsRef = useRef<ConversationTurn[]>([]);
  conversationTurnsRef.current = conversationTurns;

  const [inventory, setInventory] = useState<VanInventoryItem[]>(() => loadInventory());
  const [warrantyQueue, setWarrantyQueue] = useState<WarrantyClaim[]>(() => loadWarrantyQueue());
  const [completedJobs, setCompletedJobs] = useState<CompletedJobCard[]>(() => loadCompletedJobs());
  const [telemetry, setTelemetry] = useState<TelemetryState>(() => loadTelemetry());

  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [isRunningPreset, setIsRunningPreset] = useState(false);

  const [isInventoryOpen, setIsInventoryOpen] = useState(false);
  const [isTelemetryOpen, setIsTelemetryOpen] = useState(false);
  const [isLexiconOpen, setIsLexiconOpen] = useState(false);
  const [isOcrOpen, setIsOcrOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [fieldLabOpen, setFieldLabOpen] = useState(false);
  const [detectedLangNotice, setDetectedLangNotice] = useState<string | null>(null);
  const [customLexicon, setCustomLexicon] = useState<CustomLexiconEntry[]>(() =>
    loadCustomLexicon()
  );
  const customLexiconRef = useRef<CustomLexiconEntry[]>(customLexicon);
  customLexiconRef.current = customLexicon;
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(() => loadVoiceSettings());
  const voiceSettingsRef = useRef<VoiceSettings>(voiceSettings);
  voiceSettingsRef.current = voiceSettings;
  const [llmConfig, setLlmConfig] = useState<LlmEngineConfig>(() => loadLlmConfig());
  const llmConfigRef = useRef<LlmEngineConfig>(llmConfig);
  llmConfigRef.current = llmConfig;
  const [llmStatusNotice, setLlmStatusNotice] = useState<string | null>(null);
  const [isTestingLlm, setIsTestingLlm] = useState(false);
  const voiceLanguageRef = useRef<IndianLanguageCode>(voiceSettings.language);
  voiceLanguageRef.current = voiceSettings.language;
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>(() =>
    SpeechController.getAvailableVoices()
  );
  const [asrAdapterLabel, setAsrAdapterLabel] = useState<string | null>(null);
  const [ttsSource, setTtsSource] = useState<'CACHE' | 'NEURAL_EDGE' | 'OS_NATURAL' | null>(null);
  const [ttsCacheCount, setTtsCacheCount] = useState(0);
  const [isCalibratingSite, setIsCalibratingSite] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncQueue, setSyncQueue] = useState<OfflineSyncRecord[]>(() => loadSyncQueueSync());
  const [pocketModeActive, setPocketModeActive] = useState(false);
  const [headsetEventNotice, setHeadsetEventNotice] = useState<string | null>(null);
  const headsetControllerRef = useRef<BluetoothHeadsetController | null>(null);
  const [dspTelemetry, setDspTelemetry] = useState<DspTelemetrySnapshot>({
    workletActive: false,
    echoCancellationErleDb: 0,
    noiseFloorRms: 0.015,
    rnnoiseGain: 1.0,
    siteCalibration: null,
  });
  const [receiptModalData, setReceiptModalData] = useState<{
    completedJob: CompletedJobCard | null;
    deductedItems: string[];
    warrantyClaim: WarrantyClaim | null;
  }>({ completedJob: null, deductedItems: [], warrantyClaim: null });

  const simClassifierRef = useRef(new ContextualBargeInClassifier());
  const simBufferRef = useRef(new IncrementalStabilityBuffer(2));
  const speechControllerRef = useRef<SpeechController | null>(null);

  const inventoryRef = useRef(inventory);
  inventoryRef.current = inventory;
  const warrantyRef = useRef(warrantyQueue);
  warrantyRef.current = warrantyQueue;
  const jobsRef = useRef(completedJobs);
  jobsRef.current = completedJobs;

  const commitJobSideEffects = useCallback((stateToCommit: DialogueEngineState) => {
    const result = commitJobCardSideEffects(
      stateToCommit.stableJobCardState,
      inventoryRef.current,
      warrantyRef.current,
      jobsRef.current
    );

    setInventory(result.nextInventory);
    setWarrantyQueue(result.nextClaims);
    setCompletedJobs(result.nextJobs);
    setSyncQueue(result.syncQueue);
    setReceiptModalData({
      completedJob: result.completedJob,
      deductedItems: result.deductedItems,
      warrantyClaim: result.newClaim,
    });

    const isCurrentlyOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    if (isCurrentlyOnline) {
      void flushOfflineSyncQueue({ isOnline: true }).then((syncRes) => {
        setSyncQueue(syncRes.queue);
      });
    }

    setTelemetry((prev) => {
      const nextCompleted = prev.completedTasks + 1;
      const nextSessions = Math.max(prev.totalSessions + 1, nextCompleted);
      const next: TelemetryState = {
        ...prev,
        totalSessions: nextSessions,
        completedTasks: nextCompleted,
        taskCompletionRate: Math.round((nextCompleted / nextSessions) * 100) / 100,
      };
      return appendTelemetryEvent(
        next,
        'Module 5/6',
        `Committed ${result.completedJob.id} (₹${stateToCommit.stableJobCardState.serviceChargeInr ?? 0}); deducted ${result.deductedItems.length} stock item(s).`,
        'success'
      );
    });
  }, []);

  const processUtterancePipeline = useCallback(
    async (
      hypotheses: NBestHypothesis[],
      asrConfidence: number,
      baseEngineOverride?: DialogueEngineState,
      groundTruth?: SimulationPreset['groundTruth'],
      options?: { allowAutoLanguageSwitch?: boolean }
    ) => {
      const currentEngine = baseEngineOverride ?? engineStateRef.current;
      const allowSwitch = options?.allowAutoLanguageSwitch ?? true;

      // Automatic Indian Language Detection (native script or code-mixed cues)
      const topRawText = hypotheses[0]?.transcript ?? '';
      let activeLanguage = voiceLanguageRef.current;
      if (voiceSettingsRef.current.autoDetectLanguage && topRawText) {
        const detected = detectIndianLanguageFromText(topRawText);
        if (detected) {
          const detectedProfile = getIndianLanguageProfile(detected.code);
          if (allowSwitch && detected.code !== activeLanguage) {
            activeLanguage = detected.code;
            voiceLanguageRef.current = detected.code;
            setVoiceSettings((prev) => ({
              ...prev,
              language: detected.code,
              voiceURI: null,
            }));
            setDetectedLangNotice(
              `Auto-switched to ${detectedProfile.nativeName} (${detectedProfile.code}) · ${detected.reason}`
            );
          } else {
            setDetectedLangNotice(
              `Detected ${detectedProfile.name} (${detected.reason})`
            );
          }
        }
      }

      // Module 4: N-Best Generative / ICM Dictionary Correction + Technician-Adaptive Lexicon
      const activeGeminiKey =
        llmConfigRef.current.provider === 'gemini' && llmConfigRef.current.apiKey.trim()
          ? llmConfigRef.current.apiKey.trim()
          : undefined;

      const correction = await correctAsrNBest(hypotheses, {
        customLexicon: customLexiconRef.current,
        apiKey: activeGeminiKey,
      });
      setLastCorrection(correction);

      // Module 6: Slot Extraction & Intent Classification
      const extraction = await extractSlotsWithFallback(
        correction.correctedText,
        asrConfidence,
        currentEngine.phase,
        { apiKey: activeGeminiKey }
      );

      // Optional live LLM Brain (Ollama / Gemini / Groq / OpenAI-compatible) for natural human dialogue
      const extractedSlotCount = Object.keys(extraction.slots).length;
      const isConversationalTurn =
        currentEngine.phase !== 'FINAL_COMMIT' &&
        extractedSlotCount === 0 &&
        (extraction.detectedIntent === 'NONE' || extraction.detectedIntent === 'AMBIGUOUS');

      const llmResult = isConversationalTurn
        ? await runLlmConversationalTurn({
            config: llmConfigRef.current,
            utteranceText: topRawText || correction.correctedText,
            language: activeLanguage,
            phase: currentEngine.phase,
            card: currentEngine.stableJobCardState,
            history: conversationTurnsRef.current,
          })
        : null;

      if (llmResult) {
        setLlmStatusNotice(`${llmResult.modelUsed} · ${llmResult.latencyMs} ms`);
      }

      // Module 5: 4-Phase FSM Transition (natural conversational follow-through + localized TTS)
      const outcome = processTurnInDialogueEngine(
        currentEngine,
        extraction,
        asrConfidence,
        activeLanguage,
        {
          utteranceText: topRawText || correction.correctedText,
          history: conversationTurnsRef.current,
          assistantReplyOverride: llmResult?.reply ?? null,
        }
      );
      setEngineState(outcome.state);
      engineStateRef.current = outcome.state;

      const userSpoken = (topRawText || correction.correctedText).trim();
      const assistantReply = outcome.ttsUtterance?.text?.trim() ?? '';
      if (userSpoken || assistantReply) {
        const nowTs = Date.now();
        setConversationTurns((prev) => {
          const next = [...prev];
          if (userSpoken) {
            next.push({
              id: `turn_u_${nowTs}_${Math.random().toString(36).slice(2, 5)}`,
              role: 'tech',
              text: userSpoken,
              language: activeLanguage,
              kind: outcome.turnKind,
              timestamp: nowTs,
            });
          }
          if (assistantReply) {
            next.push({
              id: `turn_a_${nowTs}_${Math.random().toString(36).slice(2, 5)}`,
              role: 'assistant',
              text: assistantReply,
              language: activeLanguage,
              kind: outcome.turnKind,
              timestamp: nowTs + 1,
            });
          }
          const trimmed = next.slice(-12);
          conversationTurnsRef.current = trimmed;
          return trimmed;
        });
      }

      if (outcome.ttsUtterance) {
        speechControllerRef.current?.speak(outcome.ttsUtterance.text);
      }

      if (outcome.shouldCommitSideEffects) {
        commitJobSideEffects(outcome.state);
      }

      // Telemetry updates (Module 1, 4, 6)
      setTelemetry((prev) => {
        let next: TelemetryState = {
          ...prev,
          lastAsrDiff: {
            rawTop1: correction.rawTop1,
            correctedText: correction.correctedText,
            replacements: correction.appliedReplacements,
          },
        };

        if (groundTruth && Object.keys(groundTruth).length > 0) {
          const f1Res = computeSlotFillingF1(outcome.state.stableJobCardState, groundTruth);
          const nextHistory = [...prev.f1History, f1Res.f1].slice(-20);
          const avgF1 =
            Math.round((nextHistory.reduce((a, b) => a + b, 0) / nextHistory.length) * 1000) / 1000;
          const nextSessions = prev.totalSessions + 1;
          const nextCompleted =
            outcome.state.phase === 'CONFIRMATION' || outcome.shouldCommitSideEffects
              ? prev.completedTasks + 1
              : prev.completedTasks;

          next = {
            ...next,
            totalSessions: nextSessions,
            completedTasks: nextCompleted,
            taskCompletionRate: Math.round((nextCompleted / nextSessions) * 100) / 100,
            lastSlotF1: f1Res.f1,
            averageSlotF1: avgF1,
            f1History: nextHistory,
          };
          next = appendTelemetryEvent(
            next,
            'Module 6 Eval',
            `Slot-Filling F1=${f1Res.f1.toFixed(2)} (P=${f1Res.precision.toFixed(2)}, R=${f1Res.recall.toFixed(2)}) · Phase → ${outcome.state.phase}`,
            'info'
          );
        } else {
          next = appendTelemetryEvent(
            next,
            'Module 5 FSM',
            `Phase=${outcome.state.phase} · Intent=${extraction.detectedIntent} · "${outcome.ttsUtterance?.text ?? ''}"`,
            outcome.state.needsDisambiguation ? 'warn' : 'info'
          );
        }

        saveTelemetry(next);
        return next;
      });

      return outcome;
    },
    [commitJobSideEffects]
  );

  // Initialize SpeechController once
  useEffect(() => {
    const controller = new SpeechController(
      {
        onBufferUpdate: (snapshot, ep) => {
          setBufferSnapshot(snapshot);
          setEndpointing(ep);
          if (snapshot.editOverhead > 0) {
            setTelemetry((prev) => {
              const next = { ...prev, editOverheadCount: Math.max(prev.editOverheadCount, snapshot.editOverhead) };
              saveTelemetry(next);
              return next;
            });
          }
        },
        onUtteranceEndpointed: (hyps) => {
          const avgConf = hyps[0]?.confidence ?? 0.88;
          void processUtterancePipeline(hyps, avgConf);
        },
        onAcousticDecision: (decision) => {
          setAcousticDecision(decision);
          const current = engineStateRef.current;

          if (decision.isIntentionalBargeIn && current.instantaneousResponsePlan.status === 'SPEAKING') {
            const preempted = handleIntentionalBargeInPreemption(
              current,
              decision,
              () => speechControllerRef.current?.cancelTts(true)
            );
            setEngineState(preempted);
            engineStateRef.current = preempted;

            setTelemetry((prev) => {
              const latencies = preempted.lastBargeInLatencyMs !== null
                ? [...prev.bargeInLatenciesMs, preempted.lastBargeInLatencyMs].slice(-20)
                : prev.bargeInLatenciesMs;
              const next: TelemetryState = {
                ...prev,
                validBargeIns: prev.validBargeIns + 1,
                lastBargeInLatencyMs: preempted.lastBargeInLatencyMs,
                bargeInLatenciesMs: latencies,
              };
              return appendTelemetryEvent(
                next,
                'Module 2/5 Barge-In',
                `Intentional barge-in (score=${decision.bargeInScore.toFixed(2)}) · TTS cancelled in ${preempted.lastBargeInLatencyMs} ms`,
                'barge_in'
              );
            });
          } else if (
            !decision.isIntentionalBargeIn &&
            decision.features.rmsEnergy >= 0.14 &&
            current.instantaneousResponsePlan.status === 'SPEAKING'
          ) {
            setTelemetry((prev) => {
              const next = { ...prev, suppressedNoiseEvents: prev.suppressedNoiseEvents + 1 };
              return appendTelemetryEvent(
                next,
                'Module 2 Guard',
                decision.reason,
                'noise_suppressed'
              );
            });
          }
        },
        onTtsStateChange: (speaking, source) => {
          if (source) {
            setTtsSource(source);
            setTtsCacheCount(controller.getTtsCacheCount());
          }
          setEngineState((prev) => {
            if (!speaking && prev.instantaneousResponsePlan.status === 'SPEAKING') {
              return {
                ...prev,
                instantaneousResponsePlan: {
                  ...prev.instantaneousResponsePlan,
                  status: 'COMPLETED',
                },
              };
            }
            return prev;
          });
        },
        onMicStateChange: (listening, notice) => {
          setIsListening(listening);
          setMicNotice(notice ?? null);
        },
        onDspTelemetry: (snap) => {
          setDspTelemetry(snap);
        },
        onAsrAdapterChange: (label) => {
          setAsrAdapterLabel(label);
        },
      },
      () => ({ phase: engineStateRef.current.phase })
    );

    speechControllerRef.current = controller;
    controller.setVoiceSettings(voiceSettings);
    return () => {
      controller.stopListening();
      controller.cancelTts();
    };
  }, [processUtterancePipeline]);

  // Sync voice settings & listen for async browser SpeechSynthesis voices
  useEffect(() => {
    speechControllerRef.current?.setVoiceSettings(voiceSettings);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(VOICE_SETTINGS_KEY, JSON.stringify(voiceSettings));
      }
    } catch {
      // Ignore storage errors
    }
  }, [voiceSettings]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const syncVoices = () => {
      setAvailableVoices(SpeechController.getAvailableVoices());
    };
    syncVoices();
    const synth = window.speechSynthesis;
    synth.addEventListener?.('voiceschanged', syncVoices);
    return () => {
      synth.removeEventListener?.('voiceschanged', syncVoices);
    };
  }, []);

  const handleToggleMic = useCallback(() => {
    if (isListening) {
      speechControllerRef.current?.stopListening();
    } else {
      void speechControllerRef.current?.startListening();
    }
  }, [isListening]);

  const handleUpdateVoiceSettings = useCallback((patch: Partial<VoiceSettings>) => {
    setVoiceSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleTestVoice = useCallback(() => {
    const profile = getIndianLanguageProfile(voiceLanguageRef.current);
    speechControllerRef.current?.speak(profile.sampleTtsText);
  }, []);

  const handleClearTtsCache = useCallback(() => {
    void speechControllerRef.current?.clearTtsCache().then(() => {
      setTtsCacheCount(0);
    });
  }, []);

  const handleCalibrateSiteNoise = useCallback(() => {
    setIsCalibratingSite(true);
    speechControllerRef.current?.calibrateSiteNoise(900, (profile) => {
      setIsCalibratingSite(false);
      simClassifierRef.current.setSiteCalibration(profile);
      setTelemetry((prev) =>
        appendTelemetryEvent(
          prev,
          'Module 2 DSP',
          `Site noise floor calibrated (comp=${profile.compressorFloor.toFixed(3)}, rms=${profile.rmsFloor.toFixed(3)})`,
          'info'
        )
      );
    });
  }, []);

  const handleSyncNow = useCallback(() => {
    void flushOfflineSyncQueue({ isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true }).then(
      (res) => {
        setSyncQueue(res.queue);
        if (res.syncedCount > 0) {
          setTelemetry((prev) =>
            appendTelemetryEvent(
              prev,
              'Offline Sync',
              `Synced ${res.syncedCount} queued IndexedDB record(s) over network.`,
              'success'
            )
          );
        }
      }
    );
  }, []);

  const handleUpdateLlmConfig = useCallback((patch: Partial<LlmEngineConfig>) => {
    setLlmConfig((prev) => {
      let next: LlmEngineConfig = { ...prev, ...patch };
      if (patch.provider && patch.provider !== prev.provider) {
        const preset = LLM_PROVIDER_PRESETS[patch.provider];
        next = {
          ...next,
          provider: patch.provider,
          baseUrl: patch.baseUrl ?? preset.baseUrl,
          model: patch.model ?? preset.defaultModel,
        };
      }
      saveLlmConfig(next);
      llmConfigRef.current = next;
      setLlmStatusNotice(null);
      return next;
    });
  }, []);

  const handleTestLlm = useCallback(() => {
    setIsTestingLlm(true);
    setLlmStatusNotice('Testing LLM engine...');
    void testLlmConnection(llmConfigRef.current, voiceLanguageRef.current).then((res) => {
      setIsTestingLlm(false);
      setLlmStatusNotice(res.message);
      if (res.ok && res.sampleReply) {
        speechControllerRef.current?.speak(res.sampleReply);
      }
    });
  }, []);

  const handleTogglePocketMode = useCallback(() => {
    const controller = headsetControllerRef.current;
    if (!controller) return;
    if (controller.isPocketModeActive()) {
      controller.disablePocketMode();
      setPocketModeActive(false);
      setHeadsetEventNotice(null);
    } else {
      void controller.enablePocketMode().then((ok) => {
        setPocketModeActive(ok);
        setHeadsetEventNotice(
          'Pocket Neckband Mode ON · Play/Pause: Mic or Barge-In · Next: Confirm · Prev: Hold'
        );
      });
    }
  }, []);

  const triggerSimulatedBargeIn = useCallback((utteranceHint = 'Change gas to 120 PSI') => {
    const startMs = performance.now();
    const bins1 = synthesizeSpectrumBins('HUMAN_SPEECH', 0);
    const bins2 = synthesizeSpectrumBins('HUMAN_SPEECH', 1);
    const kw = detectExpectedBargeInKeyword(utteranceHint);
    const ctx = {
      phase: engineStateRef.current.phase === 'CAPTURE' ? 'CONFIRMATION' : engineStateRef.current.phase,
      isTtsSpeaking: true,
      hasExpectedKeyword: kw.hasExpectedKeyword,
      keywordMatched: kw.keywordMatched,
    };

    simClassifierRef.current.classifyFromBuffers(bins1, 48000, 2048, ctx);
    const decision = simClassifierRef.current.classifyFromBuffers(bins2, 48000, 2048, ctx);
    setAcousticDecision(decision);

    const preempted = handleIntentionalBargeInPreemption(
      engineStateRef.current,
      decision,
      () => speechControllerRef.current?.cancelTts(true),
      startMs
    );
    setEngineState(preempted);
    engineStateRef.current = preempted;

    setTelemetry((prev) => {
      const latencies =
        preempted.lastBargeInLatencyMs !== null
          ? [...prev.bargeInLatenciesMs, preempted.lastBargeInLatencyMs].slice(-20)
          : prev.bargeInLatenciesMs;
      const next: TelemetryState = {
        ...prev,
        validBargeIns: prev.validBargeIns + 1,
        lastBargeInLatencyMs: preempted.lastBargeInLatencyMs,
        bargeInLatenciesMs: latencies,
      };
      return appendTelemetryEvent(
        next,
        'Module 2/5 Barge-In',
        `Preempted TTS in ${preempted.lastBargeInLatencyMs} ms (score=${decision.bargeInScore.toFixed(2)}) · State preserved`,
        'barge_in'
      );
    });
  }, []);

  const handleInjectCompressorNoise = useCallback(() => {
    const bins = synthesizeSpectrumBins('COMPRESSOR_HUM', 0);
    const decision = simClassifierRef.current.classifyFromBuffers(bins, 48000, 2048, {
      phase: engineStateRef.current.phase,
      isTtsSpeaking: true,
      hasExpectedKeyword: false,
      keywordMatched: null,
    });
    setAcousticDecision(decision);

    setTelemetry((prev) => {
      const next = {
        ...prev,
        suppressedNoiseEvents: prev.suppressedNoiseEvents + 1,
      };
      return appendTelemetryEvent(
        next,
        'Module 2 Noise Filter',
        decision.reason,
        'noise_suppressed'
      );
    });
  }, []);

  const handleTestVocalSpeech = useCallback(() => {
    const bins1 = synthesizeSpectrumBins('HUMAN_SPEECH', 1);
    const bins2 = synthesizeSpectrumBins('HUMAN_SPEECH', 0);
    const ctx = {
      phase: engineStateRef.current.phase === 'CAPTURE' ? 'CONFIRMATION' : engineStateRef.current.phase,
      isTtsSpeaking: true,
      hasExpectedKeyword: true,
      keywordMatched: 'confirm',
    };
    simClassifierRef.current.classifyFromBuffers(bins1, 48000, 2048, ctx);
    const decision = simClassifierRef.current.classifyFromBuffers(bins2, 48000, 2048, ctx);
    setAcousticDecision(decision);
  }, []);

  const handleRunPreset = useCallback(
    async (preset: SimulationPreset) => {
      setIsRunningPreset(true);
      setActivePresetId(preset.id);
      simBufferRef.current.reset();
      simClassifierRef.current.reset();

      let baseEngine = engineStateRef.current;

      // Preset 1 & 2 start a clean job card capture session
      if (preset.id === 'preset-1-tanglish' || preset.id === 'preset-2-hinglish-noisy') {
        baseEngine = createInitialDialogueEngineState();
        setEngineState(baseEngine);
        engineStateRef.current = baseEngine;
      }

      // Preset 3 requires active CONFIRMATION TTS readback to demonstrate mid-sentence patch
      if (preset.id === 'preset-3-barge-in-edit') {
        if (!baseEngine.stableJobCardState.brand) {
          const seedPreset = SIMULATION_PRESETS[0];
          const seedCorrection = await correctAsrNBest(seedPreset.hypotheses, { forceLocal: true });
          const seedExtract = await extractSlotsWithFallback(
            seedCorrection.correctedText,
            seedPreset.asrConfidence,
            'CAPTURE',
            { forceLocal: true }
          );
          const seededOutcome = processTurnInDialogueEngine(
            createInitialDialogueEngineState(),
            seedExtract,
            seedPreset.asrConfidence
          );
          baseEngine = seededOutcome.state;
        }
        baseEngine = {
          ...baseEngine,
          phase: 'CONFIRMATION',
          instantaneousResponsePlan: {
            utteranceId: `utt_seed_${Date.now()}`,
            text: 'Logged LG 1.5T, R32 115 PSI, Capacitor, ₹1,800 UPI. Say Change or Confirm.',
            isInterruptible: true,
            status: 'SPEAKING',
            startedAt: Date.now(),
            interruptedAt: null,
          },
        };
        setEngineState(baseEngine);
        engineStateRef.current = baseEngine;
        speechControllerRef.current?.speak(baseEngine.instantaneousResponsePlan.text);
        await wait(110);

        // Now trigger genuine Module 2 + Module 5 vocal barge-in preemption
        triggerSimulatedBargeIn(preset.hypotheses[0].transcript);
        baseEngine = engineStateRef.current;
      }

      // Preset 4 requires FINAL_COMMIT phase to demonstrate Conservative Intervention Policy
      if (preset.id === 'preset-4-conservative-guard') {
        if (!baseEngine.stableJobCardState.brand || baseEngine.stableJobCardState.serviceChargeInr === null) {
          const seedPreset = SIMULATION_PRESETS[0];
          const seedCorrection = await correctAsrNBest(seedPreset.hypotheses, { forceLocal: true });
          const seedExtract = await extractSlotsWithFallback(
            seedCorrection.correctedText,
            seedPreset.asrConfidence,
            'CAPTURE',
            { forceLocal: true }
          );
          const seededOutcome = processTurnInDialogueEngine(
            createInitialDialogueEngineState(),
            seedExtract,
            seedPreset.asrConfidence
          );
          baseEngine = seededOutcome.state;
        }
        baseEngine = {
          ...baseEngine,
          phase: 'FINAL_COMMIT',
          instantaneousResponsePlan: {
            utteranceId: `utt_commit_${Date.now()}`,
            text: 'Finalizing ₹1,800 bill. Say Confirm or Cancel.',
            isInterruptible: true,
            status: 'SPEAKING',
            startedAt: Date.now(),
            interruptedAt: null,
          },
        };
        setEngineState(baseEngine);
        engineStateRef.current = baseEngine;
      }

      // If Preset 2, inject compressor noise spike first and log suppressed event
      if (preset.acousticProfile === 'COMPRESSOR_SPIKE_THEN_SPEECH') {
        handleInjectCompressorNoise();
        await wait(90);
      }

      // Stream frames through Module 1 IncrementalStabilityBuffer & Module 3 Endpointing
      for (let i = 0; i < preset.streamingFrames.length; i += 1) {
        const frame = preset.streamingFrames[i];
        const isLast = i === preset.streamingFrames.length - 1;
        const snap = simBufferRef.current.ingestFrame(frame, isLast);
        const ep = evaluateSyntacticEndpointing(frame);
        setBufferSnapshot(snap);
        setEndpointing(ep);

        // Update live acoustic meter according to preset profile
        const binKind =
          preset.acousticProfile === 'AMBIGUOUS_CHATTER' ? 'AMBIGUOUS_CHATTER' : 'HUMAN_SPEECH';
        const bins = synthesizeSpectrumBins(binKind, i);
        const kw = detectExpectedBargeInKeyword(frame);
        const decision = simClassifierRef.current.classifyFromBuffers(bins, 48000, 2048, {
          phase: baseEngine.phase,
          isTtsSpeaking: baseEngine.instantaneousResponsePlan.status === 'SPEAKING',
          hasExpectedKeyword: kw.hasExpectedKeyword,
          keywordMatched: kw.keywordMatched,
        });
        setAcousticDecision(decision);

        if (snap.editOverhead > 0) {
          setTelemetry((prev) => ({
            ...prev,
            editOverheadCount: prev.editOverheadCount + 1,
          }));
        }
        await wait(45);
      }

      await processUtterancePipeline(
        preset.hypotheses,
        preset.asrConfidence,
        baseEngine,
        preset.groundTruth,
        { allowAutoLanguageSwitch: false }
      );
      setIsRunningPreset(false);
    },
    [handleInjectCompressorNoise, processUtterancePipeline, triggerSimulatedBargeIn]
  );

  const handleManualUtterance = useCallback(
    async (text: string) => {
      const snap = simBufferRef.current.ingestFrame(text, true);
      setBufferSnapshot(snap);
      setEndpointing(evaluateSyntacticEndpointing(text));
      simBufferRef.current.reset();

      if (engineStateRef.current.instantaneousResponsePlan.status === 'SPEAKING') {
        triggerSimulatedBargeIn(text);
      }

      await processUtterancePipeline(
        [{ rank: 1, confidence: 0.94, transcript: text }],
        0.94
      );
    },
    [processUtterancePipeline, triggerSimulatedBargeIn]
  );

  const handleConfirmAndSend = useCallback(() => {
    void processUtterancePipeline(
      [{ rank: 1, confidence: 0.96, transcript: 'Confirm' }],
      0.96
    );
  }, [processUtterancePipeline]);

  const handleCancelBill = useCallback(() => {
    void processUtterancePipeline(
      [{ rank: 1, confidence: 0.96, transcript: 'Cancel' }],
      0.96
    );
  }, [processUtterancePipeline]);

  const handleResetTurn = useCallback(() => {
    speechControllerRef.current?.cancelTts();
    simBufferRef.current.reset();
    simClassifierRef.current.reset();
    const fresh = createInitialDialogueEngineState();
    setEngineState(fresh);
    engineStateRef.current = fresh;
    setBufferSnapshot(INITIAL_BUFFER_SNAPSHOT);
    setEndpointing(INITIAL_ENDPOINTING);
    setAcousticDecision(INITIAL_BARGE_IN_DECISION);
    setLastCorrection(null);
    setConversationTurns([]);
    conversationTurnsRef.current = [];
    setActivePresetId(null);
    setDetectedLangNotice(null);
  }, []);

  const handleSimulateBargeIn = useCallback(
    () => triggerSimulatedBargeIn('Change'),
    [triggerSimulatedBargeIn]
  );

  const handleOpenInventory = useCallback(() => setIsInventoryOpen(true), []);
  const handleOpenTelemetry = useCallback(() => setIsTelemetryOpen(true), []);
  const handleOpenLexicon = useCallback(() => setIsLexiconOpen(true), []);
  const handleOpenOcr = useCallback(() => setIsOcrOpen(true), []);
  const handleToggleShortcuts = useCallback(() => setShortcutsOpen((v) => !v), []);

  const handleAddLexiconEntry = useCallback(
    (entry: Omit<CustomLexiconEntry, 'id' | 'createdAt'>) => {
      setCustomLexicon((prev) => {
        const next: CustomLexiconEntry[] = [
          {
            ...entry,
            id: `lex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            createdAt: Date.now(),
          },
          ...prev,
        ];
        saveCustomLexicon(next);
        return next;
      });
    },
    []
  );

  const handleDeleteLexiconEntry = useCallback((id: string) => {
    setCustomLexicon((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveCustomLexicon(next);
      return next;
    });
  }, []);

  const handleApplyNameplate = useCallback((parsed: NameplateParseResult) => {
    const cur = engineStateRef.current;
    const prevCard = cur.stableJobCardState;
    const patchedSlots: SlotName[] = [];
    const nextConf = { ...prevCard.confidence };
    const nextCard = { ...prevCard, confidence: nextConf };

    if (parsed.brand) {
      nextCard.brand = parsed.brand;
      nextConf.brand = 0.98;
      patchedSlots.push('brand');
    }
    if (parsed.tonnage) {
      nextCard.tonnage = parsed.tonnage;
      nextConf.tonnage = 0.98;
      patchedSlots.push('tonnage');
    }
    if (parsed.acType) {
      nextCard.acType = parsed.acType;
      nextConf.acType = 0.96;
      patchedSlots.push('acType');
    }
    if (parsed.refrigerant) {
      nextCard.refrigerant = parsed.refrigerant;
      nextConf.refrigerant = 0.98;
      patchedSlots.push('refrigerant');
    }
    if (parsed.modelNumber) {
      nextCard.modelNumber = parsed.modelNumber;
    }
    if (parsed.serialNumber) {
      nextCard.serialNumber = parsed.serialNumber;
    }
    nextCard.lastPatchedSlots = patchedSlots;
    nextCard.updatedAt = Date.now();

    const summary = [
      parsed.brand,
      parsed.tonnage,
      parsed.modelNumber ? `model ${parsed.modelNumber}` : null,
    ]
      .filter(Boolean)
      .join(' ');
    const ttsMsg = `Nameplate scanned: ${summary || 'unit sticker updated'}.`;

    const nextEngine: DialogueEngineState = {
      ...cur,
      stableJobCardState: nextCard,
      instantaneousResponsePlan: {
        utteranceId: `utt_ocr_${Date.now()}`,
        text: ttsMsg,
        isInterruptible: true,
        status: 'SPEAKING',
        startedAt: Date.now(),
        interruptedAt: null,
      },
    };
    setEngineState(nextEngine);
    engineStateRef.current = nextEngine;
    speechControllerRef.current?.speak(ttsMsg);

    setTelemetry((prev) =>
      appendTelemetryEvent(
        prev,
        'Module 6 OCR',
        `Nameplate parsed (${parsed.source}): ${[parsed.brand, parsed.modelNumber, parsed.serialNumber].filter(Boolean).join(' · ')}`,
        'success'
      )
    );
  }, []);

  const handleSubmitManualUtterance = useCallback(
    (txt: string) => {
      void handleManualUtterance(txt);
    },
    [handleManualUtterance]
  );

  const handleRunPresetSafe = useCallback(
    (preset: SimulationPreset) => {
      void handleRunPreset(preset);
    },
    [handleRunPreset]
  );

  const handleCompleteMissingAmount = useCallback(() => {
    void handleManualUtterance('Service charge 2200 Cash');
  }, [handleManualUtterance]);

  // Global keyboard shortcuts for fast hands-on operation
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const isTypingTarget =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.isContentEditable);

      if (e.key === 'Escape') {
        if (isTypingTarget && target) target.blur();
        setIsInventoryOpen(false);
        setIsTelemetryOpen(false);
        setIsLexiconOpen(false);
        setIsOcrOpen(false);
        setShortcutsOpen(false);
        setReceiptModalData({ completedJob: null, deductedItems: [], warrantyClaim: null });
        return;
      }

      if (isTypingTarget) return;

      const key = e.key.toLowerCase();
      if (key === 'm') {
        e.preventDefault();
        handleToggleMic();
      } else if (key === 'l') {
        e.preventDefault();
        setVoiceSettings((prev) => {
          const idx = INDIAN_LANGUAGES.findIndex((l) => l.code === prev.language);
          const nextLang = INDIAN_LANGUAGES[(idx + 1) % INDIAN_LANGUAGES.length].code;
          return { ...prev, language: nextLang, voiceURI: null };
        });
      } else if (key === 'k') {
        e.preventDefault();
        setIsLexiconOpen((v) => !v);
      } else if (key === 'o') {
        e.preventDefault();
        setIsOcrOpen((v) => !v);
      } else if (key === 'b') {
        e.preventDefault();
        handleSimulateBargeIn();
      } else if (key === 'c') {
        const cur = engineStateRef.current;
        if (
          cur.stableJobCardState.brand !== null &&
          cur.stableJobCardState.pressurePsi !== null &&
          cur.stableJobCardState.serviceChargeInr !== null &&
          (cur.phase === 'CONFIRMATION' || cur.phase === 'CONFIGURATION' || cur.phase === 'FINAL_COMMIT')
        ) {
          e.preventDefault();
          handleConfirmAndSend();
        }
      } else if (key === 'n') {
        e.preventDefault();
        handleInjectCompressorNoise();
      } else if (key === 'v') {
        e.preventDefault();
        setIsInventoryOpen((v) => !v);
      } else if (key === 't') {
        e.preventDefault();
        setIsTelemetryOpen((v) => !v);
      } else if (key === 'r') {
        e.preventDefault();
        handleResetTurn();
      } else if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      } else if (key === '1' || key === '2' || key === '3' || key === '4') {
        const idx = Number(key) - 1;
        const preset = SIMULATION_PRESETS[idx];
        if (preset && !isRunningPreset) {
          e.preventDefault();
          void handleRunPreset(preset);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleConfirmAndSend,
    handleInjectCompressorNoise,
    handleResetTurn,
    handleRunPreset,
    handleSimulateBargeIn,
    handleToggleMic,
    isRunningPreset,
  ]);

  const pendingSyncCount = useMemo(
    () => syncQueue.filter((item) => item.status !== 'SYNCED').length,
    [syncQueue]
  );

  // Hydrate IndexedDB stores & sync queue on boot + auto-flush when back on 4G/5G
  useEffect(() => {
    let active = true;
    void hydrateStoresFromIndexedDb().then((hydrated) => {
      if (!active) return;
      if (hydrated.inventory && hydrated.inventory.length > 0) setInventory(hydrated.inventory);
      if (hydrated.warrantyQueue) setWarrantyQueue(hydrated.warrantyQueue);
      if (hydrated.completedJobs) setCompletedJobs(hydrated.completedJobs);
      if (hydrated.telemetry) setTelemetry(hydrated.telemetry);
      if (hydrated.customLexicon) setCustomLexicon(hydrated.customLexicon);
    });
    void loadSyncQueueFromDb().then((q) => {
      if (active) setSyncQueue(q);
    });

    if (typeof window === 'undefined') return () => { active = false; };

    const onOnline = () => {
      setIsOnline(true);
      handleSyncNow();
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    const onSwMessage = (evt: MessageEvent) => {
      if ((evt.data as { type?: string } | null)?.type === 'VAYULOG_FLUSH_SYNC_QUEUE') {
        handleSyncNow();
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    navigator.serviceWorker?.addEventListener?.('message', onSwMessage);

    return () => {
      active = false;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      navigator.serviceWorker?.removeEventListener?.('message', onSwMessage);
    };
  }, [handleSyncNow]);

  // Attach Bluetooth Neckband / MediaSession Hardware Controller
  useEffect(() => {
    const controller = new BluetoothHeadsetController({
      isTtsSpeaking: () => engineStateRef.current.instantaneousResponsePlan.status === 'SPEAKING',
      onToggleMic: handleToggleMic,
      onBargeIn: () => triggerSimulatedBargeIn('Change'),
      onConfirm: () => {
        const cur = engineStateRef.current;
        if (
          cur.stableJobCardState.brand !== null &&
          cur.stableJobCardState.pressurePsi !== null &&
          cur.stableJobCardState.serviceChargeInr !== null &&
          (cur.phase === 'CONFIRMATION' || cur.phase === 'CONFIGURATION' || cur.phase === 'FINAL_COMMIT')
        ) {
          void processUtterancePipeline([{ rank: 1, confidence: 0.96, transcript: 'Confirm' }], 0.96);
        }
      },
      onCancelOrHold: () => {
        const cur = engineStateRef.current;
        if (cur.phase === 'CONFIRMATION' || cur.phase === 'FINAL_COMMIT') {
          void processUtterancePipeline([{ rank: 1, confidence: 0.96, transcript: 'Cancel' }], 0.96);
        } else if (isListening) {
          speechControllerRef.current?.stopListening();
        }
      },
      onButtonEvent: (actionLabel) => {
        setHeadsetEventNotice(actionLabel);
      },
    });
    headsetControllerRef.current = controller;
    controller.attach();
    return () => {
      controller.detach();
      headsetControllerRef.current = null;
    };
  }, [handleToggleMic, isListening, processUtterancePipeline, triggerSimulatedBargeIn]);

  // Keep MediaSession display metadata synced with current HVAC job card & phase
  useEffect(() => {
    const card = engineState.stableJobCardState;
    const summary =
      [card.brand, card.tonnage, card.pressurePsi ? `${card.pressurePsi} PSI` : null]
        .filter(Boolean)
        .join(' · ') || 'Ready for voice log';
    headsetControllerRef.current?.updateMetadata(
      `VayuLog · ${engineState.phase}`,
      summary,
      isListening || engineState.instantaneousResponsePlan.status === 'SPEAKING'
    );
  }, [engineState.phase, engineState.stableJobCardState, engineState.instantaneousResponsePlan.status, isListening]);

  const inventoryLowCount = useMemo(
    () => inventory.filter((item) => item.quantity <= item.minThreshold).length,
    [inventory]
  );

  const needsMissingAmountFollowUp =
    engineState.phase === 'CAPTURE' &&
    engineState.stableJobCardState.brand !== null &&
    engineState.stableJobCardState.serviceChargeInr === null;

  return (
    <div className="relative min-h-screen bg-paper text-ink pb-12">
      <InteractiveFieldBg
        isListening={isListening}
        isTtsSpeaking={engineState.instantaneousResponsePlan.status === 'SPEAKING'}
        decision={acousticDecision}
      />

      <main className="relative z-10 mx-auto max-w-4xl px-3.5 sm:px-5 pt-4 space-y-4">
        <ListeningHeader
          isListening={isListening}
          micNotice={micNotice}
          phase={engineState.phase}
          bufferSnapshot={bufferSnapshot}
          endpointing={endpointing}
          lastCorrection={lastCorrection}
          conversationTurns={conversationTurns}
          responsePlan={engineState.instantaneousResponsePlan}
          voiceSettings={voiceSettings}
          llmConfig={llmConfig}
          llmStatusNotice={llmStatusNotice}
          isTestingLlm={isTestingLlm}
          availableVoices={availableVoices}
          detectedLangNotice={detectedLangNotice}
          asrAdapterLabel={asrAdapterLabel}
          ttsSource={ttsSource}
          ttsCacheCount={ttsCacheCount}
          isOnline={isOnline}
          pendingSyncCount={pendingSyncCount}
          pocketModeActive={pocketModeActive}
          headsetEventNotice={headsetEventNotice}
          shortcutsOpen={shortcutsOpen}
          onToggleShortcuts={handleToggleShortcuts}
          onUpdateVoiceSettings={handleUpdateVoiceSettings}
          onUpdateLlmConfig={handleUpdateLlmConfig}
          onTestLlm={handleTestLlm}
          onTestVoice={handleTestVoice}
          onClearTtsCache={handleClearTtsCache}
          onTogglePocketMode={handleTogglePocketMode}
          onSyncNow={handleSyncNow}
          onToggleMic={handleToggleMic}
          onSimulateBargeIn={handleSimulateBargeIn}
          onOpenInventory={handleOpenInventory}
          onOpenTelemetry={handleOpenTelemetry}
          onOpenLexicon={handleOpenLexicon}
          onSubmitManualUtterance={handleSubmitManualUtterance}
          onResetTurn={handleResetTurn}
          inventoryLowCount={inventoryLowCount}
          warrantyCount={warrantyQueue.length}
          customLexiconCount={customLexicon.length}
        />

        <JobCardView
          jobCard={engineState.stableJobCardState}
          phase={engineState.phase}
          needsDisambiguation={engineState.needsDisambiguation}
          onConfirmAndSend={handleConfirmAndSend}
          onCancelBill={handleCancelBill}
          onPatchSlot={handleSubmitManualUtterance}
          onOpenNameplateOcr={handleOpenOcr}
        />

        {/* Quiet Collapsible Field Lab (Simulators & Acoustic Diagnostics tucked away from main view) */}
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setFieldLabOpen((v) => !v)}
            aria-expanded={fieldLabOpen}
            aria-label="Toggle Field Lab and Diagnostics"
            className="w-full flex items-center justify-between rounded-xl border border-paper-border bg-paper-card/70 hover:bg-paper-well/60 px-4 py-2 text-xs font-semibold text-ink-muted hover:text-ink transition-colors"
          >
            <span>Field Lab · Acoustic Diagnostics &amp; Simulation Presets</span>
            <span className="font-mono text-[11px] text-copper">
              {fieldLabOpen ? 'Hide' : 'Open'}
            </span>
          </button>

          {fieldLabOpen && (
            <div className="mt-3 space-y-4">
              <PresetSimulatorBar
                activePresetId={activePresetId}
                isRunningPreset={isRunningPreset}
                needsMissingAmountFollowUp={needsMissingAmountFollowUp}
                onRunPreset={handleRunPresetSafe}
                onCompleteMissingAmount={handleCompleteMissingAmount}
              />

              <AcousticBargeInMeter
                decision={acousticDecision}
                suppressedNoiseCount={telemetry.suppressedNoiseEvents}
                validBargeInCount={telemetry.validBargeIns}
                dspTelemetry={dspTelemetry}
                isCalibratingSite={isCalibratingSite}
                onInjectCompressorNoise={handleInjectCompressorNoise}
                onTestVocalSpeech={handleTestVocalSpeech}
                onCalibrateSiteNoise={handleCalibrateSiteNoise}
              />
            </div>
          )}
        </div>
      </main>

      <WhatsAppReceiptModal
        completedJob={receiptModalData.completedJob}
        deductedItems={receiptModalData.deductedItems}
        warrantyClaim={receiptModalData.warrantyClaim}
        onClose={() =>
          setReceiptModalData({ completedJob: null, deductedItems: [], warrantyClaim: null })
        }
      />

      <VanInventoryDrawer
        open={isInventoryOpen}
        inventory={inventory}
        warrantyQueue={warrantyQueue}
        completedJobs={completedJobs}
        syncQueue={syncQueue}
        isOnline={isOnline}
        onClose={() => setIsInventoryOpen(false)}
        onRestockItem={(id) => {
          const next = inventory.map((item) =>
            item.id === id ? { ...item, quantity: item.quantity + 1 } : item
          );
          setInventory(next);
          saveInventory(next);
        }}
        onSubmitClaim={(id) => {
          const next = warrantyQueue.map((c) =>
            c.id === id ? { ...c, claimStatus: 'SUBMITTED' as const } : c
          );
          setWarrantyQueue(next);
          saveWarrantyQueue(next);
        }}
        onSyncNow={handleSyncNow}
        onResetStores={() => {
          const fresh = resetAllLocalStores();
          setInventory(fresh.inventory);
          setWarrantyQueue(fresh.claims);
          setCompletedJobs(fresh.jobs);
          setTelemetry(fresh.telemetry);
          setSyncQueue([]);
        }}
      />

      <TelemetryDrawer
        open={isTelemetryOpen}
        telemetry={telemetry}
        onClose={() => setIsTelemetryOpen(false)}
      />

      <LexiconModal
        open={isLexiconOpen}
        entries={customLexicon}
        onClose={() => setIsLexiconOpen(false)}
        onAddEntry={handleAddLexiconEntry}
        onDeleteEntry={handleDeleteLexiconEntry}
      />

      <NameplateOcrModal
        open={isOcrOpen}
        onClose={() => setIsOcrOpen(false)}
        onApplyNameplate={handleApplyNameplate}
      />
    </div>
  );
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export default App;
