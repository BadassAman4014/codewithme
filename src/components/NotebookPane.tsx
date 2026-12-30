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
  Check,
  Code2,
  Download,
  Eraser,
  FileText,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import type { NotebookCellView } from '../hooks/useRoom';
import type { NotebookCellKind, ParsedNotebookCell } from '../lib/notebook';
import { parseIpynb } from '../lib/notebook';
import { vscodeDarkTheme, vscodeLightTheme } from '../lib/vscodeTheme';
import {
  executePythonCell,
  restartPythonKernel,
  type CellOutput,
  type KernelState,
} from '../execution/pyodideRunner';
import { triggerTextDownload } from '../sync/snapshot';
import { MarkdownView } from './MarkdownView';

interface CellEditorProps {
  cellId: string;
  yText: Y.Text;
  awareness: Awareness;
  kind: NotebookCellKind;
  canEdit: boolean;
  darkMode: boolean;
  fontSize: number;
  onRunShortcut: () => void;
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
  onRunShortcut,
  onFocus,
}: CellEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const runRef = useRef(onRunShortcut);
  runRef.current = onRunShortcut;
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
                runRef.current();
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

interface OutputViewProps {
  outputs: CellOutput[];
  isLocalOverride: boolean;
}

function CellOutputsView({ outputs, isLocalOverride }: OutputViewProps) {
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
                className="inline-block rounded-[2px] border border-[var(--vscode-border-strong)] bg-white p-2"
              >
                <img
                  src={`data:image/png;base64,${out.data}`}
                  alt="Matplotlib output"
                  className="max-h-[420px] max-w-full object-contain"
                />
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
                className="h-44 w-full rounded-[2px] border border-[var(--vscode-border-strong)] bg-white"
              />
            );
          }

          return null;
        })}
      </div>
    </div>
  );
}

interface NotebookPaneProps {
  fileId: string;
  fileName: string;
  cells: NotebookCellView[];
  awareness: Awareness;
  canEdit: boolean;
  darkMode: boolean;
  fontSize: number;
  kernelState: KernelState;
  kernelMessage?: string;
  exportContent: string;
  onAddCell: (kind: NotebookCellKind, atIndex?: number) => void;
  onDeleteCell: (cellId: string) => void;
  onMoveCell: (cellId: string, direction: 'up' | 'down') => void;
  onSetCellOutputs: (cellId: string, outputs: CellOutput[], executionCount: number) => void;
  onClearOutputs: () => void;
  onImportNotebook: (name: string, parsedCells: ParsedNotebookCell[]) => void;
}

