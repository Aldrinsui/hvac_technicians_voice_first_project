import type {
  ConversationTurn,
  DialoguePhase,
  SlotName,
  StableJobCardState,
} from '../types/dialogue';
import {
  getIndianLanguageProfile,
  getLocalizedSlotLabel,
  type IndianLanguageCode,
} from '../data/indianLanguages';

export type ConversationalTopic =
  | 'GREETING'
  | 'AUDIO_CHECK'
  | 'SITE_UPDATE'
  | 'REFRIGERANT_QUESTION'
  | 'DIAGNOSTIC_COOLING'
  | 'DIAGNOSTIC_ELECTRICAL'
  | 'STATUS_CHECK'
  | 'HOLD_WAIT'
  | 'POSITIVE_FOLLOWUP'
  | 'THANKS_SIGNOFF'
  | 'GENERAL_CHAT';

function formatCapturedBits(card: StableJobCardState): string {
  const bits: string[] = [];
  if (card.brand) bits.push(card.brand);
  if (card.tonnage) bits.push(card.tonnage);
  if (card.refrigerant) bits.push(card.refrigerant);
  if (card.pressurePsi !== null) bits.push(`${card.pressurePsi} PSI`);
  if (card.partReplaced) bits.push(card.partReplaced);
  if (card.serviceChargeInr !== null) bits.push(`₹${card.serviceChargeInr.toLocaleString('en-IN')}`);
  if (card.paymentMode) bits.push(card.paymentMode);
  return bits.join(', ');
}

function hasAnyJobData(card: StableJobCardState): boolean {
  return Boolean(
    card.brand ||
      card.tonnage ||
      card.acType ||
      card.refrigerant ||
      card.pressurePsi !== null ||
      card.partReplaced ||
      card.serviceChargeInr !== null ||
      card.paymentMode
  );
}

/**
 * Classifies natural spoken / conversational utterances (greetings, follow-ups,
 * HVAC diagnostic chat, status queries, mic checks) so the dialogue engine follows
 * through naturally instead of snapping to a rigid form prompt.
 */
