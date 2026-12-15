#!/usr/bin/env python3
"""Μοντέλο φωνής για την αναζήτηση με φωνή στο πρόγραμμα των Windows.

Τα Windows δεν αναγνωρίζουν ελληνική ομιλία και το Electron δεν έχει την υπηρεσία φωνής του Chrome, οπότε το
πρόγραμμα ακούει με ένα ελληνικό Whisper που τρέχει στον υπολογιστή. Το script:

  1. μετατρέπει το μοντέλο από το Hugging Face σε ONNX (encoder και decoder με cache, σε ένα αρχείο),
  2. το συμπιέζει σε 8 bit,
  3. γράφει όσα χρειάζεται η εφαρμογή: λεξιλόγιο, φίλτρα mel και τα ειδικά tokens,
  4. το δοκιμάζει σε ελληνικές φράσεις που λέει μια συνθετική φωνή (Piper) και γράφει τα αποτελέσματα,
     ώστε η υλοποίηση της εφαρμογής να ελεγχθεί απέναντι σε αυτά.

usage: convert.py <hf_repo> <out_dir>
"""
import hashlib
import json
import subprocess
import sys
import time
import wave
import zipfile
from pathlib import Path

import numpy as np

REPO, OUT = sys.argv[1], Path(sys.argv[2])
WORK = Path('voice-work')
OUT.mkdir(parents=True, exist_ok=True)
WORK.mkdir(exist_ok=True)

PHRASES = [
    'επίδομα για παιδί με αναπηρία',
    'πότε δεν πληρώνω ΦΠΑ όταν πουλάω καινούριο διαμέρισμα',
    'μπορεί ο εργοδότης να με απολύσει όσο είμαι έγκυος',
    'τι χρειάζεται για να βάλω φωτοβολταϊκά στη στέγη',
    'μπορώ να πουλήσω σπίτι που έχει αυθαίρετο',
    'πρόστιμο για παράνομη στάθμευση',
]


def sh(*args):
    print('+', ' '.join(map(str, args)), flush=True)
    subprocess.run(list(map(str, args)), check=True)


def mb(p):
    return f'{p.stat().st_size / 1e6:.1f} MB'


# ---------------------------------------------------------------- 1. ONNX
exp = WORK / 'onnx'
if not (exp / 'decoder_model_merged.onnx').exists():
    sh('optimum-cli', 'export', 'onnx', '--model', REPO, '--task', 'automatic-speech-recognition-with-past',
       '--opset', '17', exp)
print('exported:', {p.name: mb(p) for p in sorted(exp.glob('*.onnx'))}, flush=True)

# ---------------------------------------------------------------- 2. 8 bit
from onnxruntime.quantization import QuantType, quantize_dynamic  # noqa: E402

enc_q, dec_q = OUT / 'voice-encoder.onnx', OUT / 'voice-decoder.onnx'
quantize_dynamic(exp / 'encoder_model.onnx', enc_q, weight_type=QuantType.QInt8,
                 op_types_to_quantize=['MatMul'], extra_options={'MatMulConstBOnly': True})
quantize_dynamic(exp / 'decoder_model_merged.onnx', dec_q, weight_type=QuantType.QInt8,
                 op_types_to_quantize=['MatMul', 'Gather'],
                 extra_options={'EnableSubgraph': True, 'MatMulConstBOnly': True})
print('quantized:', mb(enc_q), mb(dec_q), flush=True)

# ---------------------------------------------------------------- 3. what the app needs
from transformers import AutoConfig, WhisperFeatureExtractor, WhisperTokenizer  # noqa: E402

cfg = AutoConfig.from_pretrained(REPO)
fe = WhisperFeatureExtractor.from_pretrained(REPO)
tok = WhisperTokenizer.from_pretrained(REPO)

