"""Shrink multilingual-e5-small to the tokens Greek legal text needs.

The original model carries 250,002 tokens for 100 languages; their embedding table is 80% of its 118 MB. The search
only needs Greek, Latin, digits and punctuation, so we keep the token ids listed in keep_ids.json (every token the
ΦΕΚ corpus uses, plus all Greek pieces, single Latin/Greek/common characters and short Latin pieces) and drop the
rest. Text made only of kept pieces is tokenized exactly as before, so its embeddings do not change; anything else
falls back to shorter pieces. The result is about 31 MB.

Usage: python3 -I trim_model.py <original_dir> <keep_ids.json> <out_dir>
The original dir holds model_quantized.onnx, tokenizer.json, tokenizer_config.json, special_tokens_map.json, config.json.
"""
import json
import os
import shutil
import sys

import numpy as np
import onnx
from onnx import numpy_helper

src, keep_file, out = sys.argv[1:4]
keep = sorted(set(json.load(open(keep_file))))
assert keep[:4] == [0, 1, 2, 3], "the special tokens <s> <pad> </s> <unk> must keep ids 0-3"
new_id = {old: new for new, old in enumerate(keep)}
os.makedirs(out, exist_ok=True)

# tokenizer: same pieces and scores, new ids
tj = json.load(open(os.path.join(src, "tokenizer.json"), encoding="utf-8"))
model = tj["model"]
assert model["type"] == "Unigram"
model["vocab"] = [model["vocab"][i] for i in keep]
model["unk_id"] = new_id[model["unk_id"]]
for t in tj.get("added_tokens", []):
    t["id"] = new_id[t["id"]]
for spec in (tj.get("post_processor") or {}).get("special_tokens", {}).values():
    spec["ids"] = [new_id[i] for i in spec["ids"]]
with open(os.path.join(out, "tokenizer.json"), "w", encoding="utf-8") as f:
    json.dump(tj, f, ensure_ascii=False, separators=(",", ":"))

# model: keep the matching rows of the (uint8-quantized) word embedding table
m = onnx.load(os.path.join(src, "model_quantized.onnx"))
done = False
for i, init in enumerate(m.graph.initializer):
    if init.name == "embeddings.word_embeddings.weight_quantized":
        w = numpy_helper.to_array(init)
        assert w.ndim == 2 and w.shape[0] >= max(keep) + 1, w.shape
        m.graph.initializer[i].CopyFrom(numpy_helper.from_array(np.ascontiguousarray(w[keep]), init.name))
        done = True
assert done, "embedding table not found"
onnx.save(m, os.path.join(out, "model_quantized.onnx"))

cfg = json.load(open(os.path.join(src, "config.json")))
cfg["vocab_size"] = len(keep)
json.dump(cfg, open(os.path.join(out, "config.json"), "w"), indent=2)
for name in ("tokenizer_config.json", "special_tokens_map.json"):
    shutil.copy(os.path.join(src, name), os.path.join(out, name))
print(f"kept {len(keep)} tokens ->", {n: os.path.getsize(os.path.join(out, n)) for n in sorted(os.listdir(out))})
