// =============================================================================
// INTERACTIVE AUDIO ENGINE (100% Native Web Audio API — Zero External Assets)
// - Polyphonic 61-key Piano / Rhodes / Prophet-Synth / Organ + Room Reverb
// - Acoustic Guitar Strum Voicings
// - Procedural Tactile Foley: Switch, Door, Closet Rails, Rolling Chair Casters,
//   Material-Aware Footsteps, Bed Linen, Mechanical Keyboard, PC/TV, Mabe AC
// =============================================================================

import { HOUSE_AUDIO_SOURCES } from './constants.js';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const PIANO_VOICES = [
  { id: 'piano',  label: 'PIANO' },
  { id: 'rhodes', label: 'RHODES' },
  { id: 'synth',  label: 'SYNTH' },
  { id: 'organ',  label: 'ORGAN' }
];

export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiToName(midi) {
  const name = NOTE_NAMES[((midi % 12) + 12) % 12];
  const oct = Math.floor(midi / 12) - 1;
  return `${name}${oct}`;
}

export function createInteractiveAudio() {
  let ctx = null;
  let masterGain = null;
  let compressor = null;
  let reverbNode = null;
  let reverbSend = null;
  let tileReverbNode = null;
  let tileReverbSend = null;
  let noiseBuf = null;
  let muted = false;

  // Continuous rolling chair caster sound graph
  let rollSource = null;
  let rollFilter = null;
  let rollGain = null;

  // Continuous gentle Mabe AC breeze sound graph
  let acSource = null;
  let acFilter = null;
  let acGain = null;
  let acEnabled = false;

  // 3D Spatialized Liminal House Ambience graph (initialized lazily on first unlock)
  let houseGraph = null;
  let houseAmbienceActive = false;
  let lastRockerSoundMs = 0;
  let microEventCountdown = 18.0;
  let compressorRunning = true;
  let compressorCycleTimer = 44.0;
  let currentZoneReverb = 'sala';

  // Polyphonic piano voice state
  let currentVoiceIdx = 0;
  let sustainOn = false;
  const activeNotes = new Map(); // midi -> { stop(now), gain, released }
  const sustainedNotes = new Set();

  // Guitar chord progression (warm acoustic bedroom voicings)
  const GUITAR_CHORDS = [
    [52, 59, 62, 66, 67, 71], // Em9
    [48, 55, 59, 64, 67],     // Cmaj7
    [43, 50, 55, 59, 62, 67], // G
    [50, 57, 62, 66, 69],     // D
    [45, 52, 57, 60, 64, 67]  // Am7
  ];
  let guitarChordIdx = 0;

  function ensureContext() {
    if (typeof window === 'undefined') return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        ctx = new AudioCtx();
        compressor = ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-14, ctx.currentTime);
        compressor.knee.setValueAtTime(16, ctx.currentTime);
        compressor.ratio.setValueAtTime(4, ctx.currentTime);
        compressor.attack.setValueAtTime(0.005, ctx.currentTime);
        compressor.release.setValueAtTime(0.14, ctx.currentTime);

        masterGain = ctx.createGain();
        masterGain.gain.setValueAtTime(muted ? 0 : 0.78, ctx.currentTime);
        compressor.connect(masterGain);
        masterGain.connect(ctx.destination);

        // Short natural bedroom stereo reverb IR (~1.05 s)
        const irLen = Math.floor(ctx.sampleRate * 1.05);
        const irBuf = ctx.createBuffer(2, irLen, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const data = irBuf.getChannelData(ch);
          for (let i = 0; i < irLen; i++) {
            const t = i / irLen;
            const decay = Math.pow(1 - t, 3.1);
            data[i] = (Math.random() * 2 - 1) * decay * 0.45;
          }
        }
        reverbNode = ctx.createConvolver();
        reverbNode.buffer = irBuf;
        reverbSend = ctx.createGain();
        reverbSend.gain.setValueAtTime(0.26, ctx.currentTime);
        reverbSend.connect(reverbNode);
        reverbNode.connect(compressor);

        // Bright ceramic-tile / masonry corridor & bathroom stereo reverb IR (~1.75 s with early reflections)
        const tileLen = Math.floor(ctx.sampleRate * 1.75);
        const tileBuf = ctx.createBuffer(2, tileLen, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const data = tileBuf.getChannelData(ch);
          for (let i = 0; i < tileLen; i++) {
            const t = i / tileLen;
            const early = (i === 420 || i === 910 || i === 1580) ? 0.55 : 0;
            const decay = Math.pow(1 - t, 2.3);
            data[i] = ((Math.random() * 2 - 1) * decay * 0.42 + early * (ch === 0 ? 1 : -0.85));
          }
        }
        tileReverbNode = ctx.createConvolver();
        tileReverbNode.buffer = tileBuf;
        tileReverbSend = ctx.createGain();
        tileReverbSend.gain.setValueAtTime(0.18, ctx.currentTime);
        tileReverbSend.connect(tileReverbNode);
        tileReverbNode.connect(compressor);

        // Reusable 2-second white/pinkish noise buffer for Foley & continuous loops
        const nLen = Math.floor(ctx.sampleRate * 2.0);
        noiseBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
        const nd = noiseBuf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < nLen; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + w * 0.029;
          b1 = 0.985 * b1 + w * 0.032;
          b2 = 0.950 * b2 + w * 0.048;
          nd[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.25) * 1.6));
        }
      } catch (_) {
        ctx = null;
        return null;
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function unlock() {
    ensureContext();
  }

  function setMuted(isMuted) {
    muted = !!isMuted;
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0.0 : 0.78, ctx.currentTime, 0.03);
    }
  }

  function isMuted() {
    return muted;
  }

  // ---------------------------------------------------------------------------
  // POLYPHONIC PIANO / RHODES / SYNTH / ORGAN ENGINE
  // ---------------------------------------------------------------------------
  function getVoice() {
    return PIANO_VOICES[currentVoiceIdx];
  }

  function setVoice(voiceIdOrIdx) {
    if (typeof voiceIdOrIdx === 'number') {
      currentVoiceIdx = ((voiceIdOrIdx % PIANO_VOICES.length) + PIANO_VOICES.length) % PIANO_VOICES.length;
    } else {
      const idx = PIANO_VOICES.findIndex((v) => v.id === voiceIdOrIdx);
      if (idx >= 0) currentVoiceIdx = idx;
    }
    return getVoice();
  }

  function stopVoiceEntry(midi, now) {
    const entry = activeNotes.get(midi);
    if (!entry) return;
    activeNotes.delete(midi);
    sustainedNotes.delete(midi);
    try {
      entry.stop(now);
    } catch (_) {}
  }

  function noteOn(midi, velocity = 0.85) {
    const c = ensureContext();
    if (!c || !compressor) return false;
    const now = c.currentTime;
    if (activeNotes.has(midi)) {
      stopVoiceEntry(midi, now);
    }

    const freq = midiToFreq(midi);
    const voiceId = PIANO_VOICES[currentVoiceIdx].id;
    const vel = Math.max(0.15, Math.min(1.0, velocity));

    const outGain = c.createGain();
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';

    const oscs = [];
    let releaseSec = 0.28;

    if (voiceId === 'piano') {
      const peak = 0.24 * vel;
      filter.frequency.setValueAtTime(Math.min(7200, freq * (4.2 + vel * 3.5)), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(380, freq * 1.65), now + 1.4);
      filter.Q.setValueAtTime(0.7, now);

      outGain.gain.setValueAtTime(0.0001, now);
      outGain.gain.linearRampToValueAtTime(peak, now + 0.008);
      outGain.gain.exponentialRampToValueAtTime(peak * 0.42, now + 0.35);
      outGain.gain.exponentialRampToValueAtTime(0.0008, now + 3.6);

      const o1 = c.createOscillator();
      o1.type = 'triangle';
      o1.frequency.setValueAtTime(freq, now);

      const o2 = c.createOscillator();
      const g2 = c.createGain();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(freq * 2, now);
      o2.detune.setValueAtTime(2.2, now);
      g2.gain.setValueAtTime(0.32, now);
      g2.gain.exponentialRampToValueAtTime(0.04, now + 1.1);

      const o3 = c.createOscillator();
      const g3 = c.createGain();
      o3.type = 'sine';
      o3.frequency.setValueAtTime(freq * 3, now);
      g3.gain.setValueAtTime(0.11, now);
      g3.gain.exponentialRampToValueAtTime(0.005, now + 0.45);

      o1.connect(filter);
      o2.connect(g2);
      g2.connect(filter);
      o3.connect(g3);
      g3.connect(filter);
      oscs.push(o1, o2, o3);

      // Subtle felt hammer transient
      if (noiseBuf) {
        const hSrc = c.createBufferSource();
        hSrc.buffer = noiseBuf;
        const hBp = c.createBiquadFilter();
        hBp.type = 'bandpass';
        hBp.frequency.setValueAtTime(1600 + freq * 0.6, now);
        hBp.Q.setValueAtTime(1.5, now);
        const hGain = c.createGain();
        hGain.gain.setValueAtTime(0.045 * vel, now);
        hGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
        hSrc.connect(hBp);
        hBp.connect(hGain);
        hGain.connect(compressor);
        hSrc.start(now, Math.random() * 0.8, 0.04);
      }
      releaseSec = 0.26;
    } else if (voiceId === 'rhodes') {
      const peak = 0.22 * vel;
      filter.frequency.setValueAtTime(Math.min(5400, freq * 5.0), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.4), now + 1.8);

      outGain.gain.setValueAtTime(0.0001, now);
      outGain.gain.linearRampToValueAtTime(peak, now + 0.012);
      outGain.gain.exponentialRampToValueAtTime(peak * 0.55, now + 0.5);
      outGain.gain.exponentialRampToValueAtTime(0.0008, now + 4.2);

      const o1 = c.createOscillator();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(freq, now);
      o1.detune.setValueAtTime(-3.0, now);

      const o2 = c.createOscillator();
      const g2 = c.createGain();
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(freq, now);
      o2.detune.setValueAtTime(3.2, now);
      g2.gain.setValueAtTime(0.28, now);

      // Electric bell tine overtone
      const oTine = c.createOscillator();
      const gTine = c.createGain();
      oTine.type = 'sine';
      oTine.frequency.setValueAtTime(freq * 4, now);
      gTine.gain.setValueAtTime(0.14 * vel, now);
      gTine.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      o1.connect(filter);
      o2.connect(g2);
      g2.connect(filter);
      oTine.connect(gTine);
      gTine.connect(filter);
      oscs.push(o1, o2, oTine);
      releaseSec = 0.34;
    } else if (voiceId === 'synth') {
      // Warm analog Prophet-5 / Kid A pad-lead
      const peak = 0.16 * vel;
      filter.frequency.setValueAtTime(Math.min(4200, freq * 6.5), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(320, freq * 1.8), now + 0.85);
      filter.Q.setValueAtTime(2.4, now);

      outGain.gain.setValueAtTime(0.0001, now);
      outGain.gain.linearRampToValueAtTime(peak, now + 0.028);
      outGain.gain.exponentialRampToValueAtTime(peak * 0.65, now + 0.45);
      outGain.gain.exponentialRampToValueAtTime(0.0008, now + 4.0);

      const o1 = c.createOscillator();
      o1.type = 'sawtooth';
      o1.frequency.setValueAtTime(freq, now);
      o1.detune.setValueAtTime(-7.5, now);

      const o2 = c.createOscillator();
      o2.type = 'sawtooth';
      o2.frequency.setValueAtTime(freq, now);
      o2.detune.setValueAtTime(7.5, now);

      o1.connect(filter);
      o2.connect(filter);
      oscs.push(o1, o2);
      releaseSec = 0.48;
    } else {
      // Warm lo-fi organ
      const peak = 0.15 * vel;
      filter.frequency.setValueAtTime(2400, now);
      outGain.gain.setValueAtTime(0.0001, now);
      outGain.gain.linearRampToValueAtTime(peak, now + 0.018);
      outGain.gain.setValueAtTime(peak * 0.9, now + 0.08);
      outGain.gain.exponentialRampToValueAtTime(0.001, now + 4.8);

      [1, 2, 3].forEach((mult, idx) => {
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(freq * mult, now);
        g.gain.setValueAtTime(idx === 0 ? 0.65 : (idx === 1 ? 0.30 : 0.14), now);
        o.connect(g);
        g.connect(filter);
        oscs.push(o);
      });
      releaseSec = 0.14;
    }

    filter.connect(outGain);
    outGain.connect(compressor);
    if (reverbSend) outGain.connect(reverbSend);

    oscs.forEach((o) => o.start(now));

    const entry = {
      released: false,
      stop(stopTime) {
        const t = Math.max(c.currentTime, stopTime || c.currentTime);
        try {
          outGain.gain.cancelScheduledValues(t);
          outGain.gain.setValueAtTime(Math.max(0.0001, outGain.gain.value), t);
          outGain.gain.exponentialRampToValueAtTime(0.0001, t + releaseSec);
          oscs.forEach((o) => o.stop(t + releaseSec + 0.04));
        } catch (_) {}
      }
    };
    activeNotes.set(midi, entry);
    return true;
  }

  function noteOff(midi) {
    const entry = activeNotes.get(midi);
    if (!entry) return;
    if (sustainOn) {
      entry.released = true;
      sustainedNotes.add(midi);
      return;
    }
    if (ctx) stopVoiceEntry(midi, ctx.currentTime);
  }

  function setSustain(on) {
    sustainOn = !!on;
    if (!sustainOn && ctx) {
      const now = ctx.currentTime;
      Array.from(sustainedNotes).forEach((midi) => stopVoiceEntry(midi, now));
      sustainedNotes.clear();
    }
  }

  function releaseAllNotes() {
    sustainOn = false;
    sustainedNotes.clear();
    if (!ctx) return;
    const now = ctx.currentTime;
    Array.from(activeNotes.keys()).forEach((midi) => stopVoiceEntry(midi, now));
  }

  // ---------------------------------------------------------------------------
  // ACOUSTIC GUITAR CHORD STRUM
  // ---------------------------------------------------------------------------
  function playGuitarStrum() {
    const c = ensureContext();
    if (!c || !compressor) return;
    const chord = GUITAR_CHORDS[guitarChordIdx % GUITAR_CHORDS.length];
    guitarChordIdx = (guitarChordIdx + 1) % GUITAR_CHORDS.length;
    const now = c.currentTime;

    chord.forEach((midi, idx) => {
      const start = now + idx * 0.026;
      const freq = midiToFreq(midi);
      const osc = c.createOscillator();
      const osc2 = c.createOscillator();
      const filt = c.createBiquadFilter();
      const gain = c.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      osc2.type = 'sawtooth';
      osc2.frequency.setValueAtTime(freq, start);
      osc2.detune.setValueAtTime(2.5, start);

      const g2 = c.createGain();
      g2.gain.setValueAtTime(0.24, start);

      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(Math.min(4800, freq * 7.5), start);
      filt.frequency.exponentialRampToValueAtTime(Math.max(360, freq * 1.4), start + 1.3);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.007);
      gain.gain.exponentialRampToValueAtTime(0.0006, start + 2.4);

      osc.connect(filt);
      osc2.connect(g2);
      g2.connect(filt);
      filt.connect(gain);
      gain.connect(compressor);
      if (reverbSend) gain.connect(reverbSend);

      osc.start(start);
      osc2.start(start);
      osc.stop(start + 2.5);
      osc2.stop(start + 2.5);
    });
  }

  // ---------------------------------------------------------------------------
  // TACTILE ROOM FOLEY
  // ---------------------------------------------------------------------------
  function playBurst({ freq = 1800, q = 1.6, dur = 0.035, amp = 0.18, type = 'bandpass', delay = 0 } = {}) {
    const c = ensureContext();
    if (!c || !noiseBuf || !compressor) return;
    const t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    const filt = c.createBiquadFilter();
    filt.type = type;
    filt.frequency.setValueAtTime(freq, t);
    filt.Q.setValueAtTime(q, t);
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(amp, t + Math.min(0.005, dur * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt);
    filt.connect(gain);
    gain.connect(compressor);
    src.start(t, Math.random() * 1.1, dur + 0.02);
  }

  function playLightSwitch(turningOn = true) {
    const base = turningOn ? 2750 : 2250;
    playBurst({ freq: base, q: 2.8, dur: 0.018, amp: 0.24 });
    playBurst({ freq: base * 1.55, q: 3.2, dur: 0.014, amp: 0.16, delay: 0.016 });
  }

  function playDoorSwing(opening = true) {
    const c = ensureContext();
    if (!c || !compressor) return;
    // Metallic latch click
    playBurst({ freq: 3100, q: 4.5, dur: 0.028, amp: 0.20 });
    playBurst({ freq: 1450, q: 2.0, dur: 0.035, amp: 0.14, delay: 0.025 });
    // Soft air whoosh / hinge whisper
    playBurst({ freq: opening ? 420 : 340, q: 0.9, dur: 0.28, amp: 0.06, type: 'lowpass', delay: 0.04 });
    if (!opening) {
      // Soft solid wood frame thud at end of close
      const t = c.currentTime + 0.34;
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(115, t);
      osc.frequency.exponentialRampToValueAtTime(44, t + 0.09);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.24, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      osc.connect(g);
      g.connect(compressor);
      osc.start(t);
      osc.stop(t + 0.14);
    }
  }

  function playClosetSlide() {
    // Aluminum rail glide + soft rubber stop
    playBurst({ freq: 920, q: 1.4, dur: 0.36, amp: 0.10 });
    playBurst({ freq: 2400, q: 2.2, dur: 0.26, amp: 0.045, delay: 0.04 });
    playBurst({ freq: 260, q: 1.2, dur: 0.06, amp: 0.11, type: 'lowpass', delay: 0.34 });
  }

  function playFootstep(surface = 'porcelain') {
    const jitter = 0.88 + Math.random() * 0.24;
    if (surface === 'rug') {
      playBurst({ freq: 240 * jitter, q: 0.8, dur: 0.065, amp: 0.055, type: 'lowpass' });
    } else if (surface === 'spc_oak' || surface === 'spc_walnut' || surface === 'herringbone') {
      playBurst({ freq: 420 * jitter, q: 1.4, dur: 0.055, amp: 0.085, type: 'bandpass' });
      playBurst({ freq: 180 * jitter, q: 1.0, dur: 0.06, amp: 0.07, type: 'lowpass' });
    } else if (surface === 'microcement') {
      playBurst({ freq: 620 * jitter, q: 1.5, dur: 0.045, amp: 0.07 });
    } else {
      // Porcelain tile: crisp subtle bare-foot / sneaker tap
      playBurst({ freq: 980 * jitter, q: 1.8, dur: 0.036, amp: 0.065 });
      playBurst({ freq: 280 * jitter, q: 0.9, dur: 0.045, amp: 0.055, type: 'lowpass' });
    }
  }

  function playChairSit(sitting = true) {
    // Pneumatic cylinder puff + cushion settle
    playBurst({ freq: sitting ? 520 : 680, q: 1.1, dur: 0.16, amp: 0.085, type: 'lowpass' });
    playBurst({ freq: 1650, q: 2.2, dur: 0.06, amp: 0.04, delay: 0.03 });
  }

  function playBedRustle() {
    playBurst({ freq: 620, q: 0.7, dur: 0.28, amp: 0.08, type: 'bandpass' });
    playBurst({ freq: 280, q: 0.9, dur: 0.22, amp: 0.06, type: 'lowpass', delay: 0.06 });
  }

  function playKeyClick() {
    const jitter = 0.9 + Math.random() * 0.22;
    playBurst({ freq: 2900 * jitter, q: 3.4, dur: 0.015, amp: 0.11 });
    playBurst({ freq: 720 * jitter, q: 1.6, dur: 0.022, amp: 0.06 });
  }

  function playUiBeep(on = true) {
    const c = ensureContext();
    if (!c || !compressor) return;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(on ? 587 : 440, t);
    osc.frequency.exponentialRampToValueAtTime(on ? 880 : 330, t + 0.09);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.075, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    osc.connect(g);
    g.connect(compressor);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  function playTypingBurst() {
    for (let i = 0; i < 4; i++) {
      const delay = i * 0.062 + Math.random() * 0.018;
      const jitter = 0.88 + Math.random() * 0.25;
      playBurst({ freq: 2950 * jitter, q: 3.4, dur: 0.015, amp: 0.11, delay });
      playBurst({ freq: 720 * jitter, q: 1.6, dur: 0.022, amp: 0.06, delay });
    }
  }

  function playMouseClick() {
    playBurst({ freq: 3900, q: 4.5, dur: 0.012, amp: 0.13 });
    playBurst({ freq: 3400, q: 4.2, dur: 0.012, amp: 0.09, delay: 0.085 });
  }

  function playSmartChime() {
    const c = ensureContext();
    if (!c || !compressor) return;
    const notes = [64, 71, 76]; // E4, B4, E5 warm wake chord
    const now = c.currentTime;
    notes.forEach((m, idx) => {
      const t = now + idx * 0.065;
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(midiToFreq(m), t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.065, t + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      osc.connect(g);
      g.connect(compressor);
      if (reverbSend) g.connect(reverbSend);
      osc.start(t);
      osc.stop(t + 0.6);
    });
  }

  function playCeramicClink() {
    const c = ensureContext();
    if (!c || !compressor) return;
    const now = c.currentTime;
    [1380, 2940].forEach((freq, i) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(i === 0 ? 0.075 : 0.035, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + (i === 0 ? 0.14 : 0.07));
      osc.connect(g);
      g.connect(compressor);
      osc.start(now);
      osc.stop(now + 0.16);
    });
  }

  function playGlassTap() {
    const c = ensureContext();
    if (!c || !compressor) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1820, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.055);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    osc.connect(g);
    g.connect(compressor);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  function playRubberTap() {
    playBurst({ freq: 340, q: 1.2, dur: 0.055, amp: 0.11, type: 'lowpass' });
    playBurst({ freq: 880, q: 1.8, dur: 0.028, amp: 0.06, delay: 0.03 });
  }

  function playHangerClink() {
    const c = ensureContext();
    if (!c || !compressor) return;
    const now = c.currentTime;
    playBurst({ freq: 580, q: 0.8, dur: 0.22, amp: 0.07, type: 'bandpass' });
    [3400, 4850].forEach((freq, idx) => {
      const t = now + idx * 0.032;
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.032, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      osc.connect(g);
      g.connect(compressor);
      osc.start(t);
      osc.stop(t + 0.14);
    });
  }

  function playCardboardRustle() {
    playBurst({ freq: 740, q: 1.0, dur: 0.18, amp: 0.11 });
    playBurst({ freq: 1520, q: 1.5, dur: 0.12, amp: 0.06, delay: 0.08 });
  }

  function playGamepadBuzz() {
    const c = ensureContext();
    if (!c || !compressor) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(92, now);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(220, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.085, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.connect(f);
    f.connect(g);
    g.connect(compressor);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  // Chill procedural bedroom lo-fi chord loop coming from the desk studio speakers
  const LOFI_CHORDS = [
    [52, 59, 62, 66, 71], // Em9
    [48, 55, 59, 64, 67], // Cmaj7
    [45, 52, 55, 60, 64], // Am7
    [47, 54, 57, 62, 66]  // Bm7
  ];
  let speakerMusicOn = false;
  let speakerMusicTimer = null;
  let speakerChordIdx = 0;
  let speakerLastBeatMs = 0;

  function triggerLofiChord() {
    if (!speakerMusicOn) return;
    const c = ensureContext();
    if (!c || !compressor) return;
    const chord = LOFI_CHORDS[speakerChordIdx % LOFI_CHORDS.length];
    speakerChordIdx = (speakerChordIdx + 1) % LOFI_CHORDS.length;
    speakerLastBeatMs = performance.now();
    const now = c.currentTime;

    chord.forEach((midi, i) => {
      const start = now + i * 0.038;
      const osc = c.createOscillator();
      const filt = c.createBiquadFilter();
      const g = c.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(midiToFreq(midi), start);
      osc.detune.setValueAtTime((i % 2 === 0 ? -4 : 4), start);
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(920, start);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(i === 0 ? 0.065 : 0.042, start + 0.14);
      g.gain.exponentialRampToValueAtTime(0.0005, start + 2.75);
      osc.connect(filt);
      filt.connect(g);
      g.connect(compressor);
      if (reverbSend) g.connect(reverbSend);
      osc.start(start);
      osc.stop(start + 2.85);
    });
  }

  function setSpeakerMusic(on) {
    speakerMusicOn = !!on;
    if (speakerMusicTimer) {
      clearInterval(speakerMusicTimer);
      speakerMusicTimer = null;
    }
    if (speakerMusicOn) {
      triggerLofiChord();
      speakerMusicTimer = setInterval(triggerLofiChord, 2800);
    }
    return speakerMusicOn;
  }

  function toggleSpeakerMusic() {
    return setSpeakerMusic(!speakerMusicOn);
  }

  function getSpeakerPulse() {
    if (!speakerMusicOn) return 0;
    const age = (performance.now() - speakerLastBeatMs) * 0.001;
    return Math.exp(-age * 2.2) * (0.65 + 0.35 * Math.sin(age * 16));
  }

  // Continuous speed-reactive caster rolling sound on porcelain floor
  function updateChairRollSound(speedCmPerSec = 0) {
    const norm = Math.max(0, Math.min(1, speedCmPerSec / 110));
    if (norm < 0.03) {
      if (rollGain && ctx) {
        rollGain.gain.setTargetAtTime(0.00005, ctx.currentTime, 0.06);
      }
      return;
    }
    const c = ensureContext();
    if (!c || !noiseBuf || !compressor) return;
    if (!rollSource) {
      rollSource = c.createBufferSource();
      rollSource.buffer = noiseBuf;
      rollSource.loop = true;
      rollFilter = c.createBiquadFilter();
      rollFilter.type = 'bandpass';
      rollFilter.frequency.setValueAtTime(320, c.currentTime);
      rollFilter.Q.setValueAtTime(1.1, c.currentTime);
      rollGain = c.createGain();
      rollGain.gain.setValueAtTime(0.00005, c.currentTime);
      rollSource.connect(rollFilter);
      rollFilter.connect(rollGain);
      rollGain.connect(compressor);
      rollSource.start();
    }
    rollFilter.frequency.setTargetAtTime(220 + norm * 460, c.currentTime, 0.05);
    rollGain.gain.setTargetAtTime(0.015 + norm * 0.095, c.currentTime, 0.05);
  }

  // Gentle soothing Mabe AC airflow hum
  function setAcAmbience(on) {
    acEnabled = !!on;
    if (!acEnabled) {
      if (acGain && ctx) acGain.gain.setTargetAtTime(0.00005, ctx.currentTime, 0.25);
      return;
    }
    const c = ensureContext();
    if (!c || !noiseBuf || !compressor) return;
    if (!acSource) {
      acSource = c.createBufferSource();
      acSource.buffer = noiseBuf;
      acSource.loop = true;
      acFilter = c.createBiquadFilter();
      acFilter.type = 'lowpass';
      acFilter.frequency.setValueAtTime(420, c.currentTime);
      acGain = c.createGain();
      acGain.gain.setValueAtTime(0.00005, c.currentTime);
      acSource.connect(acFilter);
      acFilter.connect(acGain);
      acGain.connect(compressor);
      acSource.start();
    }
    acGain.gain.setTargetAtTime(0.026, c.currentTime, 0.35);
  }

  // ---------------------------------------------------------------------------
  // 3D SPATIALIZED LIMINAL HOUSE SOUNDSCAPE (Overcast Concrete/Tile Acoustics)
  // Zero structural wood creaks — strictly fridge hum, coastal overcast air,
  // ceramic bathroom drips, plumbing pressure sighs, and door occlusion!
  // ---------------------------------------------------------------------------
  function computeSpatial(lx, lz, yaw, src, maxDist = 750) {
    const dx = src.x - lx;
    const dz = src.z - lz;
    const dist = Math.hypot(dx, dz);
    // Camera right vector in Three.js YXZ: (cos(yaw), -sin(yaw))
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const invD = dist > 1e-3 ? 1 / dist : 0;
    const pan = Math.max(-0.88, Math.min(0.88, (dx * rx + dz * rz) * invD));
    const norm = Math.min(1, dist / maxDist);
    const att = Math.pow(1 - norm, 1.85);
    return { dist, pan, att };
  }

  function makePanner(c) {
    return typeof c.createStereoPanner === 'function' ? c.createStereoPanner() : null;
  }

  function ensureHouseGraph() {
    const c = ensureContext();
    if (!c || !noiseBuf || !compressor) return null;
    if (houseGraph) return houseGraph;

    const now = c.currentTime;

    // 1) Refrigerator compressor hum (60 Hz fundamental + 120 Hz harmonic + faint 180 Hz mechanical buzz)
    const fridgeOsc1 = c.createOscillator();
    fridgeOsc1.type = 'sawtooth';
    fridgeOsc1.frequency.setValueAtTime(60, now);
    const fridgeOsc2 = c.createOscillator();
    fridgeOsc2.type = 'triangle';
    fridgeOsc2.frequency.setValueAtTime(120.4, now);
    const fridgeOsc2Gain = c.createGain();
    fridgeOsc2Gain.gain.setValueAtTime(0.42, now);
    const fridgeFilter = c.createBiquadFilter();
    fridgeFilter.type = 'lowpass';
    fridgeFilter.frequency.setValueAtTime(240, now);
    fridgeFilter.Q.setValueAtTime(1.6, now);
    const fridgeGain = c.createGain();
    fridgeGain.gain.setValueAtTime(0.00005, now);
    const fridgePan = makePanner(c);
    fridgeOsc1.connect(fridgeFilter);
    fridgeOsc2.connect(fridgeOsc2Gain);
    fridgeOsc2Gain.connect(fridgeFilter);
    fridgeFilter.connect(fridgeGain);
    if (fridgePan) {
      fridgeGain.connect(fridgePan);
      fridgePan.connect(compressor);
    } else {
      fridgeGain.connect(compressor);
    }
    fridgeOsc1.start(now);
    fridgeOsc2.start(now);

    // 2) Overcast afternoon humid air & distant coastal street hush (Sala orange window + Patio)
    const airSrc = c.createBufferSource();
    airSrc.buffer = noiseBuf;
    airSrc.loop = true;
    const airFilter = c.createBiquadFilter();
    airFilter.type = 'bandpass';
    airFilter.frequency.setValueAtTime(340, now);
    airFilter.Q.setValueAtTime(0.75, now);
    const airGain = c.createGain();
    airGain.gain.setValueAtTime(0.00005, now);
    const airPan = makePanner(c);
    airSrc.connect(airFilter);
    airFilter.connect(airGain);
    if (airPan) {
      airGain.connect(airPan);
      airPan.connect(compressor);
    } else {
      airGain.connect(compressor);
    }
    airSrc.start(now);

    // 3) Subtle concrete-house stillness room tone (ultra-quiet sub-200 Hz acoustic presence)
    const toneSrc = c.createBufferSource();
    toneSrc.buffer = noiseBuf;
    toneSrc.loop = true;
    const toneFilter = c.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.setValueAtTime(145, now);
    const toneGain = c.createGain();
    toneGain.gain.setValueAtTime(0.00005, now);
    toneSrc.connect(toneFilter);
    toneFilter.connect(toneGain);
    toneGain.connect(compressor);
    toneSrc.start(now);

    // 4) Continuous running water loop (shared spatialized bus for kitchen sink / bath sink / shower)
    const waterSrc = c.createBufferSource();
    waterSrc.buffer = noiseBuf;
    waterSrc.loop = true;
    const waterFilter = c.createBiquadFilter();
    waterFilter.type = 'bandpass';
    waterFilter.frequency.setValueAtTime(1450, now);
    waterFilter.Q.setValueAtTime(0.9, now);
    const waterGain = c.createGain();
    waterGain.gain.setValueAtTime(0.00005, now);
    const waterPan = makePanner(c);
    waterSrc.connect(waterFilter);
    waterFilter.connect(waterGain);
    if (waterPan) {
      waterGain.connect(waterPan);
      waterPan.connect(compressor);
      if (tileReverbSend) waterPan.connect(tileReverbSend);
    } else {
      waterGain.connect(compressor);
      if (tileReverbSend) waterGain.connect(tileReverbSend);
    }
    waterSrc.start(now);

    houseGraph = {
      fridgeFilter, fridgeGain, fridgePan,
      airFilter, airGain, airPan,
      toneGain,
      waterFilter, waterGain, waterPan
    };
    return houseGraph;
  }

  function playBathDripSpatial(lx, lz, yaw, bedroomDoorOpen, bathDoorOpen, zone) {
    if (!ctx || ctx.state !== 'running' || muted) return;
    const sp = computeSpatial(lx, lz, yaw, HOUSE_AUDIO_SOURCES.bathDrip, 680);
    if (sp.att < 0.02) return;
    let occ = 1.0;
    if (zone !== 'bathroom' && bathDoorOpen < 0.25) occ *= 0.36;
    if (zone === 'bedroom' && bedroomDoorOpen < 0.25) occ *= 0.25;
    const gainVal = sp.att * occ * 0.14;
    if (gainVal < 0.004) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const baseF = 880 + Math.random() * 260;
    osc.frequency.setValueAtTime(baseF, now);
    osc.frequency.exponentialRampToValueAtTime(baseF * 1.92, now + 0.048);

    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(occ < 0.5 ? 980 : 3400, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0002, now + 0.085);

    const pan = makePanner(ctx);
    osc.connect(flt);
    flt.connect(g);
    if (pan) {
      pan.pan.setValueAtTime(sp.pan, now);
      g.connect(pan);
      pan.connect(compressor);
      if (tileReverbSend) pan.connect(tileReverbSend);
    } else {
      g.connect(compressor);
      if (tileReverbSend) g.connect(tileReverbSend);
    }
    osc.start(now);
    osc.stop(now + 0.1);
  }

  function playMasonryMicroEvent(lx, lz, yaw, zone) {
    if (!ctx || ctx.state !== 'running' || muted) return;
    const now = ctx.currentTime;
    const pick = Math.random();
    if (pick < 0.52) {
      // Subtle distant PVC/copper plumbing water-pressure sigh inside concrete wall (bathroom/kitchen)
      const src = Math.random() < 0.5 ? HOUSE_AUDIO_SOURCES.bathDrip : HOUSE_AUDIO_SOURCES.kitchenSink;
      const sp = computeSpatial(lx, lz, yaw, src, 950);
      const vol = Math.max(0.006, sp.att * 0.022);
      const n = ctx.createBufferSource();
      n.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(180 + Math.random() * 140, now);
      bp.Q.setValueAtTime(5.2, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol, now + 0.25);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);
      const pan = makePanner(ctx);
      n.connect(bp);
      bp.connect(g);
      if (pan) {
        pan.pan.setValueAtTime(sp.pan, now);
        g.connect(pan);
        pan.connect(compressor);
        if (tileReverbSend) pan.connect(tileReverbSend);
      } else {
        g.connect(compressor);
      }
      n.start(now);
      n.stop(now + 1.5);
    } else {
      // Soft muffled coastal overcast afternoon wind gust passing outside the window/patio
      const src = zone === 'sala' || zone === 'kitchen' ? HOUSE_AUDIO_SOURCES.salaWindow : HOUSE_AUDIO_SOURCES.patioDoor;
      const sp = computeSpatial(lx, lz, yaw, src, 1100);
      const vol = Math.max(0.008, sp.att * 0.024);
      const n = ctx.createBufferSource();
      n.buffer = noiseBuf;
      const lp = ctx.createBiquadFilter();
      lp.type = 'bandpass';
      lp.frequency.setValueAtTime(240, now);
      lp.frequency.linearRampToValueAtTime(420, now + 0.9);
      lp.frequency.linearRampToValueAtTime(210, now + 2.4);
      lp.Q.setValueAtTime(1.4, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol, now + 0.85);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 2.5);
      const pan = makePanner(ctx);
      n.connect(lp);
      lp.connect(g);
      if (pan) {
        pan.pan.setValueAtTime(sp.pan, now);
        g.connect(pan);
        pan.connect(compressor);
      } else {
        g.connect(compressor);
      }
      n.start(now);
      n.stop(now + 2.6);
    }
  }

  function updateSpatialAmbience({
    active = false,
    x = 0,
    z = 0,
    yaw = 0,
    zone = 'sala',
    bedroomDoorOpen = 0,
    bathDoorOpen = 0,
    fridgeOpen = 0,
    salaCurtainOpen = 0,
    patioDoorOpen = 0,
    kitchenSinkOn = false,
    bathSinkOn = false,
    showerOn = false,
    bateaFaucetOn = false,
    washerOn = false,
    dt = 0.016,
    timeSec = 0
  } = {}) {
    houseAmbienceActive = !!active;
    if (!houseAmbienceActive || muted) {
      if (houseGraph && ctx) {
        const now = ctx.currentTime;
        houseGraph.fridgeGain.gain.setTargetAtTime(0.00005, now, 0.18);
        houseGraph.airGain.gain.setTargetAtTime(0.00005, now, 0.18);
        houseGraph.toneGain.gain.setTargetAtTime(0.00005, now, 0.18);
        houseGraph.waterGain.gain.setTargetAtTime(0.00005, now, 0.18);
      }
      return;
    }

    // Do not auto-spawn AudioContext before user gesture, just update smoothly once running
    if (!ctx || ctx.state !== 'running') return;
    const hg = ensureHouseGraph();
    if (!hg) return;

    const now = ctx.currentTime;
    currentZoneReverb = zone;

    // 1. Dynamic zone-adaptive room acoustics (reverb character shifts per room!)
    if (reverbSend && tileReverbSend) {
      const tileMap = { bedroom: 0.05, sala: 0.16, kitchen: 0.28, corridor: 0.36, bathroom: 0.58, patio: 0.42 };
      const warmMap = { bedroom: 0.24, sala: 0.30, kitchen: 0.18, corridor: 0.20, bathroom: 0.14, patio: 0.10 };
      tileReverbSend.gain.setTargetAtTime(tileMap[zone] ?? 0.20, now, 0.25);
      reverbSend.gain.setTargetAtTime(warmMap[zone] ?? 0.24, now, 0.25);
    }

    // 2. Fridge compressor hum + natural thermal cycling + bedroom door occlusion
    compressorCycleTimer -= dt;
    if (compressorCycleTimer <= 0) {
      compressorRunning = !compressorRunning;
      compressorCycleTimer = compressorRunning ? (36 + Math.random() * 26) : (12 + Math.random() * 14);
      // Subtle electrical relay click from kitchen when compressor cycles
      const relSp = computeSpatial(x, z, yaw, HOUSE_AUDIO_SOURCES.fridge, 700);
      if (relSp.att > 0.08) {
        const osc = ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.setValueAtTime(1150, now);
        const rg = ctx.createGain();
        rg.gain.setValueAtTime(relSp.att * 0.025, now);
        rg.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);
        osc.connect(rg);
        rg.connect(compressor);
        osc.start(now);
        osc.stop(now + 0.022);
      }
    }

    const spFridge = computeSpatial(x, z, yaw, HOUSE_AUDIO_SOURCES.fridge, 760);
    const bedClosedOcc = (zone === 'bedroom' && bedroomDoorOpen < 0.25) ? 0.32 : 1.0;
    const compScale = compressorRunning ? 1.0 : 0.12;
    let fGain = (0.004 + spFridge.att * 0.026 * (1 + fridgeOpen * 0.65)) * bedClosedOcc * compScale;
    let fCut = (135 + spFridge.att * 165 + fridgeOpen * 320) * (bedClosedOcc < 0.5 ? 0.65 : 1.0);
    let fPan = spFridge.pan;
    if (washerOn) {
      const spWash = computeSpatial(x, z, yaw, { x: 271, y: 55, z: 217 }, 580);
      const washPulse = 0.72 + 0.28 * Math.sin(timeSec * 5.2);
      const wg = spWash.att * 0.052 * washPulse * bedClosedOcc;
      if (wg > fGain) {
        fGain = wg;
        fCut = 185 + spWash.att * 180;
        fPan = spWash.pan;
      }
    }
    hg.fridgeGain.gain.setTargetAtTime(Math.max(0.00005, fGain), now, 0.22);
    hg.fridgeFilter.frequency.setTargetAtTime(fCut, now, 0.22);
    if (hg.fridgePan) hg.fridgePan.pan.setTargetAtTime(fPan, now, 0.12);

    // 3. Overcast afternoon exterior air (closest of Sala window or Patio black aluminum door)
    const spWin = computeSpatial(x, z, yaw, HOUSE_AUDIO_SOURCES.salaWindow, 720);
    const spPat = computeSpatial(x, z, yaw, HOUSE_AUDIO_SOURCES.patioDoor, 580);
    const usePatio = zone === 'patio' || spPat.att > spWin.att;
    const spAir = usePatio ? spPat : spWin;
    const gust = 0.82 + Math.sin(timeSec * 0.42) * 0.14 + Math.sin(timeSec * 0.17) * 0.10;
    const airBoost = zone === 'patio' ? 2.25 : (usePatio ? (1 + patioDoorOpen * 0.9) : (1 + salaCurtainOpen * 0.65));
    const aGain = (0.004 + spAir.att * 0.022 * airBoost) * bedClosedOcc * gust;
    hg.airGain.gain.setTargetAtTime(Math.max(0.00005, aGain), now, 0.25);
    hg.airFilter.frequency.setTargetAtTime(250 + spAir.att * 240 + (zone === 'patio' ? 420 : (usePatio ? patioDoorOpen * 260 : salaCurtainOpen * 180)), now, 0.25);
    if (hg.airPan) hg.airPan.pan.setTargetAtTime(spAir.pan, now, 0.15);

    // 4. Concrete-house quiet stillness tone
    const baseTone = zone === 'bedroom' ? 0.005 : (zone === 'patio' ? 0.0035 : 0.0095);
    hg.toneGain.gain.setTargetAtTime(baseTone, now, 0.35);

    // 5. Active running water stream (kitchen sink / bathroom sink / shower / patio batea faucet)
    let bestWaterGain = 0.00005;
    let bestWaterPan = 0;
    let bestWaterFreq = 1350;
    if (kitchenSinkOn) {
      const sp = computeSpatial(x, z, yaw, HOUSE_AUDIO_SOURCES.kitchenSink, 680);
      const wg = sp.att * 0.068 * bedClosedOcc;
      if (wg > bestWaterGain) { bestWaterGain = wg; bestWaterPan = sp.pan; bestWaterFreq = 1650; }
    }
    if (bathSinkOn) {
      const sp = computeSpatial(x, z, yaw, HOUSE_AUDIO_SOURCES.bathSink, 640);
      const occ = (zone !== 'bathroom' && bathDoorOpen < 0.25) ? 0.35 : 1.0;
      const wg = sp.att * 0.065 * occ * bedClosedOcc;
      if (wg > bestWaterGain) { bestWaterGain = wg; bestWaterPan = sp.pan; bestWaterFreq = 1820; }
    }
    if (showerOn) {
      const sp = computeSpatial(x, z, yaw, HOUSE_AUDIO_SOURCES.bathDrip, 760);
      const occ = (zone !== 'bathroom' && bathDoorOpen < 0.25) ? 0.34 : 1.0;
      const wg = sp.att * 0.115 * occ * bedClosedOcc;
      if (wg > bestWaterGain) { bestWaterGain = wg; bestWaterPan = sp.pan; bestWaterFreq = 1120; }
    }
    if (bateaFaucetOn) {
      const sp = computeSpatial(x, z, yaw, { x: 533, y: 88, z: 383 }, 620);
      const occ = (zone !== 'patio' && patioDoorOpen < 0.25) ? 0.28 : 1.0;
      const wg = sp.att * 0.088 * occ * bedClosedOcc;
      if (wg > bestWaterGain) { bestWaterGain = wg; bestWaterPan = sp.pan; bestWaterFreq = 1480; }
    }
    hg.waterGain.gain.setTargetAtTime(bestWaterGain, now, 0.12);
    hg.waterFilter.frequency.setTargetAtTime(bestWaterFreq, now, 0.14);
    if (hg.waterPan) hg.waterPan.pan.setTargetAtTime(bestWaterPan, now, 0.10);

    // 6. Spaced subtle concrete/plumbing micro-events (zero wood creaks!)
    microEventCountdown -= dt;
    if (microEventCountdown <= 0) {
      microEventCountdown = 26 + Math.random() * 28;
      playMasonryMicroEvent(x, z, yaw, zone);
    }
  }

  // Gentle wooden rocker runner rolling on porcelain tile + subtle woven fiber flex (ONLY for mecedora costeña!)
  function playRockerMotion(intensity = 0.5) {
    const nowMs = performance.now();
    if (nowMs - lastRockerSoundMs < 680) return;
    lastRockerSoundMs = nowMs;
    const c = ensureContext();
    if (!c || !noiseBuf || !compressor || muted) return;
    const now = c.currentTime;
    const amp = Math.max(0.08, Math.min(1.0, intensity));

    // Soft rhythmic wooden runner contact tap on ceramic floor
    const osc = c.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145 + Math.random() * 25, now);
    osc.frequency.exponentialRampToValueAtTime(84, now + 0.085);
    const og = c.createGain();
    og.gain.setValueAtTime(0.0001, now);
    og.gain.linearRampToValueAtTime(0.018 * amp, now + 0.014);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
    osc.connect(og);
    og.connect(compressor);
    osc.start(now);
    osc.stop(now + 0.11);

    // Subtle woven synthetic fiber sigh
    const n = c.createBufferSource();
    n.buffer = noiseBuf;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(780 + Math.random() * 180, now);
    bp.Q.setValueAtTime(2.6, now);
    const ng = c.createGain();
    ng.gain.setValueAtTime(0.0001, now);
    ng.gain.linearRampToValueAtTime(0.011 * amp, now + 0.05);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
    n.connect(bp);
    bp.connect(ng);
    ng.connect(compressor);
    n.start(now);
    n.stop(now + 0.21);
  }

  // Rubber magnetic gasket pop & cabinet thud for Refrigerator door
  function playFridgeDoor(opening = true) {
    const c = ensureContext();
    if (!c || !noiseBuf || !compressor || muted) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(opening ? 95 : 132, now);
    osc.frequency.exponentialRampToValueAtTime(opening ? 195 : 54, now + 0.11);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(opening ? 0.11 : 0.15, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0002, now + 0.14);
    osc.connect(g);
    g.connect(compressor);
    if (tileReverbSend) g.connect(tileReverbSend);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  // Hollow anodized aluminum frame rattle & lock latch clink (front door & patio door)
  function playAluminumRattle() {
    const c = ensureContext();
    if (!c || !compressor || muted) return;
    const now = c.currentTime;
    [0, 0.075, 0.15].forEach((off, idx) => {
      const osc = c.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(410 + idx * 75, now + off);
      osc.frequency.exponentialRampToValueAtTime(190, now + off + 0.06);
      const g = c.createGain();
      g.gain.setValueAtTime(0.08 * (1 - idx * 0.22), now + off);
      g.gain.exponentialRampToValueAtTime(0.0002, now + off + 0.07);
      osc.connect(g);
      g.connect(compressor);
      if (tileReverbSend) g.connect(tileReverbSend);
      osc.start(now + off);
      osc.stop(now + off + 0.08);
    });
  }

  // Soft linen/polyester drapery rustle (Sala orange curtain & Cuarto 3 yellow curtain)
  function playCurtainRustle() {
    const c = ensureContext();
    if (!c || !noiseBuf || !compressor || muted) return;
    const now = c.currentTime;
    const n = c.createBufferSource();
    n.buffer = noiseBuf;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1250, now);
    bp.frequency.exponentialRampToValueAtTime(620, now + 0.34);
    bp.Q.setValueAtTime(0.95, now);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.065, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0002, now + 0.36);
    n.connect(bp);
    bp.connect(g);
    g.connect(compressor);
    if (reverbSend) g.connect(reverbSend);
    n.start(now);
    n.stop(now + 0.38);
  }

  // 4-burner gas stove piezo igniter sparks + subtle ignition woof
  function playStoveSpark(igniting = true) {
    const c = ensureContext();
    if (!c || !noiseBuf || !compressor || muted) return;
    const now = c.currentTime;
    const clicks = igniting ? [0, 0.09, 0.18] : [0];
    clicks.forEach((off) => {
      const osc = c.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(2400, now + off);
      const g = c.createGain();
      g.gain.setValueAtTime(0.09, now + off);
      g.gain.exponentialRampToValueAtTime(0.0002, now + off + 0.015);
      osc.connect(g);
      g.connect(compressor);
      osc.start(now + off);
      osc.stop(now + off + 0.02);
    });
    if (igniting) {
      const n = c.createBufferSource();
      n.buffer = noiseBuf;
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(480, now + 0.20);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, now + 0.20);
      g.gain.linearRampToValueAtTime(0.08, now + 0.25);
      g.gain.exponentialRampToValueAtTime(0.0002, now + 0.56);
      n.connect(lp);
      lp.connect(g);
      g.connect(compressor);
      n.start(now + 0.20);
      n.stop(now + 0.58);
    }
  }

  // Realistic toilet flush vortex + cistern refill hiss
  function playToiletFlush() {
    const c = ensureContext();
    if (!c || !noiseBuf || !compressor || muted) return;
    const now = c.currentTime;
    const n = c.createBufferSource();
    n.buffer = noiseBuf;
    n.loop = true;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(920, now);
    bp.frequency.exponentialRampToValueAtTime(340, now + 1.4);
    bp.frequency.linearRampToValueAtTime(1650, now + 2.6);
    bp.Q.setValueAtTime(0.85, now);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.22);
    g.gain.linearRampToValueAtTime(0.09, now + 1.5);
    g.gain.linearRampToValueAtTime(0.04, now + 2.5);
    g.gain.exponentialRampToValueAtTime(0.0002, now + 3.8);
    n.connect(bp);
    bp.connect(g);
    g.connect(compressor);
    if (tileReverbSend) g.connect(tileReverbSend);
    n.start(now);
    n.stop(now + 3.9);
  }

  // Quiet hollow canvas/frame tap for antique sunflowers painting
  function playHollowTap() {
    const c = ensureContext();
    if (!c || !compressor || muted) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(112, now + 0.065);
    const g = c.createGain();
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.0002, now + 0.08);
    osc.connect(g);
    g.connect(compressor);
    if (reverbSend) g.connect(reverbSend);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  // Microwave kitchen beep
  function playMicrowaveBeep() {
    const c = ensureContext();
    if (!c || !compressor || muted) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2040, now);
    const g = c.createGain();
    g.gain.setValueAtTime(0.065, now);
    g.gain.exponentialRampToValueAtTime(0.0002, now + 0.16);
    osc.connect(g);
    g.connect(compressor);
    if (tileReverbSend) g.connect(tileReverbSend);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  function playWaterTankKnock() {
    if (!ensureAudio() || muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.22);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    osc.connect(g);
    g.connect(compressor);
    if (tileReverbSend) g.connect(tileReverbSend);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  function silenceHouseAmbience() {
    updateSpatialAmbience({ active: false });
  }

  function silenceLoops() {
    updateChairRollSound(0);
    setAcAmbience(false);
    setSpeakerMusic(false);
    silenceHouseAmbience();
    releaseAllNotes();
  }

  return {
    unlock,
    setMuted,
    isMuted,
    getVoice,
    setVoice,
    noteOn,
    noteOff,
    setSustain,
    releaseAllNotes,
    playGuitarStrum,
    playLightSwitch,
    playDoorSwing,
    playClosetSlide,
    playFootstep,
    playChairSit,
    playBedRustle,
    playKeyClick,
    playUiBeep,
    playTypingBurst,
    playMouseClick,
    playSmartChime,
    playCeramicClink,
    playGlassTap,
    playRubberTap,
    playHangerClink,
    playCardboardRustle,
    playGamepadBuzz,
    toggleSpeakerMusic,
    setSpeakerMusic,
    isSpeakerMusicPlaying: () => speakerMusicOn,
    getSpeakerPulse,
    updateChairRollSound,
    setAcAmbience,
    updateSpatialAmbience,
    playBathDripSpatial,
    playRockerMotion,
    playFridgeDoor,
    playAluminumRattle,
    playCurtainRustle,
    playStoveSpark,
    playToiletFlush,
    playHollowTap,
    playMicrowaveBeep,
    playWaterTankKnock,
    silenceHouseAmbience,
    getCurrentZoneReverb: () => currentZoneReverb,
    silenceLoops
  };
}
