import type { ConsoleEntry } from './jsRunner';

export type CellOutput =
  | { kind: 'stream'; name: 'stdout' | 'stderr'; text: string }
  | { kind: 'text'; text: string }
  | { kind: 'image'; mime: 'image/png'; data: string }
  | { kind: 'html'; html: string }
  | { kind: 'error'; text: string };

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
      // Install lightweight helper harness for capturing rich outputs & matplotlib PNGs
      await pyodide.runPythonAsync(\`
import sys, io, base64, json, ast, traceback

_cwm_ns = {"__name__": "__main__"}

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
                if hasattr(val, "_repr_html_"):
                    try:
                        h = val._repr_html_()
                        if isinstance(h, str) and h.strip():
                            _cwm_html = h
                    except Exception:
                        pass
                if _cwm_html is None:
                    _cwm_text = repr(val)
        # Flush any open matplotlib figures even if user didn't call plt.show()
        if "matplotlib.pyplot" in sys.modules:
            plt = sys.modules["matplotlib.pyplot"]
            if plt.get_fignums():
                plt.show()
    except Exception:
        _cwm_error = traceback.format_exc()
    finally:
        sys.stdout, sys.stderr = old_out, old_err
    return json.dumps({
        "stdout": _cwm_stdout.getvalue(),
        "stderr": _cwm_stderr.getvalue(),
        "text": _cwm_text,
        "html": _cwm_html,
        "images": _cwm_images,
        "error": _cwm_error,
    })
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

  return {
    cleanCode: outLines.join('\\n'),
    pipPackages,
    notes,
    timeCell,
  };
}

self.onmessage = async (event) => {
  const msg = event.data;
  if (!msg || msg.type !== 'run') return;
  const { runId, code } = msg;
  activeRunId = runId;

  try {
    const py = await ensurePyodide(runId);
    const { cleanCode, pipPackages, notes, timeCell } = preprocessCellCode(code);

    if (pipPackages.length > 0) {
      emit({ type: 'status', runId, state: 'busy', message: 'Installing ' + pipPackages.join(', ') + '...' });
      try {
        await py.loadPackage('micropip');
        const micropip = py.pyimport('micropip');
        await micropip.install(pipPackages);
        notes.push('[micropip] Installed: ' + pipPackages.join(', '));
      } catch (installErr) {
        notes.push('[micropip] Install warning: ' + (installErr && installErr.message ? installErr.message : String(installErr)));
      }
    }

    emit({ type: 'status', runId, state: 'busy', message: 'Checking imports & running...' });

    // Automatically load Pyodide wheels (numpy, pandas, matplotlib, scipy, etc.) when imported
    try {
      await py.loadPackagesFromImports(cleanCode, {
        messageCallback: (m) => emit({ type: 'status', runId, state: 'busy', message: m }),
      });
    } catch (pkgErr) {
      // Non-fatal: let Python execution surface the real ImportError if a wheel isn't available
    }

    const startMs = Date.now();
    py.globals.set('_cwm_pending_code', cleanCode);
    const rawResult = await py.runPythonAsync('await _cwm_exec(_cwm_pending_code)');
    const parsed = JSON.parse(rawResult);
    const elapsedMs = Date.now() - startMs;

    const prefix = notes.length > 0 ? notes.join('\\n') + '\\n' : '';
    const suffix = timeCell ? (parsed.stdout ? '\\n' : '') + 'Wall time: ' + elapsedMs + ' ms' : '';
    parsed.stdout = prefix + (parsed.stdout || '') + suffix;

    if (activeRunId === runId) {
      emit({ type: 'result', runId, result: parsed });
    }
  } catch (err) {
    if (activeRunId === runId) {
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
        },
      });
    }
  }
};
`;

interface PendingRun {
  resolve: (outputs: CellOutput[]) => void;
  onStatus?: (message: string) => void;
}

let worker: Worker | null = null;
let workerBlobUrl: string | null = null;
let kernelState: KernelState = 'idle';
let pendingQueue = new Map<string, PendingRun>();
let executionChain: Promise<void> = Promise.resolve();
const stateListeners = new Set<KernelStateListener>();

function setKernelState(state: KernelState, message?: string): void {
  kernelState = state;
  for (const listener of stateListeners) {
    listener(state, message);
  }
}

export function getKernelState(): KernelState {
  return kernelState;
}

export function subscribeKernelState(listener: KernelStateListener): () => void {
  stateListeners.add(listener);
  listener(kernelState);
  return () => {
    stateListeners.delete(listener);
  };
}

function createWorker(): Worker {
  if (!workerBlobUrl) {
    workerBlobUrl = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }));
  }
  const w = new Worker(workerBlobUrl);

  w.onmessage = (event: MessageEvent) => {
    const data = event.data as {
      type?: string;
      runId?: string;
      state?: KernelState;
      message?: string;
      result?: {
        stdout?: string;
        stderr?: string;
        text?: string | null;
        html?: string | null;
        images?: string[];
        error?: string | null;
      };
    };
    if (!data?.runId) return;
    const pending = pendingQueue.get(data.runId);
    if (!pending) return;

    if (data.type === 'status') {
      if (data.state) setKernelState(data.state, data.message);
      if (data.message) pending.onStatus?.(data.message);
      return;
    }

    if (data.type === 'result' && data.result) {
      pendingQueue.delete(data.runId);
      const outputs: CellOutput[] = [];
      const r = data.result;
      if (r.stdout) outputs.push({ kind: 'stream', name: 'stdout', text: r.stdout.replace(/\n$/, '') });
      if (r.stderr) outputs.push({ kind: 'stream', name: 'stderr', text: r.stderr.replace(/\n$/, '') });
      if (r.images && r.images.length > 0) {
        for (const img of r.images) {
          outputs.push({ kind: 'image', mime: 'image/png', data: img });
        }
      }
      if (r.html) outputs.push({ kind: 'html', html: r.html });
      if (r.text !== null && r.text !== undefined) outputs.push({ kind: 'text', text: r.text });
      if (r.error) outputs.push({ kind: 'error', text: r.error.trimEnd() });

      setKernelState(pendingQueue.size > 0 ? 'busy' : 'idle');
      pending.resolve(outputs);
    }
  };

  w.onerror = (err) => {
    const msg = err.message || 'Python WebAssembly worker failed.';
    setKernelState('error', msg);
    for (const [, pending] of pendingQueue) {
      pending.resolve([{ kind: 'error', text: msg }]);
    }
    pendingQueue.clear();
  };

  return w;
}

function getWorker(): Worker {
  if (!worker) {
    worker = createWorker();
  }
  return worker;
}

export function executePythonCell(
  code: string,
  onStatus?: (message: string) => void
): Promise<CellOutput[]> {
  return new Promise<CellOutput[]>((resolve) => {
    executionChain = executionChain.then(
      () =>
        new Promise<void>((release) => {
          const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          pendingQueue.set(runId, {
            onStatus,
            resolve: (outputs) => {
              resolve(outputs);
              release();
            },
          });
          setKernelState('busy', 'Running Python (Wasm CPU)...');
          getWorker().postMessage({ type: 'run', runId, code });
        })
    );
  });
}

export function restartPythonKernel(): void {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  for (const [, pending] of pendingQueue) {
    pending.resolve([{ kind: 'error', text: 'Kernel interrupted / restarted.' }]);
  }
  pendingQueue.clear();
  executionChain = Promise.resolve();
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
      logs.push({ level: 'info', text: '[Matplotlib figure generated — open in a .ipynb Notebook tab to view inline plots]' });
    }
  }
  return logs;
}