export function NotebookPane({
  fileId,
  fileName,
  cells,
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
  onSetCellOutputs,
  onClearOutputs,
  onImportNotebook,
}: NotebookPaneProps) {
  const [activeCellId, setActiveCellId] = useState<string | null>(cells[0]?.id ?? null);
  const [editingMarkdownIds, setEditingMarkdownIds] = useState<Set<string>>(() => new Set());
  const [runningCellId, setRunningCellId] = useState<string | null>(null);
  const [localStatus, setLocalStatus] = useState<string | null>(null);
  const [localOutputsMap, setLocalOutputsMap] = useState<
    Record<string, { outputs: CellOutput[]; executionCount: number }>
  >({});
  const [importError, setImportError] = useState<string | null>(null);
  const execCounterRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setLocalOutputsMap({});
    setActiveCellId(cells[0]?.id ?? null);
    // Reset local overlay when switching notebook tabs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileId]);

  const toggleMarkdownEdit = (cellId: string, editing: boolean) => {
    setEditingMarkdownIds((prev) => {
      const next = new Set(prev);
      if (editing) next.add(cellId);
      else next.delete(cellId);
      return next;
    });
  };

  const runCell = async (cell: NotebookCellView) => {
    if (cell.kind === 'markdown') {
      toggleMarkdownEdit(cell.id, false);
      return;
    }

    setActiveCellId(cell.id);
    setRunningCellId(cell.id);
    setLocalStatus('Starting Python Wasm kernel...');
    const code = cell.source.toString();

    const outputs = await executePythonCell(code, (msg) => setLocalStatus(msg));
    execCounterRef.current += 1;
    const count = execCounterRef.current;

    if (canEdit) {
      onSetCellOutputs(cell.id, outputs, count);
    } else {
      // Under Lecture Lock, keep student's output local without overwriting host outputs
      setLocalOutputsMap((prev) => ({
        ...prev,
        [cell.id]: { outputs, executionCount: count },
      }));
    }

    setRunningCellId(null);
    setLocalStatus(null);
  };

  const runAll = async () => {
    for (const cell of cells) {
      if (cell.kind === 'code') {
        await runCell(cell);
      }
    }
  };

  const handleImportFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseIpynb(String(reader.result ?? ''));
        onImportNotebook(file.name, parsed);
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'Failed to parse .ipynb file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const busy = kernelState === 'busy' || kernelState === 'loading' || runningCellId !== null;

  return (
    <div className="flex h-full flex-col bg-[var(--vscode-editor)]">
      {/* VS Code Notebook Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--vscode-border)] bg-[var(--vscode-panel)] px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => onAddCell('code')}
                className="btn-secondary h-[26px]"
              >
                <Plus className="h-3 w-3" />
                <span>Code</span>
              </button>
              <button
                type="button"
                onClick={() => onAddCell('markdown')}
                className="btn-secondary h-[26px]"
              >
                <Plus className="h-3 w-3" />
                <span>Markdown</span>
              </button>
              <div className="mx-1 h-4 w-px bg-[var(--vscode-border-strong)]" />
            </>
          )}

          <button
            type="button"
            onClick={() => void runAll()}
            disabled={busy}
            className="btn-secondary h-[26px]"
            title="Run all code cells in your browser Pyodide kernel"
          >
            <Play className="h-3 w-3 fill-current text-[var(--vscode-success)]" />
            <span>Run All</span>
          </button>

          {busy ? (
            <button
              type="button"
              onClick={restartPythonKernel}
              className="btn-secondary h-[26px] border-[var(--vscode-error)] text-[var(--vscode-error)]"
              title="Interrupt running cell and restart Python worker"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={restartPythonKernel}
              className="btn-ghost h-[26px] px-2"
              title="Restart persistent Python Wasm kernel"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Restart</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (canEdit) onClearOutputs();
              setLocalOutputsMap({});
            }}
            className="btn-ghost h-[26px] px-2"
            title="Clear all outputs"
          >
            <Eraser className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Clear</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {(localStatus || kernelMessage) && busy && (
            <span className="type-status max-w-[260px] truncate text-[var(--vscode-accent)]">
              {localStatus || kernelMessage}
            </span>
          )}

          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="btn-ghost h-[26px] px-2"
                title="Import a Jupyter .ipynb file as a new notebook tab"
              >
                <Upload className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Import</span>
              </button>
              <input
                ref={fileInputRef}
                id="notebook-import-input"
                name="importIpynb"
                type="file"
                accept=".ipynb,application/json"
                onChange={handleImportFile}
                className="hidden"
              />
            </>
          )}

          <button
            type="button"
            onClick={() => triggerTextDownload(fileName, exportContent, 'application/x-ipynb+json')}
            className="btn-ghost h-[26px] px-2"
            title="Export standard Jupyter .ipynb file"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Export .ipynb</span>
          </button>
        </div>
      </div>

      {importError && (
        <div className="type-chrome border-b border-[var(--vscode-error)] bg-[var(--vscode-panel)] px-4 py-1.5 text-[var(--vscode-error)]">
          {importError}
        </div>
      )}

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

            return (
              <div
                key={cell.id}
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
                        onClick={() => void runCell(cell)}
                        disabled={busy && !isRunning}
                        title={
                          canEdit
                            ? 'Run cell (Shift+Enter)'
                            : 'Run locally in your browser kernel (Shift+Enter)'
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
                        <span>Markdown</span>
                      </span>
                    )}

                    {cell.kind === 'code' && (
                      <span className="flex items-center gap-1 text-[11px] text-[var(--vscode-fg-subtle)]">
                        <Code2 className="h-3 w-3" />
                        <span>Python (Wasm CPU)</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-0.5 opacity-80 transition-opacity group-hover:opacity-100">
                    {cell.kind === 'markdown' && canEdit && (
                      <button
                        type="button"
                        onClick={() => toggleMarkdownEdit(cell.id, !isEditingMd)}
                        className="btn-ghost h-[22px] px-1.5"
                        title={isEditingMd ? 'Render markdown (Shift+Enter)' : 'Edit markdown'}
                      >
                        {isEditingMd ? (
                          <Check className="h-3.5 w-3.5 text-[var(--vscode-success)]" />
                        ) : (
                          <Pencil className="h-3 w-3" />
                        )}
                      </button>
                    )}

                    {canEdit && (
                      <>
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
                          onClick={() => onAddCell('code', index + 1)}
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
                    onRunShortcut={() => void runCell(cell)}
                    onFocus={() => setActiveCellId(cell.id)}
                  />
                )}

                {/* Synced or Local Cell Outputs */}
                {cell.kind === 'code' && (
                  <CellOutputsView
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
                onClick={() => onAddCell('code')}
                className="btn-ghost text-[12px]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Code Cell</span>
              </button>
              <button
                type="button"
                onClick={() => onAddCell('markdown')}
                className="btn-ghost text-[12px]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Markdown Cell</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
