"""Search by meaning ("αναζήτηση με νόημα"): vectors for every article and every ΦΕΚ title.

Usage: python3 -I embed.py <site_dir> <model_dir> <libs_dir> [--cache FILE] [--cache-out FILE] [--only t-L-1,t-F-1]

<site_dir>   the site that build_all.sh made (index.html, v3/)
<model_dir>  the trimmed model (trim_model.py): model_quantized.onnx, tokenizer.json, ...
<libs_dir>   node_modules of pipeline/ai (npm ci): onnxruntime-web and @huggingface/tokenizers

Each article becomes up to MAX_CHUNKS passages of ~WINDOW tokens ("passage: <law> · <article> <heading>. <text>"),
each ΦΕΚ title one passage. They are embedded with the same ONNX model that the page runs on the device for the
question, so both sides speak the same language. Vectors are L2-normalised and stored as int8 with one scale each.

Writes, inside <site_dir>:
  v3/e-<name>.bin    for every v3/t-<name>.json: "NEV1", u32 dim, u32 n, u32 row[n], f32 scale[n], i8 vec[n*dim]
                     (row = the article's position in the t-file; an article can have several rows)
  v3/e-catalog.bin   the same for the titles (row = position in the catalog)
  ai/<model>/        the model files the page loads
  ai/lib/            ONNX Runtime Web, tokenizers.js and the page's engine (sem.mjs)
and adds "emb" to v3/manifest-3.json.

--cache / --cache-out: vectors already computed in an earlier build ("NEC1", u32 dim, u32 n, then n times
sha1[20] + f32 scale + i8[dim]); only new or changed passages are embedded again. The output cache holds exactly
the passages of this build.
"""
import argparse
import glob
import hashlib
import json
import os
import re
import shutil
import struct
import sys
import time

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

MODEL_NAME = "e5s-el-1"  # change it whenever the model or the passage format changes
WINDOW = 200             # body tokens per passage
MAX_CHUNKS = 4           # passages per article (the first 800 tokens; keyword search covers the rest)
HEAD_TOKENS = 48         # law + article heading
TITLE_TOKENS = 160
BATCH = 32
KIND = {"N": "ν.", "PD": "π.δ.", "PNP": "ΠΝΠ", "AP": "Απόφαση", "PYS": "Πράξη Υπουργικού Συμβουλίου", "KAN": "Κανονισμός",
        "DS": "Διόρθωση σφαλμάτων", "CODE": "Κώδικας"}

ap = argparse.ArgumentParser()
ap.add_argument("site")
ap.add_argument("model")
ap.add_argument("libs")
ap.add_argument("--cache")
ap.add_argument("--cache-out")
ap.add_argument("--only", help="comma separated t-file names, for tests")
args = ap.parse_args()

HERE = os.path.dirname(os.path.abspath(__file__))
v3 = os.path.join(args.site, "v3")
tok = Tokenizer.from_file(os.path.join(args.model, "tokenizer.json"))
if not hasattr(tok, "encode_batch"):
    sys.exit("embed.py needs tokenizers 0.x (pip install 'tokenizers<1'): version 1.0 changed the API")
tok.no_padding()
tok.no_truncation()
so = ort.SessionOptions()
so.intra_op_num_threads = os.cpu_count() or 2
sess = ort.InferenceSession(os.path.join(args.model, "model_quantized.onnx"), so, providers=["CPUExecutionProvider"])
DIM = sess.get_outputs()[0].shape[-1]


def tidy(s):
    return re.sub(r"\s+", " ", re.sub(r"\s*[.…]{4,}\s*", " … ", s or "")).strip()


def short(s, n=90):
    s = tidy(s)
    if len(s) <= n:
        return s
    cut = s.rfind(" ", 0, n)
    return s[:cut if cut > 40 else n] + "…"


def law_label(r):
    k, no, f = r[1], r[2], r[4] or ""
    m = re.search(r"/(\d{4})\s*$", f)
    year = m.group(1) if m else (r[3] or "")[:4]
    if k == "CODE":
        return re.sub(r" — ενοποιημένο κείμενο$", "", tidy(r[5]))
    if k in ("N", "PD") and no:
        return f"{KIND[k]} {no}/{year}"
    return KIND.get(k, "ΦΕΚ")


def cut_tokens(text, n):
    """the longest prefix of text that is at most n tokens"""
    e = tok.encode(text, add_special_tokens=False)
    if len(e.ids) <= n:
        return text
    return text[:e.offsets[n - 1][1]]


