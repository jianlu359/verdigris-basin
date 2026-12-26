// Procedural WebAudio acoustic synthesizer: pentatonic wind-harp chimes,
// expanding echo pings, footsteps, and sail-rig wind breeze. No external audio files.

const PENTATONIC = [220, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];

export function createAcousticSynth() {
  let ctx = null;
  let muted = false;
  let master = null;

  function unlock() {
    if (muted) return null;
    if (!ctx && typeof AudioContext !== 'undefined') {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.24;
      master.connect(ctx.destination);
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playEchoPing(pitchIndex = 4) {
    const c = unlock();
    if (!c || !master) return;
    const now = c.currentTime;
    const baseFreq = PENTATONIC[pitchIndex % PENTATONIC.length];

    const osc = c.createOscillator();
    const osc2 = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq * 0.5, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.5, now + 0.24);
    osc.frequency.exponentialRampToValueAtTime(baseFreq, now + 1.15);
    osc2.frequency.setValueAtTime(baseFreq * 2, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.45, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.6);

    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 1.65);
    osc2.stop(now + 1.65);
  }

  function playHarpChord() {
    const c = unlock();
    if (!c || !master) return;
    const now = c.currentTime;
    [0, 2, 4, 6].forEach((idx, i) => {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(PENTATONIC[idx], now + i * 0.09);
      gain.gain.setValueAtTime(0.001, now + i * 0.09);
      gain.gain.linearRampToValueAtTime(0.28, now + i * 0.09 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 1.9);
      osc.connect(gain);
      gain.connect(master);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 2.0);
    });
  }

  function playClick() {
    const c = unlock();
    if (!c || !master) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(540, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.06);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  function toggleMute() {
    muted = !muted;
    if (master && ctx) master.gain.value = muted ? 0 : 0.24;
    return muted;
  }

  return { unlock, playEchoPing, playHarpChord, playClick, toggleMute, isMuted: () => muted };
}
