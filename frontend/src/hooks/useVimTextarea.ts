import { useLayoutEffect, useRef, useState } from "react";

export type VimMode = "insert" | "normal";

interface UseVimTextareaOptions {
  text: string;
  onTextChange: (text: string) => void;
  onUndo?: () => void;
  onRedo?: () => void;
}

interface TextSelection {
  start: number;
  end: number;
}

interface VimRegister {
  text: string;
  linewise: boolean;
}

interface FindState {
  char: string;
  forward: boolean;
  till: boolean;
}

type PendingKey = "" | "g" | "d" | "y" | "c" | "f" | "F" | "t" | "T" | "r";

const WORD_CHARACTER = /[\p{L}\p{N}_]/u;
const HORIZONTAL_SPACE = /[ \t]/;

function charClass(char: string | undefined, bigWord: boolean): "space" | "word" | "punct" {
  if (!char || /\s/.test(char)) return "space";
  if (bigWord || WORD_CHARACTER.test(char)) return "word";
  return "punct";
}

function lineBounds(text: string, position: number): { start: number; end: number } {
  const clamped = Math.max(0, Math.min(position, text.length));
  let start = clamped;
  while (start > 0 && text[start - 1] !== "\n") start -= 1;
  let end = clamped;
  while (end < text.length && text[end] !== "\n") end += 1;
  return { start, end };
}

function lineCount(text: string): number {
  let count = 1;
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === "\n") count += 1;
  }
  return count;
}

function lineNumberAt(text: string, position: number): number {
  let line = 0;
  const limit = Math.min(Math.max(position, 0), text.length);
  for (let index = 0; index < limit; index += 1) {
    if (text[index] === "\n") line += 1;
  }
  return line;
}

function lineStartByIndex(text: string, lineIndex: number): number {
  if (lineIndex <= 0) return 0;
  let current = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === "\n") {
      current += 1;
      if (current === lineIndex) return index + 1;
    }
  }
  const lastNewline = text.lastIndexOf("\n");
  return lastNewline === -1 ? 0 : lastNewline + 1;
}

function normalizeNormalPosition(text: string, position: number): number {
  if (text.length === 0) return 0;
  const clamped = Math.max(0, Math.min(position, text.length));
  if (clamped >= text.length) {
    return text.endsWith("\n") ? text.length : text.length - 1;
  }
  if (text[clamped] === "\n") {
    const { start, end } = lineBounds(text, clamped);
    if (start === clamped && end === clamped) return clamped;
    return Math.max(0, clamped - 1);
  }
  return clamped;
}

function lineEndPosition(text: string, position: number): number {
  const { start, end } = lineBounds(text, position);
  return end > start ? end - 1 : start;
}

function firstNonBlank(text: string, position: number): number {
  const { start, end } = lineBounds(text, position);
  let cursor = start;
  while (cursor < end && HORIZONTAL_SPACE.test(text[cursor])) cursor += 1;
  return cursor < end ? cursor : start;
}

function moveVertical(text: string, position: number, delta: number, desiredColumn: number): number {
  const { start } = lineBounds(text, position);
  const lineIndex = lineNumberAt(text, start);
  const targetIndex = Math.max(0, Math.min(lineCount(text) - 1, lineIndex + delta));
  const targetStart = lineStartByIndex(text, targetIndex);
  const { end } = lineBounds(text, targetStart);
  const lineLength = end - targetStart;
  if (lineLength === 0) return targetStart;
  return targetStart + Math.min(desiredColumn, lineLength - 1);
}

function wordForward(text: string, position: number, count: number, bigWord: boolean): number {
  let cursor = Math.max(0, Math.min(position, text.length));
  for (let step = 0; step < count; step += 1) {
    if (cursor >= text.length) break;
    const currentClass = charClass(text[cursor], bigWord);
    if (currentClass === "space") {
      while (cursor < text.length && charClass(text[cursor], bigWord) === "space") cursor += 1;
    } else {
      while (cursor < text.length && charClass(text[cursor], bigWord) === currentClass) cursor += 1;
      while (cursor < text.length && charClass(text[cursor], bigWord) === "space") cursor += 1;
    }
  }
  return cursor;
}

