import type { CellOutput } from '../execution/pyodideRunner';

export type NotebookCellKind = 'code' | 'markdown';

export interface ParsedNotebookCell {
  id: string;
  kind: NotebookCellKind;
  source: string;
  executionCount: number | null;
  outputs: CellOutput[];
}

export function generateCellId(): string {
  return `cell-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createStarterNotebookCells(): ParsedNotebookCell[] {
  return [
    {
      id: generateCellId(),
      kind: 'markdown',
      source: `# Collaborative Python Notebook\n\nRuns **100% locally in your browser** via Pyodide WebAssembly (CPU). Variables persist across cells, and outputs/plots sync live to everyone in the room.\n\n- Press **Shift + Enter** to run a cell.\n- Use **Export .ipynb** to download a standard Jupyter notebook.`,
      executionCount: null,
      outputs: [],
    },
    {
      id: generateCellId(),
      kind: 'code',
      source: `# Variables persist across cells!
values = [i ** 2 for i in range(1, 8)]
print("Squares:", values)
sum(values)`,
      executionCount: null,
      outputs: [],
    },
    {
      id: generateCellId(),
      kind: 'code',
      source: `# Optional: uncomment to test numpy & matplotlib (downloads once, then cached)
# import numpy as np
# import matplotlib.pyplot as plt
# x = np.linspace(0, 2 * np.pi, 100)
# plt.plot(x, np.sin(x))
# plt.title("sin(x)")
# plt.show()
print("Previous sum * 2 =", sum(values) * 2)`,
      executionCount: null,
      outputs: [],
    },
  ];
}

function joinSourceLines(src: unknown): string {
  if (typeof src === 'string') return src;
  if (Array.isArray(src)) return src.map(String).join('');
  return '';
}

function parseJupyterOutputs(rawOutputs: unknown): CellOutput[] {
  if (!Array.isArray(rawOutputs)) return [];
  const results: CellOutput[] = [];

  for (const item of rawOutputs) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const type = String(o.output_type ?? '');

    if (type === 'stream') {
      const name = o.name === 'stderr' ? 'stderr' : 'stdout';
      const text = joinSourceLines(o.text).replace(/\n$/, '');
      if (text) results.push({ kind: 'stream', name, text });
    } else if (type === 'execute_result' || type === 'display_data') {
      const data = o.data as Record<string, unknown> | undefined;
      if (!data) continue;
      if (data['image/png']) {
        const b64 = joinSourceLines(data['image/png']).replace(/\s+/g, '');
        results.push({ kind: 'image', mime: 'image/png', data: b64 });
      } else if (data['text/html']) {
        results.push({ kind: 'html', html: joinSourceLines(data['text/html']) });
      } else if (data['text/plain']) {
        results.push({ kind: 'text', text: joinSourceLines(data['text/plain']) });
      }
    } else if (type === 'error') {
      const ename = String(o.ename ?? 'Error');
      const evalue = String(o.evalue ?? '');
      const tb = Array.isArray(o.traceback) ? o.traceback.map(String).join('\n') : '';
      results.push({ kind: 'error', text: tb || `${ename}: ${evalue}` });
    }
  }

  return results;
}

export function parseIpynb(rawJson: string): ParsedNotebookCell[] {
  const parsed = JSON.parse(rawJson) as { cells?: unknown[] };
  if (!Array.isArray(parsed.cells)) {
    throw new Error('Invalid .ipynb file: missing "cells" array.');
  }

  return parsed.cells
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .map((c) => {
      const rawType = String(c.cell_type ?? 'code');
      const kind: NotebookCellKind = rawType === 'markdown' ? 'markdown' : 'code';
      const id = typeof c.id === 'string' && c.id.trim() ? c.id.trim() : generateCellId();
      const source = joinSourceLines(c.source);
      const executionCount =
        typeof c.execution_count === 'number' ? c.execution_count : null;
      const outputs = kind === 'code' ? parseJupyterOutputs(c.outputs) : [];
      return { id, kind, source, executionCount, outputs };
    });
}

function splitToLines(text: string): string[] {
  if (!text) return [];
  const lines = text.split('\n');
  return lines.map((line, idx) => (idx < lines.length - 1 ? `${line}\n` : line));
}

