import type { ConsoleEntry } from './jsRunner';

export type CellOutput =
  | { kind: 'stream'; name: 'stdout' | 'stderr'; text: string }
  | { kind: 'text'; text: string }
  | { kind: 'image'; mime: 'image/png'; data: string }
  | { kind: 'html'; html: string }
  | { kind: 'error'; text: string };

export interface KernelVariable {
  name: string;
  type: string;
  shape: string;
  preview: string;
}

export interface KernelFileEntry {
  name: string;
  path: string;
  size: number;
  isDir: boolean;
}

export interface CellExecutionResult {
  outputs: CellOutput[];
  variables: KernelVariable[];
  files: KernelFileEntry[];
  durationMs: number;
}

export type KernelState = 'idle' | 'loading' | 'busy' | 'error';

type KernelStateListener = (state: KernelState, message?: string) => void;

const PYODIDE_BASE = 'https://cdn.jsdelivr.net/pyodide/v0.27.4/full/';

// Classic Blob Web Worker avoids Vite subpath/module-worker issues on GitHub Pages & Cloudflare Pages
const WORKER_SOURCE = `
const PYODIDE_BASE = ${JSON.stringify(PYODIDE_BASE)};
let pyodide = null;
let initPromise = null;
let activeRunId = null;

function emit(payload) {
  self.postMessage(payload);
}

async function ensurePyodide(runId) {
  if (pyodide) return pyodide;
  if (!initPromise) {
    initPromise = (async () => {
      emit({ type: 'status', runId, state: 'loading', message: 'Loading Python Wasm runtime (~10 MB, cached after first run)...' });
      importScripts(PYODIDE_BASE + 'pyodide.js');
      const instance = await self.loadPyodide({ indexURL: PYODIDE_BASE });
      pyodide = instance;
      await pyodide.runPythonAsync(\`
import os, sys, io, base64, json, ast, traceback, types, time

os.makedirs("/content", exist_ok=True)
os.chdir("/content")

_cwm_ns = {"__name__": "__main__"}
_cwm_images = []

def _cwm_patch_matplotlib():
    if "matplotlib.pyplot" in sys.modules:
        plt = sys.modules["matplotlib.pyplot"]
        if not getattr(plt, "_cwm_patched", False):
            import matplotlib
            matplotlib.use("Agg")
            def _cwm_show(*args, **kwargs):
                for num in list(plt.get_fignums()):
                    fig = plt.figure(num)
                    buf = io.BytesIO()
                    fig.savefig(buf, format="png", bbox_inches="tight", dpi=110)
                    buf.seek(0)
                    _cwm_images.append(base64.b64encode(buf.read()).decode("ascii"))
                    plt.close(fig)
            plt.show = _cwm_show
            plt._cwm_patched = True

def _cwm_list_files():
    entries = []
    try:
        for name in sorted(os.listdir("/content")):
            if name.startswith("."):
                continue
            full = os.path.join("/content", name)
            try:
                st = os.stat(full)
                is_dir = os.path.isdir(full)
                entries.append({
                    "name": name,
                    "path": full,
                    "size": 0 if is_dir else int(st.st_size),
                    "isDir": bool(is_dir),
                })
            except Exception:
                pass
    except Exception:
        pass
    return entries

def _cwm_inspect_vars():
    items = []
    for k, v in list(_cwm_ns.items()):
        if k.startswith("_"):
            continue
        if isinstance(v, (types.ModuleType, types.FunctionType, types.BuiltinFunctionType, type)):
            continue
        tname = type(v).__name__
        shape = ""
        if hasattr(v, "shape"):
            try:
                shape = str(tuple(v.shape))
            except Exception:
                shape = ""
        elif hasattr(v, "__len__") and not isinstance(v, (str, bytes)):
            try:
                shape = str(len(v)) + " items"
            except Exception:
                shape = ""
        elif isinstance(v, str):
            shape = str(len(v)) + " chars"
        try:
            prev = repr(v)
            if len(prev) > 90:
                prev = prev[:87] + "..."
        except Exception:
            prev = "<unprintable>"
        items.append({"name": k, "type": tname, "shape": shape, "preview": prev})
        if len(items) >= 40:
            break
    return items

def _cwm_extract_image(val):
    if hasattr(val, "_repr_png_"):
        try:
            raw = val._repr_png_()
            if isinstance(raw, (bytes, bytearray)):
                return base64.b64encode(raw).decode("ascii")
            if isinstance(raw, str):
                return raw
        except Exception:
            pass
    tname = type(val).__module__ + "." + type(val).__name__
    if tname.startswith("PIL.") and hasattr(val, "save"):
        try:
            buf = io.BytesIO()
            val.save(buf, format="PNG")
            buf.seek(0)
            return base64.b64encode(buf.read()).decode("ascii")
        except Exception:
            pass
    return None

async def _cwm_exec(code_str):
    global _cwm_images
    _cwm_images = []
    _cwm_html = None
    _cwm_text = None
    _cwm_error = None
    _cwm_stdout = io.StringIO()
    _cwm_stderr = io.StringIO()
    old_out, old_err = sys.stdout, sys.stderr
    sys.stdout, sys.stderr = _cwm_stdout, _cwm_stderr
    t0 = time.perf_counter()
    try:
        _cwm_patch_matplotlib()
        tree = ast.parse(code_str, mode="exec")
        last_expr = None
        if tree.body and isinstance(tree.body[-1], ast.Expr):
            last_expr = tree.body.pop()
        if tree.body:
            exec(compile(tree, "<cell>", "exec"), _cwm_ns)
            _cwm_patch_matplotlib()
        if last_expr is not None:
            val = eval(compile(ast.Expression(last_expr.value), "<cell>", "eval"), _cwm_ns)
            _cwm_patch_matplotlib()
            if val is not None:
                img_b64 = _cwm_extract_image(val)
                if img_b64:
                    _cwm_images.append(img_b64)
                elif hasattr(val, "_repr_html_"):
                    try:
                        h = val._repr_html_()
                        if isinstance(h, str) and h.strip():
                            _cwm_html = h
                    except Exception:
                        pass
                if not img_b64 and _cwm_html is None:
                    _cwm_text = repr(val)
        if "matplotlib.pyplot" in sys.modules:
            plt = sys.modules["matplotlib.pyplot"]
            if plt.get_fignums():
                plt.show()
    except Exception:
        _cwm_error = traceback.format_exc()
    finally:
        sys.stdout, sys.stderr = old_out, old_err
    elapsed_ms = int((time.perf_counter() - t0) * 1000)
    return json.dumps({
        "stdout": _cwm_stdout.getvalue(),
        "stderr": _cwm_stderr.getvalue(),
        "text": _cwm_text,
        "html": _cwm_html,
        "images": _cwm_images,
        "error": _cwm_error,
        "durationMs": elapsed_ms,
        "variables": _cwm_inspect_vars(),
        "files": _cwm_list_files(),
    })

def _cwm_write_file(path, b64_data):
    parent = os.path.dirname(path)
    if parent:
        os.makedirs(parent, exist_ok=True)
    with open(path, "wb") as f:
        f.write(base64.b64decode(b64_data))
    return json.dumps(_cwm_list_files())

def _cwm_read_file(path):
    with open(path, "rb") as f:
        return base64.b64encode(f.read()).decode("ascii")

def _cwm_delete_file(path):
    if os.path.exists(path):
        if os.path.isdir(path):
            import shutil
            shutil.rmtree(path)
        else:
            os.remove(path)
    return json.dumps(_cwm_list_files())
\`);
      return instance;
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

function preprocessCellCode(rawCode) {
  const lines = rawCode.split('\\n');
  const outLines = [];
  const pipPackages = [];
  const notes = [];
  let sawFirstContent = false;
  let timeCell = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!sawFirstContent && trimmed !== '') {
      sawFirstContent = true;
      if (trimmed.startsWith('%%')) {
        if (/^%%time(it)?\\b/i.test(trimmed)) {
          timeCell = true;
        } else {
          notes.push('[note] Ignored cell magic: ' + trimmed);
        }
        outLines.push('# ' + trimmed);
        continue;
      }
    }

    if (/^[!%]pip3?\\s+install\\b/i.test(trimmed)) {
      const rest = trimmed.replace(/^[!%]pip3?\\s+install\\s+/i, '');
      const tokens = rest.split(/\\s+/).filter((t) => t && !t.startsWith('-'));
      for (const pkg of tokens) {
        if (pkg && !pipPackages.includes(pkg)) pipPackages.push(pkg);
      }
      outLines.push('# [cwm] ' + trimmed);
      continue;
    }

    if (/^%matplotlib\\b/i.test(trimmed)) {
      outLines.push('# [cwm] matplotlib inline enabled automatically');
      continue;
    }

    if (/^%[a-zA-Z_]/.test(trimmed)) {
      notes.push('[note] Ignored IPython magic: ' + trimmed);
      outLines.push('# [cwm] ' + trimmed);
      continue;
    }

    if (trimmed.startsWith('!')) {
      notes.push('[note] Shell command skipped in browser Wasm: ' + trimmed);
      outLines.push('# [cwm] ' + trimmed);
      continue;
    }

    outLines.push(line);
  }

  return { cleanCode: outLines.join('\\n'), pipPackages, notes, timeCell };
}

const PACKAGE_ALIASES = {
  sns: 'seaborn',
  np: 'numpy',
  pd: 'pandas',
  plt: 'matplotlib',
  sklearn: 'scikit-learn',
  pil: 'pillow',
  cv2: 'opencv-python',
  bs4: 'beautifulsoup4',
  tf: 'tensorflow',
};

function formatInstallError(err, pkgs) {
  const raw = err && err.message ? err.message : String(err);
  const hint = pkgs
    .map((p) => {
      const target = PACKAGE_ALIASES[String(p).toLowerCase()];
      return target ? 'Did you mean "' + target + '"?' : null;
    })
    .filter(Boolean)
    .join(' ');

  if (/Can't find a pure Python 3 wheel for '([^']+)'/i.test(raw)) {
    const match = raw.match(/Can't find a pure Python 3 wheel for '([^']+)'/i);
    const badPkg = match ? match[1] : pkgs.join(', ');
    return 'Could not install "' + badPkg + '" (not available as a browser-compatible wheel).' + (hint ? ' ' + hint : '');
  }
  if (/Can't fetch metadata for '([^']+)'/i.test(raw) || /404/i.test(raw)) {
    const match = raw.match(/Can't fetch metadata for '([^']+)'/i);
    const badPkg = match ? match[1] : pkgs.join(', ');
    return 'Package "' + badPkg + '" was not found on PyPI.' + (hint ? ' ' + hint : '');
  }

  const lines = raw.trim().split('\\n');
  const lastLine = lines[lines.length - 1] || raw;
  return lastLine + (hint ? ' ' + hint : '');
}

self.onmessage = async (event) => {
  const msg = event.data;
  if (!msg) return;
  const { type, runId } = msg;

  try {
    if (type === 'write_file') {
      const py = await ensurePyodide(runId);
      const safePath = msg.path.startsWith('/') ? msg.path : '/content/' + msg.path;
      py.globals.set('_cwm_fp', safePath);
      py.globals.set('_cwm_fb64', msg.base64);
      const filesJson = await py.runPythonAsync('_cwm_write_file(_cwm_fp, _cwm_fb64)');
      emit({ type: 'fs_result', runId, files: JSON.parse(filesJson) });
      return;
    }

    if (type === 'delete_file') {
      const py = await ensurePyodide(runId);
      const safePath = msg.path.startsWith('/') ? msg.path : '/content/' + msg.path;
      py.globals.set('_cwm_fp', safePath);
      const filesJson = await py.runPythonAsync('_cwm_delete_file(_cwm_fp)');
      emit({ type: 'fs_result', runId, files: JSON.parse(filesJson) });
      return;
    }

    if (type === 'list_files') {
      const py = await ensurePyodide(runId);
      const filesJson = await py.runPythonAsync('json.dumps(_cwm_list_files())');
      emit({ type: 'fs_result', runId, files: JSON.parse(filesJson) });
      return;
    }

    if (type === 'read_file') {
      const py = await ensurePyodide(runId);
      const safePath = msg.path.startsWith('/') ? msg.path : '/content/' + msg.path;
      py.globals.set('_cwm_fp', safePath);
      const b64 = await py.runPythonAsync('_cwm_read_file(_cwm_fp)');
      emit({ type: 'read_result', runId, base64: b64 });
      return;
    }

    if (type === 'install_pkg') {
      const py = await ensurePyodide(runId);
      const pkgs = Array.isArray(msg.packages) ? msg.packages : [];
      emit({ type: 'status', runId, state: 'busy', message: 'Installing ' + pkgs.join(', ') + '...' });
      await py.loadPackage('micropip');
      const micropip = py.pyimport('micropip');
      await micropip.install(pkgs);
      emit({ type: 'install_result', runId, ok: true, message: 'Installed: ' + pkgs.join(', ') });
      return;
    }

    if (type === 'run') {
      activeRunId = runId;
      const py = await ensurePyodide(runId);
      const { cleanCode, pipPackages, notes, timeCell } = preprocessCellCode(msg.code);

      if (pipPackages.length > 0) {
        emit({ type: 'status', runId, state: 'busy', message: 'Installing ' + pipPackages.join(', ') + '...' });
        try {
          await py.loadPackage('micropip');
          const micropip = py.pyimport('micropip');
          await micropip.install(pipPackages);
          notes.push('[micropip] Installed: ' + pipPackages.join(', '));
        } catch (installErr) {
          notes.push('[pip] ' + formatInstallError(installErr, pipPackages));
        }
      }

      emit({ type: 'status', runId, state: 'busy', message: 'Checking imports & running...' });

      try {
        await py.loadPackagesFromImports(cleanCode, {
          messageCallback: (m) => emit({ type: 'status', runId, state: 'busy', message: m }),
        });
      } catch (pkgErr) {
        // Non-fatal: let Python surface the actual ImportError
      }

      py.globals.set('_cwm_pending_code', cleanCode);
      const rawResult = await py.runPythonAsync('await _cwm_exec(_cwm_pending_code)');
      const parsed = JSON.parse(rawResult);

      const prefix = notes.length > 0 ? notes.join('\\n') + '\\n' : '';
      const suffix = timeCell ? (parsed.stdout ? '\\n' : '') + 'Wall time: ' + parsed.durationMs + ' ms' : '';
      parsed.stdout = prefix + (parsed.stdout || '') + suffix;

      if (activeRunId === runId) {
        emit({ type: 'result', runId, result: parsed });
      }
    }
  } catch (err) {
    if (type === 'run' && activeRunId === runId) {
      emit({
        type: 'result',
        runId,
        result: {
          stdout: '',
          stderr: '',
          text: null,
          html: null,
          images: [],
          error: err && err.message ? err.message : String(err),
          durationMs: 0,
          variables: [],
          files: [],
        },
      });
    } else if (type === 'install_pkg') {
      const pkgs = Array.isArray(msg.packages) ? msg.packages : [];
      emit({
        type: 'install_result',
        runId,
        ok: false,
        message: formatInstallError(err, pkgs),
      });
    } else {
      emit({
        type: 'fs_error',
        runId,
        error: err && err.message ? err.message : String(err),
      });
    }
  }
};
`;

