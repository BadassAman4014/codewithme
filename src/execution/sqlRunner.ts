import type { ConsoleEntry } from './jsRunner';

export interface SqlTableResult {
  columns: string[];
  values: unknown[][];
}

export interface SqlRunResult {
  tables: SqlTableResult[];
  logs: ConsoleEntry[];
}

interface SqlJsDatabase {
  exec: (sql: string) => SqlTableResult[];
  close: () => void;
}

interface SqlJsStatic {
  Database: new () => SqlJsDatabase;
}

declare global {
  interface Window {
    initSqlJs?: (opts: { locateFile: (file: string) => string }) => Promise<SqlJsStatic>;
  }
}

const SQLJS_BASE = 'https://cdn.jsdelivr.net/npm/sql.js@1.12.0/dist/';
let sqlPromise: Promise<SqlJsStatic> | null = null;

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load SQLite Wasm runtime (sql.js).'));
    document.head.appendChild(script);
  });
}

async function getSqlJs(onStatus?: (msg: string) => void): Promise<SqlJsStatic> {
  if (!sqlPromise) {
    sqlPromise = (async () => {
      onStatus?.('Loading SQLite Wasm runtime (~1 MB, cached after first run)...');
      await loadScript(`${SQLJS_BASE}sql-wasm.js`);
      if (!window.initSqlJs) {
        throw new Error('sql.js loader did not initialize.');
      }
      return window.initSqlJs({
        locateFile: (file) => `${SQLJS_BASE}${file}`,
      });
    })().catch((err) => {
      sqlPromise = null;
      throw err;
    });
  }
  return sqlPromise;
}

export async function runSqlInBrowser(
  code: string,
  onStatus?: (msg: string) => void
): Promise<SqlRunResult> {
  const SQL = await getSqlJs(onStatus);
  const db = new SQL.Database();
  const logs: ConsoleEntry[] = [];
  let tables: SqlTableResult[] = [];

  try {
    tables = db.exec(code);
    if (tables.length === 0) {
      logs.push({ level: 'info', text: 'Query executed successfully (0 result sets returned).' });
    } else {
      const totalRows = tables.reduce((sum, t) => sum + t.values.length, 0);
      logs.push({
        level: 'info',
        text: `SQLite Wasm (CPU): ${tables.length} result ${tables.length === 1 ? 'table' : 'tables'}, ${totalRows} ${totalRows === 1 ? 'row' : 'rows'}.`,
      });
    }
  } catch (err) {
    logs.push({
      level: 'error',
      text: err instanceof Error ? err.message : String(err),
    });
  } finally {
    db.close();
  }

  return { tables, logs };
}
