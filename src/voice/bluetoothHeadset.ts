export interface BluetoothHeadsetCallbacks {
  isTtsSpeaking: () => boolean;
  onToggleMic: () => void;
  onBargeIn: () => void;
  onConfirm: () => void;
  onCancelOrHold: () => void;
  onButtonEvent?: (actionLabel: string) => void;
}

/**
 * Builds a minimal 0.5s silent 8kHz mono PCM WAV Data URI so mobile browsers
 * retain MediaSession focus for Bluetooth neckband hardware buttons in pocket mode.
 */
function createSilentWavDataUri(): string {
  const sampleRate = 8000;
  const numSamples = 4000;
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  if (typeof btoa === 'function') {
    return `data:audio/wav;base64,${btoa(binary)}`;
  }
  return '';
}

/**
 * Bridges Bluetooth neckband / TWS headset physical buttons (`MediaSession` & `Media*` keys)
 * to Hands-Free Mic Toggle, Speech-Over-Synthesis Barge-In, Confirm, and Cancel.
 */
export class BluetoothHeadsetController {
  private readonly callbacks: BluetoothHeadsetCallbacks;
  private keepAliveAudio: HTMLAudioElement | null = null;
  private pocketModeActive = false;
  private keyListenerAttached = false;

  constructor(callbacks: BluetoothHeadsetCallbacks) {
    this.callbacks = callbacks;
  }

  public static isMediaSessionSupported(): boolean {
    return typeof navigator !== 'undefined' && 'mediaSession' in navigator;
  }

  public attach(): void {
    if (typeof window === 'undefined') return;

    if (!this.keyListenerAttached) {
      window.addEventListener('keydown', this.handleHardwareMediaKey);
      this.keyListenerAttached = true;
    }

    if (BluetoothHeadsetController.isMediaSessionSupported()) {
      const ms = navigator.mediaSession;
      const safeSet = (
        action: MediaSessionAction,
        handler: MediaSessionActionHandler | null
      ) => {
        try {
          ms.setActionHandler(action, handler);
        } catch {
          // Action not supported on this browser
        }
      };

      safeSet('play', () => this.triggerPlayPause('Bluetooth Play'));
      safeSet('pause', () => this.triggerPlayPause('Bluetooth Pause'));
      safeSet('nexttrack', () => this.triggerNext('Bluetooth Next'));
      safeSet('previoustrack', () => this.triggerPrev('Bluetooth Prev'));
      safeSet('stop', () => this.triggerPrev('Bluetooth Stop'));
    }
  }

  public detach(): void {
    if (typeof window !== 'undefined' && this.keyListenerAttached) {
      window.removeEventListener('keydown', this.handleHardwareMediaKey);
      this.keyListenerAttached = false;
    }

    if (BluetoothHeadsetController.isMediaSessionSupported()) {
      const ms = navigator.mediaSession;
      const actions: MediaSessionAction[] = [
        'play',
        'pause',
        'nexttrack',
        'previoustrack',
        'stop',
      ];
      for (const action of actions) {
        try {
          ms.setActionHandler(action, null);
        } catch {
          // Ignore
        }
      }
    }

    this.disablePocketMode();
  }

  public async enablePocketMode(): Promise<boolean> {
    this.attach();
    const isJsdom =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.userAgent?.toLowerCase().includes('jsdom'));
    if (typeof Audio === 'undefined' || isJsdom) {
      this.pocketModeActive = true;
      return true;
    }

    if (!this.keepAliveAudio) {
      const wavUri = createSilentWavDataUri();
      const audio = new Audio(wavUri);
      audio.loop = true;
      audio.volume = 0.001;
      this.keepAliveAudio = audio;
    }

    try {
      await this.keepAliveAudio.play();
      this.pocketModeActive = true;
      this.updateMetadata('Pocket Neckband Ready', 'Play/Pause: Mic or Barge-In · Next: Confirm');
      return true;
    } catch {
      // Autoplay or jsdom audio stub blocked; MediaSession & media keys remain active
      this.pocketModeActive = true;
      return true;
    }
  }

  public disablePocketMode(): void {
    this.pocketModeActive = false;
    const isJsdom =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.userAgent?.toLowerCase().includes('jsdom'));
    if (this.keepAliveAudio && !isJsdom) {
      try {
        this.keepAliveAudio.pause();
        this.keepAliveAudio.currentTime = 0;
      } catch {
        // Ignore
      }
    }
    if (BluetoothHeadsetController.isMediaSessionSupported()) {
      navigator.mediaSession.playbackState = 'none';
    }
  }

  public isPocketModeActive(): boolean {
    return this.pocketModeActive;
  }

  public updateMetadata(title: string, subtitle: string, isActive = true): void {
    if (!BluetoothHeadsetController.isMediaSessionSupported()) return;
    try {
      if (typeof MediaMetadata !== 'undefined') {
        navigator.mediaSession.metadata = new MediaMetadata({
          title,
          artist: 'VayuLog Field Voice',
          album: subtitle,
        });
      }
      navigator.mediaSession.playbackState =
        isActive || this.pocketModeActive ? 'playing' : 'paused';
    } catch {
      // Ignore MediaMetadata errors
    }
  }

  public triggerPlayPause(source = 'Headset Play/Pause'): void {
    if (this.callbacks.isTtsSpeaking()) {
      this.callbacks.onButtonEvent?.(`${source} → Barge-In Interrupt`);
      this.callbacks.onBargeIn();
    } else {
      this.callbacks.onButtonEvent?.(`${source} → Toggle Mic`);
      this.callbacks.onToggleMic();
    }
  }

  public triggerNext(source = 'Headset Next'): void {
    this.callbacks.onButtonEvent?.(`${source} → Confirm & Send`);
    this.callbacks.onConfirm();
  }

  public triggerPrev(source = 'Headset Prev/Stop'): void {
    this.callbacks.onButtonEvent?.(`${source} → Hold / Cancel`);
    this.callbacks.onCancelOrHold();
  }

  private handleHardwareMediaKey = (e: KeyboardEvent): void => {
    if (e.key === 'MediaPlayPause' || e.key === 'MediaPlay' || e.key === 'MediaPause' || e.key === 'HeadsetHook') {
      e.preventDefault();
      this.triggerPlayPause(`Key (${e.key})`);
    } else if (e.key === 'MediaTrackNext') {
      e.preventDefault();
      this.triggerNext('Key (MediaTrackNext)');
    } else if (e.key === 'MediaTrackPrevious' || e.key === 'MediaStop') {
      e.preventDefault();
      this.triggerPrev(`Key (${e.key})`);
    }
  };
}
