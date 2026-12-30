import type { ConsoleEntry } from './jsRunner';

interface PyodideInstance {
  setStdout: (opts: { batched: (msg: string) => void }) => void;
  setStderr: (opts: { batched: (msg: string) => void }) => void;
  runPythonAsync: (code: string) => Promise<unknown>;
}

declare global {
  interface Window {
    loadPyodide?: (opts: { indexURL: string }) => Promise<PyodideInstance>;
  }
}

const PYODIDE_BASE = 'https://cdn.jsdelivr.net/pyodide/v0.27.4/full/';
let pyodidePromise: Promise<PyodideInstance> | null = null;

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Pyodide WebAssembly runtime from CDN.'));
    document.head.appendChild(script);
  });
}

async function getPyodide(onStatus?: (msg: string) => void): Promise<PyodideInstance> {
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      onStatus?.('Loading Python WebAssembly runtime (~10 MB, cached after first run)...');
      await loadScript(`${PYODIDE_BASE}pyodide.js`);
      if (!window.loadPyodide) {
        throw new Error('Pyodide loader did not initialize.');
      }
      return window.loadPyodide({ indexURL: PYODIDE_BASE });
    })().catch((err) => {
      pyodidePromise = null;
      throw err;
    });
  }
  return pyodidePromise;
}

export async function runPythonInBrowser(
  code: string,
  onStatus?: (msg: string) => void
): Promise<ConsoleEntry[]> {
  const logs: ConsoleEntry[] = [];
  const pyodide = await getPyodide(onStatus);
  pyodide.setStdout({
    batched: (msg: string) => logs.push({ level: 'log', text: msg }),
  });
  pyodide.setStderr({
    batched: (msg: string) => logs.push({ level: 'error', text: msg }),
  });

  try {
    const result = await pyodide.runPythonAsync(code);
    if (result !== undefined && result !== null && String(result).trim() !== '') {
      logs.push({ level: 'info', text: `=> ${String(result)}` });
    }
  } catch (err) {
    logs.push({
      level: 'error',
      text: err instanceof Error ? err.message : String(err),
    });
  }

  return logs;
}
