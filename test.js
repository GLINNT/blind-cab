const { test } = require("node:test"), assert = require("node:assert"), C = require("./core.js");
const seed = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
const sine = (hz, fs, db, sec = 3) => Float32Array.from({ length: fs * sec }, (_, i) => 10 ** (db / 20) * Math.sin(2 * Math.PI * hz * i / fs));
test("loudness matches the standard's reference tone", () => {
  for (const fs of [44100, 48000, 96000]) { assert(Math.abs(C.loudness(sine(997, fs, 0), fs) + 3.01) < 0.05); assert(Math.abs(C.loudness(sine(997, fs, -20), fs) + 23.01) < 0.05); }
  assert.equal(C.loudness(new Float32Array(48000), 48000), -Infinity);
});
test("matched sounds are equally loud and never clip", () => {
  const l = [sine(100, 48000, -1), sine(1000, 48000, -30), sine(4000, 48000, -12)], g = C.match(l, 48000), out = l.map((x, i) => x.map(v => v * g[i])), lu = out.map(x => C.loudness(x, 48000));
  assert(Math.max(...lu) - Math.min(...lu) < 0.05); assert(out.every(x => C.peak(x) <= 0.951)); assert.deepEqual(C.match([new Float32Array(48000)], 48000), [0]);
});
test("silence before the sound is removed", () => {
  const x = new Float32Array(96000); x[5000] = 1; x[5001] = -0.5; const y = C.trim(x, 48000);
  assert.equal(y.indexOf(1), 8); assert.equal(y.length, 48000); assert.equal(C.trim(new Float32Array(100), 48000), null);
});
test("the best one always wins, and everyone gets one place", () => {
  for (const by of [2, 4]) for (let n = 2; n <= 200; n++) {
    const k = new C.Knockout(n, by, seed(n * 7 + by)); let heats = 0;
    while (!k.done) { const h = k.heat; assert(h.length >= 2 && h.length <= by); if (k.remaining === 2) assert.equal(h.length, 2); const before = k.heats; k.pick(Math.min(...h)); heats++; assert(before >= 1); }
    assert.equal(k.winner, 0); const p = k.places(); assert.equal(p.length, n); assert.equal(new Set(p.map(r => r.i)).size, n); assert.equal(p[0].i, 0); assert.equal(p[1].place, 2); if (n > 2) assert(p[2].place > 2);
    if (by === 2) assert.equal(heats, n - 1); else assert(heats <= Math.ceil(n / 3) + 4, `${n}: ${heats}`);
  }
});
test("undo goes back one choice", () => {
  const k = new C.Knockout(9, 2, seed(5)), first = [...k.heat]; k.pick(first[0]); k.pick(k.heat[1]); k.undo(); k.undo(); assert.deepEqual(k.heat, first); assert.equal(k.places().length, 0); k.undo();
});
test("match count shown is right", () => { const k = new C.Knockout(10, 2, seed(3)); let n = 0; const total = k.heats; while (k.s.round === 1) { assert.equal(k.heats, total); k.pick(k.heat[0]); n++; } assert.equal(n, total); });
test("riffs and practice cabs are usable sound", () => {
  for (const clean of [true, false]) { const r = C.riff(48000, clean, seed(9)); assert.equal(r.length, 384000); assert(r.every(Number.isFinite)); assert(C.loudness(r, 48000) > -35); }
  for (const c of C.practice(44100)) { assert(c.ir.every(Number.isFinite)); assert(C.peak(c.ir) > 0.001); assert(Math.abs(c.ir.at(-1)) < 1e-3); }
});
