const PROFILE_KEY = 'codewithme:profile:v1';
const HOST_SECRETS_KEY = 'codewithme:host-secrets:v1';
const RECENT_ROOMS_KEY = 'codewithme:recent-rooms:v1';

const USER_COLORS = [
  '#6366f1', // Indigo
  '#ec4899', // Pink
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#06b6d4', // Cyan
  '#8b5cf6', // Violet
  '#ef4444', // Red
  '#14b8a6', // Teal
  '#f97316', // Orange
  '#3b82f6', // Blue
];

export interface UserProfile {
  id: string;
  name: string;
  color: string;
}

export interface RecentRoom {
  roomId: string;
  title: string;
  lastVisited: number;
  isHost: boolean;
}

function randomHex(bytes = 16): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function getOrCreateProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserProfile>;
      if (parsed.id && parsed.name && parsed.color) {
        return parsed as UserProfile;
      }
    }
  } catch {
    // Ignore corrupt localStorage
  }
  const color = USER_COLORS[Math.floor(Math.random() * USER_COLORS.length)];
  const suffix = Math.floor(100 + Math.random() * 900);
  const profile: UserProfile = {
    id: randomHex(8),
    name: `Coder-${suffix}`,
    color,
  };
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  return profile;
}

export function saveProfile(profile: UserProfile): void {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
}

export function generateHostSecret(): string {
  return randomHex(16);
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function getStoredHostSecret(roomId: string): string | null {
  try {
    const raw = localStorage.getItem(HOST_SECRETS_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, string>;
    return map[roomId] ?? null;
  } catch {
    return null;
  }
}

export function storeHostSecret(roomId: string, secret: string): void {
  try {
    const raw = localStorage.getItem(HOST_SECRETS_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    map[roomId] = secret;
    localStorage.setItem(HOST_SECRETS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function getRecentRooms(): RecentRoom[] {
  try {
    const raw = localStorage.getItem(RECENT_ROOMS_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as RecentRoom[];
    return list.sort((a, b) => b.lastVisited - a.lastVisited).slice(0, 8);
  } catch {
    return [];
  }
}

export function recordRecentRoom(entry: RecentRoom): void {
  try {
    const existing = getRecentRooms().filter((r) => r.roomId !== entry.roomId);
    const updated = [entry, ...existing].slice(0, 8);
    localStorage.setItem(RECENT_ROOMS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore
  }
}

export function generateRoomSlug(): string {
  const adjectives = ['swift', 'bright', 'calm', 'clever', 'bold', 'lunar', 'solar', 'crisp'];
  const nouns = ['algo', 'stack', 'node', 'lambda', 'tuple', 'graph', 'pulse', 'spark'];
  const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
  const noun = nouns[Math.floor(Math.random() * nouns.length)];
  const num = Math.floor(100 + Math.random() * 900);
  return `${adj}-${noun}-${num}`;
}