export function classifyConversationalTopic(
  rawText: string,
  history: ConversationTurn[] = []
): ConversationalTopic {
  const lower = rawText.trim().toLowerCase();

  if (
    /நன்றி|தேன்?க்ஸ்|thanks|thank\s*you|dhanyavaad|shukriya|शुक्रिया|धन्यवाद|ధన్యవాదాలు|ಧನ್ಯವಾದ|നന്ദി|ধন্যবাদ|આભાર|ਧੰਨਵਾਦ|شکریہ|ଧନ୍ୟବାଦ|ধন্যবাদ|goodbye|\bbye\b/i.test(
      lower
    )
  ) {
    return 'THANKS_SIGNOFF';
  }

  if (
    /கேக்குதா|கேக்குதுங்களா|sunai\s*de\s*raha|awaz\s*aa\s*rahi|सुनई|आवाज\s*आ\s*रही|can\s*you\s*hear|hear\s*me|mic\s*check|\btesting\b|hello\s+hello/i.test(
      lower
    )
  ) {
    return 'AUDIO_CHECK';
  }

  if (
    /எப்படி\s*இருக்க|நல்லா\s*இருக்கீங்|வணக்கம்|சேஃபா|kaise\s*ho|kya\s*haal|namaste|नमस्ते|कैसे\s*हो|क्या\s*हाल|ela\s*unnaru|baagunnara|namaskaram|ఎలా\s*ఉన్నారు|నమస్కారం|hegiddira|chennagiddira|ಹೇಗಿದ್ದೀರಾ|ನಮಸ್ಕಾರ|sughamano|സുഖമാണോ|നമസ്കാരം|kasa\s*ahes|कसा\s*आहेस|kemon\s*acho|কেমন\s*আছ|kem\s*cho|કેમ\s*છો|kiddan|ਕਿੱਦਾਂ|assalamu\s*alaikum|good\s*(?:morning|afternoon|evening)|how\s*(?:are\s*you|r\s*u|you\s*doing|is\s*it\s*going)|what'?s\s*up|\b(?:hi|hello|hey|vanakkam|namaskar)\b/i.test(
      lower
    )
  ) {
    return 'GREETING';
  }

  if (
    /ஒரு\s*நிமிஷம்|கொஞ்சம்\s*இரு|இருங்க|வெயிட்|रुको|एक\s*मिनट|थोड़ा\s*रुको|वेट|ఒక్క\s*నిమిషం|ಒಂದು\s*ನಿಮಿಷ|ഒരു\s*മിനിറ്റ്|wait\s*a?\s*(?:sec|min|minute)|hold\s*on|one\s*(?:sec|minute)|just\s*a\s*(?:sec|min)/i.test(
      lower
    )
  ) {
    return 'HOLD_WAIT';
  }

  if (
    /என்ன\s*நோட்|எவ்வளவு\s*(?:பில்|ஆச்சு)|இதுவரைக்கும்|kya\s*likha|kitna\s*hua|status|summary|what\s*did\s*you\s*(?:log|note|get|catch)|read\s*back|so\s*far/i.test(
      lower
    )
  ) {
    return 'STATUS_CHECK';
  }

  if (
    /(?:r\s*32|r\s*410a?|r\s*22|ஆர்\s*32|आर\s*32).*(?:psi|pressure|normal|range|should|enna|kya|kitna|எவ்ளோ|எவ்வளவு|कितना|क्या)/i.test(
      lower
    ) ||
    /(?:normal|ideal|standard)\s+(?:gas\s+)?(?:psi|pressure)/i.test(lower)
  ) {
    return 'REFRIGERANT_QUESTION';
  }

  if (
    /கூலிங்|சில்|ஐஸ்|லீக்|சூடா|தண்ணி|கசி|कूलिंग|ठंडा|गर्म\s*हवा|बर्फ|लीक|cooling|not\s*cool|no\s*cool|warm\s*air|low\s*gas|leak|ice\s*form|frost|coil/i.test(
      lower
    )
  ) {
    return 'DIAGNOSTIC_COOLING';
  }

  if (
    /கம்பரசர்|ட்ரிப்|சத்தம்|ஓவர்லோட்|ஆம்பியர்|எரர்|कंप्रेसर|ट्रिप|आवाज|एम्पीयर|एरर|trip|tripping|compressor|overload|ampere|amps|error\s*code|loud\s*noise|not\s*starting/i.test(
      lower
    )
  ) {
    return 'DIAGNOSTIC_ELECTRICAL';
  }

  if (
    /வந்திருக்கேன்|சைட்|கஸ்டமர்|வீட்டுல|மொட்டை\s*மாடி|pohanch|site|arrived|reached|client|customer|rooftop|outdoor\s*unit|checking\s*(?:the\s*)?(?:ac|unit)/i.test(
      lower
    )
  ) {
    return 'SITE_UPDATE';
  }

  const lastAssistantTurn = [...history].reverse().find((t) => t.role === 'assistant');
  if (
    /நல்லா\s*இருக்கேன்|சூப்பர்|சரி|ஓகே|ஆமா|badhiya|theek\s*(?:hai|hoon)|mast|accha|अच्छा|ठीक\s*हूँ|बढ़िया|super|good|fine|great|ok|okay|alright|ready/i.test(
      lower
    ) ||
    (lastAssistantTurn?.kind === 'CONVERSATIONAL' && lower.length <= 28)
  ) {
    return 'POSITIVE_FOLLOWUP';
  }

  return 'GENERAL_CHAT';
}

/**
 * Generates a warm, colloquial conversational reply in the technician's active language
 * that responds directly to what they said and follows through with session context.
 */
