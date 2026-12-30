import type { ConsoleEntry } from './jsRunner';

export interface WebGpuCapability {
  supported: boolean;
  label: string;
  detail: string;
}

interface NavigatorGpuLike {
  gpu?: {
    requestAdapter: () => Promise<{
      info?: { vendor?: string; architecture?: string; description?: string };
    } | null>;
  };
}

let cachedCapability: WebGpuCapability | null = null;

export async function detectWebGpu(): Promise<WebGpuCapability> {
  if (cachedCapability) return cachedCapability;

  const nav = navigator as Navigator & NavigatorGpuLike;
  if (!nav.gpu) {
    cachedCapability = {
      supported: false,
      label: 'CPU Only',
      detail: 'WebGPU is unavailable in this browser/context (requires Chrome/Edge/Firefox/Safari with HTTPS).',
    };
    return cachedCapability;
  }

  try {
    const adapter = await nav.gpu.requestAdapter();
    if (!adapter) {
      cachedCapability = {
        supported: false,
        label: 'CPU Only',
        detail: 'No WebGPU-compatible GPU adapter was returned by the browser.',
      };
      return cachedCapability;
    }

    const parts = [adapter.info?.vendor, adapter.info?.architecture, adapter.info?.description]
      .filter(Boolean)
      .join(' · ');

    cachedCapability = {
      supported: true,
      label: 'WebGPU Ready',
      detail: parts || 'Browser GPU compute available via WebGPU (note: NVIDIA CUDA is not available in Wasm).',
    };
    return cachedCapability;
  } catch {
    cachedCapability = {
      supported: false,
      label: 'CPU Only',
      detail: 'WebGPU adapter probe failed.',
    };
    return cachedCapability;
  }
}

function formatArg(a: unknown): string {
  if (typeof a === 'string') return a;
  try {
    const compact = JSON.stringify(a);
    if (compact && compact.length <= 120) return compact;
    return JSON.stringify(a, null, 2);
  } catch {
    return String(a);
  }
}

export async function runWebGpuScript(code: string): Promise<ConsoleEntry[]> {
  const logs: ConsoleEntry[] = [];
  const cap = await detectWebGpu();
  logs.push({
    level: 'info',
    text: cap.supported
      ? `GPU Runtime: ${cap.label} (${cap.detail}) — runs WebGPU compute shaders, not CUDA.`
      : `GPU Runtime: ${cap.label} — ${cap.detail}`,
  });

  const capturedConsole = {
    log: (...args: unknown[]) => logs.push({ level: 'log', text: args.map(formatArg).join(' ') }),
    warn: (...args: unknown[]) => logs.push({ level: 'warn', text: args.map(formatArg).join(' ') }),
    error: (...args: unknown[]) => logs.push({ level: 'error', text: args.map(formatArg).join(' ') }),
    info: (...args: unknown[]) => logs.push({ level: 'info', text: args.map(formatArg).join(' ') }),
  };

  const nav = navigator as Navigator & NavigatorGpuLike;
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
    ...args: string[]
  ) => (...fnArgs: unknown[]) => Promise<unknown>;

  try {
    const fn = new AsyncFunction('console', 'gpu', code);
    const start = performance.now();
    await fn(capturedConsole, nav.gpu);
    const elapsed = (performance.now() - start).toFixed(2);
    logs.push({ level: 'info', text: `Finished in ${elapsed} ms.` });
  } catch (err) {
    logs.push({
      level: 'error',
      text: err instanceof Error ? err.stack || err.message : String(err),
    });
  }

  return logs;
}
