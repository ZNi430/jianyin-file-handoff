from pathlib import Path
from tempfile import TemporaryDirectory
from base64 import b64encode
from hashlib import sha256
from subprocess import run
import argparse
import shutil

ROOT = Path(__file__).resolve().parent
ORIGINAL = {
    'sm4.c': '86731c911e7d8e2d07973162207138545ec83551ec64a3eccf4ca2765f4770e7',
    'sm4.h': 'e0b3ce5497b6569699ef213aea65bbfc8ee82f6b34e5b0053d7149c84702ef00',
}

def read(name):
    return (ROOT / name).read_text(encoding='utf-8')

def compile_wasm(llvm):
    for file, expected in ORIGINAL.items():
        if sha256((ROOT / 'sm4' / file).read_bytes()).hexdigest() != expected:
            raise SystemExit(file + ' 与第一次实验提交件不一致，请核对原件和换行符。')
    with TemporaryDirectory(dir=ROOT) as work:
        temp = Path(work)
        (temp / 'stdint.h').write_text(
            'typedef __UINT8_TYPE__ uint8_t;\ntypedef __UINT32_TYPE__ uint32_t;\n', encoding='ascii')
        clang = str(Path(llvm) / 'clang') if llvm else 'clang'
        linker = str(Path(llvm) / 'wasm-ld') if llvm else 'wasm-ld'
        for name in ('sm4', 'ctr'):
            run([clang, '--target=wasm32', '-ffreestanding', '-nostdinc', '-isystem', work,
                 '-std=c11', '-Wall', '-Wextra', '-Werror', '-O3', '-c',
                 ROOT / 'sm4' / (name+'.c'), '-o', temp / (name+'.o')], check=True)
        run([linker, '--no-entry', '--strip-all', '--export=workspace', '--export=ctr',
             '--export=block_test', temp/'sm4.o', temp/'ctr.o', '-o', temp/'core.wasm'], check=True)
        return (temp / 'core.wasm').read_bytes()

def b64(data):
    return b64encode(data).decode('ascii')

def build(llvm, output):
    wasm = compile_wasm(llvm)
    js = '\n'.join(read(file) for file in ['protocol.js','vault.js','workspace.js','app.js'])
    js = js.replace('__WASM__', b64(wasm)).replace('__CORE_ID__', sha256(wasm).hexdigest())
    doc = (read('index.html').replace('__SCRIPT_ID__', b64(sha256(js.encode()).digest()))
           .replace('__SYMBOLS__',read('symbols.svg')).replace('__STYLE__',read('style.css')).replace('__SCRIPT__', js))
    output.write_bytes(doc.encode('utf-8'))
    print(output.name, sha256(output.read_bytes()).hexdigest())

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--llvm', help='Directory containing clang and wasm-ld')
    parser.add_argument('--out', type=Path, default=ROOT.parent / '缄印.html')
    args = parser.parse_args()
    llvm = args.llvm
    if not llvm and not (shutil.which('clang') and shutil.which('wasm-ld')):
        llvm = next((p.parent for p in Path('D:/unity 文件').glob(
            '*/Editor/Data/PlaybackEngines/WebGLSupport/BuildTools/Emscripten/llvm/wasm-ld.exe')
            if (p.parent/'clang.exe').exists()), None)
        if not llvm:
            raise SystemExit('请使用 --llvm 指定含 clang 和 wasm-ld 的目录。')
    build(llvm,args.out)
