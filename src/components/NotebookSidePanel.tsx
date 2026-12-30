import { useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  Braces,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FileImage,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  List,
  Package,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { RoomAsset } from '../hooks/useRoom';
import type { KernelFileEntry, KernelVariable } from '../execution/pyodideRunner';
import {
  formatBytes,
  getSnippetForDataFile,
  type OutlineItem,
} from '../lib/notebook';

export type NotebookSideTab = 'files' | 'vars' | 'outline' | 'packages';

const PRESET_PACKAGES = [
  'numpy',
  'pandas',
  'matplotlib',
  'scipy',
  'scikit-learn',
  'pillow',
  'sympy',
  'seaborn',
];

interface NotebookSidePanelProps {
  activeTab: NotebookSideTab | null;
  sharedAssets: RoomAsset[];
  kernelFiles: KernelFileEntry[];
  variables: KernelVariable[];
  outline: OutlineItem[];
  canEdit: boolean;
  uploading: boolean;
  installing: boolean;
  installMessage: string | null;
  onClose: () => void;
  onUploadFiles: (files: FileList, shareWithRoom: boolean) => void;
  onDeleteFile: (name: string, isShared: boolean) => void;
  onDownloadFile: (name: string) => void;
  onPreviewFile: (name: string) => void;
  onInsertSnippet: (snippet: string) => void;
  onJumpToCell: (cellId: string) => void;
  onInstallPackages: (packages: string[]) => void;
}

function getFileIcon(name: string) {
  const lower = name.toLowerCase();
  if (/\.(png|jpe?g|webp|gif|svg|bmp)$/.test(lower)) {
    return <FileImage className="h-3.5 w-3.5 shrink-0 text-[var(--vscode-accent)]" />;
  }
  if (/\.(csv|tsv|xlsx?)$/.test(lower)) {
    return <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-[var(--vscode-success)]" />;
  }
  return <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--vscode-fg-muted)]" />;
}

