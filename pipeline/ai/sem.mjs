// Αναζήτηση με νόημα στη συσκευή.
// Το μοντέλο multilingual-e5-small (κομμένο για ελληνικά, βλ. pipeline/ai/trim_model.py) τρέχει τοπικά με
// ONNX Runtime Web· τίποτα δεν φεύγει από τη συσκευή. Τα διανύσματα των άρθρων τα φτιάχνει το pipeline/ai/embed.py
// με το ίδιο μοντέλο.
import * as ort from './lib/ort.wasm.bundle.min.mjs';
import { Tokenizer } from './lib/tokenizers.min.mjs';

// fetch with progress: onBytes(n) for every chunk that arrives
export async function fetchBytes(url, onBytes) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  if (!r.body || !r.body.getReader) { const b = new Uint8Array(await r.arrayBuffer()); if (onBytes) onBytes(b.length); return b; }
  const rd = r.body.getReader(), parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    parts.push(value); n += value.length;
    if (onBytes) onBytes(value.length);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export class Engine {
  // emb: the "emb" part of the data manifest; base: the page's URL; onBytes: download progress
  static async load(emb, base, onBytes) {
    const at = p => new URL(p, base).href;
    const [wasm, model, tj, tc] = await Promise.all([
      fetchBytes(at(emb.lib + 'ort-wasm-simd-threaded.wasm'), onBytes),
      fetchBytes(at(emb.path + 'model_quantized.onnx'), onBytes),
      fetchBytes(at(emb.path + 'tokenizer.json'), onBytes),
      fetchBytes(at(emb.path + 'tokenizer_config.json'), onBytes)
    ]);
    ort.env.wasm.wasmBinary = wasm;
    ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
    ort.env.wasm.proxy = false;
    const dec = new TextDecoder();
    const tok = new Tokenizer(JSON.parse(dec.decode(tj)), JSON.parse(dec.decode(tc)));
    const sess = await ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    return new Engine(tok, sess, emb.dim);
  }
  constructor(tok, sess, dim) { this.tok = tok; this.sess = sess; this.dim = dim; this.busy = Promise.resolve(); }

  // a question -> unit vector (e5 wants the "query: " prefix for questions, "passage: " for the texts)
  embed(text) {
    const run = async () => {
      let ids = this.tok.encode('query: ' + text).ids;
      if (ids.length > 256) ids = ids.slice(0, 255).concat(ids[ids.length - 1]);
      const n = ids.length;
      const t = a => new ort.Tensor('int64', BigInt64Array.from(a, x => BigInt(x)), [1, n]);
      const out = await this.sess.run({ input_ids: t(ids), attention_mask: t(ids.map(() => 1)), token_type_ids: t(ids.map(() => 0)) });
      const h = out.last_hidden_state.data, d = this.dim, v = new Float32Array(d);
      for (let i = 0; i < n; i++) for (let j = 0; j < d; j++) v[j] += h[i * d + j];
      let s = 0;
      for (let j = 0; j < d; j++) s += v[j] * v[j];
      s = Math.sqrt(s) || 1;
      for (let j = 0; j < d; j++) v[j] /= s;
      return v;
    };
    // one question at a time: the session is not re-entrant
    const p = this.busy.then(run, run);
    this.busy = p.catch(() => {});
    return p;
  }
}

// "NEV1", u32 dim, u32 n, u32 row[n], f32 scale[n], i8 vec[n*dim]
export function parseVectors(bytes) {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const dv = new DataView(buf);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== 'NEV1') throw new Error('άγνωστη μορφή διανυσμάτων');
  const dim = dv.getUint32(4, true), n = dv.getUint32(8, true);
  return { dim, n, rows: new Uint32Array(buf, 12, n), scale: new Float32Array(buf, 12 + 4 * n, n), vec: new Int8Array(buf, 12 + 8 * n, n * dim) };
}

// cosine similarity of q with every vector of V
export function score(q, V) {
  const { n, dim, vec, scale } = V, out = new Float32Array(n);
  for (let i = 0, o = 0; i < n; i++, o += dim) {
    let s = 0;
    for (let j = 0; j < dim; j += 4) s += q[j] * vec[o + j] + q[j + 1] * vec[o + j + 1] + q[j + 2] * vec[o + j + 2] + q[j + 3] * vec[o + j + 3];
    out[i] = s * scale[i];
  }
  return out;
}
