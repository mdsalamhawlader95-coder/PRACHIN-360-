export interface RingtoneDef {
  id: string;
  name: string;
  nameBn: string;
  category:
    | 'natural'
    | 'islamic'
    | 'nasheed'
    | 'gojol'
    | 'quran'
    | 'notification'
    | 'custom'
    | 'default'
    | 'silent';
  audioUrl: string | null;
  synthPreset: string;
  target: 'call' | 'notification' | 'both';
  published: boolean;
  requiresConsent: boolean;
}

export interface AlertPrefs {
  callRingtoneId: string;
  messageSoundId: string;
  vibrateOnCall: boolean;
  vibrateOnMessage: boolean;
  flashAlertEnabled: boolean;
  nightModeEnabled: boolean;
  nightCallRingtoneId: string;
  nightMessageSoundId: string;
  nightVibrateOnly: boolean;
  wakeScreenOnCall: boolean;
  quranRecitationConsent: boolean;
  silentMode: boolean;
}

class PrachinRingtoneEngine {
  private audioCtx: AudioContext | null = null;
  private loopTimer: number | null = null;
  private customAudio: HTMLAudioElement | null = null;
  private wakeLock: WakeLockSentinel | null = null;
  private flashTimer: number | null = null;
  private torchStream: MediaStream | null = null;
  private isPlayingCall = false;

