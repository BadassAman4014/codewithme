import { useEffect, useMemo, useRef } from 'react';
import * as Y from 'yjs';
import type { Awareness } from 'y-protocols/awareness';
import { EditorState, Compartment } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { indentWithTab } from '@codemirror/commands';
import { indentUnit } from '@codemirror/language';
import { yCollab, yUndoManagerKeymap } from 'y-codemirror.next';
import { getLanguageExtension, type LanguageId } from '../lib/languages';
import { vscodeDarkTheme, vscodeLightTheme } from '../lib/vscodeTheme';

interface EditorPaneProps {
  fileId: string;
  yText: Y.Text;
  awareness: Awareness;
  language: LanguageId;
  canEdit: boolean;
  darkMode: boolean;
  fontSize: number;
  tabSize: number;
  wordWrap: boolean;
  followHost: boolean;
  isHost: boolean;
  hostCursorLine?: number;
  jumpToLine?: { line: number; nonce: number } | null;
  onCursorLineChange?: (line: number) => void;
}

export function EditorPane({
  fileId,
  yText,
  awareness,
  language,
  canEdit,
  darkMode,
  fontSize,
  tabSize,
  wordWrap,
  followHost,
  isHost,
  hostCursorLine,
  jumpToLine,
  onCursorLineChange,
}: EditorPaneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onCursorLineRef = useRef(onCursorLineChange);
  onCursorLineRef.current = onCursorLineChange;

  const compartments = useMemo(
    () => ({
      language: new Compartment(),
      theme: new Compartment(),
      readOnly: new Compartment(),
      editable: new Compartment(),
      tabSize: new Compartment(),
      wordWrap: new Compartment(),
      fontSize: new Compartment(),
    }),
    []
  );

  // Mount CodeMirror instance whenever the active Y.Text / fileId changes
  useEffect(() => {
    const parent = containerRef.current;
    if (!parent) return;

    const undoManager = new Y.UndoManager(yText);

    const fontTheme = EditorView.theme({
      '&': { fontSize: `${fontSize}px` },
      '.cm-scroller': { lineHeight: '1.55' },
    });

    const state = EditorState.create({
      doc: yText.toString(),
      extensions: [
        basicSetup,
        keymap.of([...yUndoManagerKeymap, indentWithTab]),
        compartments.language.of(getLanguageExtension(language)),
        compartments.theme.of(darkMode ? vscodeDarkTheme : vscodeLightTheme),
        compartments.readOnly.of(EditorState.readOnly.of(!canEdit)),
        compartments.editable.of(EditorView.editable.of(canEdit)),
        compartments.tabSize.of(indentUnit.of(' '.repeat(tabSize))),
        compartments.wordWrap.of(wordWrap ? EditorView.lineWrapping : []),
        compartments.fontSize.of(fontTheme),
        EditorView.updateListener.of((update) => {
          if (update.selectionSet || update.docChanged) {
            const head = update.state.selection.main.head;
            const line = update.state.doc.lineAt(head).number;
            onCursorLineRef.current?.(line);
          }
        }),
        yCollab(yText, awareness, { undoManager }),
      ],
    });

    const view = new EditorView({ state, parent });
    viewRef.current = view;

    return () => {
      undoManager.destroy();
      view.destroy();
      viewRef.current = null;
    };
    // Intentionally recreate editor only when fileId, yText, or awareness changes;
    // visual/permission props reconfigure smoothly via Compartments below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileId, yText, awareness, compartments]);

  // Reconfigure language
  useEffect(() => {
    viewRef.current?.dispatch({
      effects: compartments.language.reconfigure(getLanguageExtension(language)),
    });
  }, [language, compartments]);

  // Reconfigure VS Code Dark+ / Light+ theme
  useEffect(() => {
    viewRef.current?.dispatch({
      effects: compartments.theme.reconfigure(darkMode ? vscodeDarkTheme : vscodeLightTheme),
    });
  }, [darkMode, compartments]);

  // Reconfigure read-only / edit permission
  useEffect(() => {
    viewRef.current?.dispatch({
      effects: [
        compartments.readOnly.reconfigure(EditorState.readOnly.of(!canEdit)),
        compartments.editable.reconfigure(EditorView.editable.of(canEdit)),
      ],
    });
  }, [canEdit, compartments]);

  // Reconfigure tab size, word wrap, and font size
  useEffect(() => {
    viewRef.current?.dispatch({
      effects: compartments.tabSize.reconfigure(indentUnit.of(' '.repeat(tabSize))),
    });
  }, [tabSize, compartments]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: compartments.wordWrap.reconfigure(wordWrap ? EditorView.lineWrapping : []),
    });
  }, [wordWrap, compartments]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: compartments.fontSize.reconfigure(
        EditorView.theme({
          '&': { fontSize: `${fontSize}px` },
          '.cm-scroller': { lineHeight: '1.55' },
        })
      ),
    });
  }, [fontSize, compartments]);

  // Scroll to explicit line jump (e.g. clicking @L24 in chat)
  useEffect(() => {
    if (!jumpToLine || !viewRef.current) return;
    const view = viewRef.current;
    const clampedLine = Math.max(1, Math.min(jumpToLine.line, view.state.doc.lines));
    const lineInfo = view.state.doc.line(clampedLine);
    view.dispatch({
      selection: { anchor: lineInfo.from },
      effects: EditorView.scrollIntoView(lineInfo.from, { y: 'center' }),
    });
    view.focus();
  }, [jumpToLine]);

  // Follow-the-Host viewport sync
  useEffect(() => {
    if (!followHost || isHost || !hostCursorLine || !viewRef.current) return;
    const view = viewRef.current;
    const clampedLine = Math.max(1, Math.min(hostCursorLine, view.state.doc.lines));
    const lineInfo = view.state.doc.line(clampedLine);
    view.dispatch({
      effects: EditorView.scrollIntoView(lineInfo.from, { y: 'center' }),
    });
  }, [followHost, isHost, hostCursorLine]);

  return (
    <div
      ref={containerRef}
      className="h-full w-full overflow-hidden bg-[var(--vscode-editor)]"
    />
  );
}