mel = np.asarray(fe.mel_filters, dtype=np.float32)            # (201, 80)
assert mel.shape == (fe.n_fft // 2 + 1, fe.feature_size), mel.shape
(OUT / 'voice-mel.bin').write_bytes(mel.tobytes())

vocab = tok.get_vocab()                                         # token -> id, special tokens included
n_vocab = max(vocab.values()) + 1
tokens = [''] * n_vocab
for t, i in vocab.items():
    tokens[i] = t
(OUT / 'voice-tokens.json').write_text(json.dumps(tokens, ensure_ascii=False), encoding='utf-8')

ids = {k: tok.convert_tokens_to_ids(k) for k in
       ['<|endoftext|>', '<|startoftranscript|>', '<|el|>', '<|transcribe|>', '<|notimestamps|>']}
assert all(isinstance(v, int) and v >= 0 for v in ids.values()), ids
eot = ids['<|endoftext|>']
suppress = list(getattr(cfg, 'suppress_tokens', None) or [])
begin_suppress = list(getattr(cfg, 'begin_suppress_tokens', None) or [220, eot])

import onnx  # noqa: E402
dm = onnx.load(str(dec_q), load_external_data=False)
em = onnx.load(str(enc_q), load_external_data=False)
io = {
    'encoder_inputs': [i.name for i in em.graph.input], 'encoder_outputs': [o.name for o in em.graph.output],
    'decoder_inputs': [i.name for i in dm.graph.input], 'decoder_outputs': [o.name for o in dm.graph.output],
}
del dm, em
meta = {
    'name': 'whisper-small-el', 'repo': REPO, 'license': 'apache-2.0',
    'sampling_rate': fe.sampling_rate, 'n_fft': fe.n_fft, 'hop_length': fe.hop_length,
    'n_samples': fe.n_samples, 'nb_max_frames': fe.nb_max_frames, 'n_mels': fe.feature_size,
    'layers': cfg.decoder_layers, 'heads': cfg.decoder_attention_heads, 'd_model': cfg.d_model,
    'vocab_size': cfg.vocab_size,
    'tokens': ids, 'eot': eot, 'prompt': [ids['<|startoftranscript|>'], ids['<|el|>'], ids['<|transcribe|>'],
                                          ids['<|notimestamps|>']],
    'suppress': suppress, 'begin_suppress': begin_suppress, 'max_new_tokens': 96, **io,
}
(OUT / 'voice-config.json').write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding='utf-8')
print(json.dumps({k: v for k, v in meta.items() if k not in ('suppress', 'decoder_inputs', 'decoder_outputs')},
                 ensure_ascii=False), flush=True)
print('decoder inputs:', io['decoder_inputs'][:6], '…', len(io['decoder_inputs']), flush=True)
print('decoder outputs:', io['decoder_outputs'][:6], '…', len(io['decoder_outputs']), flush=True)

# ---------------------------------------------------------------- 4. reference transcription
import onnxruntime as ort  # noqa: E402


def session(p):
    o = ort.SessionOptions()
    o.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    return ort.InferenceSession(str(p), o, providers=['CPUExecutionProvider'])


def make_decoder(enc_path, dec_path):
    enc, dec = session(enc_path), session(dec_path)
    dout = [o.name for o in dec.get_outputs()]
    L, H, Dh = meta['layers'], meta['heads'], meta['d_model'] // meta['heads']
    mask = np.zeros(cfg.vocab_size, dtype=bool)  # the logits cover the whole vocabulary, timestamps included
    mask[[i for i in suppress if i < cfg.vocab_size]] = True
    mask[eot + 1:] = True                         # every special token after <|endoftext|>: languages, tasks, timestamps

    def run(pcm):
        t0 = time.time()
        feats = fe(pcm, sampling_rate=16000, return_tensors='np').input_features.astype(np.float32)
        h = enc.run(None, {'input_features': feats})[0]
        t1 = time.time()
        past = {f'past_key_values.{i}.{k}.{v}': np.zeros((1, H, 0, Dh), np.float32)
                for i in range(L) for k in ('decoder', 'encoder') for v in ('key', 'value')}
        cur, out, first = np.array([meta['prompt']], dtype=np.int64), [], True
        for _ in range(meta['max_new_tokens']):
            feed = {'input_ids': cur, 'encoder_hidden_states': h, 'use_cache_branch': np.array([not first]), **past}
            r = dict(zip(dout, dec.run(None, feed)))
            logits = r['logits'][0, -1].astype(np.float64)
            logits[mask] = -np.inf
            if first:
                logits[begin_suppress] = -np.inf
            nxt = int(np.argmax(logits))
            if nxt == eot:
                break
            out.append(nxt)
            for i in range(L):
                for v in ('key', 'value'):
                    past[f'past_key_values.{i}.decoder.{v}'] = r[f'present.{i}.decoder.{v}']
                    if first:
                        past[f'past_key_values.{i}.encoder.{v}'] = r[f'present.{i}.encoder.{v}']
            first = False
            cur = np.array([[nxt]], dtype=np.int64)
        return {'text': tok.decode(out, skip_special_tokens=True).strip(), 'ids': out,
                'encoder_s': round(t1 - t0, 2), 'decoder_s': round(time.time() - t1, 2)}
    return run


