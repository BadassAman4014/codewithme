import { useState, type FormEvent } from 'react';
import { Crown, Hand, KeyRound, Pencil, ShieldCheck } from 'lucide-react';
import type { LockMode, PeerAwarenessState } from '../../hooks/useRoom';
import type { UserProfile } from '../../sync/roomAuth';

interface ParticipantsPanelProps {
  peers: PeerAwarenessState[];
  profile: UserProfile;
  isHost: boolean;
  lockMode: LockMode;
  allowedEditors: string[];
  onUpdateName: (name: string) => void;
  onToggleStudentEdit: (userId: string) => void;
  onClaimHost: (secret: string) => Promise<boolean>;
}

export function ParticipantsPanel({
  peers,
  profile,
  isHost,
  lockMode,
  allowedEditors,
  onUpdateName,
  onToggleStudentEdit,
  onClaimHost,
}: ParticipantsPanelProps) {
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(profile.name);
  const [showClaim, setShowClaim] = useState(false);
  const [secretInput, setSecretInput] = useState('');
  const [claimError, setClaimError] = useState('');

  const handleNameSubmit = (e: FormEvent) => {
    e.preventDefault();
    onUpdateName(nameDraft);
    setEditingName(false);
  };

  const handleClaimSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setClaimError('');
    const ok = await onClaimHost(secretInput);
    if (ok) {
      setSecretInput('');
      setShowClaim(false);
    } else {
      setClaimError('Invalid host secret for this room.');
    }
  };

  return (
    <div className="flex flex-col">
      {/* Your Identity Section */}
      <div className="border-b border-[var(--vscode-border)] px-3 py-2.5">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="type-label">You</span>
          {!editingName && (
            <button
              type="button"
              onClick={() => {
                setNameDraft(profile.name);
                setEditingName(true);
              }}
              className="btn-ghost px-1.5 py-0.5 text-[11px]"
            >
              <Pencil className="h-3 w-3" />
              <span>Edit</span>
            </button>
          )}
        </div>

        {editingName ? (
          <form onSubmit={handleNameSubmit} className="flex gap-1.5">
            <input
              autoFocus
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              maxLength={28}
              className="vscode-input h-[26px] flex-1 py-0 text-[12px]"
            />
            <button type="submit" className="btn-primary h-[26px] px-2.5 text-[11px]">
              Save
            </button>
          </form>
        ) : (
          <div className="flex items-center gap-2 text-[12px] font-medium text-[var(--vscode-fg-strong)]">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: profile.color }}
            />
            <span className="truncate">{profile.name}</span>
            {isHost && (
              <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-normal text-[var(--vscode-accent)]">
                <Crown className="h-3 w-3" />
                Host
              </span>
            )}
          </div>
        )}
      </div>

      {/* Active Peers Section */}
      <div className="px-3 pt-2.5 pb-1.5 flex items-center justify-between">
        <span className="type-label">Connected ({peers.length})</span>
        {lockMode === 'readonly' && (
          <span className="type-status text-[var(--vscode-warning)]">Locked</span>
        )}
      </div>

      <ul className="border-t border-[var(--vscode-border)]">
        {peers.map((peer) => {
          const isSelf = peer.user.id === profile.id;
          const studentAllowed = allowedEditors.includes(peer.user.id);

          return (
            <li
              key={peer.clientId}
              className="flex items-center justify-between gap-2 border-b border-[var(--vscode-border)] px-3 py-2 text-[12px] transition-colors hover:bg-[var(--vscode-hover)]"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: peer.user.color }}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1 truncate text-[var(--vscode-fg)]">
                    <span className="truncate font-medium">{peer.user.name}</span>
                    {isSelf && (
                      <span className="text-[11px] text-[var(--vscode-fg-subtle)]">(you)</span>
                    )}
                  </div>
                  {peer.cursorLine && (
                    <div className="font-mono-code text-[11px] text-[var(--vscode-fg-subtle)] tabular-nums">
                      Ln {peer.cursorLine}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {peer.user.isHost && (
                  <span title="Room Host / Professor" className="text-[var(--vscode-accent)]">
                    <Crown className="h-3.5 w-3.5" />
                  </span>
                )}

                {peer.handRaised && (
                  <span title="Hand raised" className="text-[var(--vscode-warning)]">
                    <Hand className="h-3.5 w-3.5" />
                  </span>
                )}

                {isHost && !peer.user.isHost && lockMode === 'readonly' && (
                  <button
                    type="button"
                    onClick={() => onToggleStudentEdit(peer.user.id)}
                    title={studentAllowed ? 'Revoke edit permission' : 'Grant edit permission'}
                    className={`btn-secondary h-[22px] px-2 text-[11px] ${
                      studentAllowed
                        ? 'border-[var(--vscode-success)] text-[var(--vscode-success)]'
                        : ''
                    }`}
                  >
                    {studentAllowed ? 'Revoke' : 'Allow'}
                  </button>
                )}

                {!isHost && !peer.user.isHost && lockMode === 'readonly' && studentAllowed && (
                  <span title="Edit granted by host" className="text-[var(--vscode-success)]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {/* Claim Host Secret */}
      {!isHost && (
        <div className="px-3 py-3">
          {!showClaim ? (
            <button
              type="button"
              onClick={() => setShowClaim(true)}
              className="btn-ghost px-0 text-[11px] text-[var(--vscode-fg-muted)] hover:bg-transparent hover:text-[var(--vscode-accent)]"
            >
              <KeyRound className="h-3 w-3" />
              <span>Claim host access</span>
            </button>
          ) : (
            <form onSubmit={handleClaimSubmit} className="space-y-2">
              <input
                type="password"
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                placeholder="Paste host secret..."
                className="vscode-input font-mono-code h-[26px] py-0 text-[12px]"
              />
              {claimError && (
                <p className="type-status text-[var(--vscode-error)]">{claimError}</p>
              )}
              <div className="flex gap-1.5">
                <button type="submit" className="btn-primary h-[24px] px-2.5 text-[11px]">
                  Unlock
                </button>
                <button
                  type="button"
                  onClick={() => setShowClaim(false)}
                  className="btn-ghost h-[24px] px-2 text-[11px]"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
