import { ChevronDown, Cpu, Lock, Radio, ShieldCheck, WifiOff, Zap } from 'lucide-react';
import { getLanguageMeta, LANGUAGES, type LanguageId } from '../lib/languages';
import type { LockMode } from '../hooks/useRoom';
import type { ProviderStatus, SignalingStrategy } from '../sync/TrysteroProvider';
import type { KernelState } from '../execution/pyodideRunner';
import type { WebGpuCapability } from '../execution/webgpuRunner';

const RELAY_LABELS: Record<SignalingStrategy, string> = {
  nostr: 'Nostr',
  torrent: 'WebTorrent',
  mqtt: 'MQTT',
};

interface StatusBarProps {
  peerCount: number;
  providerStatus: ProviderStatus;
  strategy: SignalingStrategy;
  isHost: boolean;
  canEdit: boolean;
  lockMode: LockMode;
  currentLine: number;
  tabSize: number;
  wordWrap: boolean;
  fontSize: number;
  language: LanguageId;
  isNotebook: boolean;
  kernelState: KernelState;
  webGpu: WebGpuCapability | null;
  onRestartKernel: () => void;
  onChangeStrategy: (strategy: SignalingStrategy) => void;
  onToggleWordWrap: () => void;
  onChangeFontSize: (size: number) => void;
  onChangeLanguage: (lang: LanguageId) => void;
}