function wordBackward(text: string, position: number, count: number, bigWord: boolean): number {
  let cursor = Math.max(0, Math.min(position, text.length));
  for (let step = 0; step < count; step += 1) {
    if (cursor <= 0) {
      cursor = 0;
      break;
    }
    cursor -= 1;
    while (cursor > 0 && charClass(text[cursor], bigWord) === "space") cursor -= 1;
    const currentClass = charClass(text[cursor], bigWord);
    if (currentClass !== "space") {
      while (cursor > 0 && charClass(text[cursor - 1], bigWord) === currentClass) {
        cursor -= 1;
      }
    }
  }
  return cursor;
}

function wordEnd(text: string, position: number, count: number, bigWord: boolean): number {
  let cursor = Math.max(0, Math.min(position, text.length));
  for (let step = 0; step < count; step += 1) {
    if (cursor >= text.length - 1) break;
    cursor += 1;
    while (cursor < text.length && charClass(text[cursor], bigWord) === "space") cursor += 1;
    if (cursor >= text.length) {
      cursor = Math.max(0, text.length - 1);
      break;
    }
    const currentClass = charClass(text[cursor], bigWord);
    if (currentClass === "space") break;
    while (cursor + 1 < text.length && charClass(text[cursor + 1], bigWord) === currentClass) {
      cursor += 1;
    }
  }
  return cursor;
}

function findCharacterInLine(
  text: string,
  position: number,
  character: string,
  forward: boolean,
  till: boolean,
  count: number,
): number | null {
  const { start, end } = lineBounds(text, position);
  let remaining = Math.max(1, count);
  let found = -1;

  if (forward) {
    for (let index = position + 1; index < end; index += 1) {
      if (text[index] === character) {
        remaining -= 1;
        if (remaining === 0) {
          found = index;
          break;
        }
      }
    }
  } else {
    for (let index = position - 1; index >= start; index -= 1) {
      if (text[index] === character) {
        remaining -= 1;
        if (remaining === 0) {
          found = index;
          break;
        }
      }
    }
  }

  if (found === -1) return null;
  if (till) {
    const target = forward ? found - 1 : found + 1;
    return Math.max(start, Math.min(end - 1, target));
  }
  return found;
}