samples = []
try:
    from huggingface_hub import hf_hub_download
    from piper import PiperVoice
    base = 'el/el_GR/rapunzelina/low/el_GR-rapunzelina-low.onnx'
    vm = hf_hub_download('rhasspy/piper-voices', base, local_dir=WORK)
    hf_hub_download('rhasspy/piper-voices', base + '.json', local_dir=WORK)
    voice = PiperVoice.load(vm)
    for k, text in enumerate(PHRASES, 1):
        p = WORK / f's{k}.wav'
        with wave.open(str(p), 'wb') as wf:
            if hasattr(voice, 'synthesize_wav'):
                voice.synthesize_wav(text, wf)
            else:
                voice.synthesize(text, wf)
        with wave.open(str(p), 'rb') as wf:
            sr, n = wf.getframerate(), wf.getnframes()
            pcm = np.frombuffer(wf.readframes(n), dtype=np.int16).astype(np.float32) / 32768
        if sr != 16000:
            pcm = np.interp(np.arange(0, len(pcm), sr / 16000), np.arange(len(pcm)), pcm).astype(np.float32)
        # a quiet floor of noise, like a real microphone, and 0.4 s of silence on each side
        rng = np.random.default_rng(k)
        pad = np.zeros(6400, np.float32)
        pcm = np.concatenate([pad, pcm, pad]) + rng.normal(0, 0.003, len(pcm) + 12800).astype(np.float32)
        samples.append({'name': f's{k}', 'text': text, 'pcm': pcm})
except Exception as e:  # the synthetic voice is only for the test; the model is still published
    print('::warning::no synthetic Greek samples:', repr(e), flush=True)

refs = []
if samples:
    q = make_decoder(enc_q, dec_q)
    f = make_decoder(exp / 'encoder_model.onnx', exp / 'decoder_model_merged.onnx')
    with zipfile.ZipFile(OUT / 'voice-samples.zip', 'w', zipfile.ZIP_DEFLATED) as z:
        for s in samples:
            rq, rf = q(s['pcm']), f(s['pcm'])
            refs.append({'name': s['name'], 'said': s['text'], 'int8': rq, 'fp32': rf})
            print(f"{s['name']}: «{s['text']}»\n   int8 «{rq['text']}» ({rq['encoder_s']}+{rq['decoder_s']} s)"
                  f"\n   fp32 «{rf['text']}» ({rf['encoder_s']}+{rf['decoder_s']} s)", flush=True)
            pcm16 = (np.clip(s['pcm'], -1, 1) * 32767).astype('<i2').tobytes()
            z.writestr(s['name'] + '.pcm16', pcm16)
        first = samples[0]['pcm']
        feats = fe(first, sampling_rate=16000, return_tensors='np').input_features.astype(np.float32)
        z.writestr('s1.features.f32', feats.tobytes())
        z.writestr('refs.json', json.dumps(refs, ensure_ascii=False, indent=1))

# ---------------------------------------------------------------- 5. checksums
sums = []
for p in sorted(OUT.iterdir()):
    if p.name.startswith('voice-'):
        sums.append(f'{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.name}  {p.stat().st_size}')
(OUT / 'SHA256SUMS-voice').write_text('\n'.join(sums) + '\n')
print('\n'.join(sums))
