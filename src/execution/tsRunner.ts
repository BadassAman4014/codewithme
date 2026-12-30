interface TypeScriptGlobal {
  transpileModule: (
    input: string,
    opts: {
      compilerOptions: {
        target: number;
        module: number;
        jsx: number;
        strict: boolean;
      };
    }
  ) => { outputText: string };
  ScriptTarget: { ES2022: number };
  ModuleKind: { None: number };
  JsxEmit: { React: number };
}

declare global {
  interface Window {
    ts?: TypeScriptGlobal;
  }
}

const TS_CDN = 'https://cdn.jsdelivr.net/npm/typescript@5.8.2/lib/typescript.js';
let tsPromise: Promise<TypeScriptGlobal> | null = null;

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load TypeScript compiler from CDN.'));
    document.head.appendChild(script);
  });
}

export async function transpileTypeScript(
  code: string,
  onStatus?: (msg: string) => void
): Promise<string> {
  if (!tsPromise) {
    tsPromise = (async () => {
      onStatus?.('Loading TypeScript transpiler (cached after first run)...');
      await loadScript(TS_CDN);
      if (!window.ts) {
        throw new Error('TypeScript compiler did not initialize.');
      }
      return window.ts;
    })().catch((err) => {
      tsPromise = null;
      throw err;
    });
  }

  const ts = await tsPromise;
  const result = ts.transpileModule(code, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.None,
      jsx: ts.JsxEmit.React,
      strict: false,
    },
  });
  return result.outputText;
}
