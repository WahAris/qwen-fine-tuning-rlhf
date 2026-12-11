"""Bangun causal-conv1d 1.7.0 dari source di image Modal.

Tidak ada wheel jadi untuk torch 2.14, jadi paket ini dikompilasi terhadap torch yang terpasang
(butuh nvcc dari base image CUDA devel).
"""

import hashlib
import os
import subprocess
import sys
import tarfile
import urllib.request

URL = ("https://files.pythonhosted.org/packages/f4/d1/eba27735f31bd5527d39a3c7f693e6ded7b844cab275db719a15ad37b6cd/"
       "causal_conv1d-1.7.0.tar.gz")
SHA256 = "3202758494eaa7b597ce1c282dfa188889506bfcb92cad3c407d26736bfcd32b"
SRC = "/tmp/causal_conv1d-1.7.0"
MARKER = "    # HACK: The compiler flag"

archive, _ = urllib.request.urlretrieve(URL, "/tmp/causal_conv1d-1.7.0.tar.gz")
with open(archive, "rb") as f:
    digest = hashlib.sha256(f.read()).hexdigest()
if digest != SHA256:
    sys.exit(f"sha256 sdist tidak cocok: {digest}")
with tarfile.open(archive) as tar:
    tar.extractall("/tmp", filter="data")

setup_py = f"{SRC}/setup.py"
src = open(setup_py, encoding="utf-8").read()
if src.count(MARKER) != 1:
    sys.exit("setup.py causal-conv1d berubah; patch arsitektur perlu disesuaikan")
# shortcut: hanya sm_80 (A100) supaya build beberapa menit, bukan puluhan; tambah arsitektur bila GPU diganti.
patch = ('    cc_flag = [f for f in cc_flag if f != "-gencode" and not f.startswith("arch=")]'
         ' + ["-gencode", "arch=compute_80,code=sm_80"]\n')
open(setup_py, "w", encoding="utf-8").write(src.replace(MARKER, patch + MARKER))

pip = [sys.executable, "-m", "pip", "install", "--no-cache-dir"]
subprocess.run(pip + ["ninja", "packaging"], check=True)
# Python add_python Modal dibangun dengan clang, jadi setuptools memanggil clang++ (tidak ada); paksa gcc.
env = {**os.environ, "CAUSAL_CONV1D_FORCE_BUILD": "TRUE", "MAX_JOBS": "8", "CC": "gcc", "CXX": "g++"}
subprocess.run(pip + ["--no-build-isolation", SRC], check=True, env=env)
