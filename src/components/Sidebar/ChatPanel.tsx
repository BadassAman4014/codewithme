import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react';
import { Hash, Send } from 'lucide-react';
import type { ChatMessage } from '../../hooks/useRoom';

interface ChatPanelProps {
  messages: ChatMessage[];
  currentLine: number;
  onSendMessage: (text: string, lineRef?: number) => void;
  onJumpToLine: (line: number, fileId?: string) => void;
}

export function ChatPanel({
  messages,
  currentLine,
  onSendMessage,
  onJumpToLine,
}: ChatPanelProps) {
  const [draft, setDraft] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    const match = draft.match(/@L(\d+)/i);
    const lineRef = match ? Number(match[1]) : undefined;
    onSendMessage(draft, lineRef);
    setDraft('');
  };

  const renderMessageText = (text: string, fileId?: string) => {
    const parts = text.split(/(@L\d+)/gi);
    return parts.map((part, idx) => {
      const m = part.match(/^@L(\d+)$/i);
      if (!m) return <Fragment key={idx}>{part}</Fragment>;
      const lineNum = Number(m[1]);
      return (
        <button
          key={idx}
          type="button"
          onClick={() => onJumpToLine(lineNum, fileId)}
          className="font-mono-code mx-0.5 inline-flex items-center rounded-[2px] bg-[var(--vscode-accent-soft)] px-1 text-[11px] font-medium text-[var(--vscode-accent)] hover:underline"
        >
          {part}
        </button>
      );
    });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 overflow-y-auto">
        {messages.length === 0 ? (
          <div className="px-3 py-5 text-[12px] text-[var(--vscode-fg-subtle)]">
            No messages yet. Reference any line with{' '}
            <span className="font-mono-code text-[var(--vscode-accent)]">@L12</span> to make it
            clickable.
          </div>
        ) : (
          <ul>
            {messages.map((msg) => (
              <li
                key={msg.id}
                className="border-b border-[var(--vscode-border)] px-3 py-2.5 text-[12px]"
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: msg.senderColor }}
                  />
                  <span className="truncate font-semibold text-[var(--vscode-fg-strong)]">
                    {msg.senderName}
                  </span>
                  {msg.isHost && (
                    <span className="text-[10px] font-medium uppercase tracking-wider text-[var(--vscode-accent)]">
                      Host
                    </span>
                  )}
                  <span className="type-status ml-auto text-[var(--vscode-fg-subtle)]">
                    {new Date(msg.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="mt-1 break-words pl-3.5 text-[var(--vscode-fg)]">
                  {renderMessageText(msg.text, msg.fileId)}
                </p>
              </li>
            ))}
          </ul>
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={handleSubmit}
        className="border-t border-[var(--vscode-border)] bg-[var(--vscode-panel)] p-2.5"
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            title={`Insert reference to current line (@L${currentLine})`}
            onClick={() =>
              setDraft((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}@L${currentLine} `)
            }
            className="btn-secondary font-mono-code h-[28px] shrink-0 px-2 text-[11px] tabular-nums"
          >
            <Hash className="h-3 w-3" />
            <span>L{currentLine}</span>
          </button>

          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Message room..."
            className="vscode-input h-[28px] flex-1 py-0 text-[12px]"
          />

          <button type="submit" title="Send message" className="btn-primary h-[28px] px-2.5">
            <Send className="h-3.5 w-3.5" />
          </button>
        </div>
      </form>
    </div>
  );
}
