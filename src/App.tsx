import { useCallback, useEffect, useRef, useState } from 'react';
import { LandingPage } from './components/LandingPage';
import { TopBar } from './components/TopBar';
import { FileTabs } from './components/FileTabs';
import { EditorPane } from './components/EditorPane';
import { NotebookPane } from './components/NotebookPane';
import { StatusBar } from './components/StatusBar';
import { ParticipantsPanel } from './components/Sidebar/ParticipantsPanel';
import { ChatPanel } from './components/Sidebar/ChatPanel';
import { OutputDrawer } from './components/OutputDrawer';
import { ShareModal } from './components/ShareModal';
import { JoinNameModal } from './components/JoinNameModal';
import { useRoom } from './hooks/useRoom';
import { getLanguageMeta, type LanguageId } from './lib/languages';
import type { SignalingStrategy } from './sync/TrysteroProvider';
import { generateHostSecret, getStoredHostSecret } from './sync/roomAuth';
import {
  downloadWorkspaceZip,
  exportDocSnapshotJson,
  importDocSnapshotJson,
  triggerTextDownload,
} from './sync/snapshot';
import {
  buildHtmlSrcDoc,
  buildJavaScriptSrcDoc,
  type ConsoleEntry,
} from './execution/jsRunner';
import {
  restartPythonKernel,
  runPythonInBrowser,
  subscribeKernelState,
  type KernelState,
} from './execution/pyodideRunner';
import { runSqlInBrowser, type SqlTableResult } from './execution/sqlRunner';
import { transpileTypeScript } from './execution/tsRunner';
import {
  detectWebGpu,
  runWebGpuScript,
  type WebGpuCapability,
} from './execution/webgpuRunner';

const THEME_KEY = 'codewithme:theme:v1';

interface RouteState {
  roomId: string | null;
  hostSecret: string | null;
  isInitialCreate: boolean;
  initialTitle?: string;
  initialLanguage?: LanguageId;
}

function readRouteFromUrl(): RouteState {
  const params = new URLSearchParams(window.location.search);
  let roomId = params.get('room');
  const hostSecret = params.get('host');

  if (!roomId && window.location.hash.startsWith('#room=')) {
    roomId = decodeURIComponent(window.location.hash.slice('#room='.length));
  }

  return {
    roomId: roomId ? roomId.trim() : null,
    hostSecret: hostSecret ? hostSecret.trim() : null,
    isInitialCreate: false,
  };
}

function readInitialDarkMode(): boolean {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light') return false;
    if (saved === 'dark') return true;
  } catch {
    // Ignore storage issues
  }
  return true;
}

