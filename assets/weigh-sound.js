// The sound of a reason landing, made as it lands: what it is made of sets the
// tones, how hard it fell sets how loud and how bright. Off until a person
// turns it on, because a panel's sound reaches a whole call through one open
// microphone. No files, and nothing plays before a press (autoplay rules).
const MADE = {
  light: { thud: 150, tones: [], noise: 900, long: 0.09, loud: 0.5 },
  medium: { thud: 120, tones: [[1180, 0.1, 0.16], [2730, 0.05, 0.09]], noise: 3200, long: 0.05, loud: 0.6 },
  heavy: { thud: 62, tones: [[312, 0.13, 0.5], [846, 0.08, 0.34], [1610, 0.04, 0.2]], noise: 1700, long: 0.12, loud: 1 }
};

export function createSound() {
  let ctx = null, out = null, hiss = null, on = false, voices = 0;
  function open() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const guard = ctx.createDynamicsCompressor(); guard.threshold.value = -16; guard.ratio.value = 8;
    out = ctx.createGain(); out.gain.value = 0.4; out.connect(guard).connect(ctx.destination);
    hiss = ctx.createBuffer(1, ctx.sampleRate * 0.25, ctx.sampleRate);
    const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i += 1) d[i] = Math.random() * 2 - 1;
  }
  function env(level, long) {
    const g = ctx.createGain(), t = ctx.currentTime;
    g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0001, t + long); g.connect(out); return g;
  }
  function tone(hz, level, long, fall) {
    const o = ctx.createOscillator(), t = ctx.currentTime; o.frequency.setValueAtTime(hz, t);
    if (fall) o.frequency.exponentialRampToValueAtTime(hz * 0.55, t + long);
    o.connect(env(level, long)); o.start(t); o.stop(t + long);
  }
  return {
    get on() { return on; },
    // From a press, so the browser lets it start.
    set(v) { on = !!v; if (on) { if (!ctx) open(); return ctx.resume(); } return ctx ? ctx.suspend() : Promise.resolve(); },
    hit(heft, force) {
      const m = MADE[heft];
      if (!on || !m || !ctx || ctx.state !== 'running' || voices > 5) return false;
      voices += 1; setTimeout(() => { voices -= 1; }, 120);
      const k = force * m.loud, pitch = 1 + (Math.random() - 0.5) * 0.06;
      tone(m.thud * pitch * 1.6, k * 0.9, 0.16, true);
      m.tones.forEach(([hz, level, long]) => tone(hz * pitch, level * k, long * (0.6 + force * 0.6)));
      const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(); n.buffer = hiss;
      f.type = 'lowpass'; f.frequency.value = m.noise * (0.4 + force); n.connect(f).connect(env(k * 0.35, m.long)); n.start();
      return true;
    }
  };
}
