import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import * as Y from 'yjs';
import type { Awareness } from 'y-protocols/awareness';
import { EditorState, Compartment, Prec } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { indentWithTab } from '@codemirror/commands';
import { python } from '@codemirror/lang-python';
import { markdown } from '@codemirror/lang-markdown';
import { yCollab, yUndoManagerKeymap } from 'y-codemirror.next';
import {
  ArrowDown,
  ArrowUp,
  Braces,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Download,
  Eraser,
  FileCode2,
  FileText,
  FolderOpen,
  List,
  Package,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { NotebookCellView, RoomAsset } from '../hooks/useRoom';
import {
  extractNotebookOutline,
  parseIpynb,
  serializeNotebookAsPy,
  type NotebookCellKind,
  type ParsedNotebookCell,
} from '../lib/notebook';
import { vscodeDarkTheme, vscodeLightTheme } from '../lib/vscodeTheme';
import {
  deleteKernelFile,
  executePythonCellRich,
  installPythonPackages,
  readKernelFile,
  restartPythonKernel,
  subscribeKernelTelemetry,
  writeKernelFile,
  type CellOutput,
  type KernelFileEntry,
  type KernelState,
  type KernelVariable,
} from '../execution/pyodideRunner';
import { triggerTextDownload } from '../sync/snapshot';
import { MarkdownView } from './MarkdownView';
import { NotebookSidePanel, type NotebookSideTab } from './NotebookSidePanel';

const MAX_SHARED_ASSET_BYTES = 512 * 1024; // 512 KB cap for Yjs P2P sync

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBlob(base64: string, mime = 'application/octet-stream'): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function guessMimeFromName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.json')) return 'application/json';
  return 'text/plain';
}

interface CellEditorProps {
  cellId: string;
  yText: Y.Text;
  awareness: Awareness;
  kind: NotebookCellKind;
  canEdit: boolean;
  darkMode: boolean;
  fontSize: number;
  onRunAdvance: () => void;
  onRunStay: () => void;
  onFocus: () => void;
}

function NotebookCellEditor({
  cellId,
  yText,
  awareness,
  kind,
  canEdit,
  darkMode,
  fontSize,
  onRunAdvance,
  onRunStay,
  onFocus,
}: CellEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const runAdvanceRef = useRef(onRunAdvance);
  runAdvanceRef.current = onRunAdvance;
  const runStayRef = useRef(onRunStay);
  runStayRef.current = onRunStay;
  const focusRef = useRef(onFocus);
  focusRef.current = onFocus;

  const compartments = useMemo(
    () => ({
      theme: new Compartment(),
      readOnly: new Compartment(),
      editable: new Compartment(),
      fontSize: new Compartment(),
    }),
    []
  );

  useEffect(() => {
    const parent = hostRef.current;
    if (!parent) return;

    const undoManager = new Y.UndoManager(yText);

    const cellSizing = EditorView.theme({
      '&': { fontSize: `${fontSize}px`, height: 'auto', minHeight: '42px' },
      '.cm-scroller': { overflow: 'auto', lineHeight: '1.5' },
      '.cm-content': { paddingTop: '8px', paddingBottom: '8px', minHeight: '42px' },
      '.cm-gutters': { minWidth: '38px' },
    });

    const state = EditorState.create({
      doc: yText.toString(),
      extensions: [
        basicSetup,
        Prec.highest(
          keymap.of([
            {
              key: 'Shift-Enter',
              run: () => {
                runAdvanceRef.current();
                return true;
              },
            },
            {
              key: 'Mod-Enter',
              run: () => {
                runStayRef.current();
                return true;
              },
            },
          ])
        ),
        keymap.of([...yUndoManagerKeymap, indentWithTab]),
        kind === 'markdown' ? markdown() : python(),
        compartments.theme.of(darkMode ? vscodeDarkTheme : vscodeLightTheme),
        compartments.readOnly.of(EditorState.readOnly.of(!canEdit)),
        compartments.editable.of(EditorView.editable.of(canEdit)),
        compartments.fontSize.of(cellSizing),
        EditorView.domEventHandlers({
          focus: () => focusRef.current(),
        }),
        yCollab(yText, awareness, { undoManager }),
      ],
    });

    const view = new EditorView({ state, parent });
    viewRef.current = view;

    return () => {
      undoManager.destroy();
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cellId, yText, awareness, kind, compartments]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: compartments.theme.reconfigure(darkMode ? vscodeDarkTheme : vscodeLightTheme),
    });
  }, [darkMode, compartments]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: [
        compartments.readOnly.reconfigure(EditorState.readOnly.of(!canEdit)),
        compartments.editable.reconfigure(EditorView.editable.of(canEdit)),
      ],
    });
  }, [canEdit, compartments]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: compartments.fontSize.reconfigure(
        EditorView.theme({
          '&': { fontSize: `${fontSize}px`, height: 'auto', minHeight: '42px' },
          '.cm-scroller': { overflow: 'auto', lineHeight: '1.5' },
          '.cm-content': { paddingTop: '8px', paddingBottom: '8px', minHeight: '42px' },
          '.cm-gutters': { minWidth: '38px' },
        })
      ),
    });
  }, [fontSize, compartments]);

  return <div ref={hostRef} className="w-full" />;
}

