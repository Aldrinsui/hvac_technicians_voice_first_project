import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../src/App';

describe('VayuLog App Integration & UI Controls', () => {
  it('renders outdoor high-contrast interface and runs Preset 1 -> Preset 3 Barge-In -> Confirm cleanly', async () => {
    render(<App />);

    expect(screen.getByText('VayuLog')).toBeInTheDocument();
    expect(screen.getByText(/Contextual Acoustic Barge-In Classifier/i)).toBeInTheDocument();
    expect(screen.getByText(/Stable Job-Card State/i)).toBeInTheDocument();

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

    const spikeBtn = screen.getByRole('button', { name: /Test Compressor Spike/i });
    fireEvent.click(spikeBtn);

    expect(screen.getByText(/Suppressed low-freq machinery\/compressor hum/i)).toBeInTheDocument();
    expect(screen.getByText(/Suppressed: [1-9]/i)).toBeInTheDocument();
  });

  it('triggers Conservative Intervention Policy on Preset 4 and opens Telemetry Drawer', async () => {
    render(<App />);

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
});