interface PendingRequest {
  resolve: (data: unknown) => void;
  reject?: (err: Error) => void;
  onStatus?: (message: string) => void;
}

let worker: Worker | null = null;
let workerBlobUrl: string | null = null;
let kernelState: KernelState = 'idle';
let pendingRequests = new Map<string, PendingRequest>();
let executionChain: Promise<void> = Promise.resolve();
let lastVariables: KernelVariable[] = [];
let lastFiles: KernelFileEntry[] = [];
const stateListeners = new Set<KernelStateListener>();
const telemetryListeners = new Set<(vars: KernelVariable[], files: KernelFileEntry[]) => void>();

function setKernelState(state: KernelState, message?: string): void {
  kernelState = state;
  for (const listener of stateListeners) {
    listener(state, message);
  }
}

function emitTelemetry(): void {
  for (const listener of telemetryListeners) {
    listener(lastVariables, lastFiles);
  }
}

export function getKernelState(): KernelState {
  return kernelState;
}

export function getLastKernelTelemetry(): { variables: KernelVariable[]; files: KernelFileEntry[] } {
  return { variables: lastVariables, files: lastFiles };
}

export function subscribeKernelState(listener: KernelStateListener): () => void {
  stateListeners.add(listener);
  listener(kernelState);
  return () => {
    stateListeners.delete(listener);
  };
}

