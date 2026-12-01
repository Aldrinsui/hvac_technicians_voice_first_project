import type { SlotName } from '../types/dialogue';

export type IndianLanguageCode =
  | 'en-IN'
  | 'hi-IN'
  | 'ta-IN'
  | 'te-IN'
  | 'kn-IN'
  | 'ml-IN'
  | 'mr-IN'
  | 'bn-IN'
  | 'gu-IN'
  | 'pa-IN'
  | 'ur-IN'
  | 'or-IN'
  | 'as-IN';

export interface IndianLanguageProfile {
  code: IndianLanguageCode;
  name: string;
  nativeName: string;
  shortTag: string;
  isPrimary: boolean;
  quickChips: Array<{ label: string; phrase: string }>;
  sampleTtsText: string;
  tts: {
    confirmReadback: (summary: string) => string;
    patchDelta: (delta: string) => string;
    missingSlots: (missingLabels: string[]) => string;
    disambiguate: (amountLabel: string) => string;
    committed: string;
    cancelled: string;
    heldInEditing: string;
  };
}

export const INDIAN_LANGUAGES: IndianLanguageProfile[] = [
  {
    code: 'en-IN',
    name: 'English (India)',
    nativeName: 'English · Primary',
    shortTag: 'EN',
    isPrimary: true,
    quickChips: [
      { label: 'Confirm', phrase: 'Confirm' },
      { label: 'Gas 120 PSI', phrase: 'Change gas to 120 PSI' },
      { label: '₹2,200 Cash', phrase: 'Service charge 2200 Cash' },
      { label: 'Cancel', phrase: 'Cancel' },
    ],
    sampleTtsText: 'VayuLog ready. Logged LG 1.5 Ton, R32 115 PSI, ₹1,800 UPI.',
    tts: {
      confirmReadback: (summary) => `Logged ${summary}. Say Change or Confirm.`,
      patchDelta: (delta) => `Updated to ${delta}. Say Confirm to send.`,
      missingSlots: (missing) =>
        missing.length === 1
          ? `Got it — what's the ${missing[0]}?`
          : `Got it — share ${missing.join(' and ')} when you're ready.`,
      disambiguate: (amt) => `Did you mean cancel or send the ${amt} bill?`,
      committed: 'WhatsApp receipt sent, van stock updated.',
      cancelled: 'Bill cancelled. Job card kept in draft.',
      heldInEditing: 'Held in editing. Say what to change.',
    },
  },
  {
    code: 'hi-IN',
    name: 'Hindi',
    nativeName: 'हिन्दी',
    shortTag: 'HI',
    isPrimary: false,
    quickChips: [
      { label: 'हाँ (Confirm)', phrase: 'हाँ कन्फर्म' },
      { label: 'गैस 120 PSI बदलो', phrase: 'गैस 120 PSI बदलो' },
      { label: '2200 नकद', phrase: 'सर्विस चार्ज 2200 नकद' },
      { label: 'रद्द (Cancel)', phrase: 'रद्द करो' },
    ],
    sampleTtsText: 'वायु-लॉग तैयार है। एलजी 1.5 टन, आर32 115 पीएसआई, ₹1,800 यूपीआई दर्ज हुआ।',
    tts: {
      confirmReadback: (summary) => `लॉग हुआ: ${summary}। बदलें या कन्फर्म बोलें।`,
      patchDelta: (delta) => `${delta} अपडेट हो गया। भेजने के लिए कन्फर्म बोलें।`,
      missingSlots: (missing) =>
        missing.length === 1
          ? `ठीक है भाई, बस ${missing[0]} बता दो।`
          : `नोट कर लिया — ${missing.join(' और ')} भी बता देना।`,
      disambiguate: (amt) => `क्या ${amt} का बिल रद्द करना है या भेजना है?`,
      committed: 'व्हाट्सएप रसीद भेज दी गई, वैन स्टॉक अपडेट हो गया।',
      cancelled: 'बिल रद्द किया गया। जॉब कार्ड ड्राफ्ट में सुरक्षित है।',
      heldInEditing: 'एडिटिंग में रखा गया है। बताएं क्या बदलना है।',
    },
  },
  {
    code: 'ta-IN',
    name: 'Tamil',
    nativeName: 'தமிழ்',
    shortTag: 'TA',
    isPrimary: false,
    quickChips: [
      { label: 'ஆமா (Confirm)', phrase: 'ஆமா கன்ஃபர்ம்' },
      { label: 'கேஸ் 120 PSI மாத்து', phrase: 'கேஸ் 120 PSI மாத்து' },
      { label: '2200 ரொக்கம்', phrase: 'சர்வீஸ் சார்ஜ் 2200 ரொக்கம்' },
      { label: 'வேண்டாம் (Cancel)', phrase: 'இல்லை ரத்து செய்' },
    ],
    sampleTtsText: 'வாயு-லாக் தயார். எல்ஜி 1.5 டன், ஆர்32 115 பிஎஸ்ஐ, ₹1,800 யுபிஐ பதிவு செய்யப்பட்டது.',
    tts: {
      confirmReadback: (summary) => `பதிவு: ${summary}. மாற்றம் அல்லது ஆமா சொல்லுங்கள்.`,
      patchDelta: (delta) => `${delta} மாற்றப்பட்டது. அனுப்ப ஆமா சொல்லுங்கள்.`,
      missingSlots: (missing) =>
        missing.length === 1
          ? `நோட் பண்ணிட்டேன் பா, ${missing[0]} மட்டும் சொல்லுங்க.`
          : `சரி பா — அப்புறம் ${missing.join(' மற்றும் ')} சொல்லுங்க.`,
      disambiguate: (amt) => `${amt} பில்லை ரத்து செய்யவா அல்லது அனுப்பவா?`,
      committed: 'வாட்ஸ்அப் ரசீது அனுப்பப்பட்டது, வேன் ஸ்டாக் புதுப்பிக்கப்பட்டது.',
      cancelled: 'பில் ரத்து செய்யப்பட்டது. ஜாப் கார்டு வரைவில் உள்ளது.',
      heldInEditing: 'திருத்தத்தில் உள்ளது. என்ன மாற்ற வேண்டும் என்று சொல்லுங்கள்.',
    },
  },
  {
    code: 'te-IN',
    name: 'Telugu',
    nativeName: 'తెలుగు',
    shortTag: 'TE',
    isPrimary: false,
    quickChips: [
      { label: 'అవును (Confirm)', phrase: 'అవును కన్ఫర్మ్' },
      { label: 'గ్యాస్ 120 PSI మార్చు', phrase: 'గ్యాస్ 120 PSI మార్చు' },
      { label: '2200 నగదు', phrase: 'సర్వీస్ ఛార్జ్ 2200 నగదు' },
      { label: 'వద్దు (Cancel)', phrase: 'వద్దు రద్దు చేయి' },
    ],
    sampleTtsText: 'వాయు-లాగ్ సిద్ధంగా ఉంది. ఎల్‌జీ 1.5 టన్, ఆర్32 115 పీఎస్‌ఐ, ₹1,800 యూపీఐ నమోదైంది.',
    tts: {
      confirmReadback: (summary) => `నమోదైంది: ${summary}. మార్పు లేదా కన్ఫర్మ్ చెప్పండి.`,
      patchDelta: (delta) => `${delta} అప్‌డేట్ అయింది. పంపడానికి కన్ఫర్మ్ చెప్పండి.`,
      missingSlots: (missing) => `దయచేసి ${missing.join(' మరియు ')} చెప్పండి.`,
      disambiguate: (amt) => `${amt} బిల్లు రద్దు చేయాలా లేక పంపాలా?`,
      committed: 'వాట్సాప్ రసీదు పంపబడింది, వ్యాన్ స్టాక్ అప్‌డేట్ అయింది.',
      cancelled: 'బిల్లు రద్దు చేయబడింది. జాబ్ కార్డ్ డ్రాఫ్ట్‌లో ఉంది.',
      heldInEditing: 'ఎడిటింగ్‌లో ఉంది. ఏమి మార్చాలో చెప్పండి.',
    },
  },
  {
    code: 'kn-IN',
    name: 'Kannada',
    nativeName: 'ಕನ್ನಡ',
    shortTag: 'KN',
    isPrimary: false,
    quickChips: [
      { label: 'ಹೌದು (Confirm)', phrase: 'ಹೌದು ಕನ್ಫರ್ಮ್' },
      { label: 'ಗ್ಯಾಸ್ 120 PSI ಬದಲಿಸಿ', phrase: 'ಗ್ಯಾಸ್ 120 PSI ಬದಲಿಸಿ' },
      { label: '2200 ನಗದು', phrase: 'ಸರ್ವೀಸ್ ಚಾರ್ಜ್ 2200 ನಗದು' },
      { label: 'ಬೇಡ (Cancel)', phrase: 'ಬೇಡ ರದ್ದು ಮಾಡಿ' },
    ],
    sampleTtsText: 'ವಾಯು-ಲಾಗ್ ಸಿದ್ಧವಾಗಿದೆ. ಎಲ್‌ಜಿ 1.5 ಟನ್, ಆರ್32 115 ಪಿಎಸ್‌ಐ, ₹1,800 ಯುಪಿಐ ದಾಖಲಾಗಿದೆ.',
    tts: {
      confirmReadback: (summary) => `ದಾಖಲಾಗಿದೆ: ${summary}. ಬದಲಿಸಿ ಅಥವಾ ಹೌದು ಹೇಳಿ.`,
      patchDelta: (delta) => `${delta} ನವೀಕರಿಸಲಾಗಿದೆ. ಕಳುಹಿಸಲು ಹೌದು ಹೇಳಿ.`,
      missingSlots: (missing) => `ದಯವಿಟ್ಟು ${missing.join(' ಮತ್ತು ')} ಹೇಳಿ.`,
      disambiguate: (amt) => `${amt} ಬಿಲ್ ರದ್ದು ಮಾಡಬೇಕೇ ಅಥವಾ ಕಳುಹಿಸಬೇಕೇ?`,
      committed: 'ವಾಟ್ಸಾಪ್ ರಸೀದಿ ಕಳುಹಿಸಲಾಗಿದೆ, ವ್ಯಾನ್ ಸ್ಟಾಕ್ ನವೀಕರಿಸಲಾಗಿದೆ.',
      cancelled: 'ಬಿಲ್ ರದ್ದು ಮಾಡಲಾಗಿದೆ. ಜಾಬ್ ಕಾರ್ಡ್ ಡ್ರಾಫ್ಟ್‌ನಲ್ಲಿದೆ.',
      heldInEditing: 'ತಿದ್ದುಪಡಿಯಲ್ಲಿ ಇರಿಸಲಾಗಿದೆ. ಏನು ಬದಲಾಯಿಸಬೇಕು ಹೇಳಿ.',
    },
  },
  {
    code: 'ml-IN',
    name: 'Malayalam',
    nativeName: 'മലയാളം',
    shortTag: 'ML',
    isPrimary: false,
    quickChips: [
      { label: 'അതെ (Confirm)', phrase: 'അതെ കൺഫേം' },
      { label: 'ഗ്യാസ് 120 PSI മാറ്റുക', phrase: 'ഗ്യാസ് 120 PSI മാറ്റുക' },
      { label: '2200 പണം', phrase: 'സർവീസ് ചാർജ് 2200 പണം' },
      { label: 'വേണ്ട (Cancel)', phrase: 'വേണ്ട റദ്ദാക്കുക' },
    ],
    sampleTtsText: 'വായു-ലോഗ് തയ്യാറാണ്. എൽജി 1.5 ടൺ, ആർ32 115 പിഎസ്ഐ, ₹1,800 യുപിഐ രേഖപ്പെടുത്തി.',
    tts: {
      confirmReadback: (summary) => `രേഖപ്പെടുത്തി: ${summary}. മാറ്റുക അല്ലെങ്കിൽ അതെ പറയുക.`,
      patchDelta: (delta) => `${delta} പുതുക്കി. അയക്കാൻ അതെ പറയുക.`,
      missingSlots: (missing) => `ദയവായി ${missing.join(', ')} പറയുക.`,
      disambiguate: (amt) => `${amt} ബിൽ റദ്ദാക്കണോ അയക്കണോ?`,
      committed: 'വാട്ട്‌സ്ആപ്പ് രസീത് അയച്ചു, വാൻ സ്റ്റോക്ക് പുതുക്കി.',
      cancelled: 'ബിൽ റദ്ദാക്കി. ജോബ് കാർഡ് ഡ്രാഫ്റ്റിൽ സൂക്ഷിച്ചു.',
      heldInEditing: 'എഡിറ്റിംഗിലാണ്. എന്താണ് മാറ്റേണ്ടതെന്ന് പറയുക.',
    },
  },
  {
    code: 'mr-IN',
    name: 'Marathi',
    nativeName: 'मराठी',
    shortTag: 'MR',
    isPrimary: false,
    quickChips: [
      { label: 'होय (Confirm)', phrase: 'होय कन्फर्म' },
      { label: 'गॅस 120 PSI बदला', phrase: 'गॅस 120 PSI बदला' },
      { label: '2200 रोख', phrase: 'सर्व्हिस चार्ज 2200 रोख' },
      { label: 'नको (Cancel)', phrase: 'नको रद्द करा' },
    ],
    sampleTtsText: 'वायूलॉग तयार आहे. एलजी 1.5 टन, आर32 115 पीएसआय, ₹1,800 यूपीआय नोंदवले.',
    tts: {
      confirmReadback: (summary) => `नोंदवले: ${summary}. बदला किंवा होय बोला.`,
      patchDelta: (delta) => `${delta} बदलले. पाठवण्यासाठी होय बोला.`,
      missingSlots: (missing) => `कृपया ${missing.join(' आणि ')} सांगा.`,
      disambiguate: (amt) => `${amt} चे बिल रद्द करायचे की पाठवायचे?`,
      committed: 'व्हॉट्सॲप पावती पाठवली, व्हॅन स्टॉक अपडेट झाला.',
      cancelled: 'बिल रद्द केले. जॉब कार्ड ड्राफ्टमध्ये ठेवले आहे.',
      heldInEditing: 'संपादनासाठी ठेवले आहे. काय बदलायचे ते सांगा.',
    },
  },
  {
    code: 'bn-IN',
    name: 'Bengali',
    nativeName: 'বাংলা',
    shortTag: 'BN',
    isPrimary: false,
    quickChips: [
      { label: 'হ্যাঁ (Confirm)', phrase: 'হ্যাঁ কনফার্ম' },
      { label: 'গ্যাস 120 PSI বদলাও', phrase: 'গ্যাস 120 PSI বদলাও' },
      { label: '2200 নগদ', phrase: 'সার্ভিস চার্জ 2200 নগদ' },
      { label: 'বাতিল (Cancel)', phrase: 'না বাতিল করো' },
    ],
    sampleTtsText: 'বায়ুলগ প্রস্তুত। এলজি 1.5 টন, আর32 115 পিএসআই, ₹1,800 ইউপিআই নথিভুক্ত হয়েছে।',
    tts: {
      confirmReadback: (summary) => `নথিভুক্ত: ${summary}। পরিবর্তন বা হ্যাঁ বলুন।`,
      patchDelta: (delta) => `${delta} আপডেট হয়েছে। পাঠাতে হ্যাঁ বলুন।`,
      missingSlots: (missing) => `অনুগ্রহ করে ${missing.join(' এবং ')} বলুন।`,
      disambiguate: (amt) => `${amt} বিলটি বাতিল করবেন না পাঠাবেন?`,
      committed: 'হোয়াটসঅ্যাপ রসিদ পাঠানো হয়েছে, ভ্যান স্টক আপডেট হয়েছে।',
      cancelled: 'বিল বাতিল করা হয়েছে। জব কার্ড ড্রাফটে রাখা হয়েছে।',
      heldInEditing: 'এডিটিংয়ে রাখা হয়েছে। কী পরিবর্তন করতে হবে বলুন।',
    },
  },
  {
    code: 'gu-IN',
    name: 'Gujarati',
    nativeName: 'ગુજરાતી',
    shortTag: 'GU',
    isPrimary: false,
    quickChips: [
      { label: 'હા (Confirm)', phrase: 'હા કન્ફર્મ' },
      { label: 'ગેસ 120 PSI બદલો', phrase: 'ગેસ 120 PSI બદલો' },
      { label: '2200 રોકડ', phrase: 'સર્વિસ ચાર્જ 2200 રોકડ' },
      { label: 'રદ (Cancel)', phrase: 'ના રદ કરો' },
    ],
    sampleTtsText: 'વાયુલોગ તૈયાર છે. એલજી 1.5 ટન, આર32 115 પીએસઆઈ, ₹1,800 યુપીઆઈ નોંધાયું.',
    tts: {
      confirmReadback: (summary) => `નોંધાયું: ${summary}. બદલો અથવા હા બોલો.`,
      patchDelta: (delta) => `${delta} અપડેટ થયું. મોકલવા માટે હા બોલો.`,
      missingSlots: (missing) => `કૃપા કરીને ${missing.join(' અને ')} જણાવો.`,
      disambiguate: (amt) => `${amt} નું બિલ રદ કરવું છે કે મોકલવું છે?`,
      committed: 'વોટ્સએપ રસીદ મોકલાઈ ગઈ, વાન સ્ટોક અપડેટ થયો.',
      cancelled: 'બિલ રદ કર્યું. જોબ કાર્ડ ડ્રાફ્ટમાં રાખ્યું છે.',
      heldInEditing: 'ફેરફાર માટે રાખ્યું છે. શું બદલવું છે તે બોલો.',
    },
  },
  {
    code: 'pa-IN',
    name: 'Punjabi',
    nativeName: 'ਪੰਜਾਬੀ',
    shortTag: 'PA',
    isPrimary: false,
    quickChips: [
      { label: 'ਹਾਂ (Confirm)', phrase: 'ਹਾਂ ਕਨਫਰਮ' },
      { label: 'ਗੈਸ 120 PSI ਬਦਲੋ', phrase: 'ਗੈਸ 120 PSI ਬਦਲੋ' },
      { label: '2200 ਨਕਦ', phrase: 'ਸਰਵਿਸ ਚਾਰਜ 2200 ਨਕਦ' },
      { label: 'ਰੱਦ (Cancel)', phrase: 'ਨਹੀਂ ਰੱਦ ਕਰੋ' },
    ],
    sampleTtsText: 'ਵਾਯੂਲੌਗ ਤਿਆਰ ਹੈ। ਐਲਜੀ 1.5 ਟਨ, ਆਰ32 115 ਪੀਐਸਆਈ, ₹1,800 ਯੂਪੀਆਈ ਦਰਜ ਹੋਇਆ।',
    tts: {
      confirmReadback: (summary) => `ਦਰਜ: ${summary}। ਬਦਲੋ ਜਾਂ ਹਾਂ ਬੋਲੋ।`,
      patchDelta: (delta) => `${delta} ਅੱਪਡੇਟ ਹੋ ਗਿਆ। ਭੇਜਣ ਲਈ ਹਾਂ ਬੋਲੋ।`,
      missingSlots: (missing) => `ਕਿਰਪਾ ਕਰਕੇ ${missing.join(' ਅਤੇ ')} ਦੱਸੋ।`,
      disambiguate: (amt) => `ਕੀ ${amt} ਦਾ ਬਿੱਲ ਰੱਦ ਕਰਨਾ ਹੈ ਜਾਂ ਭੇਜਣਾ ਹੈ?`,
      committed: 'ਵਟਸਐਪ ਰਸੀਦ ਭੇਜ ਦਿੱਤੀ ਗਈ, ਵੈਨ ਸਟਾਕ ਅੱਪਡੇਟ ਹੋ ਗਿਆ।',
      cancelled: 'ਬਿੱਲ ਰੱਦ ਕੀਤਾ ਗਿਆ। ਜੌਬ ਕਾਰਡ ਡਰਾਫਟ ਵਿੱਚ ਹੈ।',
      heldInEditing: 'ਸੋਧ ਲਈ ਰੱਖਿਆ ਗਿਆ ਹੈ। ਦੱਸੋ ਕੀ ਬਦਲਣਾ ਹੈ।',
    },
  },
  {
    code: 'ur-IN',
    name: 'Urdu',
    nativeName: 'اردو',
    shortTag: 'UR',
    isPrimary: false,
    quickChips: [
      { label: 'جی ہاں (Confirm)', phrase: 'جی ہاں کنفرم' },
      { label: 'گیس 120 PSI بدلو', phrase: 'گیس 120 PSI بدلو' },
      { label: '2200 نقد', phrase: 'سروس چارج 2200 نقد' },
      { label: 'منسوخ (Cancel)', phrase: 'نہیں منسوخ کرو' },
    ],
    sampleTtsText: 'وایولاگ تیار ہے۔ ایل جی 1.5 ٹن، آر32 115 پی ایس آئی، ₹1,800 یو پی آئی درج ہو گیا۔',
    tts: {
      confirmReadback: (summary) => `درج ہوا: ${summary}۔ تبدیل کریں یا جی ہاں بولیں۔`,
      patchDelta: (delta) => `${delta} اپ ڈیٹ ہو گیا۔ بھیجنے کے لیے جی ہاں بولیں۔`,
      missingSlots: (missing) => `براہ کرم ${missing.join(' اور ')} بتائیں۔`,
      disambiguate: (amt) => `کیا ${amt} کا بل منسوخ کرنا ہے یا بھیجنا ہے؟`,
      committed: 'واٹس ایپ رسید بھیج دی گئی، وین اسٹاک اپ ڈیٹ ہو گیا۔',
      cancelled: 'بل منسوخ کر دیا گیا۔ جاب کارڈ ڈرافٹ میں محفوظ ہے۔',
      heldInEditing: 'ترمیم کے لیے روکا گیا ہے۔ بتائیں کیا تبدیل کرنا ہے۔',
    },
  },
  {
    code: 'or-IN',
    name: 'Odia',
    nativeName: 'ଓଡ଼ିଆ',
    shortTag: 'OR',
    isPrimary: false,
    quickChips: [
      { label: 'ହଁ (Confirm)', phrase: 'ହଁ କନଫର୍ମ' },
      { label: 'ଗ୍ୟାସ୍ 120 PSI ବଦଳାନ୍ତୁ', phrase: 'ଗ୍ୟାସ୍ 120 PSI ବଦଳାନ୍ତୁ' },
      { label: '2200 ନଗଦ', phrase: 'ସର୍ଭିସ୍ ଚାର୍ଜ 2200 ନଗଦ' },
      { label: 'ବାତିଲ୍ (Cancel)', phrase: 'ନା ବାତିଲ୍ କରନ୍ତୁ' },
    ],
    sampleTtsText: 'ବାୟୁଲଗ୍ ପ୍ରସ୍ତୁତ ଅଛି। ଏଲଜି 1.5 ଟନ୍, ଆର32 115 ପିଏସଆଇ, ₹1,800 ୟୁପିଆଇ ଦାଖଲ ହୋଇଛି।',
    tts: {
      confirmReadback: (summary) => `ଦାଖଲ: ${summary}। ବଦଳାନ୍ତୁ କିମ୍ବା ହଁ କୁହନ୍ତୁ।`,
      patchDelta: (delta) => `${delta} ଅପଡେଟ୍ ହୋଇଛି। ପଠାଇବା ପାଇଁ ହଁ କୁହନ୍ତୁ।`,
      missingSlots: (missing) => `ଦୟାକରି ${missing.join(' ଏବଂ ')} କୁହନ୍ତୁ।`,
      disambiguate: (amt) => `${amt} ବିଲ୍ ବାତିଲ୍ କରିବେ ନା ପଠାଇବେ?`,
      committed: 'ହ୍ୱାଟ୍ସଆପ୍ ରସିଦ୍ ପଠାଯାଇଛି, ଭ୍ୟାନ୍ ଷ୍ଟକ୍ ଅପଡେଟ୍ ହୋଇଛି।',
      cancelled: 'ବିଲ୍ ବାତିଲ୍ ହୋଇଛି। ଜବ୍ କାର୍ଡ ଡ୍ରାଫ୍ଟରେ ଅଛି।',
      heldInEditing: 'ସମ୍ପାଦନାରେ ଅଛି। କଣ ବଦଳାଇବାକୁ ହେବ କୁହନ୍ତୁ।',
    },
  },
  {
    code: 'as-IN',
    name: 'Assamese',
    nativeName: 'অসমীয়া',
    shortTag: 'AS',
    isPrimary: false,
    quickChips: [
      { label: 'হয় (Confirm)', phrase: 'হয় কনফাৰ্ম' },
      { label: 'গেছ 120 PSI সলাওক', phrase: 'গেছ 120 PSI সলাওক' },
      { label: '2200 নগদ', phrase: 'চাৰ্ভিচ চাৰ্জ 2200 নগদ' },
      { label: 'বাতিল (Cancel)', phrase: 'নহয় বাতিল কৰক' },
    ],
    sampleTtsText: 'বায়ুলগ সাজু। এলজি 1.5 টন, আৰ32 115 পিএছআই, ₹1,800 ইউপিআই নথিভুক্ত হ’ল।',
    tts: {
      confirmReadback: (summary) => `নথিভুক্ত: ${summary}। সলাওক বা হয় কওক।`,
      patchDelta: (delta) => `${delta} আপডেট হ’ল। পঠাবলৈ হয় কওক।`,
      missingSlots: (missing) => `অনুগ্ৰহ কৰি ${missing.join(' আৰু ')} কওক।`,
      disambiguate: (amt) => `${amt} বিলটো বাতিল কৰিব নে পঠাব?`,
      committed: 'হোৱাটছএপ ৰচিদ পঠোৱা হ’ল, ভেন ষ্টক আপডেট হ’ল।',
      cancelled: 'বিল বাতিল কৰা হ’ল। জব কাৰ্ড ড্ৰাফ্টত আছে।',
      heldInEditing: 'সম্পাদনাৰ বাবে ৰখা হৈছে। কি সলাব লাগে কওক।',
    },
  },
];

