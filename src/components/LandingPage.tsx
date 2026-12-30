import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Code2,
  GraduationCap,
  Moon,
  QrCode,
  Sun,
  Terminal,
} from 'lucide-react';
import { LANGUAGES, type LanguageId } from '../lib/languages';
import { generateRoomSlug, getRecentRooms, type RecentRoom } from '../sync/roomAuth';

interface LandingPageProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onCreateRoom: (opts: {
    roomId: string;
    title: string;
    language: LanguageId;
    asHost: boolean;
  }) => void;
  onJoinRoom: (roomId: string, hostSecret?: string | null) => void;
}

export function LandingPage({
  darkMode,
  onToggleDarkMode,
  onCreateRoom,
  onJoinRoom,
}: LandingPageProps) {
  const [title, setTitle] = useState('');
  const [customSlug, setCustomSlug] = useState('');
  const [language, setLanguage] = useState<LanguageId>('python');
  const [classroomMode, setClassroomMode] = useState(true);
  const [joinInput, setJoinInput] = useState('');
  const [recentRooms] = useState<RecentRoom[]>(() => getRecentRooms());

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    const cleanedSlug = customSlug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    const roomId = cleanedSlug || generateRoomSlug();
    onCreateRoom({
      roomId,
      title: title.trim() || roomId,
      language,
      asHost: classroomMode,
    });
  };

  const handleJoin = (e: FormEvent) => {
    e.preventDefault();
    const raw = joinInput.trim();
    if (!raw) return;

    try {
      if (raw.startsWith('http://') || raw.startsWith('https://')) {
        const url = new URL(raw);
        const roomParam = url.searchParams.get('room');
        const hostParam = url.searchParams.get('host');
        if (roomParam) {
          onJoinRoom(roomParam, hostParam);
          return;
        }
      }
    } catch {
      // Treat as bare room slug
    }

    onJoinRoom(raw.replace(/^#/, ''));
  };

  return (
    <div className="min-h-screen bg-[var(--vscode-editor)] text-[var(--vscode-fg)]">
      {/* Row 1: Full-width Header Shell */}
      <header className="border-b border-[var(--vscode-border)] bg-[var(--vscode-shell)]">
        <div className="mx-auto grid max-w-[1200px] grid-cols-12 items-center gap-6 px-6 py-3">
          <div className="col-span-6 flex items-center gap-2">
            <Code2 className="h-4 w-4 text-[var(--vscode-accent)]" />
            <span className="text-[14px] font-semibold tracking-tight text-[var(--vscode-fg-strong)]">
              CodeWithMe
            </span>
          </div>

          <div className="col-span-6 flex items-center justify-end gap-4">
            <span className="font-mono-code hidden text-[11px] text-[var(--vscode-fg-muted)] sm:inline">
              Static · WebRTC P2P · $0
            </span>
            <button
              type="button"
              onClick={onToggleDarkMode}
              title={darkMode ? 'Switch to Light+ theme' : 'Switch to Dark+ theme'}
              className="btn-ghost type-chrome"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{darkMode ? 'Light+' : 'Dark+'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] px-6 py-12 lg:py-16">
        {/* Row 2: Hero (cols 1-7) + Start Session Panel (cols 8-12) */}
        <section className="grid grid-cols-12 items-start gap-6 pb-12">
          <div className="col-span-12 lg:col-span-7 lg:pr-8">
            <p className="type-label mb-3">Collaborative Code Workbench</p>
            <h1 className="type-display lg:max-w-[18ch]">
              Live coding for classrooms and pair sessions.
            </h1>
            <p className="type-body mt-4 max-w-[65ch] text-[var(--vscode-fg-muted)] lg:max-w-[54ch]">
              Share a room URL or QR code so students and professors edit the same workspace in real
              time—synced directly peer-to-peer with no backend, API keys, or accounts.
            </p>

            {/* Horizontal divider + 3-item monochrome spec strip */}
            <div className="mt-10 border-t border-[var(--vscode-border)] pt-6">
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
                <div>
                  <div className="mb-1.5 flex items-center gap-2 text-[var(--vscode-fg-strong)]">
                    <GraduationCap className="h-4 w-4 text-[var(--vscode-fg-muted)]" />
                    <span className="text-[13px] font-medium">Classroom controls</span>
                  </div>
                  <p className="type-chrome text-[var(--vscode-fg-muted)]">
                    Read-only lecture lock, raised hands, live edit grants, and host follow mode.
                  </p>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center gap-2 text-[var(--vscode-fg-strong)]">
                    <QrCode className="h-4 w-4 text-[var(--vscode-fg-muted)]" />
                    <span className="text-[13px] font-medium">Instant QR join</span>
                  </div>
                  <p className="type-chrome text-[var(--vscode-fg-muted)]">
                    Project a room code straight onto a screen so the whole class joins in seconds.
                  </p>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center gap-2 text-[var(--vscode-fg-strong)]">
                    <Terminal className="h-4 w-4 text-[var(--vscode-fg-muted)]" />
                    <span className="text-[13px] font-medium">Local Wasm runner</span>
                  </div>
                  <p className="type-chrome text-[var(--vscode-fg-muted)]">
                    Run JavaScript, HTML, and Python (Pyodide) directly inside the browser.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Start Session Panel (flat #252526 / #F8F8F8, 1px border, single #0078D4 CTA) */}
          <form
            onSubmit={handleCreate}
            className="col-span-12 rounded-[4px] border border-[var(--vscode-border-strong)] bg-[var(--vscode-panel)] p-5 lg:col-span-5"
          >
            <div className="mb-4 border-b border-[var(--vscode-border)] pb-3">
              <h2 className="type-h3">Start Session</h2>
              <p className="type-chrome mt-0.5 text-[var(--vscode-fg-muted)]">
                Creates an encrypted-link P2P room persisted in IndexedDB.
              </p>
            </div>

            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="session-title"
                  className="type-chrome mb-1 block font-medium text-[var(--vscode-fg)]"
                >
                  Session Title
                </label>
                <input
                  id="session-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="CS101 — Recursion Walkthrough"
                  className="vscode-input"
                />
              </div>

              <div className="grid grid-cols-12 gap-3">
                <div className="col-span-6">
                  <label
                    htmlFor="starting-lang"
                    className="type-chrome mb-1 block font-medium text-[var(--vscode-fg)]"
                  >
                    Language
                  </label>
                  <select
                    id="starting-lang"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as LanguageId)}
                    className="vscode-select"
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-span-6">
                  <label
                    htmlFor="room-slug"
                    className="type-chrome mb-1 block font-medium text-[var(--vscode-fg)]"
                  >
                    Room ID (optional)
                  </label>
                  <input
                    id="room-slug"
                    type="text"
                    value={customSlug}
                    onChange={(e) => setCustomSlug(e.target.value)}
                    placeholder="auto-generated"
                    className="vscode-input font-mono-code"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 border-t border-[var(--vscode-border)] pt-3.5">
                <input
                  id="classroom-mode-toggle"
                  name="classroomMode"
                  type="checkbox"
                  checked={classroomMode}
                  onChange={(e) => setClassroomMode(e.target.checked)}
                  className="vscode-checkbox mt-0.5 shrink-0"
                />
                <span className="type-chrome">
                  <span className="block font-medium text-[var(--vscode-fg-strong)]">
                    Enable host / professor controls
                  </span>
                  <span className="block text-[var(--vscode-fg-muted)]">
                    Issue a private host secret for read-only lecture lock and edit approvals.
                  </span>
                </span>
              </label>
            </div>

            <button
              type="submit"
              className="btn-primary mt-5 h-9 w-full text-[13px] font-medium"
            >
              <span>Create Live Room</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </form>
        </section>

        {/* Row 3: Join by Code/URL (cols 1-5) + Recent Sessions Table (cols 6-12) */}
        <section className="grid grid-cols-12 items-start gap-6 border-t border-[var(--vscode-border)] pt-10">
          <div className="col-span-12 lg:col-span-5">
            <h2 className="type-h2">Join a session</h2>
            <p className="type-body mt-1.5 text-[var(--vscode-fg-muted)]">
              Enter a room code or paste a full invite URL shared by your professor or teammate.
            </p>

            <form onSubmit={handleJoin} className="mt-4 flex gap-2">
              <input
                id="join-room-input"
                name="joinRoom"
                type="text"
                aria-label="Room code or invite URL"
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value)}
                placeholder="swift-algo-421 or https://..."
                className="vscode-input font-mono-code flex-1"
              />
              <button type="submit" className="btn-secondary shrink-0 px-4">
                Join
              </button>
            </form>
          </div>

          <div className="col-span-12 lg:col-span-7">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="type-h2">Recent sessions</h2>
              <span className="type-status text-[var(--vscode-fg-subtle)]">
                Stored locally in IndexedDB
              </span>
            </div>

            {recentRooms.length === 0 ? (
              <div className="border-t border-b border-[var(--vscode-border)] py-6 text-[13px] text-[var(--vscode-fg-muted)]">
                No local sessions yet. Rooms you create or open appear here for quick return.
              </div>
            ) : (
              <div className="border-t border-[var(--vscode-border)]">
                <div className="type-label grid grid-cols-12 gap-3 border-b border-[var(--vscode-border)] py-2">
                  <div className="col-span-5">Session</div>
                  <div className="col-span-4">Room ID</div>
                  <div className="col-span-3 text-right">Role</div>
                </div>

                <ul>
                  {recentRooms.map((item) => (
                    <li
                      key={item.roomId}
                      className="border-b border-[var(--vscode-border)] last:border-b-0"
                    >
                      <button
                        type="button"
                        onClick={() => onJoinRoom(item.roomId)}
                        className="grid w-full grid-cols-12 items-center gap-3 py-2.5 text-left transition-colors hover:bg-[var(--vscode-hover)]"
                      >
                        <span className="col-span-5 truncate px-1 text-[13px] font-medium text-[var(--vscode-fg-strong)]">
                          {item.title}
                        </span>
                        <span className="font-mono-code col-span-4 truncate text-[12px] text-[var(--vscode-fg-muted)]">
                          #{item.roomId}
                        </span>
                        <span className="col-span-3 px-1 text-right text-[12px]">
                          <span
                            className={
                              item.isHost
                                ? 'font-medium text-[var(--vscode-accent)]'
                                : 'text-[var(--vscode-fg-muted)]'
                            }
                          >
                            {item.isHost ? 'Host' : 'Collaborator'}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
