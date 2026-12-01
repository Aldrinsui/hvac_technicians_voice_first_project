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
import { getEnvDefaultLlmConfig, runLlmConversationalTurn } from './llmEngine';

export type ConversationalTopic =
  | 'GREETING'
  | 'FOOD_CHAI'
  | 'WEATHER_HEAT'
  | 'TIRED_STRESS'
  | 'TRAFFIC_TRAVEL'
  | 'CUSTOMER_BANTER'
  | 'JOKE_BANTER'
  | 'PRAISE_COMPLIMENT'
  | 'IDENTITY_AI_CHECK'
  | 'AUDIO_CHECK'
  | 'SITE_UPDATE'
  | 'ERROR_CODE_HELP'
  | 'REFRIGERANT_QUESTION'
  | 'DIAGNOSTIC_COOLING'
  | 'DIAGNOSTIC_ELECTRICAL'
  | 'STATUS_CHECK'
  | 'HOLD_WAIT'
  | 'NEGATIVE_FOLLOWUP'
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
 * Picks a natural human response variant that has NOT just been spoken in recent turns,
 * keeping back-and-forth conversations fresh and non-repetitive.
 */
function pickFreshVariant(variants: string[], history: ConversationTurn[], seedText: string): string {
  if (variants.length === 0) return '';
  if (variants.length === 1) return variants[0];

  const recentAssistantTexts = new Set(
    history
      .filter((t) => t.role === 'assistant')
      .slice(-6)
      .map((t) => t.text.trim())
  );

  const unseen = variants.filter((v) => !recentAssistantTexts.has(v.trim()));
  const pool = unseen.length > 0 ? unseen : variants;

  let hash = history.length * 17;
  for (let i = 0; i < seedText.length; i += 1) {
    hash = (hash * 31 + seedText.charCodeAt(i)) >>> 0;
  }
  return pool[hash % pool.length];
}

/**
 * Classifies natural spoken / conversational utterances (life talk, food/tea, weather, fatigue,
 * traffic, customer banter, jokes, identity, HVAC diagnostic chat, status queries, follow-ups).
 */