export function subscribeKernelTelemetry(
  listener: (vars: KernelVariable[], files: KernelFileEntry[]) => void
): () => void {
  telemetryListeners.add(listener);
  listener(lastVariables, lastFiles);
  return () => {
    telemetryListeners.delete(listener);
  };
}

function createWorker(): Worker {
  if (!workerBlobUrl) {
    workerBlobUrl = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }));
  }
  const w = new Worker(workerBlobUrl);

  w.onmessage = (event: MessageEvent) => {
    const data = event.data as Record<string, unknown>;
    const runId = typeof data?.runId === 'string' ? data.runId : '';
    if (!runId) return;
    const pending = pendingRequests.get(runId);
    if (!pending) return;

    if (data.type === 'status') {
      if (typeof data.state === 'string') {
        setKernelState(data.state as KernelState, String(data.message ?? ''));
      }
      if (typeof data.message === 'string') pending.onStatus?.(data.message);
      return;
    }

    if (data.type === 'result' && data.result && typeof data.result === 'object') {
      pendingRequests.delete(runId);
      const r = data.result as {
        stdout?: string;
        stderr?: string;
        text?: string | null;
        html?: string | null;
        images?: string[];
        error?: string | null;
        durationMs?: number;
        variables?: KernelVariable[];
        files?: KernelFileEntry[];
      };

      const outputs: CellOutput[] = [];
      if (r.stdout) outputs.push({ kind: 'stream', name: 'stdout', text: r.stdout.replace(/\n$/, '') });
      if (r.stderr) outputs.push({ kind: 'stream', name: 'stderr', text: r.stderr.replace(/\n$/, '') });
      if (Array.isArray(r.images)) {
        for (const img of r.images) {
          outputs.push({ kind: 'image', mime: 'image/png', data: img });
        }
      }
      if (r.html) outputs.push({ kind: 'html', html: r.html });
      if (r.text !== null && r.text !== undefined) outputs.push({ kind: 'text', text: r.text });
      if (r.error) outputs.push({ kind: 'error', text: r.error.trimEnd() });

      lastVariables = Array.isArray(r.variables) ? r.variables : lastVariables;
      lastFiles = Array.isArray(r.files) ? r.files : lastFiles;
      emitTelemetry();

      setKernelState(pendingRequests.size > 0 ? 'busy' : 'idle');
      pending.resolve({
        outputs,
        variables: lastVariables,
        files: lastFiles,
        durationMs: r.durationMs ?? 0,
      } satisfies CellExecutionResult);
      return;
    }

    if (data.type === 'fs_result') {
      pendingRequests.delete(runId);
      lastFiles = Array.isArray(data.files) ? (data.files as KernelFileEntry[]) : lastFiles;
      emitTelemetry();
      setKernelState(pendingRequests.size > 0 ? 'busy' : 'idle');
      pending.resolve(lastFiles);
      return;
    }

    if (data.type === 'read_result') {
      pendingRequests.delete(runId);
      setKernelState(pendingRequests.size > 0 ? 'busy' : 'idle');
      pending.resolve(String(data.base64 ?? ''));
      return;
    }

    if (data.type === 'install_result') {
      pendingRequests.delete(runId);
      setKernelState(pendingRequests.size > 0 ? 'busy' : 'idle');
      pending.resolve({ ok: Boolean(data.ok), message: String(data.message ?? '') });
      return;
    }

    if (data.type === 'fs_error') {
      pendingRequests.delete(runId);
      setKernelState(pendingRequests.size > 0 ? 'busy' : 'idle');
      pending.reject?.(new Error(String(data.error ?? 'Worker filesystem error')));
    }
  };

  w.onerror = (err) => {
    const msg = err.message || 'Python WebAssembly worker failed.';
    setKernelState('error', msg);
    for (const [, pending] of pendingRequests) {
      pending.reject?.(new Error(msg));
    }
    pendingRequests.clear();
  };

  return w;
}

