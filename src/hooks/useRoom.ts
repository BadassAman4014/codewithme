import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Y from 'yjs';
import { Awareness } from 'y-protocols/awareness';
import { IndexeddbPersistence } from 'y-indexeddb';
import {
  TrysteroProvider,
  type ProviderStatus,
  type SignalingStrategy,
} from '../sync/TrysteroProvider';
import {
  getOrCreateProfile,
  getStoredHostSecret,
  recordRecentRoom,
  saveProfile,
  sha256Hex,
  storeHostSecret,
  type UserProfile,
} from '../sync/roomAuth';
import { getLanguageMeta, type LanguageId } from '../lib/languages';

export interface PeerAwarenessState {
  clientId: number;
  user: {
    id: string;
    name: string;
    color: string;
    isHost: boolean;
  };
  handRaised?: boolean;
  activeFileId?: string;
  cursorLine?: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderColor: string;
  isHost: boolean;
  text: string;
  lineRef?: number;
  fileId?: string;
  timestamp: number;
}

export interface RoomFile {
  id: string;
  name: string;
  language: LanguageId;
  text: Y.Text;
}

export type LockMode = 'open' | 'readonly';

export interface UseRoomOptions {
  roomId: string;
  hostSecretFromUrl?: string | null;
  isInitialCreate?: boolean;
  initialTitle?: string;
  initialLanguage?: LanguageId;
  strategy: SignalingStrategy;
}