export function getIndianLanguageProfile(code: IndianLanguageCode): IndianLanguageProfile {
  return INDIAN_LANGUAGES.find((l) => l.code === code) ?? INDIAN_LANGUAGES[0];
}

/**
 * Converts Indic / Perso-Arabic script digits across all major Indian languages to ASCII 0-9.
 */
export function normalizeIndianDigits(text: string): string {
  const ranges: Array<[number, number]> = [
    [0x0966, 0x096f], // Devanagari (hi, mr)
    [0x09e6, 0x09ef], // Bengali / Assamese
    [0x0a66, 0x0a6f], // Gurmukhi (pa)
    [0x0ae6, 0x0aef], // Gujarati
    [0x0b66, 0x0b6f], // Odia
    [0x0be6, 0x0bef], // Tamil
    [0x0c66, 0x0c6f], // Telugu
    [0x0ce6, 0x0cef], // Kannada
    [0x0d66, 0x0d6f], // Malayalam
    [0x0660, 0x0669], // Arabic-Indic
    [0x06f0, 0x06f9], // Extended Arabic-Indic (ur)
  ];

  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    let mapped = text[i];
    for (const [start, end] of ranges) {
      if (code >= start && code <= end) {
        mapped = String(code - start);
        break;
      }
    }
    out += mapped;
  }
  return out;
}