export function NotebookSidePanel({
  activeTab,
  sharedAssets,
  kernelFiles,
  variables,
  outline,
  canEdit,
  uploading,
  installing,
  installMessage,
  onClose,
  onUploadFiles,
  onDeleteFile,
  onDownloadFile,
  onPreviewFile,
  onInsertSnippet,
  onJumpToCell,
  onInstallPackages,
}: NotebookSidePanelProps) {
  const [shareWithRoom, setShareWithRoom] = useState(true);
  const [dragOver, setDragOver] = useState(false);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [pkgInput, setPkgInput] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!activeTab) return null;

  // Merge shared Yjs assets & live /content/ entries (including Python-generated files!)
  const merged = new Map<
    string,
    { name: string; path: string; size: number; isShared: boolean; isGenerated: boolean }
  >();
  for (const a of sharedAssets) {
    merged.set(a.name, {
      name: a.name,
      path: `/content/${a.name}`,
      size: a.size,
      isShared: true,
      isGenerated: false,
    });
  }
  for (const kf of kernelFiles) {
    if (kf.isDir) continue;
    const existing = merged.get(kf.name);
    if (existing) {
      existing.size = kf.size || existing.size;
    } else {
      merged.set(kf.name, {
        name: kf.name,
        path: kf.path,
        size: kf.size,
        isShared: false,
        isGenerated: true,
      });
    }
  }
  const allFiles = Array.from(merged.values()).sort((a, b) => a.name.localeCompare(b.name));

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onUploadFiles(e.target.files, shareWithRoom && canEdit);
      e.target.value = '';
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(e.dataTransfer.files, shareWithRoom && canEdit);
    }
  };

  const handleCopyPath = (path: string) => {
    void navigator.clipboard.writeText(path);
    setCopiedPath(path);
    window.setTimeout(() => setCopiedPath(null), 1200);
  };

  const handleInstallSubmit = (e: FormEvent) => {
    e.preventDefault();
    const pkgs = pkgInput
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (pkgs.length === 0) return;
    onInstallPackages(pkgs);
    setPkgInput('');
  };

  const titleMap: Record<NotebookSideTab, string> = {
    files: 'Files (/content)',
    vars: 'Variables',
    outline: 'Table of Contents',
    packages: 'Packages (pip)',
  };

  return (
    <aside
      onDragOver={(e) => {
        if (activeTab === 'files') {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={activeTab === 'files' ? handleDrop : undefined}
      className={`flex w-[264px] shrink-0 flex-col border-r border-[var(--vscode-border)] bg-[var(--vscode-shell)] ${
        dragOver ? 'ring-1 ring-inset ring-[var(--vscode-accent)]' : ''
      }`}
    >
      {/* Header */}
      <div className="flex h-[34px] shrink-0 items-center justify-between border-b border-[var(--vscode-border)] px-3">
        <span className="type-label flex items-center gap-1.5 text-[var(--vscode-fg-strong)]">
          {activeTab === 'files' && <FolderOpen className="h-3.5 w-3.5" />}
          {activeTab === 'vars' && <Braces className="h-3.5 w-3.5" />}
          {activeTab === 'outline' && <List className="h-3.5 w-3.5" />}
          {activeTab === 'packages' && <Package className="h-3.5 w-3.5" />}
          <span>{titleMap[activeTab]}</span>
        </span>
        <button type="button" onClick={onClose} title="Close panel" className="btn-ghost p-1">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {activeTab === 'files' && (
          <div className="flex flex-col">
            <div className="space-y-2 border-b border-[var(--vscode-border)] p-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="btn-primary h-[28px] w-full"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{uploading ? 'Uploading...' : 'Upload CSV / Image / Data'}</span>
              </button>
              <input
                ref={fileInputRef}
                id="colab-data-upload"
                name="colabDataUpload"
                type="file"
                multiple
                onChange={handleFileChange}
                className="hidden"
              />

              {canEdit && (
                <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[var(--vscode-fg-muted)]">
                  <input
                    id="share-asset-toggle"
                    name="shareAsset"
                    type="checkbox"
                    checked={shareWithRoom}
                    onChange={(e) => setShareWithRoom(e.target.checked)}
                    className="vscode-checkbox h-3.5 w-3.5"
                  />
                  <span>Sync with room (files ≤ 512 KB)</span>
                </label>
              )}

              <p className="text-[11px] leading-[1.4] text-[var(--vscode-fg-subtle)]">
                Drag &amp; drop files here. Accessible directly via{' '}
                <span className="font-mono-code">/content/&lt;name&gt;</span> or relative filename.
              </p>
            </div>

            {allFiles.length === 0 ? (
              <div className="px-3 py-5 text-[12px] text-[var(--vscode-fg-subtle)]">
                No data files yet. Upload a <span className="font-mono-code">.csv</span>,{' '}
                <span className="font-mono-code">.json</span>, or image to use in Python cells.
              </div>
            ) : (
              <ul>
                {allFiles.map((f) => (
                  <li
                    key={f.name}
                    className="group border-b border-[var(--vscode-border)] px-3 py-2 text-[12px] transition-colors hover:bg-[var(--vscode-hover)]"
                  >
                    <div className="flex items-center gap-2">
                      {getFileIcon(f.name)}
                      <div className="min-w-0 flex-1">
                        <div className="font-mono-code truncate text-[12px] text-[var(--vscode-fg-strong)]">
                          {f.name}
                        </div>
                        <div className="type-status flex items-center gap-1.5 text-[var(--vscode-fg-subtle)]">
                          <span>{formatBytes(f.size)}</span>
                          <span>·</span>
                          <span>{f.isShared ? 'Room' : f.isGenerated ? 'Generated' : 'Local'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-1.5 flex items-center gap-0.5 pl-5">
                      <button
                        type="button"
                        onClick={() => handleCopyPath(f.path)}
                        title={`Copy path ${f.path}`}
                        className="btn-ghost h-[22px] px-1.5 text-[11px]"
                      >
                        {copiedPath === f.path ? (
                          <Check className="h-3 w-3 text-[var(--vscode-success)]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onPreviewFile(f.name)}
                        title="Preview file"
                        className="btn-ghost h-[22px] px-1.5 text-[11px]"
                      >
                        <Eye className="h-3 w-3" />
                      </button>

                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => onInsertSnippet(getSnippetForDataFile(f.name))}
                          title="Insert loader code cell"
                          className="btn-ghost h-[22px] px-1.5 text-[11px]"
                        >
                          <Code2 className="h-3 w-3" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onDownloadFile(f.name)}
                        title="Download file"
                        className="btn-ghost h-[22px] px-1.5 text-[11px]"
                      >
                        <Download className="h-3 w-3" />
                      </button>

                      {(canEdit || !f.isShared) && (
                        <button
                          type="button"
                          onClick={() => onDeleteFile(f.name, f.isShared)}
                          title="Delete file"
                          className="btn-ghost ml-auto h-[22px] px-1.5 text-[11px] hover:text-[var(--vscode-error)]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {activeTab === 'vars' && (
          <div>
            {variables.length === 0 ? (
              <div className="px-3 py-5 text-[12px] text-[var(--vscode-fg-subtle)]">
                Run a code cell to inspect active Python variables, DataFrames, and shapes here.
              </div>
            ) : (
              <ul>
                {variables.map((v) => (
                  <li
                    key={v.name}
                    className="border-b border-[var(--vscode-border)] px-3 py-2 text-[12px] hover:bg-[var(--vscode-hover)]"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono-code font-medium text-[var(--vscode-fg-strong)]">
                        {v.name}
                      </span>
                      <span className="font-mono-code text-[11px] text-[var(--vscode-accent)]">
                        {v.type}
                        {v.shape ? ` (${v.shape})` : ''}
                      </span>
                    </div>
                    <div className="font-mono-code mt-0.5 truncate text-[11px] text-[var(--vscode-fg-muted)]">
                      {v.preview}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {activeTab === 'outline' && (
          <div>
            {outline.length === 0 ? (
              <div className="px-3 py-5 text-[12px] text-[var(--vscode-fg-subtle)]">
                Add headings (<span className="font-mono-code"># Title</span>,{' '}
                <span className="font-mono-code">## Section</span>) inside Markdown cells to build
                a clickable outline.
              </div>
            ) : (
              <ul className="py-1">
                {outline.map((item, idx) => (
                  <li key={`${item.cellId}-${idx}`}>
                    <button
                      type="button"
                      onClick={() => onJumpToCell(item.cellId)}
                      className="flex w-full items-center truncate py-1.5 pr-3 text-left text-[12px] text-[var(--vscode-fg)] hover:bg-[var(--vscode-hover)] hover:text-[var(--vscode-fg-strong)]"
                      style={{ paddingLeft: `${10 + (item.level - 1) * 12}px` }}
                    >
                      <span className="truncate">{item.text}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {activeTab === 'packages' && (
          <div className="space-y-3 p-3">
            <form onSubmit={handleInstallSubmit} className="space-y-2">
              <label
                htmlFor="pip-package-input"
                className="type-chrome block font-medium text-[var(--vscode-fg)]"
              >
                Install via micropip
              </label>
              <div className="flex gap-1.5">
                <input
                  id="pip-package-input"
                  name="pipPackages"
                  type="text"
                  value={pkgInput}
                  onChange={(e) => setPkgInput(e.target.value)}
                  placeholder="seaborn sympy"
                  className="vscode-input font-mono-code h-[28px] flex-1 py-0 text-[12px]"
                />
                <button
                  type="submit"
                  disabled={installing || !pkgInput.trim()}
                  className="btn-primary h-[28px] shrink-0 px-2.5 text-[11px]"
                >
                  {installing ? '...' : 'Install'}
                </button>
              </div>
            </form>

            {installMessage && (
              <p
                className={`type-status break-words rounded-[2px] border bg-[var(--vscode-panel)] p-2 ${
                  installMessage.startsWith('Installed:')
                    ? 'border-[var(--vscode-success)] text-[var(--vscode-success)]'
                    : installMessage.startsWith('Installing ')
                      ? 'border-[var(--vscode-border-strong)] text-[var(--vscode-fg-muted)]'
                      : 'border-[var(--vscode-error)] text-[var(--vscode-error)]'
                }`}
              >
                {installMessage}
              </p>
            )}

            <div className="border-t border-[var(--vscode-border)] pt-3">
              <div className="type-label mb-2">Quick Presets</div>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_PACKAGES.map((pkg) => (
                  <button
                    key={pkg}
                    type="button"
                    disabled={installing}
                    onClick={() => onInstallPackages([pkg])}
                    className="btn-secondary font-mono-code h-[24px] px-2 text-[11px]"
                  >
                    + {pkg}
                  </button>
                ))}
              </div>
            </div>

            <p className="text-[11px] leading-[1.4] text-[var(--vscode-fg-subtle)]">
              Installs Pyodide Wasm wheels or pure-Python packages from PyPI directly inside your
              browser kernel.
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
