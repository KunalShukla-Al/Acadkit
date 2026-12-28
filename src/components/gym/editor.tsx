import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab, isolateHistory } from "@codemirror/commands";
import { bracketMatching, HighlightStyle, indentOnInput, indentUnit, StreamLanguage, syntaxHighlighting } from "@codemirror/language";
import { Compartment, EditorState, Prec, StateEffect, StateField, type Extension } from "@codemirror/state";
import { Decoration, drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, type DecorationSet } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import type { Lang } from "@/gym/types";

const LANGUAGE: Record<Lang, () => Promise<Extension>> = {
  c: async () => (await import("@codemirror/lang-cpp")).cpp(),
  python: async () => (await import("@codemirror/lang-python")).python(),
  sql: async () => {
    const { sql, PLSQL } = await import("@codemirror/lang-sql");
    return sql({ dialect: PLSQL });
  },
  asm: async () =>
    StreamLanguage.define({
      token(stream) {
        if (stream.match(/^(;|\/\/|--).*/)) return "comment";
        if (stream.match(/^(push|pop|load|store?|move?|add|sub|mul|div)\b/i)) return "keyword";
        if (stream.match(/^#?-?\d+/)) return "number";
        if (!stream.match(/^\w+/)) stream.next();
        return null;
      },
    }),
};

const hue = (name: string) => `hsl(var(--${name}))`;
const colours = HighlightStyle.define([
  { tag: [t.keyword, t.operatorKeyword, t.controlKeyword, t.definitionKeyword, t.processingInstruction], color: hue("accent-deep"), fontWeight: "700" },
  { tag: [t.string, t.character, t.special(t.string)], color: hue("good-deep") },
  { tag: [t.number, t.bool, t.null], color: hue("warn-deep") },
  { tag: [t.typeName, t.standard(t.typeName)], color: hue("accent-deep") },
  { tag: t.comment, color: hue("muted"), fontStyle: "italic" },
]);
const look = EditorView.theme({
  "&": { color: hue("ink"), backgroundColor: "transparent" },
  "&.cm-focused": { outline: "none" },
  // No ligatures: <= has to look like the two keys it is.
  ".cm-scroller": { fontFamily: "var(--font-mono)", fontVariantLigatures: "none", lineHeight: "1.6", overflow: "auto" },
  ".cm-content": { padding: "12px 0", caretColor: hue("ink") },
  ".cm-cursor": { borderLeftColor: hue("ink"), borderLeftWidth: "2px" },
  ".cm-gutters": { backgroundColor: "transparent", color: hue("muted"), border: "none" },
  ".cm-lineNumbers .cm-gutterElement": { padding: "0 10px 0 14px" },
  ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "hsl(var(--surface-2) / 0.55)" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground": { backgroundColor: "hsl(var(--accent) / 0.28)" },
  "&.cm-focused .cm-matchingBracket": { backgroundColor: "hsl(var(--accent) / 0.35)", outline: "none" },
  ".cm-fault": { backgroundColor: "hsl(var(--bad-deep) / 0.16)", boxShadow: `inset 3px 0 0 ${hue("bad-deep")}` },
});

/** The line an error is on, marked until the code changes. */
const markFault = StateEffect.define<number | null>();
const fault = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, tr) {
    for (const e of tr.effects)
      if (e.is(markFault)) return e.value && e.value <= tr.state.doc.lines ? Decoration.set(Decoration.line({ class: "cm-fault" }).range(tr.state.doc.line(e.value).from)) : Decoration.none;
    return tr.docChanged ? Decoration.none : marks;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export interface EditorHandle {
  text: () => string;
  /** Replace all of it. Undo brings the old text back. */
  replace: (text: string) => void;
  /** Mark the line an error is on, or clear the mark. */
  mark: (line: number | null) => void;
  /** Put the cursor on a line. */
  goTo: (line: number) => void;
}

interface Props {
  ref?: Ref<EditorHandle>;
  lang: Lang;
  /** The text it opens with; it keeps its own after that. */
  initial: string;
  /** The line it opens at. */
  startLine: number;
  onChange: (text: string) => void;
  onRun: () => void;
  onCheck: () => void;
  onFocus?: () => void;
}

/** A code editor: line numbers, colours, brackets and indenting. Tab indents, and Escape then Tab leaves it. */
export function Editor({ ref, lang, initial, startLine, onChange, onRun, onCheck, onFocus }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const first = useRef(initial);
  const opensAt = useRef(startLine);
  const calls = useRef({ onChange, onRun, onCheck, onFocus });
  useEffect(() => {
    calls.current = { onChange, onRun, onCheck, onFocus };
  });

  useEffect(() => {
    const language = new Compartment();
    const does = (name: "onRun" | "onCheck") => () => {
      calls.current[name]();
      return true;
    };
    const made = new EditorView({
      parent: box.current!,
      state: EditorState.create({
        doc: first.current,
        extensions: [
          Prec.highest(keymap.of([{ key: "Shift-Mod-Enter", run: does("onCheck") }, { key: "Mod-Enter", run: does("onRun") }])),
          lineNumbers(),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          history(),
          drawSelection(),
          indentOnInput(),
          bracketMatching(),
          closeBrackets(),
          indentUnit.of(lang === "sql" ? "  " : "    "),
          EditorState.tabSize.of(4),
          keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
          syntaxHighlighting(colours),
          look,
          fault,
          language.of([]),
          lang === "sql" ? EditorView.lineWrapping : [],
          EditorView.contentAttributes.of({ tabindex: "0", "aria-label": "Your code" }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) calls.current.onChange(u.state.doc.toString());
            if (u.focusChanged && u.view.hasFocus) calls.current.onFocus?.();
          }),
        ],
      }),
    });
    view.current = made;
    const at = made.state.doc.line(Math.min(opensAt.current, made.state.doc.lines)).from;
    made.dispatch({ selection: { anchor: at } });
    // Only the editor's own box scrolls to it; scrollIntoView would move the page too.
    made.requestMeasure({
      read: (v) => v.lineBlockAt(at).top,
      write: (top, v) => {
        v.scrollDOM.scrollTop = Math.max(0, top - 60);
      },
    });
    let open = true;
    void LANGUAGE[lang]().then((extension) => {
      if (open) made.dispatch({ effects: language.reconfigure(extension) });
    });
    return () => {
      open = false;
      first.current = made.state.doc.toString();
      made.destroy();
      view.current = null;
    };
  }, [lang]);

  useImperativeHandle(ref, () => ({
    text: () => view.current?.state.doc.toString() ?? first.current,
    // An undo step of its own, however soon after typing.
    replace: (text) => view.current?.dispatch({ changes: { from: 0, to: view.current.state.doc.length, insert: text }, annotations: isolateHistory.of("full") }),
    mark: (line) => view.current?.dispatch({ effects: markFault.of(line) }),
    goTo: (line) => {
      const v = view.current;
      if (!v) return;
      const at = v.state.doc.line(Math.min(Math.max(line, 1), v.state.doc.lines));
      v.dispatch({ selection: { anchor: at.to }, scrollIntoView: true });
      v.focus();
    },
  }));

  return <div ref={box} className="text-[16px] lg:text-sm [&_.cm-editor]:max-h-[70vh] lg:[&_.cm-editor]:max-h-[56vh] [&_.cm-editor]:min-h-72 [&_.cm-scroller]:min-h-72" />;
}
