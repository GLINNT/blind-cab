"use strict";
const $ = id => document.getElementById(id), show = id => { for (const s of ["setup", "match", "result"]) $(s).hidden = s !== id; scrollTo(0, 0); };
const LET = "ABCD", MAX = 256;
let ctx, files = [], take = null, amped = null, irs = [], ko = null, heat = null, check = null, heatNo = 0, note = "";

const audio = () => { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); return ctx; };
const isSound = f => /\.(wav|aiff?|flac|ogg|mp3|m4a)$/i.test(f.name) && !f.name.startsWith("._");
const say = t => { $("err").textContent = t; };
const title = n => n.replace(/\.[a-z0-9]+$/i, "");

async function mono(buf) {
  const b = await audio().decodeAudioData(buf), x = new Float32Array(b.length);
  for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] += d[i] / b.numberOfChannels; }
  return x;
}
function buffer(x, fs) { const b = new AudioBuffer({ length: x.length, sampleRate: fs, numberOfChannels: 1 }); b.copyToChannel(x, 0); return b; }
function choose(list) {
  const good = [...list].filter(isSound); files = good.slice(0, MAX); say("");
  $("got").textContent = !files.length ? "No sound files in there. IRs are usually .wav files." : `${files.length} IR${files.length === 1 ? "" : "s"} ready.` + (good.length > MAX ? ` That's the limit, so ${good.length - MAX} were left out.` : files.length === 1 ? " Add at least one more to compare." : "");
  $("start").disabled = files.length < 2;
}

// Two gain stages with filters around them, like a high-gain amp. The clean setting barely clips.
async function amp(x, fs, clean) {
  const o = new OfflineAudioContext(1, x.length, fs), s = new AudioBufferSourceNode(o, { buffer: buffer(x, fs) });
  const f = (type, frequency, gain = 0, Q = 0.7) => new BiquadFilterNode(o, { type, frequency, gain, Q }), vol = gain => new GainNode(o, { gain });
  const clip = (k, lean) => new WaveShaperNode(o, { oversample: "4x", curve: Float32Array.from({ length: 8193 }, (_, i) => Math.tanh((i / 4096 - 1) * k + lean) - Math.tanh(lean)) });
  const chain = clean
    ? [f("highpass", 75), f("lowshelf", 200, 1), f("peaking", 500, -3), f("highshelf", 2200, 5), clip(1.3, 0.1), f("highpass", 40)]
    : [f("highpass", 110), f("peaking", 750, 6, 0.6), vol(0.9), clip(12, 0.2), f("highpass", 90), f("lowpass", 6500), f("peaking", 1500, 2), clip(3.5, -0.12), f("highpass", 45), f("lowshelf", 130, 4), f("peaking", 480, -4, 0.8), f("highshelf", 2800, 4)];
  chain.reduce((a, b) => a.connect(b), s).connect(o.destination); s.start();
  return (await o.startRendering()).getChannelData(0);
}
// Run the riff through one cab. The end of the sound is folded back to the start so the loop has no gap.
async function render(ir, fs) {
  const n = amped.length, o = new OfflineAudioContext(1, n + ir.length, fs), s = new AudioBufferSourceNode(o, { buffer: buffer(amped, fs) }), c = new ConvolverNode(o, { disableNormalization: true, buffer: buffer(ir, fs) });
  s.connect(c).connect(o.destination); s.start();
  const y = (await o.startRendering()).getChannelData(0), out = y.slice(0, n);
  for (let i = 0; i < ir.length; i++) out[i % n] += y[n + i];
  return out;
}

