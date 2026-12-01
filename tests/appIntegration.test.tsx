import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../src/App';

function openFieldLab() {
  const labBtn = screen.getByRole('button', { name: /Toggle Field Lab and Diagnostics/i });
  fireEvent.click(labBtn);
}

describe('VayuLog App Integration & UI Controls', () => {
  it('renders minimalist main view by default and runs Preset 1 -> Preset 3 Barge-In -> Confirm inside Field Lab', async () => {
    render(<App />);

    expect(screen.getByText('VayuLog')).toBeInTheDocument();
    expect(screen.getByText('Job Card')).toBeInTheDocument();
    // Noisy FFT spectrum & presets stay hidden until Field Lab is opened
    expect(screen.queryByText(/Contextual Acoustic Barge-In Classifier/i)).not.toBeInTheDocument();

    openFieldLab();
    expect(screen.getByText(/Contextual Acoustic Barge-In Classifier/i)).toBeInTheDocument();

    // Run Preset 1 (Clean Tanglish)
    const preset1Btn = screen.getByRole('button', { name: /1\. Clean Tanglish/i });
    fireEvent.click(preset1Btn);

    await waitFor(
      () => {
        expect(screen.getByText(/LG · 1\.5 Ton/i)).toBeInTheDocument();
        expect(screen.getByText(/R32 · 115 PSI/i)).toBeInTheDocument();
        expect(screen.getAllByText(/₹1,800/i).length).toBeGreaterThanOrEqual(2);
      },
      { timeout: 4000 }
    );

    // Run Preset 3 (Mid-Readback Barge-In Edit -> localized patch to 120 PSI)
    const preset3Btn = screen.getByRole('button', { name: /3\. Mid-Readback Barge-In/i });
    fireEvent.click(preset3Btn);

    await waitFor(
      () => {
        expect(screen.getByText(/R32 · 120 PSI/i)).toBeInTheDocument();
        expect(screen.getByText(/LG · 1\.5 Ton/i)).toBeInTheDocument();
        expect(screen.getByText(/Updated to 120 PSI/i)).toBeInTheDocument();
      },
      { timeout: 4000 }
    );
  });

  it('logs suppressed noise event when compressor spike is injected', () => {
    render(<App />);
    openFieldLab();

    const spikeBtn = screen.getByRole('button', { name: /Test Compressor Spike/i });
    fireEvent.click(spikeBtn);

    expect(screen.getByText(/Suppressed low-freq machinery\/compressor hum/i)).toBeInTheDocument();
    expect(screen.getByText(/Suppressed: [1-9]/i)).toBeInTheDocument();
  });

  it('triggers Conservative Intervention Policy on Preset 4 and opens Telemetry Drawer', async () => {
    render(<App />);
    openFieldLab();

    const preset4Btn = screen.getByRole('button', { name: /4\. Final Commit Guard/i });
    fireEvent.click(preset4Btn);

    await waitFor(
      () => {
        expect(
          screen.getByText(/Did you mean cancel or send the ₹1,800 bill\?/i)
        ).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Cancel Bill/i })).toBeInTheDocument();
      },
      { timeout: 4000 }
    );

    const telemetryBtn = screen.getByRole('button', { name: /Open Research Telemetry/i });
    fireEvent.click(telemetryBtn);

    expect(screen.getByText(/Research Evaluation Telemetry/i)).toBeInTheDocument();
    expect(screen.getByText(/Implemented Paper Architecture \(6 \/ 6 Active\)/i)).toBeInTheDocument();
  });

  it('supports interactive slot tap-to-patch editor and vocal frame inspection', async () => {
    render(<App />);
    openFieldLab();

    // Test interactive Vocal Frame button on acoustic meter
    const vocalBtn = screen.getByRole('button', { name: /Test Vocal Frame/i });
    fireEvent.click(vocalBtn);
    expect(screen.getByText('INTENTIONAL SPEECH')).toBeInTheDocument();

    // Open inline tap-to-patch editor on Refrigerant & PSI slot card
    const psiCard = screen.getByRole('button', { name: /Refrigerant & PSI/i });
    fireEvent.click(psiCard);

    expect(screen.getByText(/Tap-to-Patch Slot/i)).toBeInTheDocument();
    const incBtn = screen.getByRole('button', { name: /Increase PSI by 5/i });
    fireEvent.click(incBtn);
    const applyPsiBtn = screen.getByRole('button', { name: /Apply PSI Patch/i });
    fireEvent.click(applyPsiBtn);

    await waitFor(
      () => {
        expect(screen.getByText(/R32 · 120 PSI/i)).toBeInTheDocument();
      },
      { timeout: 3000 }
    );
  });

  it('supports Female/Male voice profile, LLM Engine settings, and keyboard shortcuts', () => {
    render(<App />);
    openFieldLab();

    // Voice gender switcher & Voice & LLM settings panel
    const maleBtn = screen.getByRole('button', { name: 'Male' });
    fireEvent.click(maleBtn);
    const voiceCfgBtn = screen.getByRole('button', { name: /Configure Voice & Speed/i });
    fireEvent.click(voiceCfgBtn);
    expect(screen.getByLabelText(/Select System Voice/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Select ASR Provider Mode/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Select TTS Engine Mode/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Select LLM Provider/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/LLM Model Name/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Test LLM/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Test Voice/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Calibrate Site Noise Floor/i })).toBeInTheDocument();

    // Keyboard shortcut '?' opens shortcuts help
    fireEvent.keyDown(window, { key: '?' });
    expect(screen.getByText(/Field Keyboard Shortcuts/i)).toBeInTheDocument();

    // Keyboard shortcut 'n' injects compressor spike
    fireEvent.keyDown(window, { key: 'n' });
    expect(screen.getByText(/Suppressed low-freq machinery\/compressor hum/i)).toBeInTheDocument();

    // Keyboard shortcut 'Escape' closes shortcuts help
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText(/Field Keyboard Shortcuts/i)).not.toBeInTheDocument();
  });

  it('supports Indian regional languages for both receiving ASR scripts and speaking localized TTS', async () => {
    render(<App />);

    // Switch to Tamil (ta-IN) via compact dropdown
    const langSelect = screen.getByLabelText(/Select Indian Voice Language/i) as HTMLSelectElement;
    expect(langSelect.value).toBe('en-IN');
    fireEvent.change(langSelect, { target: { value: 'ta-IN' } });
    expect(langSelect.value).toBe('ta-IN');

    // Send Tamil script utterance with native/mixed terms
    const input = screen.getByPlaceholderText(/Talk naturally or log a job/i);
    fireEvent.change(input, {
      target: { value: 'எல்ஜி 1.5 டன் ஸ்ப்ளிட் ஏசி ஆர்32 115 பிஎஸ்ஐ கெப்பாசிட்டர் 1800 ஜிபே' },
    });
    fireEvent.submit(input.closest('form')!);

    await waitFor(
      () => {
        expect(screen.getByText(/LG · 1\.5 Ton/i)).toBeInTheDocument();
        expect(screen.getByText(/R32 · 115 PSI/i)).toBeInTheDocument();
        expect(screen.getByText(/பதிவு:/i)).toBeInTheDocument();
      },
      { timeout: 3000 }
    );

    // Switch to Hindi (hi-IN) and verify Devanagari numerals & Hindi TTS
    fireEvent.change(langSelect, { target: { value: 'hi-IN' } });
    fireEvent.change(input, {
      target: { value: 'गैस १२० पीएसआई बदलो' },
    });
    fireEvent.submit(input.closest('form')!);

    await waitFor(
      () => {
        expect(screen.getByText(/R32 · 120 PSI/i)).toBeInTheDocument();
        expect(screen.getByText(/अपडेट हो गया/i)).toBeInTheDocument();
      },
      { timeout: 3000 }
    );
  });

  it('supports Auto-Language Detection, Technician-Adaptive Lexicon, and Nameplate OCR in UI', async () => {
    render(<App />);

    // 1. Auto-Language Detection switches mid-session from en-IN to Tamil when Tamil is spoken/typed
    const input = screen.getByPlaceholderText(/Talk naturally or log a job/i);
    fireEvent.change(input, {
      target: { value: 'எல்ஜி 1.5 டன் ஆர்32 115 பிஎஸ்ஐ' },
    });
    fireEvent.submit(input.closest('form')!);

    await waitFor(
      () => {
        expect(screen.getByText(/Auto-switched to தமிழ் \(ta-IN\)/i)).toBeInTheDocument();
      },
      { timeout: 3000 }
    );

    // 2. Technician-Adaptive Lexicon custom shorthand
    const lexBtn = screen.getByRole('button', { name: /Open Adaptive Lexicon/i });
    fireEvent.click(lexBtn);
    expect(screen.getByText(/Technician-Adaptive Lexicon/i)).toBeInTheDocument();

    const kappuShortcut = screen.getByRole('button', { name: /kappu → Outdoor Capacitor/i });
    fireEvent.click(kappuShortcut);
    fireEvent.click(screen.getByRole('button', { name: /Close Adaptive Lexicon/i }));

    fireEvent.change(input, { target: { value: 'kappu 1800 UPI' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(
      () => {
        expect(screen.getByText('Outdoor Capacitor')).toBeInTheDocument();
      },
      { timeout: 3000 }
    );

    // 3. Live Nameplate & Serial OCR populates JobCardView
    const scanBtn = screen.getByRole('button', { name: /Scan AC Nameplate Sticker/i });
    fireEvent.click(scanBtn);
    expect(screen.getByText(/AC Nameplate & Serial OCR/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Voltas 1\.5T Inverter/i }));
    fireEvent.click(screen.getByRole('button', { name: /Apply to Job Card & Warranty/i }));

    expect(screen.getByText('183V-CZT3')).toBeInTheDocument();
    expect(screen.getByText('VLT2509R328841')).toBeInTheDocument();

    // 4. Bluetooth Neckband Pocket Mode & IndexedDB Sync Queue visibility
    const neckbandBtn = screen.getByRole('button', {
      name: /Toggle Bluetooth Neckband Pocket Mode/i,
    });
    fireEvent.click(neckbandBtn);
    await waitFor(() => {
      expect(screen.getByText(/Pocket Neckband Mode ON/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Open Van Stock and Warranty Queue/i }));
    expect(screen.getByText(/IndexedDB Sync Queue/i)).toBeInTheDocument();
  });

  it('handles casual Tamil greeting naturally without forcing form interrogation and renders conversation thread', async () => {
    render(<App />);

    const input = screen.getByPlaceholderText(/Talk naturally or log a job/i);
    fireEvent.change(input, { target: { value: 'எப்படி இருக்கீங்க' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(
      () => {
        expect(screen.getByText(/நல்லா|சூப்பரா|ஃப்ரெஷ்/i)).toBeInTheDocument();
      },
      { timeout: 3000 }
    );

    fireEvent.change(input, { target: { value: 'நல்லா இருக்கேன்' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(
      () => {
        expect(screen.getByLabelText(/Field Conversation Thread/i)).toBeInTheDocument();
        expect(screen.getByText(/சூப்பர்|நல்லது|சந்தோஷம்|செம/i)).toBeInTheDocument();
      },
      { timeout: 3000 }
    );
  });
});
