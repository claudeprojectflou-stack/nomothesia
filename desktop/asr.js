'use strict';
// Αναγνώριση ελληνικής ομιλίας στον υπολογιστή, για την αναζήτηση με φωνή του προγράμματος.
// Ούτε τα Windows ούτε το Electron αναγνωρίζουν ελληνικά, οπότε ακούει ένα ελληνικό Whisper small
// (Apache-2.0) σε ONNX 8 bit, με το onnxruntime-node. Τίποτα δεν φεύγει από τον υπολογιστή.
//
// Η επεξεργασία του ήχου ακολουθεί το WhisperFeatureExtractor: 30 δευτερόλεπτα στα 16 kHz, STFT με
// παράθυρο Hann 400 δειγμάτων και βήμα 160, 80 φίλτρα mel, log10, και την ίδια κανονικοποίηση.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Whisper's own list of tokens that are never speech (quotes, brackets, music notes…)
const NON_SPEECH = [1, 2, 7, 8, 9, 10, 14, 25, 26, 27, 28, 29, 31, 58, 59, 60, 61, 62, 63, 90, 91, 92, 93, 359, 503, 522, 542, 873, 893,
  902, 918, 922, 931, 1350, 1853, 1982, 2460, 2627, 3246, 3253, 3268, 3536, 3846, 3961, 4183, 4667, 6585, 6647, 7273, 9061, 9383, 10428,
  10929, 11938, 12033, 12331, 12562, 13793, 14157, 14635, 15265, 15618, 16553, 16604, 18362, 18956, 20075, 21675, 22520, 26130, 26161,
  26435, 28279, 29464, 31650, 32302, 32470, 36865, 42863, 47425, 49870, 50254];

// GPT-2 byte-level BPE: every byte is written as one printable character in the vocabulary
function byteDecoder() {
  const bs = [];
  for (let b = 33; b <= 126; b++) bs.push(b);
  for (let b = 161; b <= 172; b++) bs.push(b);
  for (let b = 174; b <= 255; b++) bs.push(b);
  const cs = bs.slice();
  let n = 0;
  for (let b = 0; b < 256; b++) if (!bs.includes(b)) { bs.push(b); cs.push(256 + n++); }
  const m = new Map();
  bs.forEach((b, i) => m.set(String.fromCodePoint(cs[i]), b));
  return m;
}

function features(pcm, cfg, mel, tab) {
  const N = cfg.n_fft, hop = cfg.hop_length, F = N / 2 + 1, M = cfg.n_mels, T = cfg.nb_max_frames, pad = N / 2;
  const x = new Float32Array(cfg.n_samples);
  x.set(pcm.length > x.length ? pcm.subarray(0, x.length) : pcm);
  const L = x.length;
  // centred frames with reflect padding, as numpy/torch do
  const at = i => x[i < 0 ? -i : i >= L ? 2 * (L - 1) - i : i];
  const used = Math.min(T, Math.ceil((pad + pcm.length) / hop) + 1);   // frames after the speech are silence
  const out = new Float32Array(M * T);
  const fr = new Float32Array(N), pw = new Float64Array(F);
  let max = -Infinity;
  for (let t = 0; t < T; t++) {
    if (t < used) {
      const s = t * hop - pad;
      for (let n = 0; n < N; n++) fr[n] = at(s + n) * tab.win[n];
      for (let k = 0; k < F; k++) {
        let re = 0, im = 0;
        const o = k * N;
        for (let n = 0; n < N; n++) { re += fr[n] * tab.cos[o + n]; im -= fr[n] * tab.sin[o + n]; }
        pw[k] = re * re + im * im;
      }
    } else pw.fill(0);
    for (let m = 0; m < M; m++) {
      let v = 0;
      for (let k = 0; k < F; k++) v += pw[k] * mel[k * M + m];
      const l = Math.log10(Math.max(v, 1e-10));
      out[m * T + t] = l;
      if (l > max) max = l;
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i], max - 8) + 4) / 4;
  return out;
}

function tables(N) {
  const F = N / 2 + 1, cos = new Float32Array(F * N), sin = new Float32Array(F * N), win = new Float32Array(N);
  for (let n = 0; n < N; n++) win[n] = 0.5 - 0.5 * Math.cos(2 * Math.PI * n / N);   // periodic Hann
  for (let k = 0; k < F; k++) {
    for (let n = 0; n < N; n++) {
      const a = 2 * Math.PI * ((k * n) % N) / N;
      cos[k * N + n] = Math.cos(a);
      sin[k * N + n] = Math.sin(a);
    }
  }
  return { cos, sin, win };
}

class Whisper {
  constructor(dir, ort) {
    this.dir = dir;
    this.ort = ort || null;
    this.ready = null;
    this.busy = Promise.resolve();
  }