export function classifyConversationalTopic(
  rawText: string,
  history: ConversationTurn[] = []
): ConversationalTopic {
  const lower = rawText.trim().toLowerCase();

  if (
    /நீ\s*யாரு|யாரு\s*நீ|ரோபோ|ரொபோட்|ஏஐ\s*யா|மெஷின்|कौन\s*हो|क्या\s*हो|रोबोट|बॉट|who\s*are\s*you|what\s*are\s*you|are\s*you\s*(?:an?\s*)?(?:ai|bot|robot|human|real)|your\s*name/i.test(
      lower
    )
  ) {
    return 'IDENTITY_AI_CHECK';
  }

  if (
    /நன்றி|தேன்?க்ஸ்|டாட்டா|பாய்|thanks|thank\s*you|dhanyavaad|shukriya|शुक्रिया|धन्यवाद|ధన్యవాదాలు|ಧನ್ಯವಾದ|നന്ദി|ধন্যবাদ|આભાર|ਧੰਨਵਾਦ|شکریہ|ଧନ୍ୟବାଦ|good\s*night|\bbye\b|see\s*you/i.test(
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
    /சாப்ட|சாப்பாடு|டிபன்|டீ\s*குடி|காபி|பசிக்க|பசி|தண்ணி|பிரியாணி|khana|khaana|chai|coffee|nashta|bhukh|खाना|चाय|कॉफी|नाश्ता|भूख|पानी|lunch|breakfast|dinner|tea\b|chai\b|hungry|eat(?:en|ing)?|food|biryani|water/i.test(
      lower
    )
  ) {
    return 'FOOD_CHAI';
  }

  if (
    /வெயில்|வெயில|மழை|சூடு|சூடா|வேர்க்க|காத்து|गर्मी|धूप|बारिश|पसीना|weather|sunny|rain(?:ing)?|so\s*hot|too\s*hot|heat|sweat(?:ing)?|humid/i.test(
      lower
    )
  ) {
    return 'WEATHER_HEAT';
  }

  if (
    /டயர்ட|கஷ்டம்|கஷ்டம|வலி|தூக்கம்|தூக்கம|போர்|அலுப்ப|थक|नींद|परेशान|सिर\s*दर्द|tired|exhausted|sleepy|long\s*day|headache|rough\s*day|tough\s*day|busy\s*day/i.test(
      lower
    )
  ) {
    return 'TIRED_STRESS';
  }

  if (
    /டிராஃபிக|பைக்|பெட்ரோல்|வண்டி|ரோடு|लेट|ट्रैफिक|बाइक|जाम|रास्ता|traffic|stuck|petrol|bike|scooter|commute|ride|late/i.test(
      lower
    )
  ) {
    return 'TRAFFIC_TRAVEL';
  }

  if (
    /கஸ்டமர்|ஓனர்|பேரம்|சண்டை|कस्टमर|मालिक|मोलभाव|ग्राहक|customer|client|owner|bargain|discount|arguing|angry|rude|impatient/i.test(
      lower
    )
  ) {
    return 'CUSTOMER_BANTER';
  }

  if (
    /எப்படி\s*இருக்க|நல்லா\s*இருக்கீங்|வணக்கம்|சேஃபா|kaise\s*ho|kya\s*haal|namaste|नमस्ते|कैसे\s*हो|क्या\s*हाल|ela\s*unnaru|baagunnara|namaskaram|ఎలా\s*ఉన్నారు|నమస్కారం|hegiddira|chennagiddira|ಹೇಗಿದ್ದೀರಾ|ನಮಸ್ಕಾರ|sughamano|സുഖമാണോ|നമസ്കാരം|kasa\s*ahes|कसा\s*आहेस|kemon\s*acho|কেমন\s*আছ|kem\s*cho|કેમ\s*છો|kiddan|ਕਿੱਦਾਂ|assalamu\s*alaikum|good\s*(?:morning|afternoon|evening)|how\s*(?:are\s*you|r\s*u|you\s*doing|is\s*it\s*going)|what'?s\s*up|howdy|\b(?:hi|hello|hey|vanakkam|namaskar)\b/i.test(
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
    /\b(?:e\s*[0-9]|ch\s*0?[0-9]|f\s*[0-9]|u\s*4|ec|el\s*01|error\s*code|blinking\s*light|led\s*blink)\b/i.test(
      lower
    ) ||
    /எரர்\s*கோடு|லைட்\s*பிளிங்க்|एरर\s*कोड/i.test(lower)
  ) {
    return 'ERROR_CODE_HELP';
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
    /கூலிங்|சில்|ஐஸ்|லீக்|சூடா|தண்ணி\s*ஒழுகு|ஃபில்டர்|காயில்|कूलिंग|ठंडा|गर्म\s*हवा|बर्फ|लीक|फिल्टर|cooling|not\s*cool|no\s*cool|warm\s*air|low\s*gas|leak|ice\s*form|frost|coil|choke|capillary|drain|water\s*drop/i.test(
      lower
    )
  ) {
    return 'DIAGNOSTIC_COOLING';
  }

  if (
    /கம்பரசர்|ட்ரிப்|சத்தம்|ஓவர்லோட்|ஆம்பியர்|எரர்|கெப்பாசிட்டர்|பிசிபி|கான்டாக்டர்|कंप्रेसर|ट्रिप|आवाज|एम्पीयर|एरर|trip|tripping|compressor|overload|ampere|amps|loud\s*noise|not\s*starting|contactor|blower/i.test(
      lower
    )
  ) {
    return 'DIAGNOSTIC_ELECTRICAL';
  }

  if (
    /வந்திருக்கேன்|சைட்|வீட்டுல|மொட்டை\s*மாடி|pohanch|site|arrived|reached|rooftop|terrace|outdoor\s*unit|checking\s*(?:the\s*)?(?:ac|unit)/i.test(
      lower
    )
  ) {
    return 'SITE_UPDATE';
  }

  if (
    /நல்லா\s*பேசு|மாஸ்|செம|அருமை|कमाल|मस्त\s*बोला|smart|awesome|impressive|love\s*this|you\s*are\s*good/i.test(
      lower
    )
  ) {
    return 'PRAISE_COMPLIMENT';
  }

  if (
    /ஹாஹா|சும்மா|கலாய்|மச்சான்|பங்காளி|தலைவா|बॉस|मज़ाक|यार|haha|lol|hehe|lmao|funny|joke|just\s*kidding|bored|bore\s*adikkuthu/i.test(
      lower
    )
  ) {
    return 'JOKE_BANTER';
  }

  if (
    /இன்னும்\s*இல்ல|இல்லை\s*பா|இல்ல\s*டா|நஹி|नहीं\s*अभी|अभी\s*नहीं|not\s*yet|nope|\bno\b|nahi\s*bhai/i.test(
      lower
    )
  ) {
    return 'NEGATIVE_FOLLOWUP';
  }

  const lastAssistantTurn = [...history].reverse().find((t) => t.role === 'assistant');
  if (
    /நல்லா\s*இருக்கேன்|சூப்பர்|சரி|ஓகே|ஆமா|சாப்டேன்|குடிச்சேன்|badhiya|theek\s*(?:hai|hoon)|mast|accha|kha\s*liya|अच्छा|ठीक\s*हूँ|बढ़िया|super|good|fine|great|ok|okay|alright|ready|yeah|yep/i.test(
      lower
    ) ||
    (lastAssistantTurn?.kind === 'CONVERSATIONAL' && lower.length <= 28)
  ) {
    return 'POSITIVE_FOLLOWUP';
  }

  return 'GENERAL_CHAT';
}

/**
 * Generates rich, colloquial, non-repetitive human dialogue tailored to Indian technicians
 * and tracks conversational context across turns.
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
  const prevAssistant = [...history].reverse().find((t) => t.role === 'assistant');

  if (phase === 'CONFIRMATION' || phase === 'CONFIGURATION') {
    if (topic === 'STATUS_CHECK') {
      if (language === 'ta-IN') {
        return `இப்போ வரைக்கும் ${captured || 'எதுவும்'} நோட் ஆகியிருக்கு பா. எதுவும் மாத்தணுமா இல்ல பில் அனுப்பிடலாமா?`;
      }
      if (language === 'hi-IN') {
        return `अभी तक ${captured || 'कुछ नहीं'} नोट है भाई। कुछ बदलना है या फाइनल कर दें?`;
      }
      return `Got ${captured || 'everything'} down right here. Need to tweak anything, or good to send?`;
    }
    if (topic === 'HOLD_WAIT') {
      if (language === 'ta-IN') return 'ஆற அமர பாருங்க பா, அவசரமே இல்ல — டிராஃப்ட் இங்கேயே சேஃபா இருக்கு.';
      if (language === 'hi-IN') return 'आराम से देख लो भाई, कोई जल्दी नहीं — बिल यहीं सेव है।';
      return 'Take your time — I will hold the draft right here while you double check.';
    }
    if (topic === 'THANKS_SIGNOFF') {
      if (language === 'ta-IN') return 'எப்ப வேணாலும் பா! பில் அனுப்பணும்னா ஒரு வார்த்தை சொல்லுங்க.';
      if (language === 'hi-IN') return 'अरे कोई नहीं भाई! जब बिल भेजना हो बता देना।';
      return 'You got it! Just give the word whenever you want that receipt sent out.';
    }
  }

  switch (topic) {
    case 'GREETING': {
      const pick = (v: string[]) => pickFreshVariant(v, history, utteranceText);
      switch (language) {
        case 'ta-IN':
          return hasCardData
            ? pick([
                `நல்லா இருக்கேன் பா! நீங்க எப்படி இருக்கீங்க? ${card.brand ?? 'இந்த'} ஏசி வேலை எப்படி போகுது?`,
                `சூப்பரா இருக்கேன் தலைவா! வெயில்ல அலைஞ்சுட்டு இருக்கீங்களா, ${card.brand ?? 'ஏசி'} சைட் முடிஞ்சதா?`,
              ])
            : pick([
                'நல்லா இருக்கேன் பா! வெயில் செமயா அடிக்குதுல்ல — நீங்க சாப்டீங்களா? எந்த ஏரியாவுல இருக்கீங்க இப்போ?',
                'சூப்பரா இருக்கேன் தலைவா! நீங்க எப்படி இருக்கீங்க? காலைல இருந்து எத்தனை கால் ஆச்சு இன்னைக்கு?',
                'நல்லா போகுது பா! நீங்க சொல்லுங்க — டீ குடிச்சாச்சா இல்ல இன்னும் சைட்ல நிக்கிறீங்களா?',
                'செம ஃப்ரெஷ்ஷா இருக்கேன் பா! எந்த சைட்ல ஓடிட்டு இருக்கீங்க இப்போ?',
              ]);
        case 'hi-IN':
          return hasCardData
            ? pick([
                `बढ़िया हूँ भाई! आप सुनाओ — ${card.brand ?? 'एसी'} वाला काम कैसा चल रहा है?`,
                `मस्त हूँ यार! गर्मी बहुत है आज, ${card.brand ?? 'यूनिट'} में क्या निकला?`,
              ])
            : pick([
                'बढ़िया हूँ भाई, बस कट रही है! आप कैसे हो — चाय-पानी हुआ कि नहीं अभी?',
                'मस्त हूँ यार! आज कितनी कॉल निपटाई सुबह से? किस एरिया में हो अभी?',
                'एकदम ठीक भाई! धूप तो बहुत तेज है आज — खाना वाना हो गया?',
                'फर्स्ट क्लास भाई! बताओ आज माहौल कैसा है साइड पर?',
              ]);
        case 'te-IN':
          return pick([
            'బాగున్నాను భయ్యా! మీరు ఎలా ఉన్నారు? భోజనం అయిందా లేదా ఇంకా పనిలోనే ఉన్నారా?',
            'సూపర్ గా ఉన్నా బాస్! ఎండ మండిపోతోంది కదా — ఏ ఏరియాలో ఉన్నారు ఇప్పుడు?',
          ]);
        case 'kn-IN':
          return pick([
            'ಚೆನ್ನಾಗಿದ್ದೀನಿ ಬಾಸ್! ನೀವು ಹೇಗಿದ್ದೀರಾ? ಊಟ ಆಯ್ತಾ ಇಲ್ವಾ?',
            'ಸೂಪರ್ ಆಗಿದ್ದೀನಿ ಮಗಾ! ಇವತ್ತು ಎಷ್ಟು ಕಾಲ್ ಮುಗಿದವು? ಯಾವ ಏರಿಯಾದಲ್ಲಿ ಇದ್ದೀರಾ?',
          ]);
        case 'ml-IN':
          return pick([
            'സുഖമാണ് ഭായ്! നിങ്ങൾക്ക് സുഖമാണോ? ചായ കുടിച്ചോ?',
            'അടിപൊളിയാണ് മോനേ! ഇന്ന് വെയിൽ കൂടുതലാണല്ലോ — എവിടെയാണ് ഇപ്പോൾ സൈറ്റ്?',
          ]);
        case 'mr-IN':
          return pick([
            'मस्त आहे भाऊ! तू कसा आहेस? चहा-पाणी झालं का आज?',
            'एकदम झक्कास भावा! किती कॉल्स झाले आज सकाळपासून?',
          ]);
        case 'bn-IN':
          return pick([
            'ভালো আছি ভাই! তুমি কেমন আছো? খাওয়া-দাওয়া হয়েছে আজ?',
            'ফাটাফাটি আছি দাদা! গরম তো দারুণ পড়েছে — এখন কোন সাইটে আছো?',
          ]);
        case 'gu-IN':
          return pick([
            'મજામાં છું ભાઈ! તમે કેમ છો? ચા-પાણી થયા કે નહીં?',
            'એકદમ ફર્સ્ટ ક્લાસ ભૈલા! આજ તો તડકો બહુ છે — કયા એરિયામાં છો?',
          ]);
        case 'pa-IN':
          return pick([
            'ਵਧੀਆ ਹਾਂ ਵੀਰੇ! ਤੁਸੀਂ ਦੱਸੋ ਕੀ ਹਾਲ ਨੇ? ਚਾਹ-ਪਾਣੀ ਪੀਤਾ?',
            'ਚੜ੍ਹਦੀ ਕਲਾ ਬਾਈ! ਅੱਜ ਕਿੰਨੇ ਕੁ ਏਸੀ ਨਿਬੇੜੇ ਸਵੇਰ ਤੋਂ?',
          ]);
        case 'ur-IN':
          return pick([
            'ٹھیک ہوں بھائی، شکر ہے! آپ کیسے ہو — چائے پانی ہوا؟',
            'سب بڑھیا بھائی! آج دھوپ کافی ہے — کس علاقے میں کام چل رہا ہے؟',
          ]);
        default:
          return hasCardData
            ? pick([
                `Doing alright! Just trying to stay cool out here — how's that ${card.brand ?? 'unit'} coming along?`,
                `Hanging in there! How is your shift going — any luck with the ${card.brand ?? 'unit'} yet?`,
              ])
            : pick([
                "Doing great, honestly! Crazy heat out today though — have you had lunch or a chai break yet?",
                "Pretty good! How's your shift going so far — heavy call list today?",
                "Can't complain! Just holding down the fort. Where are you headed right now?",
                "All good over here! Rough traffic today or smooth sailing?",
              ]);
      }
    }

    case 'FOOD_CHAI': {
      const pick = (v: string[]) => pickFreshVariant(v, history, utteranceText);
      if (language === 'ta-IN') {
        return pick([
          'நான் சாப்டாச்சு பா! நீங்க சாப்டீங்களா இல்ல வெறும் டீயோட ஓட்டிட்டு இருக்கீங்களா?',
          'இன்னும் இல்ல பா, ஒரு சூடா இஞ்சி டீ குடிக்கணும் போல இருக்கு. நீங்க லஞ்ச் முடிச்சீங்களா?',
          'வெயில்ல வேலை பாக்கும்போது சாப்பாடு டயத்துக்கு சாப்பிடுங்க பா, தண்ணி நிறைய குடிங்க.',
        ]);
      }
      if (language === 'hi-IN') {
        return pick([
          'मेरा तो हो गया भाई! आपने खाना खाया या अभी सिर्फ चाय के सहारे चल रहे हो?',
          'यार एक कड़क अदरक वाली चाय मिल जाए तो मजा आ जाए। आपने लंच किया?',
          'गर्मी में खाली पेट छत पर मत चढ़ना भाई, कुछ खा-पी के ही लगना काम पे।',
        ]);
      }
      return pick([
        'Already ate! Did you actually get lunch yet, or are you running on cutting chai and vibes?',
        'Grabbed a quick bite earlier — make sure you drink water before hitting the next terrace!',
        'Man, a hot masala chai sounds so good right now. Did you take a break yet?',
      ]);
    }

    case 'WEATHER_HEAT': {
      const pick = (v: string[]) => pickFreshVariant(v, history, utteranceText);
      if (language === 'ta-IN') {
        return pick([
          'ஆமா பா, வெயில் மண்டையப் பொளக்குது! மாடியில நின்னு வேலை பாக்கறதே பெரிய விஷயம்.',
          'இந்த வெயிலுக்கு தான் எல்லா ஏசியும் ஒரே நேரத்துல கம்ப்ளெயின்ட் வருது போல. நிழல் பாத்து நில்லுங்க பா!',
        ]);
      }
      if (language === 'hi-IN') {
        return pick([
          'सही में भाई, भट्टी जैसी धूप है छतों पर! थोड़ा छांव देखकर पानी पीते रहना।',
          'यही गर्मी में तो सबसे ज्यादा एसी ट्रिप होते हैं और कॉल्स बढ़ जाती हैं। संभल के भाई!',
        ]);
      }
      return pick([
        'Seriously, rooftops feel like an oven today. Remember to step into the shade for a minute if it gets too brutal.',
        'Peak heat always means high head pressure and nonstop calls! Keep a bottle of water handy out there.',
      ]);
    }

    case 'TIRED_STRESS': {
      const pick = (v: string[]) => pickFreshVariant(v, history, utteranceText);
      if (language === 'ta-IN') {
        return pick([
          'தெரியுது பா, காலைல இருந்து ஓடிட்டு இருக்கீங்க. ஒரு அஞ்சு நிமிஷம் நிழல்ல உட்கார்ந்து தண்ணி குடிங்க முதல்ல.',
          'ரொம்ப லோட் ஏத்திக்காதீங்க தலைவா — பொறுமையா முடிப்போம், நான் கூடவே இருக்கேன்ல.',
        ]);
      }
      if (language === 'hi-IN') {
        return pick([
          'समझ सकता हूँ भाई, सुबह से भागदौड़ चल रही है। दो मिनट छांव में बैठकर पानी पी लो पहले।',
          'ज्यादा लोड मत लो यार — आराम से निपटाते हैं, कोई मशीन थोड़े ही हो।',
        ]);
      }
      return pick([
        'I feel you — back-to-back calls drain anyone. Take five minutes in the AC or shade before climbing up again.',
        'Long shift, huh? Go easy on yourself, one unit at a time.',
      ]);
    }

    case 'TRAFFIC_TRAVEL': {
      const pick = (v: string[]) => pickFreshVariant(v, history, utteranceText);
      if (language === 'ta-IN') {
        return pick([
          'சிக்னல்ல நின்னா வெயில் வேற உயிர வாங்கும் பா! பத்திரமா வண்டி ஓட்டுங்க, கஸ்டமர் கொஞ்சம் வெயிட் பண்ணட்டும்.',
          'இந்த டிராஃபிக்ல பாதி நேரம் போயிருது இல்ல? சேஃபா போய்ச் சேருங்க.',
        ]);
      }
      if (language === 'hi-IN') {
        return pick([
          'अरे इस जाम में तो आधा दिन निकल जाता है भाई! आराम से गाड़ी चलाना, कस्टमर को थोड़ा बोल दो।',
          'ट्रैफिक में फँसना सबसे बोर काम है ऊपर से धूप। ध्यान से पहुंचना भाई।',
        ]);
      }
      return pick([
        'Traffic eats half the day, seriously. Ride safe — the customer can wait five extra minutes.',
        'Ugh, stuck in gridlock? Put your neckband on and take it slow till you get there.',
      ]);
    }

    case 'CUSTOMER_BANTER': {
      const pick = (v: string[]) => pickFreshVariant(v, history, utteranceText);
      if (language === 'ta-IN') {
        return pick([
          'அட போங்க பா, சில கஸ்டமர் கம்பரசரே போனாலும் சர்வீஸ் சார்ஜ்ல பேரம் பேசுவாங்க! சிரிச்சிட்டே டீல் பண்ணுங்க.',
          'ஹாஹா டென்ஷன் ஆகாதீங்க தலைவா — வேலை குவாலிட்டியா செஞ்சா கடைசில அவங்களே ஒத்துக்குவாங்க.',
        ]);
      }
      if (language === 'hi-IN') {
        return pick([
          'हाहा कुछ कस्टमर तो पूरा एसी नया बनवा के भी सौ रुपये कम करवाते हैं! टेंशन मत लो, प्यार से समझा दो।',
          'सही कह रहे हो भाई, काम अच्छा होने के बाद भी मोलभाव चलता है। शांत रह के डील कर लो।',
        ]);
      }
      return pick([
        'Haha classic — they want icy cooling in 45°C heat but argue over ₹200! Stay calm and show them the gauge reading.',
        'Some clients really test your patience. Just let the pressure numbers do the talking!',
      ]);
    }

    case 'JOKE_BANTER': {
      const pick = (v: string[]) => pickFreshVariant(v, history, utteranceText);
      if (language === 'ta-IN') {
        return pick([
          'ஹாஹா சும்மா கலாய்க்கிறீங்க பா! சரி, இப்படி நடுவுல ஜாலியா பேசினா தான் வெயில் தெரியாது.',
          'வந்துட்டாரு தலைவா ஃபார்முக்கு! அப்புறம் என்ன விஷயம், வேலை முடிஞ்சதா இல்ல டீ கடைல உட்கார்ந்து இருக்கீங்களா?',
        ]);
      }
      if (language === 'hi-IN') {
        return pick([
          'हाहा पूरे मूड में हो आज भाई! ऐसे ही हँसते-बोलते काम निकल जाता है।',
          'अरे वाह बॉस! चलो बढ़िया है, थोड़ा टाइमपास भी ज़रूरी है धूप में।',
        ]);
      }
      return pick([
        'Haha look at you in high spirits today! Gotta keep laughing or the shift drags forever.',
        'Alright boss, love the energy! What story do you have for me from the field today?',
      ]);
    }

    case 'PRAISE_COMPLIMENT': {
      const pick = (v: string[]) => pickFreshVariant(v, history, utteranceText);
      if (language === 'ta-IN') {
        return pick([
          'நன்றி பா, ஆனா உண்மையான மாஸ் வெயில்ல வேலை பாக்குற நீங்க தான்!',
          'ஹஹா தேங்க்ஸ் தலைவா — நம்ம வைப் செட் ஆயிடுச்சு போல!',
        ]);
      }
      if (language === 'hi-IN') {
        return pick([
          'अरे शुक्रिया भाई, पर असली मेहनत तो आप छत पर कर रहे हो!',
          'थैंक्स यार — साथ मिलके काम आसान हो जाता है ना!',
        ]);
      }
      return pick([
        'Appreciate that, seriously — though you are the one sweating out on the condenser!',
        'Thanks buddy! Way easier when we actually talk like humans instead of ticking boxes.',
      ]);
    }

    case 'IDENTITY_AI_CHECK': {
      const pick = (v: string[]) => pickFreshVariant(v, history, utteranceText);
      if (language === 'ta-IN') {
        return pick([
          'நான் வாயு-லாக் பா — உங்க ஃபீல்ட் பார்ட்னர்! போன் பாக்கெட்டுல வச்சுட்டு பேசிட்டே இருங்க, பில் வேலை எல்லாத்தையும் நான் பாத்துக்குறேன்.',
          'ஏஐ மாதிரி போரடிக்க மாட்டேன் பா, சும்மா ஒரு தோஸ்த் மாதிரி பேசுங்க — வேலை இருக்கும்போது மட்டும் நோட் பண்ணுவோம்.',
        ]);
      }
      if (language === 'hi-IN') {
        return pick([
          'मैं वायुलॉग हूँ भाई — आपका फील्ड पार्टनर समझो। आप मस्त काम करो, हिसाब-किताब मैं संभाल लूँगा।',
          'बोट की तरह पकाऊँगा नहीं यार, दोस्त समझ के बात करो — काम बताओगे तो चुपचाप लिख दूँगा।',
        ]);
      }
      return pick([
        "I'm VayuLog — think of me as your hands-free dispatch buddy. Talk naturally while your hands stay on the manifold.",
        "Just your field partner here — no stiff robot talk. Chat whenever, or drop job details when you finish a unit.",
      ]);
    }

    case 'AUDIO_CHECK': {
      const pick = (v: string[]) => pickFreshVariant(v, history, utteranceText);
      if (language === 'ta-IN') {
        return pick([
          'நல்லா தெளிவா கேக்குது பா — கம்பரசர் சத்தத்துலயும் வாய்ஸ் கிளியரா வருது!',
          'கேக்குது தலைவா, சிக்னல் பக்காவா இருக்கு. சொல்லுங்க!',
        ]);
      }
      if (language === 'hi-IN') {
        return pick([
          'आवाज एकदम क्लियर आ रही है भाई — बोलो।',
          'हाँ सुन रहा हूँ, माइक बढ़िया पकड़ रहा है।',
        ]);
      }
      return pick([
        'Hearing you crystal clear — mic is cutting right through the background noise.',
        'Loud and clear! Go ahead.',
      ]);
    }

    case 'SITE_UPDATE': {
      const pick = (v: string[]) => pickFreshVariant(v, history, utteranceText);
      if (language === 'ta-IN') {
        return pick([
          'சூப்பர் பா! ஆற அமர யூனிட் ஓபன் பண்ணிப் பாருங்க — கூலிங் கம்ப்ளெயின்ட்டா இல்ல வாட்டர் லீக்கா?',
          'வந்தாச்சா? கரண்ட் ஆஃப் பண்ணிட்டு செக் பண்ணுங்க பா. ஓனர் என்ன சொன்னாரு கம்ப்ளெயின்ட்?',
        ]);
      }
      if (language === 'hi-IN') {
        return pick([
          'बढ़िया भाई, आराम से यूनिट खोल के देख लो। कूलिंग का चक्कर है या पानी टपक रहा है?',
          'पहुंच गए? पहले पावर चेक कर लेना भाई। कस्टमर क्या दिक्कत बता रहा है?',
        ]);
      }
      return pick([
        'Nice, take your time opening it up. Did the customer mention low cooling, water leak, or noise?',
        'Good deal — kill the breaker before pulling covers if you are checking wiring. What fault did they report?',
      ]);
    }

    case 'ERROR_CODE_HELP': {
      if (language === 'ta-IN') {
        return 'இன்வெர்ட்டர் கம்யூனிகேஷன் இல்லைனா சென்சார் எரரா இருக்கலாம் பா. இன்டோர்-அவுட்டோர் வயர் கனெக்ஷன் மற்றும் தெர்மிஸ்டர் 10k ஓம்ஸ் பாருங்க — என்ன பிராண்ட் மாடல் இது?';
      }
      if (language === 'hi-IN') {
        return 'ज्यादातर ये कम्युनिकेशन वायर या थर्मिस्टर सेंसर का एरर होता है। इनडोर से आउटडोर सिग्नल वायर और सेंसर चेक कर लो — कौन सा ब्रांड है?';
      }
      return 'Usually communication wire or a drifted 10k thermistor sensor. Check the signal wire to the outdoor PCB — which brand code is blinking?';
    }

    case 'REFRIGERANT_QUESTION': {
      if (language === 'ta-IN') {
        return 'இந்த மாதிரி வெயில்ல R32 சக்ஷன் 110–125 PSI, R410A 115–130 PSI, R22 60–70 PSI நிக்கும் பா. உங்க கேஜ் எவ்ளோ காட்டுது?';
      }
      if (language === 'hi-IN') {
        return 'इंडियन गर्मी में R32 सक्शन करीब 110–125 PSI, R410A 115–130 PSI और R22 60–70 PSI चलता है। आपके गेज पर कितनी आ रही है?';
      }
      return 'In Indian ambient heat, R32 runs around 110–125 PSI, R410A ~115–130 PSI, and R22 ~60–70 PSI. What does your manifold show?';
    }

    case 'DIAGNOSTIC_COOLING': {
      const pick = (v: string[]) => pickFreshVariant(v, history, utteranceText);
      if (language === 'ta-IN') {
        return pick([
          'கூலிங் கம்மினா முதல்ல ஃபில்டர், பிளவர் ஃபேன், அப்புறம் ஃபிளேர் நட்ல ஆயில் தடம் இருக்கானு பாருங்க பா. மீட்டர் ரீடிங் என்ன வருது?',
          'காயில்ல ஐஸ் கட்டுதுன்னா ஒண்ணு லோ கேஸ் இல்லைனா ஏர்ஃபுளோ பிளாக் பா! பிரஷர் எவ்ளோ நிக்குதுன்னு பாத்தீங்களா?',
        ]);
      }
      if (language === 'hi-IN') {
        return pick([
          'कूलिंग कम है तो फिल्टर, ब्लोअर और फ्लेयर नट पर ऑयल स्पॉट देख लो भाई। गेज पर कितनी PSI आ रही है?',
          'कॉइल पर बर्फ जम रही है तो गैस कम है या एयरफ्लो ब्लॉक है। प्रेशर चेक किया क्या?',
        ]);
      }
      return pick([
        'Weak cooling or frost on the suction line usually points to low gas or a dirty blower/filter. See any oil stains near the flare nuts?',
        'Check airflow across the indoor coil first — if that is clean, hook up your gauge and see where suction pressure sits.',
      ]);
    }

    case 'DIAGNOSTIC_ELECTRICAL': {
      const pick = (v: string[]) => pickFreshVariant(v, history, utteranceText);
      if (language === 'ta-IN') {
        return pick([
          'கம்பரசர் ட்ரிப் ஆகுதா? ரன்னிங் கெப்பாசிட்டர் வீக்கா இருக்கலாம் இல்ல கண்டென்சர் ஓவர் ஹீட் ஆகலாம். கிளாம்ப் மீட்டர்ல எத்தனை ஆம்ப்ஸ் எடுக்குது?',
          'அவுட்டோர் ஃபேன் ஸ்லோவா சுத்துனா கூட ஹெட் பிரஷர் ஏறி கட்-ஆஃப் ஆகும் பா. கெப்பாசிட்டர் uF செக் பண்ணீங்களா?',
        ]);
      }
      if (language === 'hi-IN') {
        return pick([
          'कंप्रेसर ट्रिप हो रहा है तो कैपेसिटर वीक हो सकता है या कंडेंसर चोक होकर हाई एम्पीयर ले रहा होगा। क्लैम्प मीटर पर कितना दिखा रहा है?',
          'आउटडोर फैन धीमा चले तब भी कट-ऑफ होता है। कैपेसिटर की uF वैल्यू चेक की?',
        ]);
      }
      return pick([
        'Tripping on overload is often a weak run capacitor or clogged outdoor coil spiking head pressure. What are your clamp-meter amps?',
        'Make sure the outdoor fan is spinning at full speed too — a lazy condenser fan trips thermal overload fast.',
      ]);
    }

    case 'STATUS_CHECK': {
      if (!hasCardData) {
        if (language === 'ta-IN') {
          return 'இன்னும் எதுவும் நோட் பண்ணல பா — இப்போ சும்மா பேசிட்டு தானே இருக்கோம்! நீங்க வேலை முடிச்சிட்டு சொல்லும்போது நோட் பண்ணிக்கிறேன்.';
        }
        if (language === 'hi-IN') {
          return 'अभी तो कुछ लिखा नहीं है भाई — बस बातचीत चल रही है। जब काम हो जाए तब बता देना।';
        }
        return "Nothing written on the job card yet — we're just talking until you're ready to log anything.";
      }
      if (language === 'ta-IN') return `இதுவரைக்கும் ${captured} நோட் பண்ணியிருக்கேன் பா.`;
      if (language === 'hi-IN') return `अभी तक ${captured} नोट किया है भाई।`;
      return `Right now I've got ${captured} jotted down.`;
    }

    case 'HOLD_WAIT': {
      const pick = (v: string[]) => pickFreshVariant(v, history, utteranceText);
      if (language === 'ta-IN') {
        return pick([
          'சரி பா, எடுத்துக்கோங்க டைம் — நான் இங்கேயே இருக்கேன்.',
          'பரவால்ல பா, நீங்க முடிச்சிட்டு கூப்பிடுங்க, அவசரம் இல்ல.',
        ]);
      }
      if (language === 'hi-IN') {
        return pick([
          'हाँ हाँ आराम से भाई, मैं यहीं हूँ।',
          'कोई जल्दी नहीं यार, काम देख के बताओ।',
        ]);
      }
      return pick([
        'Sure thing, take all the time you need.',
        "No rush at all — I'll hang tight right here.",
      ]);
    }

    case 'NEGATIVE_FOLLOWUP': {
      const askedFood = prevAssistant?.text.match(/சாப்ட|டீ|खाना|लंच|चाय|eat|lunch|chai|break/i);
      if (askedFood) {
        if (language === 'ta-IN') {
          return 'அட பசியோட மாடியில நிக்காதீங்க பா! இந்த யூனிட்ட முடிச்சிட்டு முதல்ல ஏதாவது சாப்ட்டு தண்ணி குடிங்க.';
        }
        if (language === 'hi-IN') {
          return 'अरे भूखे पेट छत पर काम मत करना भाई! ये कॉल निपटाके पहले कुछ खा लेना।';
        }
        return "Don't push through on an empty stomach out there! Wrap this check up and grab food first.";
      }
      if (language === 'ta-IN') {
        return 'சரி பா, ஒன்னும் பிரச்சனை இல்ல! வேற என்ன நடக்குதுன்னு சொல்லுங்க.';
      }
      if (language === 'hi-IN') {
        return 'कोई बात नहीं भाई! बताओ क्या सीन चल रहा है फिर?';
      }
      return 'No worries at all! What else is going on today?';
    }

    case 'POSITIVE_FOLLOWUP': {
      const askedFood = prevAssistant?.text.match(/சாப்ட|டீ|खाना|लंच|चाय|eat|lunch|chai|break/i);
      const askedSite = prevAssistant?.text.match(/சைட்|ஏரியா|कॉल|एरिया|साइट|headed|unit|call/i);
      const pick = (v: string[]) => pickFreshVariant(v, history, utteranceText);

      if (askedFood) {
        if (language === 'ta-IN') {
          return pick([
            'சூப்பர் பா, வயிறு நிறைஞ்சா தான் வெயில் தாங்க முடியும்! அப்புறம் அடுத்த கால் எந்தப் பக்கம்?',
            'நல்லது பா! எனர்ஜியோட இருங்க — இன்னைக்கு கம்ப்ளெயின்ட் எதுவும் பெருசா இருக்கா?',
          ]);
        }
        if (language === 'hi-IN') {
          return pick([
            'बढ़िया किया भाई! पेट भरा रहेगा तो धूप भी कम लगेगी। अब अगली साइट कौन-सी है?',
            'सही है! चलो फुल एनर्जी — आज कोई बड़ा फॉल्ट आया क्या?',
          ]);
        }
        return 'Nice, glad you got a break in! Anything tricky on your plate right now?';
      }

      if (askedSite) {
        if (language === 'ta-IN') {
          return pick([
            'சூப்பர் பா! கூலிங் கம்ப்ளெயின்ட்டா இல்ல ரெகுலர் சர்வீஸா? சாவகாசமா சொல்லுங்க.',
            'நல்லது தலைவா — ஸ்பிளிட் ஏசியா விண்டோ ஏசியா? கஸ்டமர் என்ன சொன்னாங்க?',
          ]);
        }
        if (language === 'hi-IN') {
          return pick([
            'बढ़िया भाई! कूलिंग की शिकायत है या रूटीन सर्विस? आराम से बताओ।',
            'अच्छा! स्प्लिट है या विंडो? क्या दिक्कत आई है?',
          ]);
        }
        return 'Gotcha — routine service or a cooling breakdown today?';
      }

      if (language === 'ta-IN') {
        return pick([
          'சந்தோஷம் பா! அப்புறம் வேற என்ன கதை இன்னைக்கு?',
          'செம பா! சும்மா பேசணும்னாலும் பேசுங்க, இல்ல யூனிட் டவுட் இருந்தாலும் கேளுங்க.',
        ]);
      }
      if (language === 'hi-IN') {
        return pick([
          'बढ़िया है भाई! और सुनाओ आज क्या नया चल रहा है?',
          'चलो सही है! कुछ पूछना हो या वैसे ही गपशप करनी हो तो बोलो।',
        ]);
      }
      return pick([
        'Glad to hear that! Anything interesting happening out on site today?',
        'Good deal! Feel like talking through a unit issue or just killing time between stops?',
      ]);
    }

    case 'THANKS_SIGNOFF': {
      const pick = (v: string[]) => pickFreshVariant(v, history, utteranceText);
      if (language === 'ta-IN') {
        return pick([
          'எப்ப வேணாலும் பா! சேஃபா வண்டி ஓட்டுங்க, தேவைப்பட்டா கூப்பிடுங்க.',
          'பரவால்ல தலைவா, நமக்குள்ள என்ன தேங்க்ஸ்! பாத்து பத்திரமா வேலை பாருங்க.',
        ]);
      }
      if (language === 'hi-IN') {
        return pick([
          'अरे अपने में थैंक्स कैसा भाई! ध्यान से काम करना, जरूरत हो तो आवाज़ दे देना।',
          'कोई बात नहीं यार! सेफ रहना और टाइम पे पानी पीते रहना।',
        ]);
      }
      return pick([
        'Anytime buddy! Stay safe on those ladders and call out whenever.',
        'No thanks needed — go crush the rest of your calls today!',
      ]);
    }

    case 'GENERAL_CHAT':
    default: {
      const pick = (v: string[]) => pickFreshVariant(v, history, utteranceText);
      if (hasCardData) {
        if (language === 'ta-IN') {
          return pick([
            `புரியுது பா. நம்ம ${captured} நோட் பண்ணிருக்கோம் — அதுல வேற எதுவும் அப்டேட் இருக்கா இல்ல சும்மா பேசுவோமா?`,
            `ஆமா பா! சரி, இந்த ${card.brand ?? 'ஏசி'} வேலை என்ன ஸ்டேஜ்ல நிக்குது இப்போ?`,
          ]);
        }
        if (language === 'hi-IN') {
          return pick([
            `सही कह रहे हो भाई। वैसे अभी ${captured} लिखा हुआ है — इसमें कुछ और जोड़ना है?`,
            `समझ गया यार! बताओ ${card.brand ?? 'यूनिट'} का काम कहाँ तक पहुँचा?`,
          ]);
        }
        return pick([
          `Makes sense! By the way we still have ${captured} open — anything new on that unit?`,
          `True that. How's the rest of that ${card.brand ?? 'AC'} job shaping up?`,
        ]);
      }
      if (language === 'ta-IN') {
        return pick([
          'ஆமா பா, சரி தான்! அப்புறம் இன்னைக்கு சைட்ல என்ன விசேஷம்?',
          'புரியுது தலைவா — வேற என்ன நடக்குது, வொர்க் பிரஷர் அதிகமா இருக்கா?',
          'சொல்லுங்க பா, ஃப்ரீயா பேசலாம் — ஏதாவது ஏசி டவுட் இருக்கா இல்ல சும்மா டைம்பாஸா?',
        ]);
      }
      if (language === 'hi-IN') {
        return pick([
          'सही बात है भाई! और बताओ आज साइड पर क्या माहौल है?',
          'समझ गया यार — आज काम ज्यादा है या थोड़ा आराम से चल रहा है?',
          'बोलो भाई, आराम से बात कर सकते हो — कोई फॉल्ट देखना है या बस यूं ही गपशप?',
        ]);
      }
      return pick([
        "Fair enough! How's the rest of your afternoon looking so far?",
        "Totally get that — hectic schedule today or pretty chill?",
        "Right? Anyway, what's going on at your end right now?",
      ]);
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
 * Generates an open-ended human reply using whatever LLM provider is configured
 * (Gemini, Ollama, Groq, OpenAI-compatible) with automatic fallback when `smart_local`.
 */
export async function generateConversationalReplyWithGemini(params: {
  utteranceText: string;
  language: IndianLanguageCode;
  phase: DialoguePhase;
  card: StableJobCardState;
  history: ConversationTurn[];
  apiKey?: string;
}): Promise<string | null> {
  const baseConfig = getEnvDefaultLlmConfig();
  const effectiveConfig = params.apiKey?.trim()
    ? { ...baseConfig, provider: 'gemini' as const, apiKey: params.apiKey.trim() }
    : baseConfig;

  const res = await runLlmConversationalTurn({
    config: effectiveConfig,
    utteranceText: params.utteranceText,
    language: params.language,
    phase: params.phase,
    card: params.card,
    history: params.history,
  });

  return res?.reply ?? null;
}
