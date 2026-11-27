"""Apply narrow, reversible compatibility fixes using ComfyUI's Python.

Defaults to a plan. Pass --apply while ComfyUI is idle, then restart it.
Backups are saved beside each changed file; unexpected source is never replaced.
"""
import argparse
import ast
import importlib.util
from pathlib import Path
import shutil
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from pixal.paths import resolve_comfy_dir


def fix_perth(source):
    before = 'from pkg_resources import resource_filename\nPREPACKAGED_MODELS_DIR = resource_filename(__name__, "pretrained")'
    after = 'from pathlib import Path\nPREPACKAGED_MODELS_DIR = str(Path(__file__).resolve().parent / "pretrained")'
    if after in source or 'pkg_resources' not in source:
        return source
    if before not in source:
        raise RuntimeError('Unexpected Perth resource loader; inspect before patching.')
    return source.replace(before, after, 1)


def fix_chatterbox_errors(source):
    """Raise upstream's swallowed inference failures instead of saving silence.

    Preserve the CPU fallback branch and all cleanup in finally. Limit edits
    to the two nodes Pixal uses; no global exception or model behavior changes.
    """
    lines = source.splitlines(keepends=True)
    replacements = []
    for cls in ast.parse(source).body:
        if not isinstance(cls, ast.ClassDef) or cls.name not in ('FL_ChatterboxTTSNode', 'FL_ChatterboxVCNode'):
            continue
        for node in ast.walk(cls):
            if not isinstance(node, ast.ExceptHandler):
                continue
            candidates = list(node.body)
            for statement in node.body:
                if isinstance(statement, ast.If) and isinstance(statement.test, ast.Name) and statement.test.id == 'fallback_to_cpu':
                    candidates.extend(statement.orelse)
            for branch in candidates:
                if not isinstance(branch, ast.Return) or not isinstance(branch.value, ast.Tuple):
                    continue
                first = branch.value.elts[0]
                if isinstance(first, ast.Name) and first.id in ('audio_data', 'input_audio', 'empty_audio'):
                    replacements.append((branch.lineno - 1, branch.end_lineno, ' ' * branch.col_offset + 'raise  # Pixal: expose inference failures to the queue.\n'))
    for start, end, replacement in sorted(replacements, reverse=True):
        lines[start:end] = [replacement]
    return ''.join(lines)


def _replace_method(source, class_name, method_name, replacement):
    cls = next(node for node in ast.parse(source).body
               if isinstance(node, ast.ClassDef) and node.name == class_name)
    method = next(node for node in cls.body
                  if isinstance(node, ast.FunctionDef) and node.name == method_name)
    lines = source.splitlines(keepends=True)
    lines[method.lineno - 1:method.end_lineno] = [replacement.rstrip() + '\n']
    return ''.join(lines)