  load() {
    if (!this.ready) {
      this.ready = (async () => {
        const ort = this.ort || require('onnxruntime-node');
        const read = f => fs.readFileSync(path.join(this.dir, f));
        const cfg = JSON.parse(read('voice-config.json'));
        const tokens = JSON.parse(read('voice-tokens.json'));
        const mb = read('voice-mel.bin');
        const mel = new Float32Array(mb.buffer.slice(mb.byteOffset, mb.byteOffset + mb.byteLength));
        const threads = Math.max(1, Math.min(8, (os.availableParallelism ? os.availableParallelism() : os.cpus().length) - 1));
        const opt = { executionProviders: ['cpu'], graphOptimizationLevel: 'all', intraOpNumThreads: threads };
        const enc = await ort.InferenceSession.create(path.join(this.dir, 'voice-encoder.onnx'), opt);
        const dec = await ort.InferenceSession.create(path.join(this.dir, 'voice-decoder.onnx'), opt);
        return { ort, cfg, tokens, mel, enc, dec, tab: tables(cfg.n_fft), bytes: byteDecoder() };
      })();
      this.ready.catch(() => { this.ready = null; });
    }
    return this.ready;
  }

  // pcm: Float32Array, mono, 16 kHz. Returns the text, or '' when nothing was understood.
  transcribe(pcm, opts = {}) {
    const run = this.busy.then(() => this._transcribe(pcm, opts));
    this.busy = run.catch(() => {});
    return run;
  }

  async _transcribe(pcm, opts) {
    const m = await this.load();
    const { ort, cfg } = m;
    const t0 = Date.now();
    const feats = features(pcm, cfg, m.mel, m.tab);
    const t1 = Date.now();
    const h = (await m.enc.run({ [cfg.encoder_inputs[0]]: new ort.Tensor('float32', feats, [1, cfg.n_mels, cfg.nb_max_frames]) }))[cfg.encoder_outputs[0]];
    const t2 = Date.now();
    const L = cfg.layers, H = cfg.heads, Dh = cfg.d_model / cfg.heads, V = cfg.vocab_size, eot = cfg.eot;
    const banned = new Uint8Array(V);
    for (const i of opts.suppress || (cfg.suppress && cfg.suppress.length ? cfg.suppress : NON_SPEECH)) if (i < V) banned[i] = 1;
    for (let i = eot + 1; i < V; i++) banned[i] = 1;     // languages, tasks, timestamps: never in the text
    const empty = new ort.Tensor('float32', new Float32Array(0), [1, H, 0, Dh]);
    const past = {};
    for (let i = 0; i < L; i++) for (const k of ['decoder', 'encoder']) for (const v of ['key', 'value']) past[`past_key_values.${i}.${k}.${v}`] = empty;
    const ids = [];
    let input = cfg.prompt.slice(), first = true;
    const max = Math.min(opts.maxTokens || cfg.max_new_tokens || 96, 200);
    for (let step = 0; step < max; step++) {
      const feed = {
        input_ids: new ort.Tensor('int64', BigInt64Array.from(input.map(BigInt)), [1, input.length]),
        encoder_hidden_states: h,
        use_cache_branch: new ort.Tensor('bool', new Uint8Array([first ? 0 : 1]), [1]),
        ...past
      };
      const r = await m.dec.run(feed);
      const lg = r.logits, seq = lg.dims[1], base = (seq - 1) * V, d = lg.data;
      let best = -1, bv = -Infinity;
      for (let i = 0; i < V; i++) {
        if (banned[i] || (first && cfg.begin_suppress.includes(i))) continue;
        const v = d[base + i];
        if (v > bv) { bv = v; best = i; }
      }
      for (let i = 0; i < L; i++) {
        for (const v of ['key', 'value']) {
          past[`past_key_values.${i}.decoder.${v}`] = r[`present.${i}.decoder.${v}`];
          if (first) past[`past_key_values.${i}.encoder.${v}`] = r[`present.${i}.encoder.${v}`];
        }
      }
      if (best === eot || best < 0) break;
      ids.push(best);
      // the same token over and over: the model is stuck
      if (ids.length >= 8 && ids.slice(-8).every(x => x === best)) break;
      first = false;
      input = [best];
    }
    const text = this.decode(m, ids);
    if (opts.timing) opts.timing({ features: t1 - t0, encoder: t2 - t1, decoder: Date.now() - t2, tokens: ids.length });
    return opts.ids ? { text, ids } : text;
  }

  decode(m, ids) {
    const bytes = [];
    for (const id of ids) {
      if (id >= m.cfg.eot) continue;
      for (const ch of m.tokens[id] || '') { const b = m.bytes.get(ch); if (b !== undefined) bytes.push(b); }
    }
    return Buffer.from(bytes).toString('utf8').replace(/\s+/g, ' ').trim();
  }
}

module.exports = { Whisper, features, tables };