  private ensureCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      if (!this.audioCtx) this.audioCtx = new Ctx();
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  private playNotes(notes: Array<{ freq: number; start: number; dur: number; type?: OscillatorType; gain?: number }>) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = n.type || 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.start);
      const peak = n.gain ?? 0.14;
      gain.gain.setValueAtTime(0.0001, now + n.start);
      gain.gain.exponentialRampToValueAtTime(peak, now + n.start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.05);
    }
  }

  private playSynthPreset(preset: string) {
    switch (preset) {
      case 'silent':
        return;
      case 'msg_ping':
        this.playNotes([
          { freq: 880, start: 0, dur: 0.14, type: 'sine', gain: 0.12 },
          { freq: 1174.66, start: 0.09, dur: 0.22, type: 'sine', gain: 0.09 },
        ]);
        return;
      case 'water_drop':
        this.playNotes([
          { freq: 520, start: 0, dur: 0.08, type: 'sine', gain: 0.11 },
          { freq: 980, start: 0.04, dur: 0.18, type: 'sine', gain: 0.13 },
        ]);
        return;
      case 'natural_breeze':
        this.playNotes([
          { freq: 523.25, start: 0, dur: 0.45, type: 'sine', gain: 0.12 },
          { freq: 659.25, start: 0.3, dur: 0.45, type: 'sine', gain: 0.11 },
          { freq: 783.99, start: 0.6, dur: 0.65, type: 'sine', gain: 0.13 },
          { freq: 659.25, start: 1.15, dur: 0.55, type: 'triangle', gain: 0.08 },
        ]);
        return;
      case 'islamic_chime':
        this.playNotes([
          { freq: 440, start: 0, dur: 0.5, type: 'sine', gain: 0.13 },
          { freq: 554.37, start: 0.38, dur: 0.5, type: 'sine', gain: 0.12 },
          { freq: 659.25, start: 0.76, dur: 0.55, type: 'sine', gain: 0.13 },
          { freq: 554.37, start: 1.25, dur: 0.65, type: 'sine', gain: 0.1 },
        ]);
        return;
      case 'nasheed_hum':
        this.playNotes([
          { freq: 293.66, start: 0, dur: 0.65, type: 'triangle', gain: 0.11 },
          { freq: 349.23, start: 0.55, dur: 0.65, type: 'triangle', gain: 0.11 },
          { freq: 440, start: 1.1, dur: 0.75, type: 'sine', gain: 0.12 },
        ]);
        return;
      case 'gojol_melody':
        this.playNotes([
          { freq: 392, start: 0, dur: 0.4, type: 'sine', gain: 0.12 },
          { freq: 440, start: 0.32, dur: 0.35, type: 'sine', gain: 0.11 },
          { freq: 493.88, start: 0.64, dur: 0.45, type: 'sine', gain: 0.12 },
          { freq: 587.33, start: 1.05, dur: 0.6, type: 'sine', gain: 0.12 },
        ]);
        return;
      case 'quran_calm':
        this.playNotes([
          { freq: 329.63, start: 0, dur: 0.75, type: 'sine', gain: 0.09 },
          { freq: 392.0, start: 0.7, dur: 0.85, type: 'sine', gain: 0.09 },
          { freq: 440.0, start: 1.45, dur: 0.9, type: 'sine', gain: 0.08 },
        ]);
        return;
      case 'device_default':
      default:
        this.playNotes([
          { freq: 587.33, start: 0, dur: 0.25, type: 'sine', gain: 0.13 },
          { freq: 880, start: 0.28, dur: 0.35, type: 'sine', gain: 0.13 },
        ]);
    }
  }

  /**
   * Resolves a ringtone safely. Enforces the Quran Recitation opt-in rule:
   * if a tone is category 'quran' or requiresConsent, it MUST fall back to a safe soft chime
   * unless quranRecitationConsent === true.
   */
  public resolveSafeRingtone(
    ringtones: RingtoneDef[],
    requestedId: string,
    quranConsent: boolean,
  ): RingtoneDef | null {
    const found = ringtones.find((r) => r.id === requestedId) || null;
    if (!found) return null;
    if ((found.category === 'quran' || found.requiresConsent) && !quranConsent) {
      return (
        ringtones.find((r) => r.id === 'rt-islamic-soft') ||
        ringtones.find((r) => !r.requiresConsent && r.category !== 'silent') ||
        null
      );
    }
    return found;
  }

  public previewRingtone(ringtone: RingtoneDef, quranConsent: boolean): boolean {
    if ((ringtone.category === 'quran' || ringtone.requiresConsent) && !quranConsent) {
      return false;
    }
    this.stopCallRingtone();
    if (ringtone.category === 'silent' || ringtone.synthPreset === 'silent') return true;
    if (ringtone.audioUrl) {
      const audio = new Audio(ringtone.audioUrl);
      this.customAudio = audio;
      void audio.play().catch(() => this.playSynthPreset(ringtone.synthPreset));
    } else {
      this.playSynthPreset(ringtone.synthPreset);
    }
    return true;
  }

  public playMessageAlert(ringtones: RingtoneDef[], prefs: AlertPrefs) {
    if (prefs.silentMode) return;
    if (prefs.vibrateOnMessage && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([80, 40, 80]);
      } catch {
        // ignore vibration failure
      }
    }
    if (prefs.nightModeEnabled && prefs.nightVibrateOnly) return;

    const targetId = prefs.nightModeEnabled ? prefs.nightMessageSoundId : prefs.messageSoundId;
    const tone = this.resolveSafeRingtone(ringtones, targetId, prefs.quranRecitationConsent);
    if (!tone || tone.category === 'silent') return;

    if (tone.audioUrl) {
      const audio = new Audio(tone.audioUrl);
      void audio.play().catch(() => this.playSynthPreset(tone.synthPreset));
    } else {
      this.playSynthPreset(tone.synthPreset);
    }
  }

  public startCallRingtone(ringtones: RingtoneDef[], prefs: AlertPrefs) {
    this.stopCallRingtone();
    this.isPlayingCall = true;

    if (prefs.wakeScreenOnCall) {
      void this.acquireWakeLock();
    }

    if (prefs.silentMode) return;

    if (prefs.vibrateOnCall && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([500, 300, 500, 300, 500]);
      } catch {
        // ignore
      }
    }

    if (prefs.flashAlertEnabled) {
      void this.startTorchBlink();
    }

    if (prefs.nightModeEnabled && prefs.nightVibrateOnly) {
      this.loopTimer = window.setInterval(() => {
        if (!this.isPlayingCall) return;
        if (prefs.vibrateOnCall && 'vibrate' in navigator) {
          try {
            navigator.vibrate([450, 250, 450]);
          } catch {
            // ignore
          }
        }
      }, 2200);
      return;
    }

    const targetId = prefs.nightModeEnabled ? prefs.nightCallRingtoneId : prefs.callRingtoneId;
    const tone = this.resolveSafeRingtone(ringtones, targetId, prefs.quranRecitationConsent);
    if (!tone || tone.category === 'silent') return;

    if (tone.audioUrl) {
      const audio = new Audio(tone.audioUrl);
      audio.loop = true;
      this.customAudio = audio;
      void audio.play().catch(() => {
        this.playSynthPreset(tone.synthPreset);
        this.loopTimer = window.setInterval(() => {
          if (this.isPlayingCall) this.playSynthPreset(tone.synthPreset);
        }, 2500);
      });
    } else {
      this.playSynthPreset(tone.synthPreset);
      this.loopTimer = window.setInterval(() => {
        if (!this.isPlayingCall) return;
        this.playSynthPreset(tone.synthPreset);
        if (prefs.vibrateOnCall && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          try {
            navigator.vibrate([400, 250, 400]);
          } catch {
            // ignore
          }
        }
      }, 2600);
    }
  }

  public stopCallRingtone() {
    this.isPlayingCall = false;
    if (this.loopTimer !== null) {
      window.clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
    if (this.customAudio) {
      try {
        this.customAudio.pause();
        this.customAudio.currentTime = 0;
      } catch {
        // ignore
      }
      this.customAudio = null;
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(0);
      } catch {
        // ignore
      }
    }
    this.stopTorchBlink();
    this.releaseWakeLock();
  }

  private async acquireWakeLock() {
    try {
      if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
        this.wakeLock = await (navigator as Navigator & { wakeLock: { request: (t: 'screen') => Promise<WakeLockSentinel> } }).wakeLock.request('screen');
      }
    } catch {
      // wake lock unavailable or denied
    }
  }

  private releaseWakeLock() {
    if (this.wakeLock) {
      void this.wakeLock.release().catch(() => {});
      this.wakeLock = null;
    }
  }

  private async startTorchBlink() {
    try {
      if (!navigator.mediaDevices?.getUserMedia) return;
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      const track = stream.getVideoTracks()[0];
      const caps = track.getCapabilities?.() as { torch?: boolean } | undefined;
      if (!caps?.torch) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.torchStream = stream;
      let on = false;
      this.flashTimer = window.setInterval(() => {
        on = !on;
        void track
          .applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] })
          .catch(() => {});
      }, 450);
    } catch {
      // Camera/torch permission not available — fail gracefully without interrupting call alert
    }
  }

  private stopTorchBlink() {
    if (this.flashTimer !== null) {
      window.clearInterval(this.flashTimer);
      this.flashTimer = null;
    }
    if (this.torchStream) {
      this.torchStream.getTracks().forEach((t) => t.stop());
      this.torchStream = null;
    }
  }
}

export const ringtoneEngine = new PrachinRingtoneEngine();
