import * as Y from 'yjs';
import JSZip from 'jszip';

export interface WorkspaceFileInfo {
  id: string;
  name: string;
  language: string;
  text: Y.Text;
  exportContent?: string;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function exportDocSnapshotJson(doc: Y.Doc, roomId: string): string {
  const update = Y.encodeStateAsUpdate(doc);
  return JSON.stringify(
    {
      app: 'codewithme',
      version: 1,
      roomId,
      exportedAt: new Date().toISOString(),
      yjsUpdateBase64: uint8ToBase64(update),
    },
    null,
    2
  );
}

export function importDocSnapshotJson(doc: Y.Doc, rawJson: string): void {
  const parsed = JSON.parse(rawJson) as { yjsUpdateBase64?: string };
  if (!parsed.yjsUpdateBase64) {
    throw new Error('Invalid snapshot file: missing yjsUpdateBase64');
  }
  const update = base64ToUint8(parsed.yjsUpdateBase64);
  Y.applyUpdate(doc, update, 'snapshot-import');
}

export function triggerTextDownload(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function downloadWorkspaceZip(roomId: string, files: WorkspaceFileInfo[]): Promise<void> {
  const zip = new JSZip();
  for (const file of files) {
    zip.file(file.name, file.exportContent ?? file.text.toString());
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${roomId}-workspace.zip`;
  a.click();
  URL.revokeObjectURL(url);
}