const REGIONAL_SCRIPT_RULES: Array<[RegExp, string]> = [
  // Brands (Devanagari, Tamil, Telugu, Kannada, Malayalam, Bengali, Gujarati, Punjabi, Urdu, Odia)
  [/एलजी|एल\s*जी|எல்ஜி|எல்\s*ஜி|ఎల్‌జీ|ఎల్\s*జి|ಎಲ್‌ಜಿ|ಎಲ್\s*ಜಿ|എൽജി|এলজি|એલજી|ਐਲਜੀ|ایل جی|ଏଲଜି/g, 'LG'],
  [/वोल्टास|வோல்டாஸ்|వోల్టాస్|ವೋಲ್ಟಾಸ್|വോൾട്ടാസ്|ভোল্টাস|વોલ્ટાસ|ਵੋਲਟਾਸ|وولٹاس|ଭୋଲ୍ଟାସ୍/g, 'Voltas'],
  [/डायकिन|दाइकिन|டைகின்|డైకిన్|ಡೈಕಿನ್|ഡൈകിൻ|ডাইকিন|ડાઇકિન|ਡਾਇਕਿਨ|ڈائیکن/g, 'Daikin'],
  [/सैमसंग|சாம்சங்|శాంసంగ్|ಸ್ಯಾಮ್‌ಸಂಗ್|സാംസങ്|স্যামসাং|સેમસંગ|ਸੈਮਸੰਗ|سام سنگ/g, 'Samsung'],
  [/ब्लू\s*स्टार|ப்ளூ\s*ஸ்டார்|బ్లూ\s*స్టార్|ಬ್ಲೂ\s*ಸ್ಟಾರ್|ബ്ലൂ\s*സ്റ്റാർ|ব্লু\s*স্টার|બ્લુ\s*સ્ટાર|ਬਲੂ\s*ਸਟਾਰ/g, 'Blue Star'],
  [/हिताची|ஹிட்டாச்சி|హిటాచీ|ಹಿಟಾಚಿ|ഹിറ്റാച്ചി|হিটাচি|હિટાચી|ਹਿਟਾਚੀ/g, 'Hitachi'],
  [/कैरियर|கேரியர்|క్యారియర్|ಕ್ಯಾರಿಯರ್|കാരിയർ|ক্যারিয়ার|કેરિયર|ਕੈਰੀਅਰ/g, 'Carrier'],

  // Tonnage & AC types
  [/डेढ़\s*टन|ஒன்றரை\s*டன்|ఒకటిన్నర\s*టన్|ಒಂದೂವರೆ\s*ಟನ್|ഒന്നര\s*ടൺ|দেড়\s*টন|દોઢ\s*ટન|ਡੇਢ\s*ਟਨ/g, '1.5 Ton'],
  [/टन|டன்|టన్|ಟನ್|ടൺ|টন|ટન|ਟਨ|ٹن|ଟନ୍/g, 'Ton'],
  [/इन्वर्टर|इनवर्टर|இன்வெர்ட்டர்|ఇన్వర్టర్|ಇನ್ವರ್ಟರ್|ഇൻവെർട്ടർ|ইনভার্টার|ઇન્વર્ટર|ਇਨਵਰਟਰ|انورٹر/g, 'Inverter'],
  [/स्प्लिट|ஸ்ப்ளிட்|స్ప్లిట్|ಸ್ಪ್ಲಿಟ್|സ്പ্লিট|স্প্লিট|સ્પ્લિટ|ਸਪਲਿਟ|اسپلٹ/g, 'Split'],
  [/एसी|ஏசி|ఏసీ|ಎಸಿ|എസി|এসি|એસી|ਏਸੀ|اے سی/g, 'AC'],

  // Refrigerants & PSI
  [/आर\s*32|ஆர்\s*32|ఆర్\s*32|ಆರ್\s*32|ആർ\s*32|আর\s*32|આર\s*32|ਆਰ\s*32|آر\s*32|ଆର\s*32/g, 'R32'],
  [/आर\s*410\s*[एऐaA]|ஆர்\s*410\s*[ஏaA]|ఆర్\s*410\s*[ఏaA]|ಆರ್\s*410\s*[ಎaA]|ആർ\s*410\s*[എaA]|আর\s*410\s*[এaA]|આર\s*410\s*[એaA]|ਆਰ\s*410\s*[ਏaA]/g, 'R410A'],
  [/आर\s*22|ஆர்\s*22|ఆర్\s*22|ಆರ್\s*22|ആർ\s*22|আর\s*22|આર\s*22|ਆਰ\s*22/g, 'R22'],
  [/गैस|केस|கேஸ்|గ్యాస్|ಗ್ಯಾಸ್|ഗ്യാസ്|গ্যাস|ગેસ|ਗੈਸ|گیس|ଗ୍ୟାସ୍|গেছ/g, 'gas'],
  [/पीएसआई|பிஎஸ்ஐ|పీఎస్ఐ|ಪಿಎಸ್ಐ|പിഎസ്ഐ|পিএসআই|પીએસઆઈ|ਪੀਐਸਆਈ|پی ایس آئی|ପିଏସଆଇ|পিএছআই/g, 'PSI'],

  // Parts
  [/कैपेसिटर|कपैसिटर|कपेसिटर|கெப்பாசிட்டர்|కెపాసిటర్|ಕೆಪಾಸಿಟರ್|കപ്പാസിറ്റർ|ক্যাপাসিটর|કેપેસિટર|ਕੈਪੈਸੀਟਰ|کیپیسٹر/g, 'Capacitor'],
  [/पीसीबी\s*रिले|பிசிபி\s*ரிலே|పీసీబీ\s*రిలే|ಪಿಸಿಬಿ\s*ರಿಲೇ|പിസിബി\s*റിലേ|পিসিবি\s*রিলে|પીસીબી\s*રિલે|ਪੀਸੀਬੀ\s*ਰਿਲੇ/g, 'PCB Relay'],
  [/कंप्रेसर|கம்பரசர்|కంప్రెసర్|ಕಂಪ್ರೆಸರ್|കംപ്രസർ|কম্প্রেসর|કોમ્પ્રેસર|ਕੰਪ੍ਰੈਸਰ/g, 'Compressor'],
  [/फैन\s*मोटर|ஃபேன்\s*மோட்டார்|ఫ్యాన్\s*మోటార్|ಫ್ಯಾನ್\s*ಮೋಟಾರ್|ഫാൻ\s*മോട്ടോർ/g, 'Fan Motor'],

  // Payment modes & Service Charge
  [/जीपे|जी-पे|गूगल\s*पे|यूपीआई|फोनपे|पेटीएम|ஜிபே|யுபிஐ|జీపే|యూపీఐ|ಜಿಪೇ|ಯುಪಿಐ|ജിപേ|യുപിഐ|জিপে|ইউপিআই|જીપે|યુપીઆઈ|ਜੀਪੇ|ਯੂਪੀਆਈ|یو پی آئی|ୟୁପିଆଇ|ইউপিআই/g, 'UPI'],
  [/नकद|कैश|रोख|ரொக்கம்|నగదు|ನಗದು|പണം|নগদ|રોકડ|ਨਕਦ|نقد|ନଗଦ/g, 'Cash'],
  [/कार्ड|கார்டு|కార్డ్|ಕಾರ್ಡ್|കಾರ್ഡ്|কার্ড|કાર્ડ|ਕਾਰਡ|کارڈ/g, 'Card'],
  [/सर्विस\s*चार्ज|சர்வீஸ்\s*சார்ஜ்|సర్వీస్\s*ఛార్జ్|ಸರ್ವೀಸ್\s*ಚಾರ್ಜ್|സർവീസ്\s*ചാർജ്|सर्व्हिस\s*चार्ज|সার্ভিস\s*চার্জ|સર્વિસ\s*ચાર્જ|ਸਰਵিস\s*ਚਾਰਜ|سروس چارج|ସର୍ଭିସ୍\s*ଚାର୍ଜ|চাৰ্ভিচ\s*চাৰ্জ/g, 'service charge'],
  [/वारंटी|வாரண்டி|వారంటీ|ವಾರಂಟಿ|വാറന്റി|ওয়ারেন্টি|વોરંટી|ਵਾਰੰਟੀ|وارنٹی/g, 'warranty'],

  // Action / Intent Verbs (Change, Confirm, Cancel) across Indian scripts
  [/बदलो|बदलें|बदला|மாத்து|மாற்றம்|మార్చు|ಬದಲಿಸಿ|മാറ്റുക|বদলাও|બદલો|ਬਦਲੋ|بدلو|تبدیل|ବଦଳାନ୍ତୁ|সলাওক/g, 'change'],
  [/कन्फर्म|कनफर्म|கன்ஃபர்ம்|கன்பார்ம்|కన్ఫర్మ్|ಕನ್ಫರ್ಮ್|കൺഫേം|কনফার্ম|કન્ફર્મ|ਕਨਫਰਮ|کنفرم|କନଫର୍ମ|কনফাৰ্ম/g, 'Confirm'],
  [/हाँ|हां|होय|ஆமா|అవును|ಹೌದು|അതെ|হ্যাঁ|હા|ਹਾਂ|جی ہاں|ہاں|ହଁ|হয়/g, 'Confirm'],
  [/रद्द\s*(?:करो|करा|करें)?|नको|வேண்டாம்|ரத்து\s*(?:செய்)?|వద్దు|రద్దు\s*(?:చేయి)?|ಬೇಡ|ರದ್ದು\s*(?:ಮಾಡಿ)?|വേണ്ട|റദ്ദാക്കുക|বাতিল\s*(?:করো)?|રદ\s*(?:કરો)?|ਰੱਦ\s*(?:ਕਰੋ)?|منسوخ|ବାତିଲ୍|নহয়|বাতিল/g, 'Cancel'],
];

