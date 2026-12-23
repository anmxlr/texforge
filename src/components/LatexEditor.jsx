import React, { useEffect, useRef, forwardRef, useImperativeHandle } from 'react';
import { EditorState, Compartment } from '@codemirror/state';
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import {
  StreamLanguage,
  indentOnInput,
  bracketMatching,
  syntaxHighlighting,
  defaultHighlightStyle,
} from '@codemirror/language';
import { stex } from '@codemirror/legacy-modes/mode/stex';
import { oneDark } from '@codemirror/theme-one-dark';

const wrapCompartment = new Compartment();
const fontSizeCompartment = new Compartment();

function buildTheme(fontSize) {
  return EditorView.theme({
    '&': {
      fontSize: `${fontSize}px`,
      backgroundColor: '#111214',
    },
    '.cm-gutters': {
      backgroundColor: '#111214',
      color: '#52525b',
    },
    '.cm-content': {
      paddingTop: '12px',
      paddingBottom: '40px',
    },
  });
}

const LatexEditor = forwardRef(function LatexEditor(
  { value, onChange, onSave, onCompile, wordWrap = true, fontSize = 14, fileKey },
  ref
) {
  const hostRef = useRef(null);
  const viewRef = useRef(null);
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const onCompileRef = useRef(onCompile);
  const suppressChangeRef = useRef(false);

  onChangeRef.current = onChange;
  onSaveRef.current = onSave;
  onCompileRef.current = onCompile;

  useImperativeHandle(ref, () => ({
    jumpToLine(lineNumber) {
      const view = viewRef.current;
      if (!view || !lineNumber) return;
      const clamped = Math.max(1, Math.min(lineNumber, view.state.doc.lines));
      const line = view.state.doc.line(clamped);
      view.dispatch({
        selection: { anchor: line.from, head: line.to },
        scrollIntoView: true,
      });
      view.focus();
    },
    focus() {
      viewRef.current?.focus();
    },
  }));

  useEffect(() => {
    if (!hostRef.current) return;

    const state = EditorState.create({
      doc: value ?? '',
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        highlightSelectionMatches(),
        StreamLanguage.define(stex),
        syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
        oneDark,
        wrapCompartment.of(wordWrap ? EditorView.lineWrapping : []),
        fontSizeCompartment.of(buildTheme(fontSize)),
        keymap.of([
          {
            key: 'Mod-s',
            run: () => {
              onSaveRef.current?.();
              return true;
            },
          },
          {
            key: 'Mod-Enter',
            run: () => {
              onCompileRef.current?.();
              return true;
            },
          },
          indentWithTab,
          ...searchKeymap,
          ...historyKeymap,
          ...defaultKeymap,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !suppressChangeRef.current) {
            onChangeRef.current?.(update.state.doc.toString());
          }
        }),
      ],
    });

    const view = new EditorView({
      state,
      parent: hostRef.current,
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Recreate editor when switching files for clean undo history
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileKey]);

  // Sync external updates (e.g., AI agent editing the file on disk)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (value !== current) {
      const sel = view.state.selection.main;
      suppressChangeRef.current = true;
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value ?? '' },
        selection: {
          anchor: Math.min(sel.anchor, (value ?? '').length),
          head: Math.min(sel.head, (value ?? '').length),
        },
      });
      suppressChangeRef.current = false;
    }
  }, [value]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: wrapCompartment.reconfigure(wordWrap ? EditorView.lineWrapping : []),
    });
  }, [wordWrap]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: fontSizeCompartment.reconfigure(buildTheme(fontSize)),
    });
  }, [fontSize]);

  return <div ref={hostRef} className="h-full w-full overflow-hidden" />;
});

export default LatexEditor;
