import type { NameplateParseResult } from '../types/dialogue';

export interface SampleNameplate {
  id: string;
  label: string;
  stickerText: string;
}

export const SAMPLE_NAMEPLATES: SampleNameplate[] = [
  {
    id: 'lg-ls-q18',
    label: 'LG 1.5T Dual Inverter',
    stickerText: [
      'LG ELECTRONICS INDIA PVT LTD',
      'OUTDOOR UNIT · DUAL INVERTER SPLIT AC',
      'MODEL: LS-Q18YNZA',
      'SERIAL NO: 409INXZ18472',
      'COOLING CAPACITY: 5100 W (1.5 TON)',
      'REFRIGERANT: R32 / 0.68 kg',
    ].join('\n'),
  },
  {
    id: 'voltas-183v',
    label: 'Voltas 1.5T Inverter',
    stickerText: [
      'VOLTAS LIMITED (A TATA ENTERPRISE)',
      'INVERTER SPLIT AIR CONDITIONER',
      'MOD: 183V-CZT3',
      'S/N: VLT2509R328841',
      'CAPACITY: 18000 BTU/H · 1.5 TON',
      'REFRIGERANT CHARGE: R32',
    ].join('\n'),
  },
  {
    id: 'daikin-ftkf50',
    label: 'Daikin 1.5T R32',
    stickerText: [
      'DAIKIN AIRCONDITIONING INDIA',
      'INVERTER SPLIT AC',
      'MODEL NO: FTKF50UV16U',
      'SR NO: DKN90482173A',
      'COOLING: 5.0 kW',
      'GAS: R32',
    ].join('\n'),
  },
];

const BRAND_RULES: Array<{ pattern: RegExp; brand: string }> = [
  { pattern: /\bLG\b/i, brand: 'LG' },
  { pattern: /\bVOLTAS\b/i, brand: 'Voltas' },
  { pattern: /\bDAIKIN\b/i, brand: 'Daikin' },
  { pattern: /\bBLUE\s*STAR\b/i, brand: 'Blue Star' },
  { pattern: /\bCARRIER\b/i, brand: 'Carrier' },
  { pattern: /\bHITACHI\b/i, brand: 'Hitachi' },
  { pattern: /\bSAMSUNG\b/i, brand: 'Samsung' },
  { pattern: /\bO\s*GENERAL\b/i, brand: 'O General' },
  { pattern: /\bLLOYD\b/i, brand: 'Lloyd' },
  { pattern: /\bWHIRLPOOL\b/i, brand: 'Whirlpool' },
  { pattern: /\bPANASONIC\b/i, brand: 'Panasonic' },
];

/**
 * Deterministic AC nameplate/sticker OCR text parser for Indian HVAC outdoor units.
 */