/**
 * Normalizes Indian native scripts, numerals, and regional confirmation/edit keywords
 * into canonical HVAC domain tokens while leaving English/Tanglish/Hinglish text intact.
 */
export function normalizeIndianRegionalText(text: string): string {
  let out = normalizeIndianDigits(text);
  for (const [pattern, replacement] of REGIONAL_SCRIPT_RULES) {
    out = out.replace(pattern, ` ${replacement} `);
  }
  return out.replace(/\s+/g, ' ').trim();
}

const SLOT_LOCALIZED_LABELS: Record<
  IndianLanguageCode,
  Record<'brand' | 'pressurePsi' | 'serviceChargeInr', string>
> = {
  'en-IN': { brand: 'AC brand', pressurePsi: 'gas pressure PSI', serviceChargeInr: 'service charge amount' },
  'hi-IN': { brand: 'एसी ब्रांड', pressurePsi: 'गैस प्रेशर पीएसआई', serviceChargeInr: 'सर्विस चार्ज राशि' },
  'ta-IN': { brand: 'ஏசி பிராண்ட்', pressurePsi: 'கேஸ் பிரஷர் பிஎஸ்ஐ', serviceChargeInr: 'சர்வீஸ் கட்டணம்' },
  'te-IN': { brand: 'ఏసీ బ్రాండ్', pressurePsi: 'గ్యాస్ ప్రెషర్ పీఎస్‌ఐ', serviceChargeInr: 'సర్వీస్ ఛార్జ్' },
  'kn-IN': { brand: 'ಎಸಿ ಬ್ರ್ಯಾಂಡ್', pressurePsi: 'ಗ್ಯಾಸ್ ಒತ್ತಡ ಪಿಎಸ್‌ಐ', serviceChargeInr: 'ಸರ್ವೀಸ್ ಶುಲ್ಕ' },
  'ml-IN': { brand: 'എസി ബ്രാൻഡ്', pressurePsi: 'ഗ്യാസ് പ്രഷർ പിഎസ്ഐ', serviceChargeInr: 'സർവീസ് ചാർജ്' },
  'mr-IN': { brand: 'एसी ब्रँड', pressurePsi: 'गॅस प्रेशर पीएसआय', serviceChargeInr: 'सर्व्हिस चार्ज' },
  'bn-IN': { brand: 'এসি ব্র্যান্ড', pressurePsi: 'গ্যাস প্রেসার পিএসআই', serviceChargeInr: 'সার্ভিস চার্জ' },
  'gu-IN': { brand: 'એસી બ્રાન્ડ', pressurePsi: 'ગૅસ પ્રેશર પીએસઆઈ', serviceChargeInr: 'સર્વિસ ચાર્જ' },
  'pa-IN': { brand: 'ਏਸੀ ਬ੍ਰਾਂਡ', pressurePsi: 'ਗੈਸ ਪ੍ਰੈਸ਼ਰ ਪੀਐਸਆਈ', serviceChargeInr: 'ਸਰਵਿਸ ਚਾਰਜ' },
  'ur-IN': { brand: 'اے سی برانڈ', pressurePsi: 'گیس پریشر پی ایس آئی', serviceChargeInr: 'سروس چارج' },
  'or-IN': { brand: 'ଏସି ବ୍ରାଣ୍ଡ', pressurePsi: 'ଗ୍ୟାସ୍ ପ୍ରେସର୍ ପିଏସଆଇ', serviceChargeInr: 'ସର୍ଭିସ୍ ଚାର୍ଜ' },
  'as-IN': { brand: 'এচি ব্ৰেণ্ড', pressurePsi: 'গেছ প্ৰেছাৰ পিএছআই', serviceChargeInr: 'চাৰ্ভিচ চাৰ্জ' },
};