export function buildNaturalConversationalReply(params: {
  utteranceText: string;
  language: IndianLanguageCode;
  phase: DialoguePhase;
  card: StableJobCardState;
  history?: ConversationTurn[];
}): string {
  const { utteranceText, language, phase, card, history = [] } = params;
  const topic = classifyConversationalTopic(utteranceText, history);
  const captured = formatCapturedBits(card);
  const hasCardData = hasAnyJobData(card);

  // Confirm/Configuration context readback helper
  if (phase === 'CONFIRMATION' || phase === 'CONFIGURATION') {
    if (topic === 'STATUS_CHECK') {
      if (language === 'ta-IN') {
        return `இப்போ வரைக்கும் ${captured || 'எதுவும்'} நோட் ஆகியிருக்கு பா. மாத்தணுமா இல்ல ஆமா சொல்லலாமா?`;
      }
      if (language === 'hi-IN') {
        return `अभी तक ${captured || 'कुछ नहीं'} नोट है भाई। कुछ बदलना है या कन्फर्म करूँ?`;
      }
      return `Right now I've got ${captured || 'no slots yet'}. Want to tweak anything or send it?`;
    }
    if (topic === 'HOLD_WAIT') {
      if (language === 'ta-IN') return 'சரி பா, அவசரம் இல்ல — நீங்க செக் பண்ணிட்டு சொல்லுங்க.';
      if (language === 'hi-IN') return 'कोई जल्दी नहीं भाई, आराम से चेक करके बताओ।';
      return 'No rush, holding this draft right here whenever you are ready.';
    }
    if (topic === 'THANKS_SIGNOFF') {
      if (language === 'ta-IN') return 'எப்ப வேணாலும் பா! பில் அனுப்பணும்னா ஆமா சொல்லுங்க.';
      if (language === 'hi-IN') return 'बिलकुल भाई! बिल भेजना हो तो हाँ बोल देना।';
      return 'Anytime! Just say Confirm whenever you want me to send the receipt.';
    }
  }

  switch (topic) {
    case 'GREETING': {
      switch (language) {
        case 'ta-IN':
          return hasCardData
            ? `நல்லா இருக்கேன் பா! நீங்க எப்படி இருக்கீங்க? ${card.brand ?? 'ஏசி'} வேலை எப்படி போகுது?`
            : 'நல்லா இருக்கேன் பா! நீங்க எப்படி இருக்கீங்க? இன்னைக்கு எந்த சைட்ல இருக்கீங்க?';
        case 'hi-IN':
          return hasCardData
            ? `बढ़िया हूँ भाई! आप कैसे हो? ${card.brand ?? 'एसी'} का काम कैसा चल रहा है?`
            : 'बढ़िया हूँ भाई! आप कैसे हो? अभी कौन-सी साइट पर हो?';
        case 'te-IN':
          return 'బాగున్నాను భయ్యా! మీరు ఎలా ఉన్నారు? ఏ సైట్‌లో పని చేస్తున్నారు ఇప్పుడు?';
        case 'kn-IN':
          return 'ಚೆನ್ನಾಗಿದ್ದೀನಿ ಬಾಸ್! ನೀವು ಹೇಗಿದ್ದೀರಾ? ಯಾವ ಸೈಟ್‌ನಲ್ಲಿ ಇದ್ದೀರಾ?';
        case 'ml-IN':
          return 'സുഖമാണ് ഭായ്! നിങ്ങൾക്ക് സുഖമാണോ? ഏത് സൈറ്റിലാണ് ഇപ്പോൾ?';
        case 'mr-IN':
          return 'मस्त आहे भाऊ! तू कसा आहेस? आज कोणत्या साईटवर आहेस?';
        case 'bn-IN':
          return 'ভালো আছি ভাই! তুমি কেমন আছো? এখন কোন সাইটে আছো?';
        case 'gu-IN':
          return 'મજામાં છું ભાઈ! તમે કેમ છો? અત્યારે કઈ સાઇટ પર છો?';
        case 'pa-IN':
          return 'ਵਧੀਆ ਹਾਂ ਵੀਰੇ! ਤੁਸੀਂ ਕਿਵੇਂ ਹੋ? ਅੱਜ ਕਿਹੜੀ ਸਾਈਟ ਤੇ ਹੋ?';
        case 'ur-IN':
          return 'ٹھیک ہوں بھائی! آپ کیسے ہو؟ ابھی کس سائٹ پر کام چل رہا ہے؟';
        default:
          return hasCardData
            ? `Doing great! How's your shift going — still working on that ${card.brand ?? 'AC'} unit?`
            : "Doing great! How's your day going? Which unit are you checking right now?";
      }
    }

    case 'AUDIO_CHECK': {
      if (language === 'ta-IN') return 'நல்லா தெளிவா கேக்குது பா — சொல்லுங்க.';
      if (language === 'hi-IN') return 'आवाज बिल्कुल साफ आ रही है भाई, बोलो।';
      if (language === 'te-IN') return 'బాగా వినిపిస్తోంది, చెప్పండి.';
      if (language === 'kn-IN') return 'ಚೆನ್ನಾಗಿ ಕೇಳಿಸ್ತಿದೆ ಬಾಸ್, ಹೇಳಿ.';
      if (language === 'ml-IN') return 'വ്യക്തമായി കേൾക്കുന്നുണ്ട്, പറയൂ.';
      return 'Hearing you loud and clear — go ahead whenever you are ready.';
    }

    case 'SITE_UPDATE': {
      if (language === 'ta-IN') {
        return 'சூப்பர் பா, பொறுமையா யூனிட் பாருங்க. ஏதாவது செக் பண்ணனுமா இல்ல கூலிங் கம்ப்ளெயின்ட்டா?';
      }
      if (language === 'hi-IN') {
        return 'बढ़िया भाई, आराम से यूनिट चेक कर लो। क्या दिक्कत बता रहा है कस्टमर?';
      }
      return 'Got it — take your time inspecting the unit. What symptom did the customer report?';
    }

    case 'REFRIGERANT_QUESTION': {
      if (language === 'ta-IN') {
        return 'R32 பொதுவா 110 முதல் 125 PSI இருக்கும், R410A 115–130 PSI, R22 60–70 PSI நிக்கும் பா. இந்த யூனிட்ல எவ்வளவு காட்டுது?';
      }
      if (language === 'hi-IN') {
        return 'इंडियन गर्मी में R32 सक्शन करीब 110–125 PSI, R410A 115–130 PSI और R22 60–70 PSI रहता है। इस यूनिट पर कितना दिखा रहा है?';
      }
      return 'In Indian ambient heat, R32 runs around 110–125 PSI, R410A ~115–130 PSI, and R22 ~60–70 PSI. What is your gauge reading?';
    }

    case 'DIAGNOSTIC_COOLING': {
      if (language === 'ta-IN') {
        return 'கூலிங் கம்மி இல்ல ஐஸ் வருதுன்னா ஃபில்டர் பிளாக் அல்லது கேஸ் பிரஷர் செக் பண்ணிப் பாருங்க பா. மீட்டர் ரீடிங் என்ன வருது?';
      }
      if (language === 'hi-IN') {
        return 'कूलिंग कम है या आइस आ रही है तो फिल्टर चोक या गैस प्रेशर चेक कर लो भाई। गेज पर कितनी PSI आ रही है?';
      }
      return 'Low cooling or coil icing usually points to airflow choke or low suction pressure. Let me know what the gauge shows once you hook it up.';
    }

    case 'DIAGNOSTIC_ELECTRICAL': {
      if (language === 'ta-IN') {
        return 'கம்பரசர் ட்ரிப் ஆனா கெப்பாசிட்டர் வீக்கா இருக்கலாம் இல்ல ஆம்பியர் அதிகமா எடுக்கலாம். கிளாம்ப் மீட்டர் என்ன காட்டுது பா?';
      }
      if (language === 'hi-IN') {
        return 'कंप्रेसर ट्रिप हो रहा है तो कैपेसिटर वीक हो सकता है या एम्पीयर हाई जा रहा होगा। क्लैम्प मीटर पर कितना ले रहा है?';
      }
      return 'Frequent compressor tripping usually points to a weak capacitor or high amps. What is the clamp meter reading?';
    }

    case 'STATUS_CHECK': {
      if (!hasCardData) {
        if (language === 'ta-IN') {
          return 'இன்னும் எதுவும் நோட் பண்ணல பா — இப்போ சும்மா பேசிக்கிட்டிருக்கோம். நீங்க சொல்லும்போது நோட் பண்ணிக்கிறேன்.';
        }
        if (language === 'hi-IN') {
          return 'अभी कुछ नोट नहीं किया है भाई — जब काम बताओगे तब लिख लूँगा।';
        }
        return "Haven't logged any job fields yet — just chatting until you're ready to log.";
      }
      if (language === 'ta-IN') return `இதுவரைக்கும் ${captured} நோட் பண்ணியிருக்கேன் பா.`;
      if (language === 'hi-IN') return `अभी तक ${captured} नोट किया है भाई।`;
      return `So far I've noted ${captured}.`;
    }

    case 'HOLD_WAIT': {
      if (language === 'ta-IN') return 'சரி பா, எடுத்துக்கோங்க டைம் — நான் வெயிட் பண்றேன்.';
      if (language === 'hi-IN') return 'ठीक है भाई, आराम से देख लो — मैं यहीं हूँ।';
      return "Take your time — I'll wait right here.";
    }

    case 'POSITIVE_FOLLOWUP': {
      const prevAssistant = [...history].reverse().find((t) => t.role === 'assistant');
      const askedSite = prevAssistant?.text.match(/சைட்|साइट|site/i);
      if (language === 'ta-IN') {
        return askedSite
          ? 'சூப்பர் பா! கூலிங் கம்ப்ளெயின்ட்டா இல்ல ரெகுலர் சர்வீஸா? சாவகாசமா சொல்லுங்க.'
          : 'சரி பா, சொல்லுங்க — ஏதும் டவுட் இருக்கா இல்ல வொர்க் பத்தி நோட் பண்ணனுமா?';
      }
      if (language === 'hi-IN') {
        return askedSite
          ? 'बढ़िया भाई! कूलिंग की शिकायत है या रूटीन सर्विस? आराम से बताओ।'
          : 'चलो बढ़िया! बताओ क्या चेक करना है या काम नोट करना है?';
      }
      return askedSite
        ? 'Nice! Is it a cooling complaint or routine service today?'
        : "Sounds good — what are we looking at, or want to chat through the fault first?";
    }

    case 'THANKS_SIGNOFF': {
      if (language === 'ta-IN') return 'எப்ப வேணாலும் பா! சேஃபா வேலை பாருங்க, தேவைப்பட்டா கூப்பிடுங்க.';
      if (language === 'hi-IN') return 'कोई बात नहीं भाई! ध्यान से काम करना, जरूरत हो तो बोलो।';
      return 'Anytime! Stay safe up there and call out whenever you need anything.';
    }

    case 'GENERAL_CHAT':
    default: {
      if (hasCardData) {
        if (language === 'ta-IN') {
          return `புரியுது பா. நம்ம ${captured} நோட் பண்ணிருக்கோம் — அடுத்து என்ன பண்ணலாம்?`;
        }
        if (language === 'hi-IN') {
          return `समझ गया भाई। अभी ${captured} नोट है — आगे बताओ क्या अपडेट करना है?`;
        }
        return `Gotcha. We've got ${captured} noted so far — what happened next?`;
      }
      if (language === 'ta-IN') {
        return 'கேக்குது பா, சொல்லுங்க — சைட்ல என்ன நிலைமை இப்போ?';
      }
      if (language === 'hi-IN') {
        return 'हाँ भाई सुन रहा हूँ — बताओ साइट पर क्या सीन है?';
      }
      return getIndianLanguageProfile(language).code === 'en-IN'
        ? "I'm listening — tell me what's going on with the unit, or just talk through it."
        : `${getIndianLanguageProfile(language).nativeName} — I'm listening, go ahead and tell me what's happening on site.`;
    }
  }
}