function getWorker(): Worker {
  if (!worker) {
    worker = createWorker();
  }
  return worker;
}

function sendQueued<T>(
  message: Record<string, unknown>,
  onStatus?: (message: string) => void
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    executionChain = executionChain.then(
      () =>
        new Promise<void>((release) => {
          const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          pendingRequests.set(runId, {
            onStatus,
            resolve: (data) => {
              resolve(data as T);
              release();
            },
            reject: (err) => {
              reject(err);
              release();
            },
          });
          setKernelState('busy', String(message.busyMessage ?? 'Working...'));
          getWorker().postMessage({ ...message, runId });
        })
    );
  });
}

export function executePythonCellRich(
  code: string,
  onStatus?: (message: string) => void
): Promise<CellExecutionResult> {
  return sendQueued<CellExecutionResult>(
    { type: 'run', code, busyMessage: 'Running Python (Wasm CPU)...' },
    onStatus
  );
}

export async function executePythonCell(
  code: string,
  onStatus?: (message: string) => void
): Promise<CellOutput[]> {
  const res = await executePythonCellRich(code, onStatus);
  return res.outputs;
}

export function writeKernelFile(path: string, base64: string): Promise<KernelFileEntry[]> {
  return sendQueued<KernelFileEntry[]>({
    type: 'write_file',
    path,
    base64,
    busyMessage: `Uploading ${path}...`,
  });
}