export function getLocalizedSlotLabel(
  language: IndianLanguageCode,
  slot: Extract<SlotName, 'brand' | 'pressurePsi' | 'serviceChargeInr'>
): string {
  return SLOT_LOCALIZED_LABELS[language]?.[slot] ?? SLOT_LOCALIZED_LABELS['en-IN'][slot];
}

export interface DetectedLanguageResult {
  code: IndianLanguageCode;
  confidence: number;
  scriptType: 'NATIVE' | 'ROMANIZED';
  reason: string;
}

const ROMANIZED_LANGUAGE_CUES: Array<{
  code: IndianLanguageCode;
  pattern: RegExp;
  label: string;
}> = [
  {
    code: 'ta-IN',
    pattern: /\b(?:onnara|onnara[i]?|pannanga|pannen|maathinen|maathu|aama|illai|venam|venaam|kapasitar|rendayiram|aayiram|ettu\s+nooru|anju\s+nooru|anuppu|epdi|eppadi|irukinga|irukeenga|vanakkam|machan|machi|sollu|sollunga|kekutha|keekkutha|nandri)\b/gi,
    label: 'Tamil code-mix',
  },
  {
    code: 'hi-IN',
    pattern: /\b(?:dedh|kiya|kardiya|kar\s+diya|hogaya|ho\s+gaya|haan|nahi|badlo|bhejo|ruko|hazaar|atharah|pandrah|barah\s+sau|paanch\s+sau|kaise|kya\s+haal|namaste|batao|theek|shukriya|dhanyavaad|bhai|yaar)\b/gi,
    label: 'Hindi code-mix',
  },
  {
    code: 'te-IN',
    pattern: /\b(?:cheppandi|chesanu|avunu|ledu|vaddu|marchu|oka\s+ton|ela\s+unnaru|baagunnara|namaskaram|cheppu)\b/gi,
    label: 'Telugu code-mix',
  },
  {
    code: 'kn-IN',
    pattern: /\b(?:howdu|maadi|illa|beda|badalisi|ondhu|hegiddira|chennagiddira|namaskara|heli)\b/gi,
    label: 'Kannada code-mix',
  },
  {
    code: 'ml-IN',
    pattern: /\b(?:athe|cheythu|venda|maattuka|onnu|sughamano|entha|parayu|nanni)\b/gi,
    label: 'Malayalam code-mix',
  },
];