async function begin(demo) {
  const a = audio(); a.resume(); const fs = a.sampleRate, kind = document.querySelector("[name=riff]:checked").value; say("");
  if (kind === "own" && !take) return say("Choose your recording first, or pick one of the riffs.");
  $("start").disabled = $("demo").disabled = true; $("start").textContent = "Loading";
  try {
    irs = []; let bad = 0;
    if (demo) irs = Core.practice(fs).map(c => ({ name: c.name, ir: Core.trim(c.ir, fs) }));
    else for (const f of files) { try { const ir = Core.trim(await mono(await f.arrayBuffer()), fs); if (ir) irs.push({ name: title(f.name), ir }); else bad++; } catch { bad++; } }
    if (irs.length < 2) return say(`Couldn't open enough of those files to compare${bad ? ` (${bad} didn't work)` : ""}.`);
    if (kind === "own") {
      let x; try { x = (await mono(await take.arrayBuffer())).slice(0, fs * 20); } catch { return say("Couldn't open that recording. Try a WAV or MP3."); }
      const p = Core.peak(x); if (x.length < fs || !p) return say("That recording is silent or shorter than a second.");
      x = x.map(v => v / p * 0.9); for (let i = 0; i < 400; i++) { x[i] *= i / 400; x[x.length - 1 - i] *= i / 400; }
      amped = $("amped").checked ? x : await amp(x, fs, false);
    } else { const f = await fetch(`sound/${kind}.flac`); if (!f.ok) throw Error("riff missing"); amped = await amp(await mono(await f.arrayBuffer()), fs, kind === "clean"); }
    ko = new Core.Knockout(irs.length, irs.length > 16 ? 4 : 2); check = null; show("match");
    note = bad ? `${bad} file${bad === 1 ? "" : "s"} couldn't be opened and ${bad === 1 ? "was" : "were"} left out. ` : "";
    await next();
  } catch (e) { console.error(e); show("setup"); say("Something went wrong with the sound. Reload the page and try again."); }
  finally { $("start").textContent = "Start"; $("start").disabled = files.length < 2; $("demo").disabled = false; }
}

function silence() { if (heat) for (const s of heat.src) { try { s.stop(); } catch {} s.disconnect(); } heat = null; }
async function next() {
  silence(); const me = ++heatNo;
  if (!check && ko.done) return finish();
  const ids = check ? check.order : ko.heat, fs = ctx.sampleRate;
  $("ask").textContent = check ? "Pick your favourite again" : ids.length === 2 ? "Which one sounds better?" : "Which one sounds best?";
  $("where").textContent = check ? `Same two cabs, shuffled. Try ${check.n + 1} of 5.` : ko.remaining === 2 ? "The final." : `Round ${ko.s.round}, match ${ko.s.played + 1} of ${ko.heats}. ${ko.remaining} cabs left.`;
  $("same").hidden = !!check; $("undo").disabled = check || !ko.past.length; $("undo").hidden = !!check;
  $("cabs").style.setProperty("--n", ids.length); $("cabs").replaceChildren(...ids.map((_, k) => {
    const d = document.createElement("div"), c = document.createElement("button"), p = document.createElement("button"); d.className = "cab";
    c.className = "cone"; c.textContent = LET[k]; c.setAttribute("aria-label", `Listen to ${LET[k]}`); c.setAttribute("aria-pressed", "false"); c.disabled = true; c.onclick = () => listen(k);
    p.className = "pick"; p.textContent = `Pick ${LET[k]}`; p.disabled = true; p.onclick = () => pick(k); d.append(c, p); return d;
  })); $("stop").disabled = $("same").disabled = true;
  const wet = []; for (const i of ids) wet.push(await render(irs[i].ir, fs)); if (me !== heatNo) return;
  const g = Core.match(wet, fs), at = ctx.currentTime + 0.05; heat = { ids, g, heard: new Set(), now: -1, src: [], gain: [], wet };
  wet.forEach((x, k) => { const s = new AudioBufferSourceNode(ctx, { buffer: buffer(x, fs), loop: true }), v = new GainNode(ctx, { gain: 0 }); s.connect(v).connect(ctx.destination); s.start(at); heat.src.push(s); heat.gain.push(v); });
  document.querySelectorAll(".cone").forEach(c => { c.disabled = false; }); $("stop").disabled = false; listen(0);
}
function listen(k) {
  if (!heat || k >= heat.ids.length) return; const t = ctx.currentTime;
  if (heat.now !== k) heat.gain.forEach((v, i) => { v.gain.cancelScheduledValues(t); v.gain.setValueAtTime(v.gain.value, t); v.gain.linearRampToValueAtTime(i === k ? heat.g[i] : 0, t + 0.02); });
  heat.now = k; heat.heard.add(k); ctx.resume(); $("stop").textContent = "Pause";
  document.querySelectorAll(".cone").forEach((c, i) => c.setAttribute("aria-pressed", String(i === k)));
  const all = heat.heard.size === heat.ids.length; document.querySelectorAll(".pick").forEach(b => { b.disabled = !all; b.title = all ? "" : "Listen to all of them first"; }); $("same").disabled = !all;
  $("hint").textContent = all ? note + "Headphones or good speakers help a lot." : `${note}Tap ${heat.ids.map((_, i) => i).filter(i => !heat.heard.has(i)).map(i => LET[i]).join(", ")} to hear ${heat.ids.length === 2 ? "the other one" : "the rest"}, then pick.`;
}
async function pick(k, unsure = false) {
  if (!heat || heat.heard.size < heat.ids.length) return; const id = heat.ids[k];
  if (check) { check.same += id === check.win; check.order = Core.shuffle(check.order); if (++check.n === 5) { silence(); const c = check; check = null; $("verdict").textContent = `You picked the winner ${c.same} out of 5 times. ${Core.earCheck(c.same)}`; $("check").textContent = "Check again"; return show("result"); } }
  else ko.pick(id, unsure);
  await next();
}
const nth = n => n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
function finish() {
  silence(); const p = ko.places(), ties = p.filter(r => r.place === 2 && r.unsure).length;
  $("win").textContent = irs[ko.winner].name; $("verdict").textContent = ties ? "You couldn't tell the last two apart, so this one won by luck." : `It beat ${irs.length - 1} other${irs.length === 2 ? "" : "s"}.`; $("check").textContent = "Was I just guessing?";
  $("places").replaceChildren(...p.map(r => { const li = document.createElement("li"), b = document.createElement("b"); b.textContent = nth(r.place); li.append(b, irs[r.i].name); return li; })); show("result");
}

$("files").onchange = e => choose(e.target.files); $("dir").onchange = e => choose(e.target.files); if (!("webkitdirectory" in $("dir")) || matchMedia("(pointer:coarse)").matches) $("dirbtn").hidden = true;
$("take").onchange = e => { take = e.target.files[0] || null; if (take) $("takename").textContent = take.name; };
document.querySelectorAll("[name=riff]").forEach(r => { r.onchange = () => { $("own").hidden = r.value !== "own"; }; });
$("start").onclick = () => begin(false); $("demo").onclick = () => begin(true);
$("stop").onclick = () => { if (ctx.state === "running") { ctx.suspend(); $("stop").textContent = "Play"; } else { ctx.resume(); $("stop").textContent = "Pause"; } };
$("same").onclick = () => heat && pick(Math.floor(Math.random() * heat.ids.length), true);
$("undo").onclick = () => { ko.undo(); next(); };
$("check").onclick = () => { const p = ko.places(); check = { win: ko.winner, order: Core.shuffle([p[0].i, p[1].i]), n: 0, same: 0 }; show("match"); next(); };
$("again").onclick = () => { silence(); show("setup"); };
$("save").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([ko.places().map(r => `${nth(r.place)}\t${irs[r.i].name}`).join("\n") + "\n"], { type: "text/plain" })); a.download = "blind-cab-results.txt"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
const entries = async e => e.isFile ? [await new Promise((ok, no) => e.file(ok, no))] : (async () => { const r = e.createReader(), out = []; for (;;) { const l = await new Promise((ok, no) => r.readEntries(ok, no)); if (!l.length) return out; for (const x of l) out.push(...await entries(x)); if (out.length > 5000) return out; } })();
addEventListener("dragover", e => { e.preventDefault(); $("drop").classList.add("over"); });
addEventListener("dragleave", e => { if (!e.relatedTarget) $("drop").classList.remove("over"); });
addEventListener("drop", async e => { e.preventDefault(); $("drop").classList.remove("over"); if ($("setup").hidden) return; const it = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean); try { choose(it.length ? (await Promise.all(it.map(entries))).flat() : e.dataTransfer.files); } catch { say("Couldn't read that folder. Use the buttons instead."); } });
addEventListener("keydown", e => { if ($("match").hidden || e.ctrlKey || e.metaKey || e.altKey) return; const k = "abcd".indexOf(e.key.toLowerCase()), d = "1234".indexOf(e.key), i = k >= 0 ? k : d; if (i >= 0) listen(i); else if (e.key === "ArrowRight" || e.key === "ArrowLeft") { if (heat) { const n = heat.ids.length; listen((heat.now + (e.key === "ArrowRight" ? 1 : n - 1)) % n); } } });