export function StatusBar({
  peerCount,
  providerStatus,
  strategy,
  isHost,
  canEdit,
  lockMode,
  currentLine,
  tabSize,
  wordWrap,
  fontSize,
  language,
  isNotebook,
  kernelState,
  webGpu,
  onRestartKernel,
  onChangeStrategy,
  onToggleWordWrap,
  onChangeFontSize,
  onChangeLanguage,
}: StatusBarProps) {
  const connected = providerStatus.connectedPeers.length > 0;
  const accentMode = connected && lockMode === 'open';
  const langLabel = isNotebook ? 'Jupyter (Python)' : getLanguageMeta(language).label;
  const showKernel = isNotebook || language === 'python';

  const barBg = accentMode
    ? 'bg-[var(--vscode-accent-bar)] text-white border-t border-t-transparent'
    : 'bg-[var(--vscode-statusbar-idle-bg)] text-[var(--vscode-statusbar-idle-fg)] border-t border-t-[var(--vscode-border)]';

  const itemHover = accentMode
    ? 'hover:bg-white/15'
    : 'hover:bg-[var(--vscode-hover)] hover:text-[var(--vscode-fg-strong)]';

  const overlaySelectClass =
    'absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed';

  return (
    <footer
      className={`type-status flex h-[24px] shrink-0 items-center justify-between gap-2 px-3 select-none transition-colors ${barBg}`}
    >
      {/* Left: Connection state, Relay switcher, Host/Read-Only status, Kernel */}
      <div className="flex min-w-0 items-center gap-1">
        <div
          className={`flex items-center gap-1.5 px-1.5 py-0.5 ${itemHover}`}
          title="Zero-server WebRTC peer-to-peer connection status"
        >
          {connected ? (
            <Radio className="h-3 w-3 shrink-0" />
          ) : (
            <WifiOff className="h-3 w-3 shrink-0 opacity-80" />
          )}
          <span className="whitespace-nowrap">
            {connected ? `${peerCount} ${peerCount === 1 ? 'peer' : 'peers'}` : 'Waiting for peers'}
          </span>
        </div>

        <span className="opacity-40">·</span>

        <label
          htmlFor="status-relay-select"
          className={`relative inline-flex items-center gap-0.5 px-1.5 py-0.5 ${itemHover}`}
          title="Serverless P2P discovery relay"
        >
          <span>{RELAY_LABELS[strategy]}</span>
          <ChevronDown className="h-2.5 w-2.5 opacity-70" />
          <select
            id="status-relay-select"
            name="signalingRelay"
            aria-label="Signaling Relay"
            value={strategy}
            onChange={(e) => onChangeStrategy(e.target.value as SignalingStrategy)}
            className={overlaySelectClass}
          >
            <option value="nostr">Nostr</option>
            <option value="torrent">WebTorrent</option>
            <option value="mqtt">MQTT</option>
          </select>
        </label>

        {isHost && (
          <div className="hidden items-center gap-1 px-1.5 py-0.5 sm:flex">
            <ShieldCheck className="h-3 w-3" />
            <span>Host</span>
          </div>
        )}

        {lockMode === 'readonly' && (
          <div
            className={`flex items-center gap-1 px-1.5 py-0.5 font-medium ${
              canEdit ? 'text-[var(--vscode-success)]' : 'text-[var(--vscode-warning)]'
            }`}
          >
            <Lock className="h-3 w-3" />
            <span>{canEdit && !isHost ? 'Edit Granted' : isHost ? 'Lecture Lock' : 'Read-Only'}</span>
          </div>
        )}

        {showKernel && (
          <button
            type="button"
            onClick={onRestartKernel}
            title="Click to interrupt/restart persistent Pyodide WebAssembly CPU kernel"
            className={`hidden items-center gap-1 px-1.5 py-0.5 lg:inline-flex ${itemHover}`}
          >
            <Cpu className="h-3 w-3" />
            <span>
              Python Wasm:{' '}
              {kernelState === 'loading'
                ? 'Loading'
                : kernelState === 'busy'
                  ? 'Busy'
                  : kernelState === 'error'
                    ? 'Error'
                    : 'Idle'}
            </span>
          </button>
        )}
      </div>

      {/* Right: WebGPU badge, Line, Spaces, Wrap, Font Size, Language */}
      <div className="flex items-center gap-0.5">
        {webGpu && (
          <span
            title={webGpu.detail}
            className={`hidden items-center gap-1 px-1.5 py-0.5 xl:inline-flex ${
              webGpu.supported && !accentMode ? 'text-[var(--vscode-success)]' : ''
            }`}
          >
            <Zap className="h-3 w-3" />
            <span>{webGpu.supported ? 'WebGPU' : 'CPU'}</span>
          </span>
        )}

        {!isNotebook && (
          <>
            <span className="font-mono-code px-1.5 py-0.5 tabular-nums">Ln {currentLine}</span>
            <span className="hidden px-1.5 py-0.5 sm:inline">Spaces: {tabSize}</span>
            <button
              type="button"
              onClick={onToggleWordWrap}
              title="Toggle word wrap"
              className={`hidden px-1.5 py-0.5 sm:inline-flex ${itemHover}`}
            >
              Wrap: {wordWrap ? 'On' : 'Off'}
            </button>
          </>
        )}

        <label
          htmlFor="status-font-select"
          className={`relative hidden items-center gap-0.5 px-1.5 py-0.5 md:inline-flex ${itemHover}`}
          title="Editor font size"
        >
          <span>Font {fontSize}px</span>
          <ChevronDown className="h-2.5 w-2.5 opacity-70" />
          <select
            id="status-font-select"
            name="fontSize"
            aria-label="Editor font size"
            value={fontSize}
            onChange={(e) => onChangeFontSize(Number(e.target.value))}
            className={overlaySelectClass}
          >
            <option value={12}>12px</option>
            <option value={13}>13px</option>
            <option value={14}>14px</option>
            <option value={16}>16px</option>
            <option value={18}>18px</option>
          </select>
        </label>

        {isNotebook ? (
          <span className="px-1.5 py-0.5">{langLabel}</span>
        ) : (
          <label
            htmlFor="status-language-select"
            className={`relative inline-flex items-center gap-0.5 px-1.5 py-0.5 ${
              canEdit ? itemHover : 'opacity-60'
            }`}
            title="Active file language"
          >
            <span>{langLabel}</span>
            {canEdit && <ChevronDown className="h-2.5 w-2.5 opacity-70" />}
            <select
              id="status-language-select"
              name="activeLanguage"
              aria-label="Active file language"
              value={language}
              disabled={!canEdit}
              onChange={(e) => onChangeLanguage(e.target.value as LanguageId)}
              className={overlaySelectClass}
            >
              {LANGUAGES.map((lang) => (
                <option key={lang.id} value={lang.id}>
                  {lang.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </footer>
  );
}