/**
 * Automatically detects the technician's spoken or typed Indian language from either
 * native Unicode scripts (all 12 regional scripts) or romanized code-mixed cues.
 * Returns null for neutral English so en-IN remains stable without jitter.
 */
export function detectIndianLanguageFromText(text: string): DetectedLanguageResult | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  // 1. Native Unicode Script Detection (highest precision)
  if (/[\u0B80-\u0BFF]/.test(trimmed)) {
    return { code: 'ta-IN', confidence: 0.98, scriptType: 'NATIVE', reason: 'Tamil script detected' };
  }
  if (/[\u0C00-\u0C7F]/.test(trimmed)) {
    return { code: 'te-IN', confidence: 0.98, scriptType: 'NATIVE', reason: 'Telugu script detected' };
  }
  if (/[\u0C80-\u0CFF]/.test(trimmed)) {
    return { code: 'kn-IN', confidence: 0.98, scriptType: 'NATIVE', reason: 'Kannada script detected' };
  }
  if (/[\u0D00-\u0D7F]/.test(trimmed)) {
    return { code: 'ml-IN', confidence: 0.98, scriptType: 'NATIVE', reason: 'Malayalam script detected' };
  }
  if (/[\u0A80-\u0AFF]/.test(trimmed)) {
    return { code: 'gu-IN', confidence: 0.98, scriptType: 'NATIVE', reason: 'Gujarati script detected' };
  }
  if (/[\u0A00-\u0A7F]/.test(trimmed)) {
    return { code: 'pa-IN', confidence: 0.98, scriptType: 'NATIVE', reason: 'Gurmukhi (Punjabi) script detected' };
  }
  if (/[\u0B00-\u0B7F]/.test(trimmed)) {
    return { code: 'or-IN', confidence: 0.98, scriptType: 'NATIVE', reason: 'Odia script detected' };
  }
  if (/[\u0600-\u06FF]/.test(trimmed)) {
    return { code: 'ur-IN', confidence: 0.98, scriptType: 'NATIVE', reason: 'Urdu script detected' };
  }
  if (/[\u0980-\u09FF]/.test(trimmed)) {
    const isAssamese = /[ৰৱ]|সলাওক|নহয়|হ’ল|হয়\b/.test(trimmed);
    return {
      code: isAssamese ? 'as-IN' : 'bn-IN',
      confidence: 0.96,
      scriptType: 'NATIVE',
      reason: isAssamese ? 'Assamese script detected' : 'Bengali script detected',
    };
  }
  if (/[\u0900-\u097F]/.test(trimmed)) {
    const isMarathi = /होय|नको|रोख|बदला|सर्व्हिस|आहे|पावती|नोंदवले/.test(trimmed);
    return {
      code: isMarathi ? 'mr-IN' : 'hi-IN',
      confidence: 0.96,
      scriptType: 'NATIVE',
      reason: isMarathi ? 'Marathi (Devanagari) markers detected' : 'Hindi (Devanagari) script detected',
    };
  }

  // 2. Romanized code-mixed regional cue scoring
  let best: { code: IndianLanguageCode; hits: number; label: string } | null = null;
  for (const rule of ROMANIZED_LANGUAGE_CUES) {
    const matches = trimmed.match(rule.pattern);
    const hits = matches?.length ?? 0;
    if (hits > 0 && (!best || hits > best.hits)) {
      best = { code: rule.code, hits, label: rule.label };
    }
  }

  if (best) {
    return {
      code: best.code,
      confidence: Math.min(0.92, 0.72 + best.hits * 0.08),
      scriptType: 'ROMANIZED',
      reason: `${best.label} (${best.hits} cue${best.hits > 1 ? 's' : ''})`,
    };
  }

  return null;
}