/**
 * Formats natural partial-slot acknowledgement so when the technician DOES mention
 * some job details mid-conversation, the assistant sounds like a human coordinator
 * rather than barking a form checklist.
 */
export function buildNaturalMissingSlotReply(params: {
  card: StableJobCardState;
  missingRequired: Array<'brand' | 'pressurePsi' | 'serviceChargeInr'>;
  lowConfidence: SlotName[];
  language: IndianLanguageCode;
  asrConfidence: number;
}): string {
  const { card, missingRequired, lowConfidence, language, asrConfidence } = params;
  const needKeys = Array.from(
    new Set([
      ...missingRequired,
      ...lowConfidence.filter(
        (s): s is 'brand' | 'pressurePsi' | 'serviceChargeInr' =>
          s === 'brand' || s === 'pressurePsi' || s === 'serviceChargeInr'
      ),
    ])
  );

  const capturedBits: string[] = [];
  if (card.brand) capturedBits.push(card.brand);
  if (card.pressurePsi !== null) capturedBits.push(`${card.pressurePsi} PSI`);
  if (card.partReplaced) capturedBits.push(card.partReplaced);
  if (card.serviceChargeInr !== null) {
    capturedBits.push(`₹${card.serviceChargeInr.toLocaleString('en-IN')}`);
  }
  const ack = capturedBits.join(', ');

  if (language !== 'en-IN') {
    const profile = getIndianLanguageProfile(language);
    const missingLabels = needKeys.map((k) => getLocalizedSlotLabel(language, k));
    if (ack) {
      if (language === 'ta-IN') {
        return needKeys.length === 1
          ? `${ack} நோட் பண்ணிட்டேன் பா — ${missingLabels[0]} மட்டும் எவ்வளவுன்னு சொல்லுங்க.`
          : `${ack} நோட் பண்ணிட்டேன் பா — அப்புறம் ${missingLabels.join(' மற்றும் ')} சொல்லுங்க.`;
      }
      if (language === 'hi-IN') {
        return needKeys.length === 1
          ? `${ack} नोट कर लिया भाई — बस ${missingLabels[0]} और बता दो।`
          : `${ack} नोट कर लिया भाई — आगे ${missingLabels.join(' और ')} बता देना।`;
      }
      return `${ack} — ${profile.tts.missingSlots(missingLabels)}`;
    }
    return profile.tts.missingSlots(missingLabels);
  }

  // English (en-IN): keep exact human wording while still naming `service amount` / `gas PSI` / `AC brand`
  const sliceNames = needKeys.map((k) =>
    k === 'brand' ? 'AC brand' : k === 'pressurePsi' ? 'gas PSI' : 'service amount'
  );
  const askPart =
    sliceNames.length === 1
      ? sliceNames[0]
      : `${sliceNames.slice(0, -1).join(', ')} and ${sliceNames[sliceNames.length - 1]}`;

  if (asrConfidence < 0.72) {
    return ack
      ? `Caught ${ack} over the noise — what was the ${askPart}?`
      : `A bit noisy on the line — could you repeat the ${askPart}?`;
  }

  if (ack) {
    return needKeys.length === 1
      ? `Got ${ack} — what was the final ${askPart}?`
      : `Got ${ack}. Share the ${askPart} whenever you're done.`;
  }

  return `Whenever you're ready, share the ${askPart}.`;
}