function downloadBase64Png(base64: string, filename: string): void {
  const blob = base64ToBlob(base64, 'image/png');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function CellOutputsView({
  cellIndex,
  outputs,
  isLocalOverride,
}: {
  cellIndex: number;
  outputs: CellOutput[];
  isLocalOverride: boolean;
}) {
  if (outputs.length === 0) return null;

  return (
    <div className="border-t border-[var(--vscode-border)] bg-[var(--vscode-panel)] px-3 py-2">
      {isLocalOverride && (
        <div className="type-status mb-1.5 text-[var(--vscode-warning)]">
          Local output (your browser kernel — room is read-only)
        </div>
      )}

      <div className="space-y-2">
        {outputs.map((out, idx) => {
          if (out.kind === 'stream') {
            return (
              <pre
                key={idx}
                className={`font-mono-code whitespace-pre-wrap break-words text-[12px] leading-[1.5] ${
                  out.name === 'stderr'
                    ? 'text-[var(--vscode-error)]'
                    : 'text-[var(--vscode-fg)]'
                }`}
              >
                {out.text}
              </pre>
            );
          }

          if (out.kind === 'text') {
            return (
              <pre
                key={idx}
                className="font-mono-code whitespace-pre-wrap break-words text-[12px] leading-[1.5] text-[var(--vscode-fg-strong)]"
              >
                {out.text}
              </pre>
            );
          }

          if (out.kind === 'error') {
            return (
              <pre
                key={idx}
                className="font-mono-code whitespace-pre-wrap break-words border-l-2 border-l-[var(--vscode-error)] bg-[var(--vscode-editor)] px-2.5 py-2 text-[12px] leading-[1.5] text-[var(--vscode-error)]"
              >
                {out.text}
              </pre>
            );
          }

          if (out.kind === 'image') {
            return (
              <div
                key={idx}
                className="group/img relative inline-block rounded-[2px] border border-[var(--vscode-border-strong)] bg-white p-2"
              >
                <img
                  src={`data:image/png;base64,${out.data}`}
                  alt={`Cell ${cellIndex + 1} output figure`}
                  className="max-h-[420px] max-w-full object-contain"
                />
                <button
                  type="button"
                  onClick={() => downloadBase64Png(out.data, `cell-${cellIndex + 1}-output.png`)}
                  title="Download PNG"
                  className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-[2px] border border-[#cecece] bg-white/95 px-2 py-1 text-[11px] font-medium text-[#1f1f1f] opacity-0 transition-opacity hover:bg-[#f3f3f3] group-hover/img:opacity-100"
                >
                  <Download className="h-3 w-3" />
                  <span>PNG</span>
                </button>
              </div>
            );
          }

          if (out.kind === 'html') {
            return (
              <iframe
                key={idx}
                title={`Cell HTML output ${idx + 1}`}
                sandbox=""
                srcDoc={`<!doctype html><html><head><style>body{font-family:system-ui,sans-serif;font-size:12px;margin:8px;color:#1f1f1f}table{border-collapse:collapse}th,td{border:1px solid #d4d4d4;padding:4px 8px;text-align:left}th{background:#f3f3f3}</style></head><body>${out.html}</body></html>`}
                className="h-48 w-full rounded-[2px] border border-[var(--vscode-border-strong)] bg-white"
              />
            );
          }

          return null;
        })}
      </div>
    </div>
  );
}

interface PreviewModalState {
  name: string;
  mime: string;
  base64: string;
}

function DataPreviewModal({
  item,
  onClose,
  onDownload,
}: {
  item: PreviewModalState | null;
  onClose: () => void;
  onDownload: () => void;
}) {
  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  if (!item) return null;

  const isImage = item.mime.startsWith('image/');
  let textContent = '';
  let csvRows: string[][] | null = null;

  if (!isImage) {
    try {
      const binary = atob(item.base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      textContent = new TextDecoder().decode(bytes);
      if (item.name.toLowerCase().endsWith('.csv')) {
        csvRows = textContent
          .split(/\r?\n/)
          .filter((l) => l.trim().length > 0)
          .slice(0, 50)
          .map((line) => line.split(',').map((c) => c.replace(/^"|"$/g, '')));
      }
    } catch {
      textContent = '(Binary file — click Download to inspect.)';
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--vscode-scrim)] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-[82vh] w-full max-w-[760px] flex-col rounded-[4px] border border-[var(--vscode-modal-border)] bg-[var(--vscode-panel)] text-[var(--vscode-fg)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--vscode-border)] px-4 py-2.5">
          <div className="min-w-0">
            <div className="font-mono-code truncate text-[13px] font-semibold text-[var(--vscode-fg-strong)]">
              /content/{item.name}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={onDownload} className="btn-secondary h-[26px]">
              <Download className="h-3 w-3" />
              <span>Download</span>
            </button>
            <button type="button" onClick={onClose} className="btn-ghost p-1" title="Close (Esc)">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-4">
          {isImage ? (
            <div className="flex justify-center rounded-[2px] border border-[var(--vscode-border)] bg-white p-3">
              <img
                src={`data:${item.mime};base64,${item.base64}`}
                alt={item.name}
                className="max-h-[60vh] max-w-full object-contain"
              />
            </div>
          ) : csvRows && csvRows.length > 0 ? (
            <table className="w-full border-collapse border border-[var(--vscode-border-strong)] text-left text-[12px]">
              <thead>
                <tr className="bg-[var(--vscode-shell)]">
                  {csvRows[0].map((col, idx) => (
                    <th
                      key={idx}
                      className="border border-[var(--vscode-border-strong)] px-2.5 py-1 font-semibold text-[var(--vscode-fg-strong)]"
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {csvRows.slice(1).map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-[var(--vscode-hover)]">
                    {row.map((val, cIdx) => (
                      <td
                        key={cIdx}
                        className="border border-[var(--vscode-border)] px-2.5 py-1 text-[var(--vscode-fg)]"
                      >
                        {val}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <pre className="font-mono-code whitespace-pre-wrap break-words text-[12px] text-[var(--vscode-fg)]">
              {textContent.slice(0, 12000)}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}

interface NotebookPaneProps {
  fileId: string;
  fileName: string;
  cells: NotebookCellView[];
  assets: RoomAsset[];
  awareness: Awareness;
  canEdit: boolean;
  darkMode: boolean;
  fontSize: number;
  kernelState: KernelState;
  kernelMessage?: string;
  exportContent: string;
  onAddCell: (kind: NotebookCellKind, atIndex?: number, initialSource?: string) => string | null;
  onDeleteCell: (cellId: string) => void;
  onMoveCell: (cellId: string, direction: 'up' | 'down') => void;
  onDuplicateCell: (cellId: string) => void;
  onConvertCellKind: (cellId: string) => void;
  onSetCellOutputs: (cellId: string, outputs: CellOutput[], executionCount: number) => void;
  onClearCellOutputs: (cellId: string) => void;
  onClearOutputs: () => void;
  onImportNotebook: (name: string, parsedCells: ParsedNotebookCell[]) => void;
  onUpsertAsset: (asset: Omit<RoomAsset, 'uploadedBy' | 'uploadedAt'>) => void;
  onDeleteAsset: (name: string) => void;
}

export function NotebookPane({
  fileId,
  fileName,
  cells,
  assets,
  awareness,
  canEdit,
  darkMode,
  fontSize,
  kernelState,
  kernelMessage,
  exportContent,
  onAddCell,
  onDeleteCell,
  onMoveCell,
  onDuplicateCell,
  onConvertCellKind,
  onSetCellOutputs,
  onClearCellOutputs,
  onClearOutputs,
  onImportNotebook,
  onUpsertAsset,
  onDeleteAsset,
}: NotebookPaneProps) {
  const [activeCellId, setActiveCellId] = useState<string | null>(cells[0]?.id ?? null);
  const [editingMarkdownIds, setEditingMarkdownIds] = useState<Set<string>>(() => new Set());
  const [runningCellId, setRunningCellId] = useState<string | null>(null);
  const [localStatus, setLocalStatus] = useState<string | null>(null);
  const [localOutputsMap, setLocalOutputsMap] = useState<
    Record<string, { outputs: CellOutput[]; executionCount: number }>
  >({});
  const [durationsMap, setDurationsMap] = useState<Record<string, number>>({});
  const [sideTab, setSideTab] = useState<NotebookSideTab | null>(null);
  const [runtimeMenuOpen, setRuntimeMenuOpen] = useState(false);
  const [fileMenuOpen, setFileMenuOpen] = useState(false);
  const [variables, setVariables] = useState<KernelVariable[]>([]);
  const [kernelFiles, setKernelFiles] = useState<KernelFileEntry[]>([]);
  const [uploading, setUploading] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [installMessage, setInstallMessage] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<PreviewModalState | null>(null);

  const execCounterRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dataInputRef = useRef<HTMLInputElement | null>(null);
  const syncedAssetsRef = useRef<Set<string>>(new Set());
  const cellRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    return subscribeKernelTelemetry((vars, files) => {
      setVariables(vars);
      setKernelFiles(files);
    });
  }, []);

  useEffect(() => {
    setLocalOutputsMap({});
    setActiveCellId(cells[0]?.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileId]);

  // Sync shared Yjs room assets into Pyodide's /content filesystem automatically
  useEffect(() => {
    if (assets.length === 0) return;
    for (const asset of assets) {
      const stamp = `${asset.name}:${asset.uploadedAt}`;
      if (syncedAssetsRef.current.has(stamp)) continue;
      syncedAssetsRef.current.add(stamp);
      void writeKernelFile(`/content/${asset.name}`, asset.base64).catch(() => {
        syncedAssetsRef.current.delete(stamp);
      });
    }
  }, [assets]);

  const outline = useMemo(
    () =>
      extractNotebookOutline(
        cells.map((c) => ({ id: c.id, kind: c.kind, sourceText: c.source.toString() }))
      ),
    [cells]
  );

  const toggleMarkdownEdit = (cellId: string, editing: boolean) => {
    setEditingMarkdownIds((prev) => {
      const next = new Set(prev);
      if (editing) next.add(cellId);
      else next.delete(cellId);
      return next;
    });
  };

  const ensureAssetsSyncedBeforeRun = async () => {
    for (const asset of assets) {
      const stamp = `${asset.name}:${asset.uploadedAt}`;
      if (!syncedAssetsRef.current.has(stamp)) {
        syncedAssetsRef.current.add(stamp);
        await writeKernelFile(`/content/${asset.name}`, asset.base64);
      }
    }
  };

  const runCell = async (cell: NotebookCellView, advance = false) => {
    if (cell.kind === 'markdown') {
      toggleMarkdownEdit(cell.id, false);
      return;
    }

    setActiveCellId(cell.id);
    setRunningCellId(cell.id);
    setLocalStatus('Starting Python Wasm kernel...');
    await ensureAssetsSyncedBeforeRun();

    const code = cell.source.toString();
    const res = await executePythonCellRich(code, (msg) => setLocalStatus(msg));
    execCounterRef.current += 1;
    const count = execCounterRef.current;

    setDurationsMap((prev) => ({ ...prev, [cell.id]: res.durationMs }));

    if (canEdit) {
      onSetCellOutputs(cell.id, res.outputs, count);
    } else {
      setLocalOutputsMap((prev) => ({
        ...prev,
        [cell.id]: { outputs: res.outputs, executionCount: count },
      }));
    }

    setRunningCellId(null);
    setLocalStatus(null);

    if (advance) {
      const idx = cells.findIndex((c) => c.id === cell.id);
      if (idx >= 0 && idx < cells.length - 1) {
        setActiveCellId(cells[idx + 1].id);
      } else if (canEdit) {
        const newId = onAddCell('code');
        if (newId) setActiveCellId(newId);
      }
    }
  };

  const runSubset = async (subset: NotebookCellView[]) => {
    setRuntimeMenuOpen(false);
    for (const cell of subset) {
      if (cell.kind === 'code') {
        await runCell(cell, false);
      }
    }
  };

  const handleRestart = (thenRunAll = false) => {
    setRuntimeMenuOpen(false);
    restartPythonKernel();
    syncedAssetsRef.current.clear();
    if (thenRunAll) {
      void runSubset(cells);
    }
  };

  const handleImportFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBannerMessage(null);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseIpynb(String(reader.result ?? ''));
        onImportNotebook(file.name, parsed);
      } catch (err) {
        setBannerMessage(err instanceof Error ? err.message : 'Failed to parse .ipynb file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleUploadDataFiles = async (fileList: FileList, shareWithRoom: boolean) => {
    setUploading(true);
    setBannerMessage(null);
    try {
      const items = Array.from(fileList);
      let localOnlyCount = 0;
      for (const file of items) {
        const buf = await file.arrayBuffer();
        const b64 = arrayBufferToBase64(buf);
        const safeName = file.name.replace(/[/\\]/g, '_');
        await writeKernelFile(`/content/${safeName}`, b64);
        if (shareWithRoom && canEdit && file.size <= MAX_SHARED_ASSET_BYTES) {
          onUpsertAsset({
            name: safeName,
            mime: file.type || guessMimeFromName(safeName),
            size: file.size,
            base64: b64,
          });
          syncedAssetsRef.current.add(`${safeName}:local`);
        } else if (shareWithRoom && file.size > MAX_SHARED_ASSET_BYTES) {
          localOnlyCount += 1;
        }
      }
      setSideTab('files');
      if (localOnlyCount > 0) {
        setBannerMessage(
          `${localOnlyCount} file(s) exceeded 512 KB and were mounted locally in /content/ (not broadcast over P2P).`
        );
      }
    } catch (err) {
      setBannerMessage(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteDataFile = async (name: string, isShared: boolean) => {
    if (isShared && canEdit) {
      onDeleteAsset(name);
    }
    try {
      await deleteKernelFile(`/content/${name}`);
    } catch {
      // Ignore if file wasn't mounted yet
    }
  };

  const readFileBase64 = async (name: string): Promise<{ base64: string; mime: string }> => {
    const shared = assets.find((a) => a.name === name);
    if (shared) return { base64: shared.base64, mime: shared.mime || guessMimeFromName(name) };
    const b64 = await readKernelFile(`/content/${name}`);
    return { base64: b64, mime: guessMimeFromName(name) };
  };

  const handleDownloadDataFile = async (name: string) => {
    try {
      const { base64, mime } = await readFileBase64(name);
      const blob = base64ToBlob(base64, mime);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setBannerMessage(err instanceof Error ? err.message : 'Failed to download file.');
    }
  };

  const handlePreviewDataFile = async (name: string) => {
    try {
      const { base64, mime } = await readFileBase64(name);
      setPreviewItem({ name, mime, base64 });
    } catch (err) {
      setBannerMessage(err instanceof Error ? err.message : 'Failed to preview file.');
    }
  };

  const handleInstallPackages = async (packages: string[]) => {
    setInstalling(true);
    setInstallMessage(`Installing ${packages.join(', ')}...`);
    try {
      const res = await installPythonPackages(packages, setInstallMessage);
      setInstallMessage(res.message);
    } catch (err) {
      setInstallMessage(err instanceof Error ? err.message : 'Package install failed.');
    } finally {
      setInstalling(false);
    }
  };

  const handleExportPy = () => {
    setFileMenuOpen(false);
    const pyCode = serializeNotebookAsPy(
      cells.map((c) => ({
        id: c.id,
        kind: c.kind,
        source: c.source.toString(),
        executionCount: c.executionCount,
        outputs: c.outputs,
      }))
    );
    const pyName = fileName.replace(/\.ipynb$/i, '') + '.py';
    triggerTextDownload(pyName, pyCode, 'text/x-python;charset=utf-8');
  };

  const handleJumpToCell = (cellId: string) => {
    setActiveCellId(cellId);
    cellRefs.current.get(cellId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const busy = kernelState === 'busy' || kernelState === 'loading' || runningCellId !== null;
  const activeIdx = cells.findIndex((c) => c.id === activeCellId);

  const railBtn = (tab: NotebookSideTab, label: string, icon: React.ReactNode, badge?: number) => (
    <button
      type="button"
      onClick={() => setSideTab((prev) => (prev === tab ? null : tab))}
      title={label}
      className={`relative flex h-12 w-12 items-center justify-center border-l-2 transition-colors ${
        sideTab === tab
          ? 'border-l-[var(--vscode-accent)] bg-[var(--vscode-hover)] text-[var(--vscode-fg-strong)]'
          : 'border-l-transparent text-[var(--vscode-fg-muted)] hover:bg-[var(--vscode-hover)] hover:text-[var(--vscode-fg-strong)]'
      }`}
    >
      {icon}
      {badge !== undefined && badge > 0 && (
        <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--vscode-accent)] px-1 text-[10px] font-semibold text-white tabular-nums">
          {badge > 9 ? '9+' : badge}
        </span>
      )}
    </button>
  );

  return (
    <div className="flex h-full flex-col bg-[var(--vscode-editor)]">
      {/* Colab-Style Top Menu & Action Toolbar */}
      <div className="relative flex flex-wrap items-center justify-between gap-2 border-b border-[var(--vscode-border)] bg-[var(--vscode-panel)] px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* File Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setFileMenuOpen((v) => !v);
                setRuntimeMenuOpen(false);
              }}
              className="btn-ghost h-[26px] gap-1 px-2 text-[var(--vscode-fg)]"
            >
              <span>File</span>
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>

            {fileMenuOpen && (
              <div
                onMouseLeave={() => setFileMenuOpen(false)}
                className="absolute left-0 top-full z-40 mt-1 w-48 rounded-[3px] border border-[var(--vscode-modal-border)] bg-[var(--vscode-panel)] py-1 shadow-lg"
              >
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setFileMenuOpen(false);
                      fileInputRef.current?.click();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] text-[var(--vscode-fg)] hover:bg-[var(--vscode-hover)]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Import .ipynb...</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setFileMenuOpen(false);
                    dataInputRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] text-[var(--vscode-fg)] hover:bg-[var(--vscode-hover)]"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>Upload CSV / Image...</span>
                </button>
                <div className="my-1 border-t border-[var(--vscode-border)]" />
                <button
                  type="button"
                  onClick={() => {
                    setFileMenuOpen(false);
                    triggerTextDownload(fileName, exportContent, 'application/x-ipynb+json');
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] text-[var(--vscode-fg)] hover:bg-[var(--vscode-hover)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download .ipynb</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportPy}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] text-[var(--vscode-fg)] hover:bg-[var(--vscode-hover)]"
                >
                  <FileCode2 className="h-3.5 w-3.5" />
                  <span>Download .py</span>
                </button>
              </div>
            )}
          </div>

          {/* Runtime Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setRuntimeMenuOpen((v) => !v);
                setFileMenuOpen(false);
              }}
              className="btn-ghost h-[26px] gap-1 px-2 text-[var(--vscode-fg)]"
            >
              <span>Runtime</span>
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>

            {runtimeMenuOpen && (
              <div
                onMouseLeave={() => setRuntimeMenuOpen(false)}
                className="absolute left-0 top-full z-40 mt-1 w-52 rounded-[3px] border border-[var(--vscode-modal-border)] bg-[var(--vscode-panel)] py-1 shadow-lg"
              >
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runSubset(cells)}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] text-[var(--vscode-fg)] hover:bg-[var(--vscode-hover)] disabled:opacity-40"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Run all</span>
                </button>
                <button
                  type="button"
                  disabled={busy || activeIdx <= 0}
                  onClick={() => void runSubset(cells.slice(0, activeIdx))}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] text-[var(--vscode-fg)] hover:bg-[var(--vscode-hover)] disabled:opacity-40"
                >
                  <Play className="h-3.5 w-3.5 opacity-60" />
                  <span>Run before</span>
                </button>
                <button
                  type="button"
                  disabled={busy || activeIdx < 0}
                  onClick={() => void runSubset(cells.slice(activeIdx))}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] text-[var(--vscode-fg)] hover:bg-[var(--vscode-hover)] disabled:opacity-40"
                >
                  <Play className="h-3.5 w-3.5 opacity-60" />
                  <span>Run selection and after</span>
                </button>
                <div className="my-1 border-t border-[var(--vscode-border)]" />
                <button
                  type="button"
                  onClick={() => handleRestart(false)}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] text-[var(--vscode-fg)] hover:bg-[var(--vscode-hover)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Restart kernel</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRestart(true)}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] text-[var(--vscode-fg)] hover:bg-[var(--vscode-hover)]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Restart and run all</span>
                </button>
                <div className="my-1 border-t border-[var(--vscode-border)]" />
                <button
                  type="button"
                  onClick={() => {
                    setRuntimeMenuOpen(false);
                    if (canEdit) onClearOutputs();
                    setLocalOutputsMap({});
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] text-[var(--vscode-fg)] hover:bg-[var(--vscode-hover)]"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  <span>Clear all outputs</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRuntimeMenuOpen(false);
                    setSideTab('packages');
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] text-[var(--vscode-fg)] hover:bg-[var(--vscode-hover)]"
                >
                  <Package className="h-3.5 w-3.5" />
                  <span>Install packages (pip)...</span>
                </button>
              </div>
            )}
          </div>

          <div className="mx-1 h-4 w-px bg-[var(--vscode-border-strong)]" />

          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => {
                  const id = onAddCell('code');
                  if (id) setActiveCellId(id);
                }}
                className="btn-secondary h-[26px]"
              >
                <Plus className="h-3 w-3" />
                <span>Code</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = onAddCell('markdown');
                  if (id) {
                    setActiveCellId(id);
                    toggleMarkdownEdit(id, true);
                  }
                }}
                className="btn-secondary h-[26px]"
              >
                <Plus className="h-3 w-3" />
                <span>Text</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => void runSubset(cells)}
            disabled={busy}
            className="btn-secondary h-[26px]"
            title="Run all code cells"
          >
            <Play className="h-3 w-3 fill-current text-[var(--vscode-success)]" />
            <span className="hidden sm:inline">Run all</span>
          </button>

          {busy && (
            <button
              type="button"
              onClick={() => handleRestart(false)}
              className="btn-secondary h-[26px] border-[var(--vscode-error)] text-[var(--vscode-error)]"
              title="Interrupt running cell and restart Python worker"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>Stop</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {(localStatus || kernelMessage) && busy && (
            <span className="type-status max-w-[260px] truncate text-[var(--vscode-accent)]">
              {localStatus || kernelMessage}
            </span>
          )}

          <button
            type="button"
            onClick={() => setSideTab((prev) => (prev === 'files' ? null : 'files'))}
            className={`btn-ghost h-[26px] gap-1 px-2 ${
              sideTab === 'files' ? 'btn-ghost-active' : ''
            }`}
            title="Toggle Files (/content) to upload CSV, images, and datasets"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Files</span>
          </button>
        </div>

        {/* Hidden file inputs */}
        <input
          ref={fileInputRef}
          id="notebook-import-input"
          name="importIpynb"
          type="file"
          accept=".ipynb,application/json"
          onChange={handleImportFile}
          className="hidden"
        />
        <input
          ref={dataInputRef}
          id="notebook-data-input"
          name="uploadDataFile"
          type="file"
          multiple
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              void handleUploadDataFiles(e.target.files, canEdit);
              e.target.value = '';
            }
          }}
          className="hidden"
        />
      </div>

      {bannerMessage && (
        <div className="type-chrome flex items-center justify-between border-b border-[var(--vscode-border-strong)] bg-[var(--vscode-shell)] px-3 py-1.5 text-[var(--vscode-warning)]">
          <span>{bannerMessage}</span>
          <button type="button" onClick={() => setBannerMessage(null)} className="btn-ghost p-0.5">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Colab Body: Compact Left Icon Rail + Optional Panel + Cells Canvas */}
      <div className="flex min-h-0 flex-1">
        {/* Colab Left Icon Rail */}
        <nav
          aria-label="Notebook tools"
          className="flex w-12 shrink-0 flex-col border-r border-[var(--vscode-border)] bg-[var(--vscode-shell)] py-1"
        >
          {railBtn(
            'files',
            'Files (/content)',
            <FolderOpen className="h-5 w-5" />,
            Math.max(assets.length, kernelFiles.filter((f) => !f.isDir).length)
          )}
          {railBtn('vars', 'Variables', <Braces className="h-5 w-5" />, variables.length)}
          {railBtn('outline', 'Table of Contents', <List className="h-5 w-5" />)}
          {railBtn('packages', 'Packages (pip)', <Package className="h-5 w-5" />)}
        </nav>

        {/* Optional Left Drawer */}
        <NotebookSidePanel
          activeTab={sideTab}
          sharedAssets={assets}
          kernelFiles={kernelFiles}
          variables={variables}
          outline={outline}
          canEdit={canEdit}
          uploading={uploading}
          installing={installing}
          installMessage={installMessage}
          onClose={() => setSideTab(null)}
          onUploadFiles={(fl, share) => void handleUploadDataFiles(fl, share)}
          onDeleteFile={(name, isShared) => void handleDeleteDataFile(name, isShared)}
          onDownloadFile={(name) => void handleDownloadDataFile(name)}
          onPreviewFile={(name) => void handlePreviewDataFile(name)}
          onInsertSnippet={(snippet) => {
            const insertIdx = activeIdx >= 0 ? activeIdx + 1 : cells.length;
            const newId = onAddCell('code', insertIdx, snippet);
            if (newId) handleJumpToCell(newId);
          }}
          onJumpToCell={handleJumpToCell}
          onInstallPackages={(pkgs) => void handleInstallPackages(pkgs)}
        />

        {/* Scrollable Cells Canvas */}
        <div className="flex-1 overflow-y-auto px-4 py-4">
          <div className="mx-auto max-w-[1000px] space-y-3">
            {cells.map((cell, index) => {
              const isActive = activeCellId === cell.id;
              const isRunning = runningCellId === cell.id;
              const isEditingMd = editingMarkdownIds.has(cell.id) && canEdit;
              const localOverride = localOutputsMap[cell.id];
              const displayedOutputs = localOverride ? localOverride.outputs : cell.outputs;
              const displayedCount = localOverride
                ? localOverride.executionCount
                : cell.executionCount;
              const elapsedMs = durationsMap[cell.id];

              return (
                <div
                  key={cell.id}
                  ref={(el) => {
                    if (el) cellRefs.current.set(cell.id, el);
                    else cellRefs.current.delete(cell.id);
                  }}
                  onMouseDown={() => setActiveCellId(cell.id)}
                  className={`group rounded-[2px] border transition-colors ${
                    isActive
                      ? 'border-[var(--vscode-border-strong)] border-l-2 border-l-[var(--vscode-accent)]'
                      : 'border-[var(--vscode-border)] hover:border-[var(--vscode-border-strong)]'
                  } bg-[var(--vscode-editor)]`}
                >
                  {/* Cell Header / Gutter Actions */}
                  <div className="flex items-center justify-between border-b border-[var(--vscode-border)] bg-[var(--vscode-shell)] px-2 py-1">
                    <div className="flex items-center gap-2">
                      {cell.kind === 'code' ? (
                        <button
                          type="button"
                          onClick={() => void runCell(cell, false)}
                          disabled={busy && !isRunning}
                          title={
                            canEdit
                              ? 'Run cell (Shift+Enter to advance, Ctrl+Enter to stay)'
                              : 'Run locally in your browser kernel'
                          }
                          className="btn-ghost h-[22px] px-1.5 text-[var(--vscode-fg)]"
                        >
                          <Play
                            className={`h-3 w-3 fill-current ${
                              isRunning
                                ? 'animate-pulse text-[var(--vscode-accent)]'
                                : 'text-[var(--vscode-success)]'
                            }`}
                          />
                          <span className="font-mono-code text-[11px] tabular-nums text-[var(--vscode-fg-muted)]">
                            [{isRunning ? '*' : displayedCount ?? ' '}]
                          </span>
                        </button>
                      ) : (
                        <span className="flex items-center gap-1.5 px-1.5 text-[11px] text-[var(--vscode-fg-muted)]">
                          <FileText className="h-3 w-3" />
                          <span>Text</span>
                        </span>
                      )}

                      {cell.kind === 'code' && (
                        <span className="flex items-center gap-2 text-[11px] text-[var(--vscode-fg-subtle)]">
                          <span className="flex items-center gap-1">
                            <Code2 className="h-3 w-3" />
                            <span>Python</span>
                          </span>
                          {elapsedMs !== undefined && (
                            <span className="font-mono-code tabular-nums">
                              {elapsedMs < 1000
                                ? `${elapsedMs} ms`
                                : `${(elapsedMs / 1000).toFixed(2)} s`}
                            </span>
                          )}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 opacity-80 transition-opacity group-hover:opacity-100">
                      {cell.kind === 'markdown' && canEdit && (
                        <button
                          type="button"
                          onClick={() => toggleMarkdownEdit(cell.id, !isEditingMd)}
                          className="btn-ghost h-[22px] px-1.5"
                          title={isEditingMd ? 'Render text (Shift+Enter)' : 'Edit text'}
                        >
                          {isEditingMd ? (
                            <Check className="h-3.5 w-3.5 text-[var(--vscode-success)]" />
                          ) : (
                            <Pencil className="h-3 w-3" />
                          )}
                        </button>
                      )}

                      {cell.kind === 'code' && displayedOutputs.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (canEdit) onClearCellOutputs(cell.id);
                            setLocalOutputsMap((prev) => {
                              const next = { ...prev };
                              delete next[cell.id];
                              return next;
                            });
                          }}
                          title="Clear cell output"
                          className="btn-ghost h-[22px] px-1"
                        >
                          <Eraser className="h-3 w-3" />
                        </button>
                      )}

                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => onConvertCellKind(cell.id)}
                            title={
                              cell.kind === 'code' ? 'Convert to Text cell' : 'Convert to Code cell'
                            }
                            className="btn-ghost h-[22px] px-1"
                          >
                            {cell.kind === 'code' ? (
                              <FileText className="h-3 w-3" />
                            ) : (
                              <Code2 className="h-3 w-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicateCell(cell.id)}
                            title="Duplicate cell"
                            className="btn-ghost h-[22px] px-1"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onMoveCell(cell.id, 'up')}
                            disabled={index === 0}
                            title="Move cell up"
                            className="btn-ghost h-[22px] px-1 disabled:opacity-30"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onMoveCell(cell.id, 'down')}
                            disabled={index === cells.length - 1}
                            title="Move cell down"
                            className="btn-ghost h-[22px] px-1 disabled:opacity-30"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const id = onAddCell('code', index + 1);
                              if (id) setActiveCellId(id);
                            }}
                            title="Insert code cell below"
                            className="btn-ghost h-[22px] px-1"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                          {cells.length > 1 && (
                            <button
                              type="button"
                              onClick={() => onDeleteCell(cell.id)}
                              title="Delete cell"
                              className="btn-ghost h-[22px] px-1 hover:text-[var(--vscode-error)]"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Cell Body */}
                  {cell.kind === 'markdown' && !isEditingMd ? (
                    <div
                      onDoubleClick={() => {
                        if (canEdit) toggleMarkdownEdit(cell.id, true);
                      }}
                      className="cursor-text px-4 py-3"
                    >
                      <MarkdownView source={cell.source.toString()} />
                    </div>
                  ) : (
                    <NotebookCellEditor
                      cellId={cell.id}
                      yText={cell.source}
                      awareness={awareness}
                      kind={cell.kind}
                      canEdit={canEdit}
                      darkMode={darkMode}
                      fontSize={fontSize}
                      onRunAdvance={() => void runCell(cell, true)}
                      onRunStay={() => void runCell(cell, false)}
                      onFocus={() => setActiveCellId(cell.id)}
                    />
                  )}

                  {/* Synced or Local Cell Outputs */}
                  {cell.kind === 'code' && (
                    <CellOutputsView
                      cellIndex={index}
                      outputs={displayedOutputs}
                      isLocalOverride={Boolean(localOverride)}
                    />
                  )}
                </div>
              );
            })}

            {canEdit && (
              <div className="flex items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const id = onAddCell('code');
                    if (id) setActiveCellId(id);
                  }}
                  className="btn-ghost text-[12px]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Code Cell</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = onAddCell('markdown');
                    if (id) {
                      setActiveCellId(id);
                      toggleMarkdownEdit(id, true);
                    }
                  }}
                  className="btn-ghost text-[12px]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Text Cell</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <DataPreviewModal
        item={previewItem}
        onClose={() => setPreviewItem(null)}
        onDownload={() => {
          if (previewItem) void handleDownloadDataFile(previewItem.name);
        }}
      />
    </div>
  );
}
