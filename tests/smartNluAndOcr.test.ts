import { describe, expect, it } from 'vitest';
import { detectIndianLanguageFromText } from '../src/data/indianLanguages';
import { applyPhoneticDictionary, correctAsrNBest } from '../src/nlp/asrErrorCorrection';
import { parseNameplateText, SAMPLE_NAMEPLATES } from '../src/nlp/nameplateOcr';
import type { CustomLexiconEntry } from '../src/types/dialogue';

describe('Smarter Code-Mixed NLU, Auto-Language Detection & Nameplate OCR', () => {
  it('automatically detects native Indic scripts and romanized regional code-mixing', () => {
    expect(detectIndianLanguageFromText('எல்ஜி 1.5 டன் ஆர்32')?.code).toBe('ta-IN');
    expect(detectIndianLanguageFromText('वोल्टास गैस 120 पीएसआई बदलो')?.code).toBe('hi-IN');
    expect(detectIndianLanguageFromText('होय सर्व्हिस चार्ज 1800 रोख')?.code).toBe('mr-IN');
    expect(detectIndianLanguageFromText('అవును గ్యాస్ 120 మార్చు')?.code).toBe('te-IN');
    expect(detectIndianLanguageFromText('ಹೌದು ಗ್ಯಾಸ್ ಬದಲಿಸಿ')?.code).toBe('kn-IN');
    expect(detectIndianLanguageFromText('അതെ ഗ്യാസ് മാറ്റുക')?.code).toBe('ml-IN');
    expect(detectIndianLanguageFromText('হ্যাঁ গ্যাস বদলাও')?.code).toBe('bn-IN');
    expect(detectIndianLanguageFromText('ગેસ બદલો')?.code).toBe('gu-IN');
    expect(detectIndianLanguageFromText('ਹਾਂ ਗੈਸ ਬਦਲੋ')?.code).toBe('pa-IN');
    expect(detectIndianLanguageFromText('گیس بدلو')?.code).toBe('ur-IN');
    expect(detectIndianLanguageFromText('ଗ୍ୟାସ୍ ବଦଳାନ୍ତୁ')?.code).toBe('or-IN');
    expect(detectIndianLanguageFromText('গেছ সলাওক')?.code).toBe('as-IN');

    // Romanized code-mixing
    expect(detectIndianLanguageFromText('onnara ton kapasitar maathinen aama')?.code).toBe('ta-IN');
    expect(detectIndianLanguageFromText('dedh ton relay change kiya haan')?.code).toBe('hi-IN');

    // Neutral English should return null so en-IN stays stable
    expect(detectIndianLanguageFromText('Change gas to 120 PSI')).toBeNull();
  });

  it('applies technician-adaptive custom lexicon shorthand inside Module 4 ICM correction', async () => {
    const customLexicon: CustomLexiconEntry[] = [
      { id: '1', from: 'ramesh agency', to: 'Blue Star', category: 'distributor', createdAt: 1 },
      { id: '2', from: 'kappu', to: 'Outdoor Capacitor', category: 'part', createdAt: 2 },
      { id: '3', from: 'full service', to: 'Service charge 1500', category: 'charge', createdAt: 3 },
    ];

    const dictRes = applyPhoneticDictionary(
      'ramesh agency 1.5 ton R32 115 PSI kappu full service',
      customLexicon
    );
    expect(dictRes.normalized).toBe(
      'Blue Star 1.5 ton R32 115 PSI Outdoor Capacitor Service charge 1500'
    );
    expect(dictRes.replacements.length).toBeGreaterThanOrEqual(3);

    const nBestRes = await correctAsrNBest(
      [{ rank: 1, confidence: 0.88, transcript: 'ramesh agency kappu replaced' }],
      { forceLocal: true, customLexicon }
    );
    expect(nBestRes.correctedText).toContain('Blue Star');
    expect(nBestRes.correctedText).toContain('Outdoor Capacitor');
  });

  it('parses AC outdoor unit nameplates for brand, model, serial, kW/BTU tonnage, and refrigerant', () => {
    const lg = parseNameplateText(SAMPLE_NAMEPLATES[0].stickerText);
    expect(lg.brand).toBe('LG');
    expect(lg.modelNumber).toBe('LS-Q18YNZA');
    expect(lg.serialNumber).toBe('409INXZ18472');
    expect(lg.tonnage).toBe('1.5 Ton');
    expect(lg.acType).toBe('Inverter Split AC');
    expect(lg.refrigerant).toBe('R32');

    const daikin = parseNameplateText(SAMPLE_NAMEPLATES[2].stickerText);
    expect(daikin.brand).toBe('Daikin');
    expect(daikin.modelNumber).toBe('FTKF50UV16U');
    expect(daikin.serialNumber).toBe('DKN90482173A');
    expect(daikin.tonnage).toBe('1.5 Ton'); // Inferred from 5.0 kW
    expect(daikin.refrigerant).toBe('R32');
  });
});
