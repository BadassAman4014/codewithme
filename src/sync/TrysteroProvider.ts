import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import type { Room } from 'trystero';

export type SignalingStrategy = 'nostr' | 'torrent' | 'mqtt';

const APP_ID = 'codewithme-p2p-v1';

const STRATEGY_LABEL: Record<SignalingStrategy, string> = {
  nostr: 'Nostr Relays (Public WSS)',
  torrent: 'WebTorrent Trackers (Public WSS)',
  mqtt: 'MQTT Brokers (Public WSS)',
};

export function getStrategyLabel(strategy: SignalingStrategy): string {
  return STRATEGY_LABEL[strategy];
}

export interface ProviderStatus {
  connectedPeers: string[];
  strategy: SignalingStrategy;
  state: 'connecting' | 'connected' | 'disconnected';
}

type StatusListener = (status: ProviderStatus) => void;

export class TrysteroProvider {
  public readonly doc: Y.Doc;
  public readonly awareness: awarenessProtocol.Awareness;
  public readonly roomId: string;
  public readonly strategy: SignalingStrategy;

  private room: Room | null = null;
  private peers = new Set<string>();
  private peerToClientId = new Map<string, number>();
  private listeners = new Set<StatusListener>();
  private destroyed = false;

  private sendSync: ((data: Uint8Array, targetPeers?: string | string[]) => Promise<void[]>) | null = null;
  private sendAwareness: ((data: Uint8Array, targetPeers?: string | string[]) => Promise<void[]>) | null = null;
  private sendHello: ((clientId: number, targetPeers?: string | string[]) => Promise<void[]>) | null = null;

  constructor(
    roomId: string,
    doc: Y.Doc,
    awareness: awarenessProtocol.Awareness,
    strategy: SignalingStrategy = 'nostr'
  ) {
    this.roomId = roomId;
    this.doc = doc;
    this.awareness = awareness;
    this.strategy = strategy;

    this.doc.on('update', this.handleDocUpdate);
    this.awareness.on('update', this.handleAwarenessUpdate);
    window.addEventListener('beforeunload', this.handleBeforeUnload);

    void this.connect();
  }

  private async connect(): Promise<void> {
    if (this.destroyed) return;

    const mod =
      this.strategy === 'torrent'
        ? await import('trystero/torrent')
        : this.strategy === 'mqtt'
          ? await import('trystero/mqtt')
          : await import('trystero/nostr');

    if (this.destroyed) return;

    const config = {
      appId: APP_ID,
      ...(this.strategy === 'nostr'
        ? {
            relayUrls: [
              'wss://nos.lol',
              'wss://relay.damus.io',
              'wss://relay.primal.net',
            ],
            relayRedundancy: 3,
          }
        : {}),
      rtcConfig: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun.cloudflare.com:3478' },
        ],
      },
    };

    const room = mod.joinRoom(config, `cwm:${this.roomId}`);
    this.room = room;

    const [sendSync, getSync] = room.makeAction<Uint8Array>('ysync');
    const [sendAwareness, getAwareness] = room.makeAction<Uint8Array>('yaware');
    const [sendHello, getHello] = room.makeAction<number>('yhello');

    this.sendSync = sendSync;
    this.sendAwareness = sendAwareness;
    this.sendHello = sendHello;

    getSync((payload, peerId) => {
      if (this.destroyed) return;
      try {
        const bytes = payload instanceof Uint8Array ? payload : new Uint8Array(payload);
        const decoder = decoding.createDecoder(bytes);
        const encoder = encoding.createEncoder();
        syncProtocol.readSyncMessage(decoder, encoder, this.doc, this);
        if (encoding.length(encoder) > 0 && this.sendSync) {
          void this.sendSync(encoding.toUint8Array(encoder), peerId);
        }
      } catch (err) {
        console.warn('[TrysteroProvider] sync decode error:', err);
      }
    });

    getAwareness((payload) => {
      if (this.destroyed) return;
      try {
        const bytes = payload instanceof Uint8Array ? payload : new Uint8Array(payload);
        awarenessProtocol.applyAwarenessUpdate(this.awareness, bytes, this);
      } catch (err) {
        console.warn('[TrysteroProvider] awareness decode error:', err);
      }
    });

    getHello((clientId, peerId) => {
      if (this.destroyed) return;
      this.peerToClientId.set(peerId, clientId);
    });

    room.onPeerJoin((peerId) => {
      if (this.destroyed) return;
      this.peers.add(peerId);
      this.emitStatus();

      // Identify our Yjs clientID for clean removal if this peer leaves
      void this.sendHello?.(this.doc.clientID, peerId);

      // Send SyncStep1 so the peer sends any missing updates and requests ours
      const encoder = encoding.createEncoder();
      syncProtocol.writeSyncStep1(encoder, this.doc);
      void this.sendSync?.(encoding.toUint8Array(encoder), peerId);

      // Send our current awareness state (cursor, name, role, raised hand)
      if (this.awareness.getLocalState() !== null) {
        const awarenessBytes = awarenessProtocol.encodeAwarenessUpdate(this.awareness, [this.doc.clientID]);
        void this.sendAwareness?.(awarenessBytes, peerId);
      }
    });

    room.onPeerLeave((peerId) => {
      if (this.destroyed) return;
      this.peers.delete(peerId);
      const clientId = this.peerToClientId.get(peerId);
      if (clientId !== undefined) {
        this.peerToClientId.delete(peerId);
        awarenessProtocol.removeAwarenessStates(this.awareness, [clientId], 'peer-leave');
      }
      this.emitStatus();
    });

    this.emitStatus();
  }

  private handleDocUpdate = (update: Uint8Array, origin: unknown): void => {
    if (this.destroyed || origin === this || !this.sendSync || this.peers.size === 0) return;
    const encoder = encoding.createEncoder();
    syncProtocol.writeUpdate(encoder, update);
    void this.sendSync(encoding.toUint8Array(encoder));
  };

  private handleAwarenessUpdate = (
    changes: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown
  ): void => {
    if (this.destroyed || origin === this || !this.sendAwareness || this.peers.size === 0) return;
    const changedClients = [...changes.added, ...changes.updated, ...changes.removed];
    if (changedClients.length === 0) return;
    const bytes = awarenessProtocol.encodeAwarenessUpdate(this.awareness, changedClients);
    void this.sendAwareness(bytes);
  };

  private handleBeforeUnload = (): void => {
    awarenessProtocol.removeAwarenessStates(this.awareness, [this.doc.clientID], 'window-unload');
  };

  public getStatus(): ProviderStatus {
    return {
      connectedPeers: Array.from(this.peers),
      strategy: this.strategy,
      state: this.destroyed
        ? 'disconnected'
        : this.peers.size > 0
          ? 'connected'
          : 'connecting',
    };
  }

  public onStatus(listener: StatusListener): () => void {
    this.listeners.add(listener);
    listener(this.getStatus());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitStatus(): void {
    const status = this.getStatus();
    for (const listener of this.listeners) {
      listener(status);
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    window.removeEventListener('beforeunload', this.handleBeforeUnload);
    this.doc.off('update', this.handleDocUpdate);
    this.awareness.off('update', this.handleAwarenessUpdate);
    awarenessProtocol.removeAwarenessStates(this.awareness, [this.doc.clientID], 'provider-destroy');
    try {
      this.room?.leave();
    } catch {
      // Ignore cleanup errors
    }
    this.room = null;
    this.peers.clear();
    this.peerToClientId.clear();
    this.emitStatus();
    this.listeners.clear();
  }
}