export function deleteKernelFile(path: string): Promise<KernelFileEntry[]> {
  return sendQueued<KernelFileEntry[]>({
    type: 'delete_file',
    path,
    busyMessage: `Deleting ${path}...`,
  });
}

export function listKernelFiles(): Promise<KernelFileEntry[]> {
  return sendQueued<KernelFileEntry[]>({
    type: 'list_files',
    busyMessage: 'Listing /content...',
  });
}

export function readKernelFile(path: string): Promise<string> {
  return sendQueued<string>({
    type: 'read_file',
    path,
    busyMessage: `Reading ${path}...`,
  });
}

export function installPythonPackages(
  packages: string[],
  onStatus?: (msg: string) => void
): Promise<{ ok: boolean; message: string }> {
  return sendQueued<{ ok: boolean; message: string }>(
    { type: 'install_pkg', packages, busyMessage: `Installing ${packages.join(', ')}...` },
    onStatus
  );
}

export function restartPythonKernel(): void {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  for (const [, pending] of pendingRequests) {
    pending.resolve({
      outputs: [{ kind: 'error', text: 'Kernel interrupted / restarted.' }],
      variables: [],
      files: lastFiles,
      durationMs: 0,
    });
  }
  pendingRequests.clear();
  executionChain = Promise.resolve();
  lastVariables = [];
  emitTelemetry();
  setKernelState('idle', 'Kernel restarted');
}

export async function runPythonInBrowser(
  code: string,
  onStatus?: (msg: string) => void
): Promise<ConsoleEntry[]> {
  const outputs = await executePythonCell(code, onStatus);
  const logs: ConsoleEntry[] = [];
  for (const out of outputs) {
    if (out.kind === 'stream') {
      logs.push({ level: out.name === 'stderr' ? 'error' : 'log', text: out.text });
    } else if (out.kind === 'text') {
      logs.push({ level: 'info', text: `=> ${out.text}` });
    } else if (out.kind === 'error') {
      logs.push({ level: 'error', text: out.text });
    } else if (out.kind === 'image') {
      logs.push({
        level: 'info',
        text: '[Image/Figure generated — open in a .ipynb Notebook tab to view inline]',
      });
    }
  }
  return logs;
}