/**
 * Optional LLM-backed conversational reply when `VITE_GEMINI_API_KEY` is provided.
 * Gives genuine open-ended human follow-through while staying grounded in the active job card.
 */
export async function generateConversationalReplyWithGemini(params: {
  utteranceText: string;
  language: IndianLanguageCode;
  phase: DialoguePhase;
  card: StableJobCardState;
  history: ConversationTurn[];
  apiKey?: string;
}): Promise<string | null> {
  const apiKey =
    params.apiKey ??
    (typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_GEMINI_API_KEY as string | undefined)
      : undefined);

  if (!apiKey || !apiKey.trim()) {
    return null;
  }

  try {
    const langProfile = getIndianLanguageProfile(params.language);
    const recentHistory = params.history
      .slice(-6)
      .map((t) => `${t.role === 'tech' ? 'Technician' : 'VayuLog'}: ${t.text}`)
      .join('\n');

    const prompt = [
      'You are VayuLog, a warm, experienced Indian HVAC field teammate chatting hands-free with an AC technician on site.',
      `Reply strictly in ${langProfile.name} (${langProfile.code}), matching natural everyday spoken style (not stiff formal textbook phrasing, not robotic AI filler).`,
      'Keep your reply concise (1 to 2 short spoken sentences) because it will be read aloud over a Bluetooth neckband.',
      'CRITICAL RULES:',
      '- Follow through naturally on what the technician actually said (greetings, jokes, HVAC troubleshooting questions, status checks, etc.).',
      '- NEVER abruptly demand form fields ("say AC brand, gas PSI, and service fee") when they are just chatting or asking a question.',
      `- Current Job Card State: ${JSON.stringify({
        phase: params.phase,
        brand: params.card.brand,
        tonnage: params.card.tonnage,
        refrigerant: params.card.refrigerant,
        pressurePsi: params.card.pressurePsi,
        partReplaced: params.card.partReplaced,
        serviceChargeInr: params.card.serviceChargeInr,
        paymentMode: params.card.paymentMode,
      })}`,
      recentHistory ? `Recent conversation:\n${recentHistory}` : '',
      `Technician just said: "${params.utteranceText}"`,
      'Your natural spoken reply:',
    ]
      .filter(Boolean)
      .join('\n');

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey.trim())}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.65,
            maxOutputTokens: 120,
          },
        }),
      }
    );

    if (!response.ok) return null;
    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const reply = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return reply && reply.length > 0 ? reply : null;
  } catch {
    return null;
  }
}
