#!/usr/bin/env python3
"""Adds the document analysis to a built site: the reader (doc/read.mjs), pdf.js and the OCR (tesseract.js with the
Greek and English language data), all served by the site itself, so nothing is sent anywhere.

Usage: python3 -I assets.py <site_dir> <libs_dir>
<libs_dir>   node_modules of pipeline/ai (npm ci): tesseract.js, its core, @tesseract.js-data/ell and eng, pdfjs-dist, jsqr

Writes:
  doc/read.mjs                      the page's reader (PDF, Word, ODT, RTF, text, pictures)
  doc/pdf/                          pdf.js (legacy build, for older phones too) and its WebAssembly decoders
  doc/ocr/                          tesseract.js, its worker, the WebAssembly core (with and without SIMD) and
  doc/ocr/lang/                     the language data (tessdata_best, integer), gzipped as published
  doc/qr/jsQR.js                    QR codes where the browser has no BarcodeDetector (Windows, iPhone)
  doc/LICENSES/                     the licences of the libraries (Apache-2.0, MIT)
and records them in v3/manifest-3.json as "doc": {"read": ..., "assets": [[path, bytes], ...]}."""
import json
import os
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
site, libs = sys.argv[1], sys.argv[2]
out = os.path.join(site, "doc")
if os.path.exists(out):
    shutil.rmtree(out)

FILES = [
    # (source under node_modules, destination under doc/)
    ("pdfjs-dist/legacy/build/pdf.min.mjs", "pdf/pdf.min.mjs"),
    ("pdfjs-dist/legacy/build/pdf.worker.min.mjs", "pdf/pdf.worker.min.mjs"),
    ("pdfjs-dist/wasm/openjpeg.wasm", "pdf/wasm/openjpeg.wasm"),
    ("pdfjs-dist/wasm/jbig2.wasm", "pdf/wasm/jbig2.wasm"),
    ("pdfjs-dist/wasm/qcms_bg.wasm", "pdf/wasm/qcms_bg.wasm"),
    ("tesseract.js/dist/tesseract.esm.min.js", "ocr/tesseract.esm.min.js"),
    ("tesseract.js/dist/worker.min.js", "ocr/worker.min.js"),
    ("tesseract.js-core/tesseract-core-simd-lstm.js", "ocr/tesseract-core-simd-lstm.js"),
    ("tesseract.js-core/tesseract-core-simd-lstm.wasm", "ocr/tesseract-core-simd-lstm.wasm"),
    ("tesseract.js-core/tesseract-core-lstm.js", "ocr/tesseract-core-lstm.js"),
    ("tesseract.js-core/tesseract-core-lstm.wasm", "ocr/tesseract-core-lstm.wasm"),
    ("@tesseract.js-data/ell/4.0.0_best_int/ell.traineddata.gz", "ocr/lang/ell.traineddata.gz"),
    ("@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "ocr/lang/eng.traineddata.gz"),
    ("jsqr/dist/jsQR.js", "qr/jsQR.js"),
    # the font of the «PDF από το κείμενο» (pdfw.mjs): Liberation Sans, as pdf.js ships it
    ("pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf", "pdf/fonts/LiberationSans-Regular.ttf"),
    ("pdfjs-dist/standard_fonts/LiberationSans-Bold.ttf", "pdf/fonts/LiberationSans-Bold.ttf"),
]
LICENSES = [
    ("pdfjs-dist/LICENSE", "pdf.js.txt"),
    ("pdfjs-dist/wasm/LICENSE_OPENJPEG", "openjpeg.txt"),
    ("pdfjs-dist/wasm/LICENSE_JBIG2", "jbig2.txt"),
    ("pdfjs-dist/wasm/LICENSE_QCMS", "qcms.txt"),
    ("tesseract.js/LICENSE.md", "tesseract.js.txt"),
    ("tesseract.js-core/LICENSE", "tesseract.js-core.txt"),
    ("jsqr/LICENSE", "jsQR.txt"),
    ("pdfjs-dist/standard_fonts/LICENSE_LIBERATION", "liberation-fonts.txt"),
]


def find(rel):
    # tesseract.js may keep its own copy of the core under its node_modules
    for cand in (os.path.join(libs, rel), os.path.join(libs, "tesseract.js", "node_modules", rel)):
        if os.path.exists(cand):
            return cand
    raise SystemExit(f"missing in {libs}: {rel} (npm ci --prefix pipeline/ai)")


assets = []
for src, dst in FILES:
    p = os.path.join(out, dst)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    shutil.copy(find(src), p)
    assets.append([f"doc/{dst}", os.path.getsize(p)])
lic = os.path.join(out, "LICENSES")
os.makedirs(lic, exist_ok=True)
for src, dst in LICENSES:
    try:
        shutil.copy(find(src), os.path.join(lic, dst))
    except SystemExit:
        pass
with open(os.path.join(lic, "tessdata.txt"), "w", encoding="utf-8") as f:
    f.write("Language data ell, eng: tessdata_best (integer), https://github.com/tesseract-ocr/tessdata_best, "
            "Apache License 2.0; packaged as @tesseract.js-data (MIT).\n")
shutil.copy(os.path.join(HERE, "read.mjs"), os.path.join(out, "read.mjs"))
shutil.copy(os.path.join(HERE, "pdfw.mjs"), os.path.join(out, "pdfw.mjs"))
assets.append(["doc/pdfw.mjs", os.path.getsize(os.path.join(out, "pdfw.mjs"))])

man_path = os.path.join(site, "v3", "manifest-3.json")
man = json.load(open(man_path, encoding="utf-8"))
man["doc"] = {"read": "doc/read.mjs", "assets": assets}
with open(man_path, "w", encoding="utf-8") as f:
    json.dump(man, f, ensure_ascii=False, separators=(",", ":"))
print(f"document analysis: {len(assets)} files, {sum(a[1] for a in assets) / 1048576:.1f} MB "
      f"(pdf.js, OCR ell+eng, QR) + doc/read.mjs", flush=True)
