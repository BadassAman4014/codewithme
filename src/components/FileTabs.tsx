import { useState, type FormEvent } from 'react';
import { BookOpen, FileCode2, Plus, X } from 'lucide-react';
import { inferLanguageFromFilename, type LanguageId } from '../lib/languages';
import type { RoomFile } from '../hooks/useRoom';

interface FileTabsProps {
  files: RoomFile[];
  activeFileId: string;
  canEdit: boolean;
  onSelectFile: (fileId: string) => void;
  onCreateFile: (name: string, language: LanguageId) => void;
  onCreateNotebook: () => void;
  onDeleteFile: (fileId: string) => void;
}

export function FileTabs({
  files,
  activeFileId,
  canEdit,
  onSelectFile,
  onCreateFile,
  onCreateNotebook,
  onDeleteFile,
}: FileTabsProps) {
  const [adding, setAdding] = useState(false);
  const [newFilename, setNewFilename] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newFilename.trim();
    if (!trimmed) return;
    if (trimmed.toLowerCase().endsWith('.ipynb')) {
      onCreateNotebook();
    } else {
      const lang = inferLanguageFromFilename(trimmed);
      onCreateFile(trimmed, lang);
    }
    setNewFilename('');
    setAdding(false);
  };

  return (
    <div className="flex h-[35px] shrink-0 items-stretch overflow-x-auto border-b border-[var(--vscode-border)] bg-[var(--vscode-shell)]">
      {files.map((file) => {
        const active = file.id === activeFileId;
        const isNotebook = file.fileType === 'notebook';
        return (
          <div
            key={file.id}
            className={`group flex shrink-0 items-center border-r border-[var(--vscode-border)] px-3 transition-colors ${
              active
                ? 'border-t-2 border-t-[var(--vscode-accent)] bg-[var(--vscode-editor)] text-[var(--vscode-fg-strong)]'
                : 'border-t-2 border-t-transparent bg-[var(--vscode-shell)] text-[var(--vscode-fg-muted)] hover:bg-[var(--vscode-hover)] hover:text-[var(--vscode-fg)]'
            }`}
          >
            <button
              type="button"
              onClick={() => onSelectFile(file.id)}
              className="font-mono-code flex items-center gap-1.5 whitespace-nowrap text-[12px]"
            >
              {isNotebook ? (
                <BookOpen
                  className={`h-3.5 w-3.5 shrink-0 ${
                    active ? 'text-[var(--vscode-accent)]' : 'opacity-70'
                  }`}
                />
              ) : (
                <FileCode2
                  className={`h-3.5 w-3.5 shrink-0 ${
                    active ? 'text-[var(--vscode-accent)]' : 'opacity-70'
                  }`}
                />
              )}
              <span>{file.name}</span>
            </button>

            {canEdit && files.length > 1 && (
              <button
                type="button"
                title={`Close / Delete ${file.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteFile(file.id);
                }}
                className={`ml-2 rounded-[2px] p-0.5 text-[var(--vscode-fg-muted)] transition-opacity hover:bg-[var(--vscode-hover)] hover:text-[var(--vscode-fg-strong)] ${
                  active ? 'opacity-70 hover:opacity-100' : 'opacity-0 group-hover:opacity-100'
                }`}
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        );
      })}

      {canEdit && !adding && (
        <div className="flex items-center gap-0.5 px-1">
          <button
            type="button"
            onClick={() => setAdding(true)}
            title="Add code file tab"
            className="btn-ghost h-[26px] px-2"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">File</span>
          </button>
          <button
            type="button"
            onClick={onCreateNotebook}
            title="Add collaborative Jupyter notebook (.ipynb)"
            className="btn-ghost h-[26px] px-2"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Notebook</span>
          </button>
        </div>
      )}

      {canEdit && adding && (
        <form onSubmit={handleSubmit} className="flex items-center gap-1 px-2">
          <input
            id="new-file-tab-input"
            name="newFileName"
            type="text"
            autoFocus
            value={newFilename}
            onChange={(e) => setNewFilename(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setAdding(false);
                setNewFilename('');
              }
            }}
            placeholder="utils.py"
            className="vscode-input font-mono-code h-[24px] w-32 py-0 text-[12px]"
          />
          <button type="submit" className="btn-primary h-[24px] px-2 text-[11px]">
            Add
          </button>
          <button
            type="button"
            onClick={() => {
              setAdding(false);
              setNewFilename('');
            }}
            className="btn-ghost h-[24px] px-1.5 text-[11px]"
          >
            Cancel
          </button>
        </form>
      )}
    </div>
  );
}