export function useRoom({
  roomId,
  hostSecretFromUrl,
  isInitialCreate = false,
  initialTitle,
  initialLanguage = 'python',
  strategy,
}: UseRoomOptions) {
  const [profile, setProfile] = useState<UserProfile>(() => getOrCreateProfile());
  const [hostSecret, setHostSecret] = useState<string | null>(() => {
    if (hostSecretFromUrl) {
      storeHostSecret(roomId, hostSecretFromUrl);
      return hostSecretFromUrl;
    }
    return getStoredHostSecret(roomId);
  });
  const [isHost, setIsHost] = useState(false);

  const [doc, setDoc] = useState<Y.Doc>(() => new Y.Doc());
  const [awareness, setAwareness] = useState<Awareness>(() => new Awareness(doc));
  const [indexedDbReady, setIndexedDbReady] = useState(false);

  const [providerStatus, setProviderStatus] = useState<ProviderStatus>({
    connectedPeers: [],
    strategy,
    state: 'connecting',
  });

  const [roomTitle, setRoomTitle] = useState(initialTitle || roomId);
  const [lockMode, setLockMode] = useState<LockMode>('open');
  const [allowedEditors, setAllowedEditors] = useState<string[]>([]);
  const [hostActiveFileId, setHostActiveFileId] = useState<string | null>(null);
  const [files, setFiles] = useState<RoomFile[]>([]);
  const [activeFileId, setActiveFileId] = useState<string>('main');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [peers, setPeers] = useState<PeerAwarenessState[]>([]);
  const [handRaised, setHandRaised] = useState(false);
  const [followHost, setFollowHost] = useState(false);

  const providerRef = useRef<TrysteroProvider | null>(null);

  // Re-initialize Y.Doc + IndexedDB + Trystero when roomId or strategy changes
  useEffect(() => {
    const newDoc = new Y.Doc();
    const newAwareness = new Awareness(newDoc);
    setDoc(newDoc);
    setAwareness(newAwareness);
    setIndexedDbReady(false);

    const persistence = new IndexeddbPersistence(`codewithme:${roomId}`, newDoc);
    persistence.once('synced', () => {
      setIndexedDbReady(true);
    });

    const provider = new TrysteroProvider(roomId, newDoc, newAwareness, strategy);
    providerRef.current = provider;
    const unsubStatus = provider.onStatus(setProviderStatus);

    return () => {
      unsubStatus();
      provider.destroy();
      providerRef.current = null;
      void persistence.destroy();
      newDoc.destroy();
    };
  }, [roomId, strategy]);

  // Verify host status whenever hostSecret or meta changes
  useEffect(() => {
    const meta = doc.getMap<unknown>('meta');
    let cancelled = false;

    const verify = async () => {
      const storedHash = meta.get('hostHash');
      if (typeof storedHash === 'string' && hostSecret) {
        const digest = await sha256Hex(hostSecret);
        if (!cancelled) setIsHost(digest === storedHash);
      } else if (!storedHash && hostSecret && isInitialCreate) {
        const digest = await sha256Hex(hostSecret);
        meta.set('hostHash', digest);
        if (!cancelled) setIsHost(true);
      } else if (!cancelled) {
        setIsHost(false);
      }
    };

    void verify();
    const onMetaChange = () => {
      void verify();
    };
    meta.observe(onMetaChange);
    return () => {
      cancelled = true;
      meta.unobserve(onMetaChange);
    };
  }, [doc, hostSecret, isInitialCreate]);

  // Seed initial room metadata and starter file if creator & empty after IndexedDB sync
  useEffect(() => {
    if (!indexedDbReady) return;
    const meta = doc.getMap<unknown>('meta');
    const filesMap = doc.getMap<Y.Map<unknown>>('files');

    const initIfCreator = async () => {
      if (isInitialCreate && filesMap.size === 0) {
        doc.transact(() => {
          if (!meta.get('title')) {
            meta.set('title', initialTitle || roomId);
          }
          if (!meta.get('lockMode')) {
            meta.set('lockMode', 'open');
          }
          const langMeta = getLanguageMeta(initialLanguage);
          const fileEntry = new Y.Map<unknown>();
          fileEntry.set('name', `main.${langMeta.extension}`);
          fileEntry.set('language', langMeta.id);
          const yText = new Y.Text();
          if (langMeta.starter) {
            yText.insert(0, langMeta.starter);
          }
          fileEntry.set('content', yText);
          filesMap.set('main', fileEntry);
        });
      } else if (!isInitialCreate && filesMap.size === 0) {
        // If joining a brand-new URL directly without a creator, wait briefly for P2P state
        const timer = window.setTimeout(() => {
          if (filesMap.size === 0) {
            doc.transact(() => {
              if (!meta.get('title')) meta.set('title', roomId);
              if (!meta.get('lockMode')) meta.set('lockMode', 'open');
              const langMeta = getLanguageMeta(initialLanguage);
              const fileEntry = new Y.Map<unknown>();
              fileEntry.set('name', `main.${langMeta.extension}`);
              fileEntry.set('language', langMeta.id);
              fileEntry.set('content', new Y.Text());
              filesMap.set('main', fileEntry);
            });
          }
        }, 1200);
        return () => window.clearTimeout(timer);
      }
      return undefined;
    };

    let cleanupTimer: (() => void) | undefined;
    void initIfCreator().then((fn) => {
      cleanupTimer = fn;
    });

    return () => {
      cleanupTimer?.();
    };
  }, [doc, indexedDbReady, isInitialCreate, initialTitle, initialLanguage, roomId]);

  // Observe meta, files, and chat changes
  useEffect(() => {
    const meta = doc.getMap<unknown>('meta');
    const filesMap = doc.getMap<Y.Map<unknown>>('files');
    const chatArray = doc.getArray<ChatMessage>('chat');

    const syncMeta = () => {
      const t = meta.get('title');
      setRoomTitle(typeof t === 'string' && t.trim() ? t : roomId);

      const mode = meta.get('lockMode');
      setLockMode(mode === 'readonly' ? 'readonly' : 'open');

      const allowed = meta.get('allowedEditors');
      setAllowedEditors(Array.isArray(allowed) ? allowed.map(String) : []);

      const hFile = meta.get('hostActiveFileId');
      setHostActiveFileId(typeof hFile === 'string' ? hFile : null);
    };

    const syncFiles = () => {
      const list: RoomFile[] = [];
      filesMap.forEach((value, key) => {
        if (!(value instanceof Y.Map)) return;
        const name = String(value.get('name') ?? `${key}.txt`);
        const language = String(value.get('language') ?? 'plaintext') as LanguageId;
        const text = value.get('content');
        if (text instanceof Y.Text) {
          list.push({ id: key, name, language, text });
        }
      });
      list.sort((a, b) => {
        if (a.id === 'main') return -1;
        if (b.id === 'main') return 1;
        return a.name.localeCompare(b.name);
      });
      setFiles(list);
      setActiveFileId((prev) => {
        if (list.some((f) => f.id === prev)) return prev;
        return list[0]?.id ?? 'main';
      });
    };

    const syncChat = () => {
      setChatMessages(chatArray.toArray());
    };

    syncMeta();
    syncFiles();
    syncChat();

    meta.observe(syncMeta);
    filesMap.observeDeep(syncFiles);
    chatArray.observe(syncChat);

    return () => {
      meta.unobserve(syncMeta);
      filesMap.unobserveDeep(syncFiles);
      chatArray.unobserve(syncChat);
    };
  }, [doc, roomId]);

  // Record recent room in localStorage
  useEffect(() => {
    recordRecentRoom({
      roomId,
      title: roomTitle,
      lastVisited: Date.now(),
      isHost,
    });
  }, [roomId, roomTitle, isHost]);

  // Update local awareness state & observe peer awareness
  useEffect(() => {
    awareness.setLocalStateField('user', {
      id: profile.id,
      name: profile.name,
      color: profile.color,
      isHost,
    });
    awareness.setLocalStateField('handRaised', handRaised);
    awareness.setLocalStateField('activeFileId', activeFileId);
  }, [awareness, profile, isHost, handRaised, activeFileId]);

  useEffect(() => {
    const syncPeers = () => {
      const list: PeerAwarenessState[] = [];
      awareness.getStates().forEach((state, clientId) => {
        if (!state || typeof state !== 'object') return;
        const s = state as Record<string, unknown>;
        const user = s.user as PeerAwarenessState['user'] | undefined;
        if (!user?.name) return;
        list.push({
          clientId,
          user,
          handRaised: Boolean(s.handRaised),
          activeFileId: typeof s.activeFileId === 'string' ? s.activeFileId : undefined,
          cursorLine: typeof s.cursorLine === 'number' ? s.cursorLine : undefined,
        });
      });
      list.sort((a, b) => {
        if (a.user.isHost !== b.user.isHost) return a.user.isHost ? -1 : 1;
        return a.user.name.localeCompare(b.user.name);
      });
      setPeers(list);
    };

    syncPeers();
    awareness.on('change', syncPeers);
    return () => {
      awareness.off('change', syncPeers);
    };
  }, [awareness]);

  // Follow host active file when Spotlight / Follow Host is toggled on
  useEffect(() => {
    if (followHost && !isHost && hostActiveFileId && files.some((f) => f.id === hostActiveFileId)) {
      setActiveFileId(hostActiveFileId);
    }
  }, [followHost, isHost, hostActiveFileId, files]);

  // Track host's active file in shared meta when host switches tabs
  const selectFile = useCallback(
    (fileId: string) => {
      setActiveFileId(fileId);
      if (isHost) {
        doc.getMap<unknown>('meta').set('hostActiveFileId', fileId);
      }
    },
    [doc, isHost]
  );

  const canEdit = useMemo(() => {
    if (isHost) return true;
    if (lockMode === 'open') return true;
    return allowedEditors.includes(profile.id);
  }, [isHost, lockMode, allowedEditors, profile.id]);

  const activeFile = useMemo(
    () => files.find((f) => f.id === activeFileId) ?? files[0] ?? null,
    [files, activeFileId]
  );

  const updateProfile = useCallback((name: string, color?: string) => {
    setProfile((prev) => {
      const next: UserProfile = {
        ...prev,
        name: name.trim() || prev.name,
        color: color || prev.color,
      };
      saveProfile(next);
      return next;
    });
  }, []);

  const toggleLockMode = useCallback(() => {
    if (!isHost) return;
    const meta = doc.getMap<unknown>('meta');
    const current = meta.get('lockMode') === 'readonly' ? 'readonly' : 'open';
    meta.set('lockMode', current === 'readonly' ? 'open' : 'readonly');
  }, [doc, isHost]);

  const toggleStudentEditAccess = useCallback(
    (userId: string) => {
      if (!isHost) return;
      const meta = doc.getMap<unknown>('meta');
      const current = Array.isArray(meta.get('allowedEditors'))
        ? (meta.get('allowedEditors') as string[])
        : [];
      const next = current.includes(userId)
        ? current.filter((id) => id !== userId)
        : [...current, userId];
      meta.set('allowedEditors', next);
    },
    [doc, isHost]
  );

  const updateRoomTitle = useCallback(
    (newTitle: string) => {
      const trimmed = newTitle.trim();
      if (!trimmed) return;
      doc.getMap<unknown>('meta').set('title', trimmed);
    },
    [doc]
  );

  const createFile = useCallback(
    (name: string, language: LanguageId, initialContent = '') => {
      const id = `file-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      const filesMap = doc.getMap<Y.Map<unknown>>('files');
      doc.transact(() => {
        const entry = new Y.Map<unknown>();
        entry.set('name', name);
        entry.set('language', language);
        const yText = new Y.Text();
        if (initialContent) yText.insert(0, initialContent);
        entry.set('content', yText);
        filesMap.set(id, entry);
      });
      selectFile(id);
      return id;
    },
    [doc, selectFile]
  );

  const deleteFile = useCallback(
    (fileId: string) => {
      const filesMap = doc.getMap<Y.Map<unknown>>('files');
      if (filesMap.size <= 1) return;
      filesMap.delete(fileId);
    },
    [doc]
  );

  const setFileLanguage = useCallback(
    (fileId: string, language: LanguageId) => {
      const filesMap = doc.getMap<Y.Map<unknown>>('files');
      const entry = filesMap.get(fileId);
      if (!entry) return;
      entry.set('language', language);
    },
    [doc]
  );

  const renameFile = useCallback(
    (fileId: string, newName: string) => {
      const trimmed = newName.trim();
      if (!trimmed) return;
      const filesMap = doc.getMap<Y.Map<unknown>>('files');
      const entry = filesMap.get(fileId);
      if (!entry) return;
      entry.set('name', trimmed);
    },
    [doc]
  );

  const sendChatMessage = useCallback(
    (text: string, lineRef?: number) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const chatArray = doc.getArray<ChatMessage>('chat');
      chatArray.push([
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          senderId: profile.id,
          senderName: profile.name,
          senderColor: profile.color,
          isHost,
          text: trimmed,
          lineRef,
          fileId: activeFile?.id,
          timestamp: Date.now(),
        },
      ]);
    },
    [doc, profile, isHost, activeFile?.id]
  );

  const claimHostWithSecret = useCallback(
    async (secret: string): Promise<boolean> => {
      const meta = doc.getMap<unknown>('meta');
      const expected = meta.get('hostHash');
      if (typeof expected !== 'string') return false;
      const digest = await sha256Hex(secret.trim());
      if (digest === expected) {
        storeHostSecret(roomId, secret.trim());
        setHostSecret(secret.trim());
        return true;
      }
      return false;
    },
    [doc, roomId]
  );

  const reportCursorLine = useCallback(
    (line: number) => {
      awareness.setLocalStateField('cursorLine', line);
    },
    [awareness]
  );

  const hostPeer = useMemo(() => peers.find((p) => p.user.isHost) ?? null, [peers]);

  return {
    doc,
    awareness,
    profile,
    updateProfile,
    hostSecret,
    isHost,
    canEdit,
    lockMode,
    allowedEditors,
    toggleLockMode,
    toggleStudentEditAccess,
    claimHostWithSecret,
    roomTitle,
    updateRoomTitle,
    files,
    activeFile,
    activeFileId,
    selectFile,
    createFile,
    deleteFile,
    setFileLanguage,
    renameFile,
    chatMessages,
    sendChatMessage,
    peers,
    hostPeer,
    handRaised,
    setHandRaised,
    followHost,
    setFollowHost,
    reportCursorLine,
    providerStatus,
    indexedDbReady,
  };
}