function RoomWorkspace({
  route,
  darkMode,
  onToggleDarkMode,
  onGoHome,
}: {
  route: RouteState & { roomId: string };
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onGoHome: () => void;
}) {
  const [strategy, setStrategy] = useState<SignalingStrategy>('nostr');
  const [wordWrap, setWordWrap] = useState(true);
  const [fontSize, setFontSize] = useState(14);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<'peers' | 'chat'>('peers');
  const [shareOpen, setShareOpen] = useState(false);
  const [hasConfirmedName, setHasConfirmedName] = useState<boolean>(() =>
    Boolean(route.hostSecret || getStoredHostSecret(route.roomId))
  );

  const [currentLine, setCurrentLine] = useState(1);
  const [jumpToLine, setJumpToLine] = useState<{ line: number; nonce: number } | null>(null);

  // Runner state
  const [outputOpen, setOutputOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [runStatus, setRunStatus] = useState<string | null>(null);
  const [logs, setLogs] = useState<ConsoleEntry[]>([]);
  const [sqlTables, setSqlTables] = useState<SqlTableResult[]>([]);
  const [sandboxFrame, setSandboxFrame] = useState<{ srcDoc: string; runId: string } | null>(null);
  const [htmlPreviewDoc, setHtmlPreviewDoc] = useState<string | null>(null);
  const [kernelState, setKernelState] = useState<KernelState>('idle');
  const [kernelMessage, setKernelMessage] = useState<string | undefined>(undefined);
  const [webGpu, setWebGpu] = useState<WebGpuCapability | null>(null);
  const activeRunIdRef = useRef<string>('');

  useEffect(() => {
    const unsub = subscribeKernelState((state, message) => {
      setKernelState(state);
      setKernelMessage(message);
    });
    void detectWebGpu().then(setWebGpu);
    return unsub;
  }, []);

  const room = useRoom({
    roomId: route.roomId,
    hostSecretFromUrl: route.hostSecret,
    isInitialCreate: route.isInitialCreate,
    initialTitle: route.initialTitle,
    initialLanguage: route.initialLanguage,
    strategy,
    awaitingName: !hasConfirmedName,
  });

  // Track unread chat messages when chat tab isn't visible
  const seenChatCountRef = useRef(0);
  const [unreadChat, setUnreadChat] = useState(false);

  useEffect(() => {
    if (sidebarOpen && sidebarTab === 'chat') {
      seenChatCountRef.current = room.chatMessages.length;
      setUnreadChat(false);
    } else if (room.chatMessages.length > seenChatCountRef.current) {
      setUnreadChat(true);
    }
  }, [room.chatMessages.length, sidebarOpen, sidebarTab]);

  // Listen to sandboxed JS/HTML iframe console messages
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const data = ev.data as {
        type?: string;
        runId?: string;
        level?: ConsoleEntry['level'];
        text?: string;
      };
      if (!data || data.runId !== activeRunIdRef.current) return;
      if (data.type === 'cwm-console' && data.text !== undefined) {
        setLogs((prev) => [...prev, { level: data.level ?? 'log', text: data.text! }]);
      } else if (data.type === 'cwm-done') {
        setRunning(false);
        setRunStatus(null);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const activeLanguage: LanguageId = room.activeFile?.language ?? 'python';
  const isNotebookActive = room.activeFile?.fileType === 'notebook';
  const langMeta = getLanguageMeta(activeLanguage);

  const handleRunCode = useCallback(async () => {
    if (!room.activeFile || room.activeFile.fileType === 'notebook') return;
    const code = room.activeFile.text.toString();
    const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    activeRunIdRef.current = runId;

    setOutputOpen(true);
    setLogs([]);
    setSqlTables([]);
    setHtmlPreviewDoc(null);
    setSandboxFrame(null);

    if (activeLanguage === 'javascript') {
      setRunning(true);
      setRunStatus('Running JavaScript in sandbox...');
      setSandboxFrame({ srcDoc: buildJavaScriptSrcDoc(code, runId), runId });
      window.setTimeout(() => {
        if (activeRunIdRef.current === runId) {
          setRunning(false);
          setRunStatus(null);
        }
      }, 2500);
    } else if (activeLanguage === 'typescript') {
      setRunning(true);
      setRunStatus('Transpiling TypeScript...');
      try {
        const js = await transpileTypeScript(code, setRunStatus);
        if (activeRunIdRef.current === runId) {
          setRunStatus('Running transpiled JavaScript...');
          setSandboxFrame({ srcDoc: buildJavaScriptSrcDoc(js, runId), runId });
          window.setTimeout(() => {
            if (activeRunIdRef.current === runId) {
              setRunning(false);
              setRunStatus(null);
            }
          }, 2500);
        }
      } catch (err) {
        setLogs([
          {
            level: 'error',
            text: err instanceof Error ? err.message : 'TypeScript execution failed.',
          },
        ]);
        setRunning(false);
        setRunStatus(null);
      }
    } else if (activeLanguage === 'html') {
      setRunning(false);
      setRunStatus(null);
      const doc = buildHtmlSrcDoc(code, runId);
      setHtmlPreviewDoc(doc);
    } else if (activeLanguage === 'sql') {
      setRunning(true);
      setRunStatus('Preparing SQLite (sql.js Wasm)...');
      try {
        const res = await runSqlInBrowser(code, setRunStatus);
        if (activeRunIdRef.current === runId) {
          setLogs(res.logs);
          setSqlTables(res.tables);
        }
      } catch (err) {
        setLogs([
          {
            level: 'error',
            text: err instanceof Error ? err.message : 'SQL execution failed.',
          },
        ]);
      } finally {
        if (activeRunIdRef.current === runId) {
          setRunning(false);
          setRunStatus(null);
        }
      }
    } else if (activeLanguage === 'webgpu') {
      setRunning(true);
      setRunStatus('Running WebGPU compute shader...');
      try {
        const gpuLogs = await runWebGpuScript(code);
        if (activeRunIdRef.current === runId) {
          setLogs(gpuLogs);
        }
      } finally {
        if (activeRunIdRef.current === runId) {
          setRunning(false);
          setRunStatus(null);
        }
      }
    } else if (activeLanguage === 'python') {
      setRunning(true);
      setRunStatus('Preparing Python (Pyodide Wasm CPU)...');
      try {
        const pyLogs = await runPythonInBrowser(code, setRunStatus);
        if (activeRunIdRef.current === runId) {
          setLogs(
            pyLogs.length > 0
              ? pyLogs
              : [{ level: 'info', text: '(Program finished with no output)' }]
          );
        }
      } catch (err) {
        setLogs([
          {
            level: 'error',
            text: err instanceof Error ? err.message : 'Python execution failed.',
          },
        ]);
      } finally {
        if (activeRunIdRef.current === runId) {
          setRunning(false);
          setRunStatus(null);
        }
      }
    }
  }, [room.activeFile, activeLanguage]);

  const handleCopyCode = () => {
    if (!room.activeFile) return;
    void navigator.clipboard.writeText(room.getExportableFileContent(room.activeFile));
  };

  const handleDownloadFile = () => {
    if (!room.activeFile) return;
    const mime =
      room.activeFile.fileType === 'notebook'
        ? 'application/x-ipynb+json'
        : 'text/plain;charset=utf-8';
    triggerTextDownload(
      room.activeFile.name,
      room.getExportableFileContent(room.activeFile),
      mime
    );
  };

  const handleJumpToLine = (line: number, fileId?: string) => {
    if (fileId && fileId !== room.activeFileId) {
      room.selectFile(fileId);
    }
    setJumpToLine({ line, nonce: Date.now() });
  };

  return (
    <div className="flex h-screen flex-col bg-[var(--vscode-editor)] text-[var(--vscode-fg)]">
      {/* Top Command Bar (full 12 cols, 40px) */}
      <TopBar
        roomId={route.roomId}
        roomTitle={room.roomTitle}
        isHost={room.isHost}
        canEdit={room.canEdit}
        lockMode={room.lockMode}
        runnable={!isNotebookActive && langMeta.runnable}
        running={running}
        darkMode={darkMode}
        handRaised={room.handRaised}
        followHost={room.followHost}
        hasHostOnline={Boolean(room.hostPeer)}
        sidebarOpen={sidebarOpen}
        unreadChat={unreadChat}
        onGoHome={onGoHome}
        onChangeTitle={room.updateRoomTitle}
        onRunCode={() => void handleRunCode()}
        onCopyCode={handleCopyCode}
        onDownloadFile={handleDownloadFile}
        onToggleLock={room.toggleLockMode}
        onToggleHand={() => room.setHandRaised((v) => !v)}
        onToggleFollowHost={() => room.setFollowHost((v) => !v)}
        onToggleDarkMode={onToggleDarkMode}
        onOpenShare={() => setShareOpen(true)}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
      />

      {/* Main Workbench: Strict 12-column grid (gap-0, 1px hairline borders) */}
      <div className="grid min-h-0 flex-1 grid-cols-12 gap-0">
        {/* Editor Region */}
        <main
          className={`flex min-h-0 min-w-0 flex-col ${
            sidebarOpen ? 'col-span-12 md:col-span-8 lg:col-span-9' : 'col-span-12'
          }`}
        >
          <FileTabs
            files={room.files}
            activeFileId={room.activeFileId}
            canEdit={room.canEdit}
            onSelectFile={room.selectFile}
            onCreateFile={(name, lang) => room.createFile(name, lang)}
            onCreateNotebook={() => {
              const count = room.files.filter((f) => f.fileType === 'notebook').length;
              const name = count === 0 ? 'notebook.ipynb' : `notebook-${count + 1}.ipynb`;
              room.createNotebook(name);
            }}
            onDeleteFile={room.deleteFile}
          />

          <div className="relative min-h-0 flex-1 bg-[var(--vscode-editor)]">
            {room.activeFile ? (
              room.activeFile.fileType === 'notebook' ? (
                <NotebookPane
                  fileId={room.activeFile.id}
                  fileName={room.activeFile.name}
                  cells={room.activeFile.cells ?? []}
                  assets={room.assets}
                  awareness={room.awareness}
                  canEdit={room.canEdit}
                  darkMode={darkMode}
                  fontSize={fontSize}
                  kernelState={kernelState}
                  kernelMessage={kernelMessage}
                  exportContent={room.getExportableFileContent(room.activeFile)}
                  onAddCell={(kind, atIndex, initialSource) =>
                    room.addNotebookCell(room.activeFile!.id, kind, atIndex, initialSource)
                  }
                  onDeleteCell={(cellId) => room.deleteNotebookCell(room.activeFile!.id, cellId)}
                  onMoveCell={(cellId, dir) => room.moveNotebookCell(room.activeFile!.id, cellId, dir)}
                  onDuplicateCell={(cellId) => room.duplicateNotebookCell(room.activeFile!.id, cellId)}
                  onConvertCellKind={(cellId) => room.convertNotebookCellKind(room.activeFile!.id, cellId)}
                  onSetCellOutputs={(cellId, outputs, count) =>
                    room.setNotebookCellOutputs(room.activeFile!.id, cellId, outputs, count)
                  }
                  onClearCellOutputs={(cellId) => room.clearNotebookCellOutputs(room.activeFile!.id, cellId)}
                  onClearOutputs={() => room.clearAllNotebookOutputs(room.activeFile!.id)}
                  onImportNotebook={(name, parsedCells) => room.createNotebook(name, parsedCells)}
                  onUpsertAsset={room.upsertAsset}
                  onDeleteAsset={room.deleteAsset}
                />
              ) : (
                <EditorPane
                  fileId={room.activeFile.id}
                  yText={room.activeFile.text}
                  awareness={room.awareness}
                  language={room.activeFile.language}
                  canEdit={room.canEdit}
                  darkMode={darkMode}
                  fontSize={fontSize}
                  tabSize={2}
                  wordWrap={wordWrap}
                  followHost={room.followHost}
                  isHost={room.isHost}
                  hostCursorLine={room.hostPeer?.cursorLine}
                  jumpToLine={jumpToLine}
                  onCursorLineChange={(line) => {
                    setCurrentLine(line);
                    room.reportCursorLine(line);
                  }}
                />
              )
            ) : (
              <div className="flex h-full items-center justify-center text-[13px] text-[var(--vscode-fg-subtle)]">
                Initializing room workspace...
              </div>
            )}
          </div>

          {!isNotebookActive && (
            <OutputDrawer
              open={outputOpen}
              running={running}
              statusMessage={runStatus}
              logs={logs}
              sqlTables={sqlTables}
              htmlSrcDoc={htmlPreviewDoc}
              onClear={() => {
                setLogs([]);
                setSqlTables([]);
                setHtmlPreviewDoc(null);
              }}
              onClose={() => setOutputOpen(false)}
            />
          )}
        </main>

        {/* Collapsible Inspector Sidebar (col-span-3 on lg, col-span-4 on md) */}
        {sidebarOpen && (
          <aside className="col-span-12 flex max-h-[42vh] min-h-0 min-w-0 flex-col border-t border-[var(--vscode-border)] bg-[var(--vscode-shell)] md:col-span-4 md:max-h-none md:border-l md:border-t-0 lg:col-span-3">
            <div className="flex h-[35px] shrink-0 items-stretch border-b border-[var(--vscode-border)]">
              <button
                type="button"
                onClick={() => setSidebarTab('peers')}
                className={`type-label flex flex-1 items-center justify-center gap-1.5 border-b transition-colors ${
                  sidebarTab === 'peers'
                    ? 'border-b-[var(--vscode-accent)] text-[var(--vscode-fg-strong)]'
                    : 'border-b-transparent text-[var(--vscode-fg-muted)] hover:text-[var(--vscode-fg)]'
                }`}
              >
                <span>People</span>
                <span className="tabular-nums">({room.peers.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab('chat')}
                className={`type-label relative flex flex-1 items-center justify-center gap-1.5 border-b transition-colors ${
                  sidebarTab === 'chat'
                    ? 'border-b-[var(--vscode-accent)] text-[var(--vscode-fg-strong)]'
                    : 'border-b-transparent text-[var(--vscode-fg-muted)] hover:text-[var(--vscode-fg)]'
                }`}
              >
                <span>Chat</span>
                {unreadChat && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--vscode-accent)]" />
                )}
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {sidebarTab === 'peers' ? (
                <ParticipantsPanel
                  peers={room.peers}
                  profile={room.profile}
                  isHost={room.isHost}
                  lockMode={room.lockMode}
                  allowedEditors={room.allowedEditors}
                  onUpdateName={(name) => room.updateProfile(name)}
                  onToggleStudentEdit={room.toggleStudentEditAccess}
                  onClaimHost={room.claimHostWithSecret}
                />
              ) : (
                <ChatPanel
                  messages={room.chatMessages}
                  currentLine={currentLine}
                  onSendMessage={room.sendChatMessage}
                  onJumpToLine={handleJumpToLine}
                />
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Bottom VS Code Status Bar (full 12 cols, 24px) */}
      <StatusBar
        peerCount={room.peers.length}
        providerStatus={room.providerStatus}
        strategy={strategy}
        isHost={room.isHost}
        canEdit={room.canEdit}
        lockMode={room.lockMode}
        currentLine={currentLine}
        tabSize={2}
        wordWrap={wordWrap}
        fontSize={fontSize}
        language={activeLanguage}
        isNotebook={isNotebookActive}
        kernelState={kernelState}
        webGpu={webGpu}
        onRestartKernel={restartPythonKernel}
        onChangeStrategy={setStrategy}
        onToggleWordWrap={() => setWordWrap((v) => !v)}
        onChangeFontSize={setFontSize}
        onChangeLanguage={(lang) => {
          if (room.activeFile) room.setFileLanguage(room.activeFile.id, lang);
        }}
      />

      {/* Hidden sandboxed iframe for JavaScript execution */}
      {sandboxFrame && (
        <iframe
          key={sandboxFrame.runId}
          title="JS Sandbox"
          sandbox="allow-scripts"
          srcDoc={sandboxFrame.srcDoc}
          className="hidden"
        />
      )}

      <ShareModal
        open={shareOpen}
        roomId={route.roomId}
        hostSecret={room.hostSecret}
        isHost={room.isHost}
        onClose={() => setShareOpen(false)}
        onExportJson={() => {
          const json = exportDocSnapshotJson(room.doc, route.roomId);
          triggerTextDownload(`${route.roomId}-snapshot.json`, json, 'application/json');
        }}
        onImportJson={(raw) => importDocSnapshotJson(room.doc, raw)}
        onDownloadZip={() =>
          void downloadWorkspaceZip(
            route.roomId,
            room.files.map((f) => ({
              id: f.id,
              name: f.name,
              language: f.language,
              text: f.text,
              exportContent: room.getExportableFileContent(f),
            }))
          )
        }
      />

      <JoinNameModal
        open={!hasConfirmedName && !room.isHost}
        roomId={route.roomId}
        initialName={room.hasCustomName ? room.profile.name : ''}
        onSubmit={(name) => {
          room.updateProfile(name);
          setHasConfirmedName(true);
        }}
      />
    </div>
  );
}

export function App() {
  const [route, setRoute] = useState<RouteState>(() => readRouteFromUrl());
  const [darkMode, setDarkMode] = useState<boolean>(() => readInitialDarkMode());

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage issues
    }
  }, [darkMode]);

  useEffect(() => {
    const onPopState = () => setRoute(readRouteFromUrl());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToRoom = (next: RouteState) => {
    const url = new URL(window.location.href);
    url.hash = '';
    if (next.roomId) {
      url.searchParams.set('room', next.roomId);
      if (next.hostSecret) {
        url.searchParams.set('host', next.hostSecret);
      } else {
        url.searchParams.delete('host');
      }
    } else {
      url.searchParams.delete('room');
      url.searchParams.delete('host');
    }
    window.history.pushState({}, '', url.toString());
    setRoute(next);
  };

  if (!route.roomId) {
    return (
      <LandingPage
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((v) => !v)}
        onCreateRoom={({ roomId, title, language, asHost }) => {
          const secret = asHost ? generateHostSecret() : null;
          navigateToRoom({
            roomId,
            hostSecret: secret,
            isInitialCreate: true,
            initialTitle: title,
            initialLanguage: language,
          });
        }}
        onJoinRoom={(roomId, hostSecret) => {
          navigateToRoom({
            roomId,
            hostSecret: hostSecret ?? null,
            isInitialCreate: false,
          });
        }}
      />
    );
  }

  return (
    <RoomWorkspace
      key={route.roomId}
      route={route as RouteState & { roomId: string }}
      darkMode={darkMode}
      onToggleDarkMode={() => setDarkMode((v) => !v)}
      onGoHome={() =>
        navigateToRoom({
          roomId: null,
          hostSecret: null,
          isInitialCreate: false,
        })
      }
    />
  );
}

export default App;
