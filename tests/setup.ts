import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

// Mock Web Speech Synthesis in jsdom
Object.defineProperty(window, 'speechSynthesis', {
  writable: true,
  value: {
    speak: vi.fn(),
    cancel: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    getVoices: vi.fn(() => []),
  },
});

if (typeof globalThis.SpeechSynthesisUtterance === 'undefined') {
  class MockSpeechSynthesisUtterance {
    public text: string;
    public lang = 'en-IN';
    public rate = 1;
    public pitch = 1;
    public onstart: (() => void) | null = null;
    public onend: (() => void) | null = null;
    public onerror: (() => void) | null = null;
    constructor(text: string) {
      this.text = text;
    }
  }
  (globalThis as unknown as { SpeechSynthesisUtterance: typeof MockSpeechSynthesisUtterance }).SpeechSynthesisUtterance =
    MockSpeechSynthesisUtterance;
}