export function serializeIpynb(cells: ParsedNotebookCell[]): string {
  const ipynbCells = cells.map((cell) => {
    if (cell.kind === 'markdown') {
      return {
        cell_type: 'markdown',
        id: cell.id,
        metadata: {},
        source: splitToLines(cell.source),
      };
    }

    const outputs = cell.outputs.map((out) => {
      if (out.kind === 'stream') {
        return {
          output_type: 'stream',
          name: out.name,
          text: splitToLines(`${out.text}\n`),
        };
      }
      if (out.kind === 'image') {
        return {
          output_type: 'display_data',
          metadata: {},
          data: { 'image/png': out.data },
        };
      }
      if (out.kind === 'html') {
        return {
          output_type: 'execute_result',
          execution_count: cell.executionCount ?? 1,
          metadata: {},
          data: { 'text/html': splitToLines(out.html) },
        };
      }
      if (out.kind === 'text') {
        return {
          output_type: 'execute_result',
          execution_count: cell.executionCount ?? 1,
          metadata: {},
          data: { 'text/plain': splitToLines(out.text) },
        };
      }
      return {
        output_type: 'error',
        ename: 'Error',
        evalue: out.text.split('\n').pop() ?? out.text,
        traceback: out.text.split('\n'),
      };
    });

    return {
      cell_type: 'code',
      id: cell.id,
      execution_count: cell.executionCount,
      metadata: {},
      outputs,
      source: splitToLines(cell.source),
    };
  });

  return JSON.stringify(
    {
      cells: ipynbCells,
      metadata: {
        kernelspec: {
          display_name: 'Python 3 (Pyodide Wasm)',
          language: 'python',
          name: 'python3',
        },
        language_info: {
          name: 'python',
          version: '3.12',
        },
      },
      nbformat: 4,
      nbformat_minor: 5,
    },
    null,
    2
  );
}

export function serializeNotebookAsPy(cells: ParsedNotebookCell[]): string {
  const sections: string[] = [];
  for (const cell of cells) {
    if (cell.kind === 'markdown') {
      const commented = cell.source
        .split('\n')
        .map((line) => `# ${line}`)
        .join('\n');
      sections.push(`# %% [markdown]\n${commented}`);
    } else {
      sections.push(`# %%\n${cell.source}`);
    }
  }
  return `${sections.join('\n\n')}\n`;
}

export interface OutlineItem {
  cellId: string;
  level: number;
  text: string;
}

export function extractNotebookOutline(
  cells: Array<{ id: string; kind: NotebookCellKind; sourceText: string }>
): OutlineItem[] {
  const items: OutlineItem[] = [];
  for (const cell of cells) {
    if (cell.kind !== 'markdown') continue;
    for (const line of cell.sourceText.split('\n')) {
      const m = line.match(/^(#{1,3})\s+(.+)$/);
      if (m) {
        items.push({
          cellId: cell.id,
          level: m[1].length,
          text: m[2].replace(/[*`]/g, '').trim(),
        });
      }
    }
  }
  return items;
}

export function getSnippetForDataFile(filename: string): string {
  const path = `/content/${filename}`;
  const lower = filename.toLowerCase();
  if (lower.endsWith('.csv')) {
    return `import pandas as pd\ndf = pd.read_csv("${path}")\ndf.head()`;
  }
  if (lower.endsWith('.tsv')) {
    return `import pandas as pd\ndf = pd.read_csv("${path}", sep="\\t")\ndf.head()`;
  }
  if (lower.endsWith('.json')) {
    return `import json\nwith open("${path}", "r", encoding="utf-8") as f:\n    data = json.load(f)\ndata`;
  }
  if (/\.(png|jpe?g|webp|gif|bmp)$/i.test(lower)) {
    return `from PIL import Image\nimg = Image.open("${path}")\nprint("Image size:", img.size, "mode:", img.mode)\nimg`;
  }
  if (lower.endsWith('.npy')) {
    return `import numpy as np\narr = np.load("${path}")\narr`;
  }
  if (lower.endsWith('.txt') || lower.endsWith('.md')) {
    return `with open("${path}", "r", encoding="utf-8") as f:\n    text = f.read()\nprint(text[:500])`;
  }
  return `with open("${path}", "rb") as f:\n    raw = f.read()\nprint("Bytes loaded:", len(raw))`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
