// =============================================================================
// INTERACTIVE AUDIO ENGINE (100% Native Web Audio API — Zero External Assets)
// - Polyphonic 61-key Piano / Rhodes / Prophet-Synth / Organ + Room Reverb
// - Acoustic Guitar Strum Voicings
// - Procedural Tactile Foley: Switch, Door, Closet Rails, Rolling Chair Casters,
//   Material-Aware Footsteps, Bed Linen, Mechanical Keyboard, PC/TV, Mabe AC
// =============================================================================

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

  function silenceLoops() {
    updateChairRollSound(0);
    setAcAmbience(false);
    setSpeakerMusic(false);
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
    silenceLoops
  };
}
