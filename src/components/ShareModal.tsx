import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, Download, FileArchive, KeyRound, Upload, X } from 'lucide-react';

interface ShareModalProps {
  open: boolean;
  roomId: string;
  hostSecret: string | null;
  isHost: boolean;
  onClose: () => void;
  onExportJson: () => void;
  onImportJson: (raw: string) => void;
  onDownloadZip: () => void;
}

export function ShareModal({
  open,
  roomId,
  hostSecret,
  isHost,
  onClose,
  onExportJson,
  onImportJson,
  onDownloadZip,
}: ShareModalProps) {
  const [copiedStudent, setCopiedStudent] = useState(false);
  const [copiedHost, setCopiedHost] = useState(false);
  const [revealHost, setRevealHost] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const copyBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    copyBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  const studentUrl = `${baseUrl}?room=${encodeURIComponent(roomId)}`;
  const hostUrl = hostSecret
    ? `${studentUrl}&host=${encodeURIComponent(hostSecret)}`
    : null;

  const copyText = async (value: string, kind: 'student' | 'host') => {
    await navigator.clipboard.writeText(value);
    if (kind === 'student') {
      setCopiedStudent(true);
      window.setTimeout(() => setCopiedStudent(false), 1500);
    } else {
      setCopiedHost(true);
      window.setTimeout(() => setCopiedHost(false), 1500);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        onImportJson(String(reader.result ?? ''));
        setImportMsg('Snapshot merged into current room.');
      } catch (err) {
        setImportMsg(err instanceof Error ? err.message : 'Failed to import snapshot.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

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
        aria-labelledby="share-modal-title"
        className="w-full max-w-[600px] rounded-[4px] border border-[var(--vscode-modal-border)] bg-[var(--vscode-panel)] text-[var(--vscode-fg)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--vscode-border)] px-5 py-3">
          <div>
            <h2 id="share-modal-title" className="type-h3">
              Share Live Session
            </h2>
            <p className="type-status mt-0.5 text-[var(--vscode-fg-muted)]">
              Room <span className="font-mono-code text-[var(--vscode-fg-strong)]">#{roomId}</span>{' '}
              · WebRTC P2P
            </p>
          </div>
          <button type="button" onClick={onClose} title="Close (Esc)" className="btn-ghost">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Invite Link + QR */}
        <div className="grid grid-cols-12 items-center gap-5 px-5 py-5">
          <div className="col-span-12 flex justify-center sm:col-span-3 sm:justify-start">
            <div className="inline-flex rounded-[2px] border border-[var(--vscode-border-strong)] bg-white p-2">
              <QRCodeSVG value={studentUrl} size={108} />
            </div>
          </div>

          <div className="col-span-12 flex flex-col justify-center gap-2.5 sm:col-span-9">
            <div className="type-label">Collaborator / Student Link</div>
            <p className="type-chrome text-[var(--vscode-fg-muted)]">
              Project this QR code or send the invite URL so peers connect directly to this room.
            </p>
            <div className="flex gap-2">
              <input
                id="share-student-url"
                name="studentUrl"
                readOnly
                value={studentUrl}
                onFocus={(e) => e.target.select()}
                className="vscode-input font-mono-code flex-1 text-[12px]"
              />
              <button
                ref={copyBtnRef}
                type="button"
                onClick={() => void copyText(studentUrl, 'student')}
                className="btn-primary shrink-0"
              >
                {copiedStudent ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedStudent ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Co-Host Secret Link */}
        {isHost && hostUrl && (
          <div className="border-t border-[var(--vscode-border)] px-5 py-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--vscode-warning)]">
                <KeyRound className="h-3.5 w-3.5" />
                <span>Co-Host / TA Secret Link</span>
              </div>
              <button
                type="button"
                onClick={() => setRevealHost((v) => !v)}
                className="btn-ghost text-[11px] text-[var(--vscode-fg-muted)] underline"
              >
                {revealHost ? 'Hide' : 'Reveal'}
              </button>
            </div>

            {revealHost && (
              <div className="mt-2.5 flex gap-2">
                <input
                  readOnly
                  value={hostUrl}
                  onFocus={(e) => e.target.select()}
                  className="vscode-input font-mono-code flex-1 text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => void copyText(hostUrl, 'host')}
                  className="btn-secondary shrink-0"
                >
                  {copiedHost ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedHost ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Export / Backup */}
        <div className="border-t border-[var(--vscode-border)] bg-[var(--vscode-shell)] px-5 py-4">
          <div className="type-label mb-2.5">Workspace Backup & Export</div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onDownloadZip} className="btn-secondary">
              <FileArchive className="h-3.5 w-3.5" />
              <span>Download .zip</span>
            </button>

            <button type="button" onClick={onExportJson} className="btn-secondary">
              <Download className="h-3.5 w-3.5" />
              <span>Export Snapshot (.json)</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="btn-secondary"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Restore Snapshot</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
          {importMsg && (
            <p className="type-status mt-2 text-[var(--vscode-success)]">{importMsg}</p>
          )}
        </div>
      </div>
    </div>
  );
}