export function parseNameplateText(
  rawText: string,
  source: NameplateParseResult['source'] = 'TEXT_PARSER'
): NameplateParseResult {
  const cleaned = rawText.trim();

  // 1. Brand
  let brand: string | null = null;
  for (const rule of BRAND_RULES) {
    if (rule.pattern.test(cleaned)) {
      brand = rule.brand;
      break;
    }
  }

  // 2. Model Number
  let modelNumber: string | null = null;
  const modelMatch = cleaned.match(
    /\b(?:MODEL(?:\s*NO)?|MOD(?:\s*NO)?|M\/N)\s*[:.#-]?\s*([A-Z0-9][A-Z0-9\-/]{3,22})/i
  );
  if (modelMatch) {
    modelNumber = modelMatch[1].toUpperCase();
  }

  // 3. Serial Number
  let serialNumber: string | null = null;
  const serialMatch = cleaned.match(
    /\b(?:SERIAL(?:\s*NO)?|SR\.?\s*NO|S\/N|SN)\s*[:.#-]?\s*([A-Z0-9][A-Z0-9\-]{5,24})/i
  );
  if (serialMatch) {
    serialNumber = serialMatch[1].toUpperCase();
  }

  // 4. Tonnage (explicit TON, or inferred from BTU/h or kW/Watts)
  let tonnage: string | null = null;
  const tonMatch = cleaned.match(/\b(1\.0|1\.2|1\.5|1\.8|2\.0|2\.5|1|2)\s*TON\b/i);
  if (tonMatch) {
    const val = Number.parseFloat(tonMatch[1]);
    tonnage = `${val.toFixed(1)} Ton`;
  } else {
    const btuMatch = cleaned.match(/\b(\d{4,5})\s*BTU\b/i);
    const kwMatch = cleaned.match(/\b(\d+(?:\.\d+)?)\s*kW\b/i);
    const wattMatch = cleaned.match(/\b(\d{4})\s*W\b/i);

    if (btuMatch) {
      const btu = Number.parseInt(btuMatch[1], 10);
      if (btu <= 13500) tonnage = '1.0 Ton';
      else if (btu <= 20500) tonnage = '1.5 Ton';
      else tonnage = '2.0 Ton';
    } else if (kwMatch) {
      const kw = Number.parseFloat(kwMatch[1]);
      if (kw <= 4.0) tonnage = '1.0 Ton';
      else if (kw <= 5.8) tonnage = '1.5 Ton';
      else tonnage = '2.0 Ton';
    } else if (wattMatch) {
      const w = Number.parseInt(wattMatch[1], 10);
      if (w <= 4000) tonnage = '1.0 Ton';
      else if (w <= 5800) tonnage = '1.5 Ton';
      else tonnage = '2.0 Ton';
    }
  }

  // 5. AC Type
  let acType: string | null = null;
  if (/\bINVERTER\b/i.test(cleaned)) {
    acType = 'Inverter Split AC';
  } else if (/\bWINDOW\b/i.test(cleaned)) {
    acType = 'Window AC';
  } else if (/\bSPLIT\b/i.test(cleaned)) {
    acType = 'Split AC';
  }

  // 6. Refrigerant
  let refrigerant: string | null = null;
  const refMatch = cleaned.match(/\b(R32|R410A|R22|R290|R134A)\b/i);
  if (refMatch) {
    refrigerant = refMatch[1].toUpperCase();
  }

  return {
    brand,
    modelNumber,
    serialNumber,
    tonnage,
    acType,
    refrigerant,
    rawText: cleaned,
    source,
  };
}

/**
 * Extracts AC sticker fields from an image data URL using Gemini Vision (when key configured)
 * or native browser TextDetector API when available.
 */
export async function extractNameplateFromImage(
  imageDataUrl: string,
  apiKeyOverride?: string
): Promise<NameplateParseResult> {
  const apiKey =
    apiKeyOverride ??
    (typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_GEMINI_API_KEY as string | undefined)
      : undefined);

  const base64Match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (apiKey && apiKey.trim().length > 0 && base64Match) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey.trim())}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: 'Read all text from this AC outdoor unit nameplate sticker verbatim (Brand, Model No, Serial No, Capacity/Tonnage, Refrigerant). Output plain text lines only.',
                  },
                  {
                    inlineData: {
                      mimeType: base64Match[1],
                      data: base64Match[2],
                    },
                  },
                ],
              },
            ],
            generationConfig: { temperature: 0.0, maxOutputTokens: 256 },
          }),
        }
      );

      if (response.ok) {
        const data = (await response.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) {
          return parseNameplateText(text, 'GEMINI_VISION');
        }
      }
    } catch {
      // Fall through to browser OCR / manual fallback
    }
  }

  // Try Chromium experimental TextDetector API if available
  if (typeof window !== 'undefined' && 'TextDetector' in window) {
    try {
      const img = new Image();
      img.src = imageDataUrl;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Image load failed'));
      });
      const DetectorCtor = (
        window as unknown as {
          TextDetector: new () => { detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue: string }>> };
        }
      ).TextDetector;
      const detector = new DetectorCtor();
      const blocks = await detector.detect(img);
      const text = blocks.map((b) => b.rawValue).join('\n').trim();
      if (text) {
        return parseNameplateText(text, 'BROWSER_OCR');
      }
    } catch {
      // Fall back cleanly
    }
  }

  return parseNameplateText('', 'TEXT_PARSER');
}