catalog = json.load(open(os.path.join(v3, "catalog-3.json"), encoding="utf-8"))
tfiles = sorted(glob.glob(os.path.join(v3, "t-*.json")))
if args.only:
    want = set(args.only.split(","))
    tfiles = [p for p in tfiles if os.path.basename(p)[:-5] in want]

# ---------------------------------------------------------------- passages
jobs = []  # (out_name, rows list, passages list)
n_art = 0
for p in tfiles:
    recs = json.load(open(p, encoding="utf-8"))
    rows, texts = [], []
    heads = []
    for r in recs:
        doc = catalog[r[0]]
        law = law_label(doc)
        heads.append(cut_tokens(f"{law} {short(doc[5]) if doc[1] != 'CODE' else ''}".strip() + f" · {r[1]} {tidy(r[2])}".rstrip(), HEAD_TOKENS))
    bodies = tok.encode_batch([r[3] or "" for r in recs], add_special_tokens=False)
    for i, (r, head, b) in enumerate(zip(recs, heads, bodies)):
        n_art += 1
        body = r[3] or ""
        n = len(b.ids)
        if n == 0:
            rows.append(i)
            texts.append(f"passage: {head}")
            continue
        for k in range(min(MAX_CHUNKS, -(-n // WINDOW))):
            s, e = k * WINDOW, min(n, (k + 1) * WINDOW)
            piece = body[b.offsets[s][0]:b.offsets[e - 1][1]].strip()
            rows.append(i)
            texts.append(f"passage: {head}. {piece}")
    jobs.append(("e-" + os.path.basename(p)[2:-5] + ".bin", "v3/" + os.path.basename(p), rows, texts))
titles = [f"passage: {cut_tokens(law_label(r) + ' ' + tidy(r[5]) if r[1] != 'CODE' else tidy(r[5]), TITLE_TOKENS)}" for r in catalog]
jobs.append(("e-catalog.bin", None, list(range(len(catalog))), titles))
total = sum(len(j[3]) for j in jobs)
print(f"{n_art} articles in {len(tfiles)} files -> {total - len(titles)} passages, plus {len(titles)} titles", flush=True)

# ---------------------------------------------------------------- cache
key = lambda t: hashlib.sha1((MODEL_NAME + "\n" + t).encode("utf-8")).digest()
cache = {}
if args.cache and os.path.exists(args.cache):
    with open(args.cache, "rb") as f:
        magic, dim, n = struct.unpack("<4sII", f.read(12))
        if magic == b"NEC1" and dim == DIM:
            rec = 20 + 4 + DIM
            buf = f.read(n * rec)
            for i in range(n):
                o = i * rec
                cache[buf[o:o + 20]] = (struct.unpack("<f", buf[o + 20:o + 24])[0], buf[o + 24:o + rec])
    print(f"cache: {len(cache)} passages from an earlier build", flush=True)

todo = {}
for _, _, _, texts in jobs:
    for t in texts:
        k = key(t)
        if k not in cache:
            todo[k] = t
print(f"to embed now: {len(todo)}", flush=True)

# ---------------------------------------------------------------- embedding
def embed_batch(texts):
    encs = tok.encode_batch(texts, add_special_tokens=True)
    L = max(len(e.ids) for e in encs)
    ids = np.ones((len(encs), L), dtype=np.int64)          # 1 = <pad>
    mask = np.zeros((len(encs), L), dtype=np.int64)
    for i, e in enumerate(encs):
        ids[i, :len(e.ids)] = e.ids
        mask[i, :len(e.ids)] = 1
    h = sess.run(None, {"input_ids": ids, "attention_mask": mask, "token_type_ids": np.zeros_like(ids)})[0]
    m = mask[:, :, None].astype(np.float32)
    v = (h * m).sum(1) / m.sum(1)
    return v / np.linalg.norm(v, axis=1, keepdims=True)


def quant(v):
    s = float(np.abs(v).max()) / 127.0 or 1e-9
    return s, np.clip(np.rint(v / s), -127, 127).astype(np.int8).tobytes()


items = sorted(todo.items(), key=lambda kv: len(kv[1]))
t0 = time.time()
for b in range(0, len(items), BATCH):
    part = items[b:b + BATCH]
    for (k, _), v in zip(part, embed_batch([t for _, t in part])):
        cache[k] = quant(v)
    done = b + len(part)
    if done % (BATCH * 100) < BATCH or done == len(items):
        el = time.time() - t0
        print(f"  {done}/{len(items)} passages, {el / 60:.1f} min, ~{el / done * (len(items) - done) / 60:.0f} min left", flush=True)

# ---------------------------------------------------------------- output
emb_files, used = [], set()
for name, tname, rows, texts in jobs:
    ks = [key(t) for t in texts]
    used.update(ks)
    n = len(ks)
    with open(os.path.join(v3, name), "wb") as f:
        f.write(struct.pack("<4sII", b"NEV1", DIM, n))
        f.write(np.asarray(rows, dtype=np.uint32).tobytes())
        f.write(np.asarray([cache[k][0] for k in ks], dtype=np.float32).tobytes())
        f.write(b"".join(cache[k][1] for k in ks))
    size = os.path.getsize(os.path.join(v3, name))
    if tname:
        emb_files.append([tname, "v3/" + name, size, n])
    else:
        titles_entry = ["v3/" + name, size, n]

if args.cache_out:
    keep = [k for k in cache if k in used]
    with open(args.cache_out, "wb") as f:
        f.write(struct.pack("<4sII", b"NEC1", DIM, len(keep)))
        for k in keep:
            s, q = cache[k]
            f.write(k + struct.pack("<f", s) + q)
    print(f"cache written: {len(keep)} passages", flush=True)

# ---------------------------------------------------------------- model and libraries for the page
ai = os.path.join(args.site, "ai")
mdir = os.path.join(ai, MODEL_NAME)
lib = os.path.join(ai, "lib")
os.makedirs(mdir, exist_ok=True)
os.makedirs(lib, exist_ok=True)
for n in ("model_quantized.onnx", "tokenizer.json", "tokenizer_config.json", "config.json"):
    shutil.copy(os.path.join(args.model, n), os.path.join(mdir, n))
ortd = os.path.join(args.libs, "onnxruntime-web")
tokd = os.path.join(args.libs, "@huggingface", "tokenizers")
shutil.copy(os.path.join(ortd, "dist", "ort.wasm.bundle.min.mjs"), os.path.join(lib, "ort.wasm.bundle.min.mjs"))
shutil.copy(os.path.join(ortd, "dist", "ort-wasm-simd-threaded.wasm"), os.path.join(lib, "ort-wasm-simd-threaded.wasm"))
shutil.copy(os.path.join(tokd, "dist", "tokenizers.min.mjs"), os.path.join(lib, "tokenizers.min.mjs"))
shutil.copy(os.path.join(HERE, "sem.mjs"), os.path.join(ai, "sem.mjs"))
with open(os.path.join(lib, "NOTICE.txt"), "w", encoding="utf-8") as f:
    f.write("onnxruntime-web (MIT, Microsoft), @huggingface/tokenizers (Apache-2.0, Hugging Face),\n"
            "multilingual-e5-small (MIT, intfloat / Microsoft), ONNX conversion by Xenova; vocabulary trimmed for Greek.\n")
for d in (ortd, tokd):
    for lic in ("LICENSE", "LICENSE.txt", "LICENSE.md"):
        if os.path.exists(os.path.join(d, lic)):
            shutil.copy(os.path.join(d, lic), os.path.join(lib, f"LICENSE-{os.path.basename(d)}.txt"))
            break

man_path = os.path.join(v3, "manifest-3.json")
man = json.load(open(man_path, encoding="utf-8"))
assets = []
for d, names in ((MODEL_NAME, ("model_quantized.onnx", "tokenizer.json", "tokenizer_config.json")),
                 ("lib", ("ort.wasm.bundle.min.mjs", "ort-wasm-simd-threaded.wasm", "tokenizers.min.mjs"))):
    for n in names:
        assets.append([f"ai/{d}/{n}", os.path.getsize(os.path.join(ai, d, n))])
assets.append(["ai/sem.mjs", os.path.getsize(os.path.join(ai, "sem.mjs"))])
man["emb"] = {"model": MODEL_NAME, "dim": DIM, "path": f"ai/{MODEL_NAME}/", "lib": "ai/lib/", "assets": assets,
              "files": emb_files, "titles": titles_entry}
with open(man_path, "w", encoding="utf-8") as f:
    json.dump(man, f, ensure_ascii=False, separators=(",", ":"))
vec_mb = sum(e[2] for e in emb_files) / 1048576
print(f"done: {len(emb_files)} vector files ({vec_mb:.1f} MB), titles {titles_entry[1] / 1048576:.1f} MB, "
      f"model and libraries {sum(a[1] for a in assets) / 1048576:.1f} MB", flush=True)