def fix_qwen_session(source):
    """Let the parent poll cancellation while the worker owns stdout reading."""
    if '# Pixal: interruptible runtime requests.' in source:
        return source
    required = ('import threading\n', '        env: Optional[Dict[str, str]] = None,\n',
                '        self.env = env\n', '            stdout_noise = []\n',
                '                line = self._process.stdout.readline()\n')
    if not all(source.count(part) == 1 for part in required):
        raise RuntimeError('Unexpected Qwen runtime session; inspect before patching.')
    cls = next(node for node in ast.parse(source).body
               if isinstance(node, ast.ClassDef) and node.name == 'JsonLineWorkerSession')
    request = next(node for node in cls.body if isinstance(node, ast.FunctionDef) and node.name == 'request')
    lines = source.splitlines(keepends=True)
    body = ''.join(lines[request.lineno - 1:request.end_lineno])
    # Preserve upstream response parsing and diagnostic output exactly.
    reading = body[body.index('            stdout_noise = []\n'):]
    reading = ''.join(line[4:] if line.startswith('    ') else line for line in reading.splitlines(keepends=True))
    replacement = '''    def request(self, request: RuntimeJobRequest) -> RuntimeJobResponse:
        # Pixal: interruptible runtime requests.
        with self._lock:
            if self.interrupt_check is not None:
                self.interrupt_check()
            self.start()
            assert self._process is not None
            assert self._process.stdin is not None
            replies = queue.Queue()

            def read_response():
                try:
                    replies.put((True, self._read_response(request)))
                except BaseException as error:
                    replies.put((False, error))

            reader = None
            try:
                self._process.stdin.write(json.dumps(request.to_dict(), ensure_ascii=True) + "\\n")
                self._process.stdin.flush()
                reader = threading.Thread(target=read_response, daemon=True)
                reader.start()
                while True:
                    if self.interrupt_check is not None:
                        self.interrupt_check()
                    try:
                        ok, response = replies.get(timeout=0.1)
                    except queue.Empty:
                        continue
                    if not ok:
                        raise response
                    return response
            except BaseException:
                # ComfyUI's interrupt inherits BaseException, not Exception.
                self.close()
                raise
            finally:
                if reader is not None:
                    reader.join(timeout=1)

    def _read_response(self, request: RuntimeJobRequest) -> RuntimeJobResponse:
''' + reading
    source = _replace_method(source, 'JsonLineWorkerSession', 'request', replacement)
    source = _replace_method(source, 'JsonLineWorkerSession', 'close', '''    def close(self) -> None:
        process = self._process
        if process is None:
            return
        # Shutdown must never make another blocking request to a busy worker.
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=2)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=2)
        for stream in (process.stdin, process.stdout):
            if stream is not None:
                stream.close()
        self._process = None
''')
    source = source.replace('import threading\n', 'import threading\nimport queue\n', 1)
    source = source.replace('from typing import Dict, Optional', 'from typing import Callable, Dict, Optional', 1)
    source = source.replace(required[1], required[1] + '        interrupt_check: Optional[Callable[[], None]] = None,\n', 1)
    return source.replace(required[2], required[2] + '        self.interrupt_check = interrupt_check\n', 1)


def fix_qwen_proxy(source):
    if 'interrupt_check=self._check_interrupted,' in source:
        return source
    before = '            env=launcher.build_env(profile),\n'
    method = '    def _initialize_remote_engine(self) -> None:\n'
    if source.count(before) != 1 or source.count(method) != 1:
        raise RuntimeError('Unexpected Qwen runtime proxy; inspect before patching.')
    source = source.replace(before, before + '            interrupt_check=self._check_interrupted,\n', 1)
    return source.replace(method, '''    def _check_interrupted(self) -> None:
        if self._comfy_model_management is not None:
            self._comfy_model_management.throw_exception_if_processing_interrupted()

''' + method, 1)


def apply_qwen_fixes(pack, *, apply=False):
    runtime = pack / 'utils' / 'runtimes'
    return apply_fixes([
        (runtime / 'session.py', fix_qwen_session),
        (runtime / 'qwen3_tts_proxy.py', fix_qwen_proxy),
        (runtime / 'qwen3_asr_proxy.py', fix_qwen_proxy),
    ], apply=apply)


def apply_fixes(targets, *, apply=False):
    changes = []
    for path, transform in targets:
        original = path.read_text(encoding='utf-8')
        updated = transform(original)
        ast.parse(updated)
        if updated == original:
            print(f'Already compatible: {path}')
        else:
            changes.append((path, updated))
            print(f'{"Fixing" if apply else "Would fix"}: {path}')
    if apply:
        for path, updated in changes:
            backup = path.with_suffix(path.suffix + '.pixal-audio-backup')
            if not backup.exists():
                shutil.copy2(path, backup)
            path.write_text(updated, encoding='utf-8')
        print('Compatibility fixes applied. Restart ComfyUI to load them.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--comfy-root', required=True)
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--group', choices=('chatterbox', 'qwen'), default='chatterbox')
    args = parser.parse_args()
    comfy = resolve_comfy_dir(args.comfy_root)
    if comfy is None:
        parser.error('ComfyUI was not found.')
    if args.group == 'qwen':
        apply_qwen_fixes(comfy / 'custom_nodes' / 'tts_audio_suite', apply=args.apply)
        return
    perth = importlib.util.find_spec('perth')
    if perth is None or not perth.origin:
        parser.error('Run this with ComfyUI Python and resemble-perth installed.')
    targets = [
        (Path(perth.origin).parent / 'perth_net' / '__init__.py', fix_perth),
        (comfy / 'custom_nodes' / 'ComfyUI_Fill-ChatterBox' / 'chatterbox_node.py', fix_chatterbox_errors),
    ]
    apply_fixes(targets, apply=args.apply)


if __name__ == '__main__':
    main()
