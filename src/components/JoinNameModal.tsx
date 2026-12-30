import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Code2 } from 'lucide-react';

interface JoinNameModalProps {
  open: boolean;
  roomId: string;
  initialName?: string;
  onSubmit: (name: string) => void;
}

export function JoinNameModal({
  open,
  roomId,
  initialName = '',
  onSubmit,
}: JoinNameModalProps) {
  const [name, setName] = useState(initialName);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(initialName);
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [open, initialName]);

  if (!open) return null;

  const trimmed = name.trim();

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!trimmed) return;
    onSubmit(trimmed);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--vscode-scrim)] p-4">
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="join-name-title"
        className="w-full max-w-[400px] rounded-[4px] border border-[var(--vscode-modal-border)] bg-[var(--vscode-panel)] text-[var(--vscode-fg)]"
      >
        <div className="flex items-center gap-2 border-b border-[var(--vscode-border)] px-5 py-3">
          <Code2 className="h-4 w-4 text-[var(--vscode-accent)]" />
          <h2 id="join-name-title" className="type-h3">
            Join Live Session
          </h2>
        </div>

        <div className="space-y-3 px-5 py-5">
          <p className="type-chrome text-[var(--vscode-fg-muted)]">
            Enter your display name to join room{' '}
            <span className="font-mono-code font-medium text-[var(--vscode-fg-strong)]">
              #{roomId}
            </span>
            .
          </p>

          <div>
            <label
              htmlFor="join-username-input"
              className="type-chrome mb-1 block font-medium text-[var(--vscode-fg)]"
            >
              Username
            </label>
            <input
              ref={inputRef}
              id="join-username-input"
              name="username"
              type="text"
              maxLength={28}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Alex, Priya, or Sam"
              autoComplete="nickname"
              className="vscode-input"
            />
          </div>
        </div>

        <div className="flex items-center justify-end border-t border-[var(--vscode-border)] bg-[var(--vscode-shell)] px-5 py-3">
          <button
            type="submit"
            disabled={!trimmed}
            className="btn-primary h-[30px] px-4 text-[13px]"
          >
            Join Room
          </button>
        </div>
      </form>
    </div>
  );
}