export function useVimTextarea({
  text,
  onTextChange,
  onUndo,
  onRedo,
}: UseVimTextareaOptions) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [vimMode, setVimMode] = useState<VimMode>("insert");
  const modeRef = useRef<VimMode>("insert");
  const textRef = useRef(text);
  const pendingSelectionRef = useRef<TextSelection | null>(null);
  const pendingKeyRef = useRef<PendingKey>("");
  const countRef = useRef("");
  const operatorCountRef = useRef("1");
  const registerRef = useRef<VimRegister>({ text: "", linewise: false });
  const findStateRef = useRef<FindState | null>(null);
  const desiredColumnRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    textRef.current = text;
    const pending = pendingSelectionRef.current;
    if (!pending || !textareaRef.current) return;
    pendingSelectionRef.current = null;
    const start = Math.max(0, Math.min(pending.start, text.length));
    const end = Math.max(start, Math.min(pending.end, text.length));
    textareaRef.current.setSelectionRange(start, end);
  }, [text]);

  function changeMode(nextMode: VimMode) {
    modeRef.current = nextMode;
    setVimMode(nextMode);
  }

  function setCaret(position: number, end = position) {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = Math.max(0, Math.min(position, textRef.current.length));
    const safeEnd = Math.max(start, Math.min(end, textRef.current.length));
    textarea.setSelectionRange(start, safeEnd);
  }

  function applyEdit(nextText: string, start: number, end = start) {
    if (nextText === textRef.current) {
      setCaret(start, end);
      return;
    }
    textRef.current = nextText;
    pendingSelectionRef.current = { start, end };
    onTextChange(nextText);
  }

  function clearPending() {
    pendingKeyRef.current = "";
    countRef.current = "";
    operatorCountRef.current = "1";
  }

  function takeCount(): { count: number; explicit: boolean } {
    const raw = countRef.current;
    countRef.current = "";
    if (!raw) return { count: 1, explicit: false };
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed < 1) return { count: 1, explicit: true };
    return { count: parsed, explicit: true };
  }

  function resetVerticalColumn() {
    desiredColumnRef.current = null;
  }

  function moveCaretTo(target: number) {
    const next = normalizeNormalPosition(textRef.current, target);
    setCaret(next);
  }

  function deleteRange(start: number, end: number, linewise = false) {
    const current = textRef.current;
    const safeStart = Math.max(0, Math.min(start, current.length));
    const safeEnd = Math.max(safeStart, Math.min(end, current.length));
    if (safeStart === safeEnd) return;
    const removed = current.slice(safeStart, safeEnd);
    registerRef.current = { text: removed, linewise };
    const nextText = current.slice(0, safeStart) + current.slice(safeEnd);
    const nextPosition = normalizeNormalPosition(nextText, safeStart);
    applyEdit(nextText, nextPosition);
    resetVerticalColumn();
  }

  function deleteLine(position: number) {
    const current = textRef.current;
    const { start, end } = lineBounds(current, position);
    const lineText = current.slice(start, end);
    registerRef.current = { text: lineText, linewise: true };

    if (end < current.length) {
      const nextText = current.slice(0, start) + current.slice(end + 1);
      const nextPosition = normalizeNormalPosition(nextText, start);
      applyEdit(nextText, nextPosition);
    } else if (start > 0) {
      const nextText = current.slice(0, start - 1);
      applyEdit(nextText, normalizeNormalPosition(nextText, nextText.length));
    } else {
      applyEdit("", 0);
    }
    resetVerticalColumn();
  }

  function yankLine(position: number) {
    const { start, end } = lineBounds(textRef.current, position);
    registerRef.current = { text: textRef.current.slice(start, end), linewise: true };
  }

  function changeLine(position: number) {
    const current = textRef.current;
    const { start, end } = lineBounds(current, position);
    const nextText = current.slice(0, start) + current.slice(end);
    applyEdit(nextText, start);
    changeMode("insert");
    resetVerticalColumn();
  }

  function changeToLineEnd(position: number) {
    const current = textRef.current;
    const { end } = lineBounds(current, position);
    if (position < end) {
      registerRef.current = { text: current.slice(position, end), linewise: false };
      const nextText = current.slice(0, position) + current.slice(end);
      applyEdit(nextText, position);
    }
    changeMode("insert");
    resetVerticalColumn();
  }

  function joinLine(position: number) {
    const current = textRef.current;
    const { start, end } = lineBounds(current, position);
    if (end >= current.length) return;
    let nextStart = end + 1;
    let nextEnd = nextStart;
    while (nextEnd < current.length && current[nextEnd] !== "\n") nextEnd += 1;
    while (nextStart < nextEnd && HORIZONTAL_SPACE.test(current[nextStart])) nextStart += 1;
    const left = current.slice(0, end).replace(/[ \t]+$/, "");
    const right = current.slice(nextStart);
    const needsSpace = left.length > start && nextStart < nextEnd;
    const nextText = left + (needsSpace ? " " : "") + right;
    const nextPosition = Math.min(left.length, Math.max(0, nextText.length - 1));
    applyEdit(nextText, nextPosition);
    resetVerticalColumn();
  }

  function pasteRegister(before: boolean) {
    const register = registerRef.current;
    if (!register.text && !register.linewise) return;
    const current = textRef.current;
    const position = normalizeNormalPosition(current, textareaRef.current?.selectionStart ?? 0);

    if (register.linewise) {
      const { start, end } = lineBounds(current, position);
      if (before) {
        const nextText = current.slice(0, start) + register.text + "\n" + current.slice(start);
        applyEdit(nextText, start);
      } else {
        const insertAt = end < current.length ? end + 1 : current.length;
        const prefix = end < current.length ? "" : "\n";
        const suffix = end < current.length ? "\n" : "";
        const nextText =
          current.slice(0, insertAt) + prefix + register.text + suffix + current.slice(insertAt);
        const pasteStart = insertAt + prefix.length;
        applyEdit(nextText, pasteStart);
      }
    } else if (before) {
      const nextText = current.slice(0, position) + register.text + current.slice(position);
      applyEdit(nextText, position + register.text.length - 1);
    } else {
      const insertAt = Math.min(position + 1, current.length);
      const nextText = current.slice(0, insertAt) + register.text + current.slice(insertAt);
      applyEdit(nextText, insertAt + register.text.length - 1);
    }
    resetVerticalColumn();
  }

  function handleOperator(operator: "d" | "y" | "c", key: string) {
    const current = textRef.current;
    const textarea = textareaRef.current;
    if (!textarea) return;
    const position = normalizeNormalPosition(current, textarea.selectionStart);
    const outerCount = Number.parseInt(operatorCountRef.current || "1", 10) || 1;
    const inner = takeCount();
    const count = Math.max(1, outerCount * inner.count);
    operatorCountRef.current = "1";

    if (key === "Escape") return;

    if (key === operator) {
      if (operator === "y") {
        yankLine(position);
      } else if (operator === "d") {
        deleteLine(position);
      } else {
        changeLine(position);
      }
      return;
    }

    if (key === "w" || key === "W") {
      const target = wordForward(current, position, count, key === "W");
      if (target > position) {
        const removed = current.slice(position, target);
        if (operator === "y") {
          registerRef.current = { text: removed, linewise: false };
        } else {
          registerRef.current = { text: removed, linewise: false };
          const nextText = current.slice(0, position) + current.slice(target);
          applyEdit(nextText, normalizeNormalPosition(nextText, position));
          if (operator === "c") changeMode("insert");
        }
      } else if (operator === "c") {
        changeMode("insert");
      }
      return;
    }

    if (key === "b" || key === "B") {
      const target = wordBackward(current, position, count, key === "B");
      if (target < position) {
        const removed = current.slice(target, position);
        if (operator === "y") {
          registerRef.current = { text: removed, linewise: false };
          setCaret(target);
        } else {
          registerRef.current = { text: removed, linewise: false };
          const nextText = current.slice(0, target) + current.slice(position);
          applyEdit(nextText, normalizeNormalPosition(nextText, target));
          if (operator === "c") changeMode("insert");
        }
      } else if (operator === "c") {
        changeMode("insert");
      }
      return;
    }

    if (key === "e" || key === "E") {
      const target = wordEnd(current, position, count, key === "E") + 1;
      if (target > position) {
        const removed = current.slice(position, target);
        if (operator === "y") {
          registerRef.current = { text: removed, linewise: false };
        } else {
          registerRef.current = { text: removed, linewise: false };
          const nextText = current.slice(0, position) + current.slice(target);
          applyEdit(nextText, normalizeNormalPosition(nextText, position));
          if (operator === "c") changeMode("insert");
        }
      } else if (operator === "c") {
        changeMode("insert");
      }
      return;
    }

    if (key === "$") {
      const { end } = lineBounds(current, position);
      if (position < end) {
        const removed = current.slice(position, end);
        if (operator === "y") {
          registerRef.current = { text: removed, linewise: false };
        } else {
          registerRef.current = { text: removed, linewise: false };
          const nextText = current.slice(0, position) + current.slice(end);
          applyEdit(nextText, normalizeNormalPosition(nextText, position));
          if (operator === "c") changeMode("insert");
        }
      } else if (operator === "c") {
        changeMode("insert");
      }
      return;
    }

    if (key === "0") {
      const { start } = lineBounds(current, position);
      if (position > start) {
        const removed = current.slice(start, position);
        if (operator === "y") {
          registerRef.current = { text: removed, linewise: false };
        } else {
          registerRef.current = { text: removed, linewise: false };
          const nextText = current.slice(0, start) + current.slice(position);
          applyEdit(nextText, start);
          if (operator === "c") changeMode("insert");
        }
      } else if (operator === "c") {
        changeMode("insert");
      }
    }
  }

  function handleFind(key: string, pending: "f" | "F" | "t" | "T") {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const current = textRef.current;
    const position = normalizeNormalPosition(current, textarea.selectionStart);
    const { count } = takeCount();
    const forward = pending === "f" || pending === "t";
    const till = pending === "t" || pending === "T";
    const target = findCharacterInLine(current, position, key, forward, till, count);
    findStateRef.current = { char: key, forward, till };
    if (target !== null) setCaret(target);
    desiredColumnRef.current = null;
  }

  function repeatFind(reverse: boolean) {
    const state = findStateRef.current;
    const textarea = textareaRef.current;
    if (!state || !textarea) return;
    const current = textRef.current;
    const position = normalizeNormalPosition(current, textarea.selectionStart);
    const { count } = takeCount();
    const forward = reverse ? !state.forward : state.forward;
    const target = findCharacterInLine(current, position, state.char, forward, state.till, count);
    if (target !== null) setCaret(target);
    desiredColumnRef.current = null;
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) return;
    const textarea = textareaRef.current;
    if (!textarea) return;
    const key = event.key;

    if (modeRef.current === "insert") {
      if (key === "Escape" || (event.ctrlKey && key === "[")) {
        event.preventDefault();
        const current = textRef.current;
        const position = textarea.selectionStart;
        const { start } = lineBounds(current, position);
        const nextPosition = position > start ? position - 1 : start;
        clearPending();
        resetVerticalColumn();
        changeMode("normal");
        setCaret(normalizeNormalPosition(current, nextPosition));
      }
      return;
    }

    if (event.ctrlKey && !event.metaKey && !event.altKey && key.toLowerCase() === "r") {
      event.preventDefault();
      clearPending();
      onRedo?.();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    if (key === "Escape") {
      event.preventDefault();
      clearPending();
      resetVerticalColumn();
      const current = textRef.current;
      setCaret(normalizeNormalPosition(current, textarea.selectionStart));
      return;
    }
    if (key === "Backspace" || key === "Delete" || key === "Enter") {
      event.preventDefault();
      return;
    }
    if (key.length !== 1) return;

    if (key === " ") {
      event.preventDefault();
      return;
    }

    const current = textRef.current;
    const rawPosition = textarea.selectionStart;
    const position = normalizeNormalPosition(current, rawPosition);
    const pending = pendingKeyRef.current;

    if (pending === "g") {
      event.preventDefault();
      pendingKeyRef.current = "";
      if (key === "g") {
        const { count, explicit } = takeCount();
        const targetLine = explicit ? Math.max(1, Math.min(lineCount(current), count)) : 1;
        moveCaretTo(firstNonBlank(current, lineStartByIndex(current, targetLine - 1)));
      } else {
        countRef.current = "";
      }
      desiredColumnRef.current = null;
      return;
    }

    if (pending === "f" || pending === "F" || pending === "t" || pending === "T") {
      event.preventDefault();
      pendingKeyRef.current = "";
      if (key !== "Escape") handleFind(key, pending);
      else countRef.current = "";
      return;
    }

    if (pending === "r") {
      event.preventDefault();
      pendingKeyRef.current = "";
      if (key !== "Escape") {
        const { count } = takeCount();
        const { end } = lineBounds(current, position);
        const replaceCount = Math.min(count, Math.max(0, end - position));
        if (replaceCount > 0) {
          const nextText = current.slice(0, position) + key.repeat(replaceCount) + current.slice(position + replaceCount);
          applyEdit(nextText, position + replaceCount - 1);
          resetVerticalColumn();
        }
      } else {
        countRef.current = "";
      }
      return;
    }

    if (pending === "d" || pending === "y" || pending === "c") {
      event.preventDefault();
      pendingKeyRef.current = "";
      if (/^[0-9]$/.test(key) && !(key === "0" && countRef.current === "")) {
        countRef.current += key;
        pendingKeyRef.current = pending;
        return;
      }
      handleOperator(pending, key);
      return;
    }

    if (/^[0-9]$/.test(key)) {
      event.preventDefault();
      if (key === "0" && countRef.current === "") {
        const { start } = lineBounds(current, position);
        setCaret(start);
        desiredColumnRef.current = null;
      } else {
        countRef.current += key;
      }
      return;
    }

    if (key === "d" || key === "y" || key === "c") {
      event.preventDefault();
      pendingKeyRef.current = key;
      operatorCountRef.current = countRef.current || "1";
      countRef.current = "";
      return;
    }

    if (key === "g") {
      event.preventDefault();
      pendingKeyRef.current = "g";
      return;
    }

    if (key === "f" || key === "F" || key === "t" || key === "T") {
      event.preventDefault();
      pendingKeyRef.current = key;
      return;
    }

    if (key === "r") {
      event.preventDefault();
      pendingKeyRef.current = "r";
      return;
    }

    if (key === "h" || key === "j" || key === "k" || key === "l") {
      event.preventDefault();
      const { count } = takeCount();
      if (key === "h" || key === "l") {
        desiredColumnRef.current = null;
        const { start, end } = lineBounds(current, position);
        const lineLength = end - start;
        const target =
          key === "h"
            ? Math.max(start, position - count)
            : lineLength === 0
              ? start
              : Math.min(end - 1, position + count);
        setCaret(target);
      } else {
        const { start } = lineBounds(current, position);
        if (desiredColumnRef.current === null) desiredColumnRef.current = position - start;
        const target = moveVertical(current, position, key === "j" ? count : -count, desiredColumnRef.current);
        setCaret(target);
      }
      return;
    }

    if (key === "w" || key === "W" || key === "b" || key === "B" || key === "e" || key === "E") {
      event.preventDefault();
      const { count } = takeCount();
      const bigWord = key === key.toUpperCase();
      const lower = key.toLowerCase();
      const target =
        lower === "w"
          ? wordForward(current, position, count, bigWord)
          : lower === "b"
            ? wordBackward(current, position, count, bigWord)
            : wordEnd(current, position, count, bigWord);
      moveCaretTo(target);
      desiredColumnRef.current = null;
      return;
    }

    if (key === "0" || key === "^" || key === "$") {
      event.preventDefault();
      if (key === "0") {
        const { start } = lineBounds(current, position);
        setCaret(start);
      } else if (key === "^") {
        setCaret(firstNonBlank(current, position));
      } else {
        setCaret(lineEndPosition(current, position));
      }
      countRef.current = "";
      desiredColumnRef.current = null;
      return;
    }

    if (key === "G") {
      event.preventDefault();
      const { count, explicit } = takeCount();
      const targetLine = explicit ? Math.max(1, Math.min(lineCount(current), count)) : lineCount(current);
      moveCaretTo(firstNonBlank(current, lineStartByIndex(current, targetLine - 1)));
      desiredColumnRef.current = null;
      return;
    }

    if (key === ";" || key === ",") {
      event.preventDefault();
      repeatFind(key === ",");
      return;
    }

    if (key === "i" || key === "a" || key === "I" || key === "A") {
      event.preventDefault();
      countRef.current = "";
      let target = position;
      if (key === "a") {
        const { start, end } = lineBounds(current, position);
        target = end > start ? Math.min(position + 1, end) : position;
      } else if (key === "I") {
        target = firstNonBlank(current, position);
      } else if (key === "A") {
        const { end } = lineBounds(current, position);
        target = end;
      }
      resetVerticalColumn();
      changeMode("insert");
      setCaret(target);
      return;
    }

    if (key === "o" || key === "O") {
      event.preventDefault();
      countRef.current = "";
      const { start, end } = lineBounds(current, position);
      if (key === "o") {
        const insertAt = end;
        const nextText = current.slice(0, insertAt) + "\n" + current.slice(insertAt);
        resetVerticalColumn();
        changeMode("insert");
        applyEdit(nextText, insertAt + 1);
      } else {
        const insertAt = start;
        const nextText = current.slice(0, insertAt) + "\n" + current.slice(insertAt);
        resetVerticalColumn();
        changeMode("insert");
        applyEdit(nextText, insertAt);
      }
      return;
    }

    if (key === "x" || key === "X" || key === "s" || key === "S" || key === "D" || key === "C") {
      event.preventDefault();
      const { count } = takeCount();
      const { start, end } = lineBounds(current, position);
      if (key === "x" || key === "s") {
        const deleteEnd = Math.min(end, position + count);
        if (deleteEnd > position) {
          registerRef.current = { text: current.slice(position, deleteEnd), linewise: false };
          const nextText = current.slice(0, position) + current.slice(deleteEnd);
          if (key === "s") {
            resetVerticalColumn();
            changeMode("insert");
            applyEdit(nextText, position);
          } else {
            applyEdit(nextText, normalizeNormalPosition(nextText, position));
          }
        } else if (key === "s") {
          changeMode("insert");
        }
      } else if (key === "X") {
        if (position > start) {
          const deleteStart = Math.max(start, position - count);
          registerRef.current = { text: current.slice(deleteStart, position), linewise: false };
          const nextText = current.slice(0, deleteStart) + current.slice(position);
          applyEdit(nextText, normalizeNormalPosition(nextText, deleteStart));
        }
      } else if (key === "S") {
        changeLine(position);
      } else if (key === "D") {
        if (position < end) {
          registerRef.current = { text: current.slice(position, end), linewise: false };
          const nextText = current.slice(0, position) + current.slice(end);
          applyEdit(nextText, normalizeNormalPosition(nextText, position));
        }
      } else {
        changeToLineEnd(position);
      }
      desiredColumnRef.current = null;
      return;
    }

    if (key === "p" || key === "P") {
      event.preventDefault();
      countRef.current = "";
      pasteRegister(key === "P");
      return;
    }

    if (key === "Y") {
      event.preventDefault();
      countRef.current = "";
      yankLine(position);
      return;
    }

    if (key === "J") {
      event.preventDefault();
      countRef.current = "";
      joinLine(position);
      return;
    }

    if (key === "~") {
      event.preventDefault();
      const { count } = takeCount();
      const { end } = lineBounds(current, position);
      const rangeEnd = Math.min(end, position + count);
      if (rangeEnd > position) {
        let replacement = "";
        for (let index = position; index < rangeEnd; index += 1) {
          const char = current[index];
          replacement += char === char.toUpperCase() ? char.toLowerCase() : char.toUpperCase();
        }
        const nextText = current.slice(0, position) + replacement + current.slice(rangeEnd);
        applyEdit(nextText, normalizeNormalPosition(nextText, rangeEnd - 1));
        desiredColumnRef.current = null;
      }
      return;
    }

    if (key === "u") {
      event.preventDefault();
      countRef.current = "";
      onUndo?.();
      resetVerticalColumn();
    }
  }

  return {
    textareaRef,
    vimMode,
    handleKeyDown,
  };
}
