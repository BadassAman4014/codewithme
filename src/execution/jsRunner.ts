export interface ConsoleEntry {
  level: 'log' | 'warn' | 'error' | 'info';
  text: string;
}

export interface JsRunResult {
  logs: ConsoleEntry[];
  htmlPreview?: string;
}

function buildConsoleShim(runId: string): string {
  return `<script>
(function() {
  const runId = ${JSON.stringify(runId)};
  function fmt(args) {
    return Array.from(args).map(function(a) {
      if (typeof a === 'string') return a;
      try {
        var compact = JSON.stringify(a);
        if (compact && compact.length <= 100) return compact;
        return JSON.stringify(a, null, 2);
      } catch (e) { return String(a); }
    }).join(' ');
  }
  ['log', 'warn', 'error', 'info'].forEach(function(level) {
    const orig = console[level];
    console[level] = function() {
      parent.postMessage({ type: 'cwm-console', runId: runId, level: level, text: fmt(arguments) }, '*');
      if (orig) orig.apply(console, arguments);
    };
  });
  window.onerror = function(msg, src, line, col) {
    parent.postMessage({ type: 'cwm-console', runId: runId, level: 'error', text: msg + ' (line ' + line + ':' + col + ')' }, '*');
  };
  window.addEventListener('unhandledrejection', function(ev) {
    parent.postMessage({ type: 'cwm-console', runId: runId, level: 'error', text: 'Unhandled Rejection: ' + (ev.reason && ev.reason.message ? ev.reason.message : String(ev.reason)) }, '*');
  });
})();
<\/script>`;
}

export function buildJavaScriptSrcDoc(code: string, runId: string): string {
  const escaped = code.replace(/<\/script>/gi, '<\\/script>');
  return `<!doctype html><html><head>${buildConsoleShim(runId)}</head><body><script>
try {
${escaped}
} catch (err) {
  console.error(err && err.stack ? err.stack : String(err));
}
parent.postMessage({ type: 'cwm-done', runId: ${JSON.stringify(runId)} }, '*');
<\/script></body></html>`;
}

export function buildHtmlSrcDoc(htmlCode: string, runId: string): string {
  const shim = buildConsoleShim(runId);
  if (/<head[^>]*>/i.test(htmlCode)) {
    return htmlCode.replace(/<head([^>]*)>/i, `<head$1>${shim}`);
  }
  return `<!doctype html><html><head>${shim}</head><body>${htmlCode}</body></html>`;
}
