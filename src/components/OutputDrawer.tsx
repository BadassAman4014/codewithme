import { Trash2, X } from 'lucide-react';
import type { ConsoleEntry } from '../execution/jsRunner';

interface OutputDrawerProps {
  open: boolean;
  running: boolean;
  statusMessage: string | null;
  logs: ConsoleEntry[];
  htmlSrcDoc: string | null;
  onClear: () => void;
  onClose: () => void;
}

export function OutputDrawer({
  open,
  running,
  statusMessage,
  logs,
  htmlSrcDoc,
  onClear,
  onClose,
}: OutputDrawerProps) {
  if (!open) return null;

  return (
    <section className="flex h-48 shrink-0 flex-col border-t border-[var(--vscode-border-strong)] bg-[var(--vscode-editor)]">
      <div className="flex h-[34px] shrink-0 items-center justify-between border-b border-[var(--vscode-border)] bg-[var(--vscode-shell)] px-3">
        <div className="flex h-full items-center gap-4">
          <span className="type-label flex h-full items-center border-b border-b-[var(--vscode-accent)] text-[var(--vscode-fg-strong)]">
            Output
          </span>
          {htmlSrcDoc && (
            <span className="type-label flex h-full items-center text-[var(--vscode-fg-muted)]">
              Preview
            </span>
          )}
          {running && (
            <span className="type-status text-[var(--vscode-accent)]">
              {statusMessage || 'Running...'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onClear}
            title="Clear output"
            className="btn-ghost"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close output panel"
            className="btn-ghost"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Console Output */}
        <div
          className={`font-mono-code overflow-y-auto px-4 py-2.5 text-[12px] leading-[1.55] ${
            htmlSrcDoc ? 'w-1/2 border-r border-[var(--vscode-border)]' : 'w-full'
          }`}
        >
          {logs.length === 0 && !running ? (
            <div className="text-[var(--vscode-fg-subtle)]">
              Run Python (Pyodide WebAssembly), JavaScript, or HTML to inspect output here.
            </div>
          ) : (
            logs.map((entry, idx) => (
              <div
                key={idx}
                className={`whitespace-pre-wrap break-words py-0.5 ${
                  entry.level === 'error'
                    ? 'text-[var(--vscode-error)]'
                    : entry.level === 'warn'
                      ? 'text-[var(--vscode-warning)]'
                      : entry.level === 'info'
                        ? 'text-[var(--vscode-accent)]'
                        : 'text-[var(--vscode-fg)]'
                }`}
              >
                {entry.text}
              </div>
            ))
          )}
        </div>

        {/* Sandboxed HTML Preview */}
        {htmlSrcDoc && (
          <iframe
            title="HTML Sandbox Preview"
            sandbox="allow-scripts"
            srcDoc={htmlSrcDoc}
            className="h-full w-1/2 bg-white"
          />
        )}
      </div>
    </section>
  );
}
