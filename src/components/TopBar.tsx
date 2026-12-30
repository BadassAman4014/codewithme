import { useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  Hand,
  Lock,
  Moon,
  PanelRight,
  Play,
  Share2,
  Sun,
  Unlock,
} from 'lucide-react';
import type { LockMode } from '../hooks/useRoom';

interface TopBarProps {
  roomId: string;
  roomTitle: string;
  isHost: boolean;
  canEdit: boolean;
  lockMode: LockMode;
  runnable: boolean;
  running: boolean;
  darkMode: boolean;
  handRaised: boolean;
  followHost: boolean;
  hasHostOnline: boolean;
  sidebarOpen: boolean;
  unreadChat: boolean;
  onGoHome: () => void;
  onChangeTitle: (title: string) => void;
  onRunCode: () => void;
  onCopyCode: () => void;
  onDownloadFile: () => void;
  onToggleLock: () => void;
  onToggleHand: () => void;
  onToggleFollowHost: () => void;
  onToggleDarkMode: () => void;
  onOpenShare: () => void;
  onToggleSidebar: () => void;
}

export function TopBar({
  roomId,
  roomTitle,
  isHost,
  canEdit,
  lockMode,
  runnable,
  running,
  darkMode,
  handRaised,
  followHost,
  hasHostOnline,
  sidebarOpen,
  unreadChat,
  onGoHome,
  onChangeTitle,
  onRunCode,
  onCopyCode,
  onDownloadFile,
  onToggleLock,
  onToggleHand,
  onToggleFollowHost,
  onToggleDarkMode,
  onOpenShare,
  onToggleSidebar,
}: TopBarProps) {
  const [copied, setCopied] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(roomTitle);

  const handleCopy = () => {
    onCopyCode();
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <header className="grid h-[40px] shrink-0 grid-cols-12 items-center border-b border-[var(--vscode-border)] bg-[var(--vscode-shell)] px-3">
      {/* Left: Brand + Room Title + #room-id */}
      <div className="col-span-6 flex min-w-0 items-center gap-2 sm:col-span-7">
        <button
          type="button"
          onClick={onGoHome}
          title="Back to Home"
          className="btn-ghost px-1.5 py-1 text-[var(--vscode-fg-strong)]"
        >
          <Code2 className="h-4 w-4 text-[var(--vscode-accent)]" />
          <span className="hidden text-[12px] font-semibold sm:inline">CodeWithMe</span>
        </button>

        <span className="text-[var(--vscode-border-strong)] select-none">/</span>

        {editingTitle && canEdit ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onChangeTitle(titleDraft);
              setEditingTitle(false);
            }}
            className="min-w-0"
          >
            <input
              autoFocus
              aria-label="Session title"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => {
                onChangeTitle(titleDraft);
                setEditingTitle(false);
              }}
              className="vscode-input h-[24px] w-44 py-0 text-[12px]"
            />
          </form>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (!canEdit) return;
              setTitleDraft(roomTitle);
              setEditingTitle(true);
            }}
            title={canEdit ? 'Click to rename session' : `Room: ${roomId}`}
            className="type-chrome truncate font-medium text-[var(--vscode-fg-strong)] hover:text-[var(--vscode-accent)]"
          >
            {roomTitle}
          </button>
        )}

        <span className="font-mono-code hidden truncate text-[11px] text-[var(--vscode-fg-subtle)] md:inline">
          #{roomId}
        </span>
      </div>

      {/* Right: 3-tier command actions (Tertiary icons -> Secondary controls -> 1 Primary Share CTA) */}
      <div className="col-span-6 flex items-center justify-end gap-1.5 sm:col-span-5">
        {runnable && (
          <button
            type="button"
            onClick={onRunCode}
            disabled={running}
            className="btn-secondary h-[26px]"
            title="Run active file locally in browser"
          >
            <Play className="h-3 w-3 fill-current text-[var(--vscode-success)]" />
            <span className="hidden sm:inline">{running ? 'Running' : 'Run'}</span>
          </button>
        )}

        {isHost ? (
          <button
            type="button"
            onClick={onToggleLock}
            title={
              lockMode === 'readonly'
                ? 'Lecture Lock ON (only host & approved students can edit). Click to unlock.'
                : 'Open Edit mode (everyone can edit). Click to lock for lecture.'
            }
            className={`btn-secondary h-[26px] ${
              lockMode === 'readonly'
                ? 'border-[var(--vscode-warning)] text-[var(--vscode-warning)]'
                : ''
            }`}
          >
            {lockMode === 'readonly' ? (
              <Lock className="h-3 w-3" />
            ) : (
              <Unlock className="h-3 w-3" />
            )}
            <span className="hidden lg:inline">
              {lockMode === 'readonly' ? 'Locked (Lecture)' : 'Open Edit'}
            </span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onToggleHand}
              title="Raise hand to ask a question or request edit access"
              className={`btn-secondary h-[26px] ${
                handRaised
                  ? 'border-[var(--vscode-warning)] text-[var(--vscode-warning)]'
                  : ''
              }`}
            >
              <Hand className="h-3 w-3" />
              <span className="hidden xl:inline">{handRaised ? 'Hand Raised' : 'Raise Hand'}</span>
            </button>

            {hasHostOnline && (
              <button
                type="button"
                onClick={onToggleFollowHost}
                title="Automatically follow the professor's active file and cursor line"
                className={`btn-secondary h-[26px] ${
                  followHost
                    ? 'border-[var(--vscode-accent)] text-[var(--vscode-accent)]'
                    : ''
                }`}
              >
                <Eye className="h-3 w-3" />
                <span className="hidden xl:inline">{followHost ? 'Following' : 'Follow'}</span>
              </button>
            )}
          </>
        )}

        <div className="mx-0.5 hidden h-4 w-px bg-[var(--vscode-border-strong)] sm:block" />

        <button
          type="button"
          onClick={handleCopy}
          title="Copy active file code"
          className="btn-ghost hidden sm:inline-flex"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-[var(--vscode-success)]" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={onDownloadFile}
          title="Download active file"
          className="btn-ghost hidden sm:inline-flex"
        >
          <Download className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleDarkMode}
          title={darkMode ? 'Switch to Light+ theme' : 'Switch to Dark+ theme'}
          className="btn-ghost"
        >
          {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          onClick={onToggleSidebar}
          title={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
          className={`btn-ghost relative ${sidebarOpen ? 'btn-ghost-active' : ''}`}
        >
          <PanelRight className="h-3.5 w-3.5" />
          {unreadChat && (
            <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-[var(--vscode-accent)]" />
          )}
        </button>

        {/* Single primary CTA per viewport */}
        <button type="button" onClick={onOpenShare} className="btn-primary ml-1 h-[26px]">
          <Share2 className="h-3 w-3" />
          <span>Share</span>
        </button>
      </div>
    </header>
  );
}
