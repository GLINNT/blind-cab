"use strict";
// Sums, loudness and the knockout. No page or sound card needed, so it can be tested on its own.
(function (root) {
  function biquad(type, f, fs, q = 0.707, db = 0) {
    const w = 2 * Math.PI * f / fs, c = Math.cos(w), al = Math.sin(w) / (2 * q), A = 10 ** (db / 40);
    let b, a;
    if (type === "lp") { b = [(1 - c) / 2, 1 - c, (1 - c) / 2]; a = [1 + al, -2 * c, 1 - al]; }
    else if (type === "hp") { b = [(1 + c) / 2, -1 - c, (1 + c) / 2]; a = [1 + al, -2 * c, 1 - al]; }
    else { b = [1 + al * A, -2 * c, 1 - al * A]; a = [1 + al / A, -2 * c, 1 - al / A]; }
    return [...b.map(x => x / a[0]), a[1] / a[0], a[2] / a[0]];
  }
  function run(x, [b0, b1, b2, a1, a2]) {
    const y = new Float32Array(x.length); let z1 = 0, z2 = 0;
    for (let i = 0; i < x.length; i++) { const v = x[i], o = b0 * v + z1; z1 = b1 * v - a1 * o + z2; z2 = b2 * v - a2 * o; y[i] = o; }
    return y;
  }
  // ITU-R BS.1770 loudness of one channel, in LUFS
  function loudness(x, fs) {
    let k = Math.tan(Math.PI * 1681.974450955533 / fs), q = 0.7071752369554196, vh = 10 ** (3.999843853973347 / 20), vb = vh ** 0.4996667741545416, a0 = 1 + k / q + k * k;
    let y = run(x, [(vh + vb * k / q + k * k) / a0, 2 * (k * k - vh) / a0, (vh - vb * k / q + k * k) / a0, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0]);
    k = Math.tan(Math.PI * 38.13547087602444 / fs); q = 0.5003270373238773; a0 = 1 + k / q + k * k;
    y = run(y, [1, -2, 1, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0]);
    const n = Math.min(y.length, Math.round(fs * 0.4)), hop = Math.max(1, Math.round(n / 4)), e = [];
    for (let s = 0; s + n <= y.length; s += hop) { let t = 0; for (let i = s; i < s + n; i++) t += y[i] * y[i]; e.push(t / n); }
    const lu = m => -0.691 + 10 * Math.log10(m), mean = a => a.reduce((p, c) => p + c, 0) / a.length;
    let g = e.filter(m => lu(m) > -70); if (!g.length) return -Infinity;
    const gate = lu(mean(g)) - 10; g = g.filter(m => lu(m) > gate); return lu(mean(g));
  }
  const peak = x => { let p = 0; for (const v of x) { const a = v < 0 ? -v : v; if (a > p) p = a; } return p; };
  // Volume for each sound so they're equally loud and none of them clips
  function match(list, fs, target = -18) {
    const g = list.map(x => { const l = loudness(x, fs); return Number.isFinite(l) ? 10 ** ((target - l) / 20) : 0; });
    const top = Math.max(...list.map((x, i) => peak(x) * g[i])), cut = top > 0.95 ? 0.95 / top : 1;
    return g.map(v => v * cut);
  }
  // Drop the silence before the sound starts, so timing can't give a cab away, and keep one second at most
  function trim(x, fs) {
    const t = peak(x) * 0.02; let s = 0; if (!t) return null;
    while (Math.abs(x[s]) < t) s++;
    s = Math.max(0, s - 8); const y = x.slice(s, s + fs), f = Math.min(256, y.length >> 2);
    if (s + fs < x.length) for (let i = 0; i < f; i++) y[y.length - 1 - i] *= i / f;
    return y;
  }
  const shuffle = (a, rnd = Math.random) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // A knockout. With by = 4, early rounds play four at a time. The last four always play in pairs.
  class Knockout {
    constructor(n, by = 2, rnd = Math.random) { this.rnd = rnd; this.by = by; this.past = []; this.s = { round: 1, left: shuffle([...Array(n).keys()], rnd), on: [], out: [], played: 0, start: n }; this.bye(); }
    get size() { return this.by === 4 && this.s.start > 4 ? 4 : 2; }
    get heat() { return this.s.left.slice(0, this.size); }
    get done() { return this.s.left.length + this.s.on.length === 1; }
    get winner() { return this.done ? [...this.s.left, ...this.s.on][0] : null; }
    get remaining() { return this.s.left.length + this.s.on.length; }
    get heats() { return this.s.played + Math.ceil(this.s.left.length / this.size) - (this.s.left.length % this.size === 1 ? 1 : 0); }
    bye() {
      const s = this.s;
      if (s.left.length === 1) s.on.push(s.left.pop());
      if (!s.left.length && s.on.length > 1) { s.left = shuffle(s.on, this.rnd); s.on = []; s.start = s.left.length; s.round++; s.played = 0; this.bye(); }
    }
    pick(i, unsure = false) {
      const h = this.heat; if (this.done || !h.includes(i)) return;
      this.past.push(structuredClone(this.s)); const s = this.s;
      s.left = s.left.slice(h.length); s.on.push(i); s.played++;
      for (const x of h) if (x !== i) s.out.push({ i: x, round: s.round, to: i, unsure });
      this.bye();
    }
    undo() { if (this.past.length) this.s = this.past.pop(); }
    // Best first. Cabs knocked out in the same round share a place.
    places() {
      const rows = this.done ? [{ i: this.winner, place: 1 }] : [], rounds = [...new Set(this.s.out.map(o => o.round))].sort((a, b) => b - a);
      for (const r of rounds) { const place = rows.length + 1; for (const o of this.s.out.filter(o => o.round === r)) rows.push({ i: o.i, place, unsure: o.unsure }); }
      return rows;
    }
  }
  function earCheck(same, of = 5) {
    if (same === of) return "You're really hearing it. Go with the winner.";
    if (same === of - 1) return "You can probably hear it, but it's close.";
    return "You couldn't reliably tell them apart. Use either one and go play.";
  }

  // A made-up riff (plucked strings), so there's something to listen to straight away
  function riff(fs, clean, rnd = Math.random) {
    const beat = 0.25, n = Math.round(fs * 8), out = new Float32Array(n);
    const pluck = (hz, at, len, mute, vol) => {
      const p = fs / hz, N = Math.floor(p), fr = p - N, d = new Float32Array(N + 1); let last = 0;
      for (let i = 0; i <= N; i++) { const w = rnd() * 2 - 1; last = last * 0.45 + w * 0.55; d[i] = last; }
      let k = 0, lp = 0; const a = Math.round(at * fs), L = Math.round(len * fs), keep = mute ? 0.965 : 0.9975, rel = Math.round(0.012 * fs);
      for (let i = 0; i < L; i++) {
        const c = d[k], nx = d[(k + 1) % (N + 1)], v = c + (nx - c) * (1 - fr); lp = lp * (mute ? 0.55 : 0.28) + v * (mute ? 0.45 : 0.72);
        d[k] = lp * keep; k = (k + 1) % (N + 1); out[(a + i) % n] += v * vol * Math.min(1, (L - i) / rel);
      }
    };
    const f = s => 82.407 * 2 ** (s / 12);
    if (clean) {
      const ch = [[0, 7, 12, 15, 19, 24], [0, 8, 12, 15, 20, 24], [3, 10, 15, 19, 22, 27], [0, 10, 14, 17, 22, 26]];
      ch.forEach((c, b) => { for (let i = 0; i < 8; i++) pluck(f(c[[0, 2, 3, 4, 5, 4, 3, 2][i]]), b * 2 + i * beat, 1.1, false, 0.32); });
    } else {
      const bars = [[0, 1, 1, 0, 1, 1, 3, 5], [0, 1, 1, 0, 1, 1, 7, 6], [0, 1, 1, 0, 1, 1, 3, 5], [8, -1, -1, 7, -1, -1, 3, 2]];
      bars.forEach((r, b) => r.forEach((s, i) => {
        if (s === -1) return; const mute = s === 1 || (s === 0 && i), at = b * 2 + i * beat, len = mute ? 0.2 : b === 3 && i < 4 ? 0.72 : 0.24, root = mute ? 0 : s;
        pluck(f(root), at, len, mute, 0.4); pluck(f(root + 7), at + 0.004, len, mute, 0.34); if (!mute) pluck(f(root + 12), at + 0.007, len, false, 0.24);
      }));
    }
    const p = peak(out); return out.map(v => v / p * 0.9);
  }
  // Made-up practice cabs: name, low cut, thump, mid, bite, high cut
  const CABS = [
    ["Practice cab 1: dark and thick", 70, [110, 1.3, 6], [420, 1, 1], [2300, 1.2, 4], 3600],
    ["Practice cab 2: bright and tight", 105, [140, 1.4, 3], [500, 1, -4], [3400, 1.1, 8], 5600],
    ["Practice cab 3: scooped", 75, [100, 1.2, 7], [600, 0.8, -8], [3000, 1.2, 7], 5000],
    ["Practice cab 4: honky", 110, [180, 1, 3], [850, 1.1, 7], [2500, 1.4, 4], 4300],
    ["Practice cab 5: small combo", 135, [200, 1.2, 4], [1100, 1, 4], [2900, 1, 5], 4800],
    ["Practice cab 6: balanced", 85, [120, 1.2, 4], [500, 0.9, -2], [2700, 1, 6], 4900],
    ["Practice cab 7: fizzy", 90, [120, 1.2, 4], [550, 0.9, -3], [4200, 1.3, 9], 7000],
    ["Practice cab 8: off to the side", 80, [115, 1.1, 5], [380, 1, 3], [1900, 1.1, 3], 3000],
  ];
  function practice(fs) {
    return CABS.map(([name, hp, a, b, c, lp]) => {
      let x = new Float32Array(Math.round(fs * 0.12)); x[0] = 1;
      for (const q of [biquad("hp", hp, fs, 0.9), biquad("pk", a[0], fs, a[1], a[2]), biquad("pk", b[0], fs, b[1], b[2]), biquad("pk", c[0], fs, c[1], c[2]), biquad("lp", lp, fs, 0.75), biquad("lp", lp * 1.15, fs, 0.6)]) x = run(x, q);
      return { name, ir: x };
    });
  }
  const api = { loudness, match, trim, peak, shuffle, Knockout, earCheck, riff, practice };
  if (typeof module !== "undefined") module.exports = api; else root.Core = api;
})(typeof self !== "undefined" ? self : this);
