import type {
  EditorParagraphNode,
  EditorParagraphStyle,
  EditorTextStyle,
} from "@/core/model.js";
import { createEditorParagraphFromRuns } from "@/core/editorState.js";

interface RtfState {
  text: EditorTextStyle;
  paragraph: EditorParagraphStyle;
  destination: "body" | "font" | "color" | "skip";
  font: number;
  unicodeFallback: number;
}

const skippedGroups = new Set([
  "stylesheet",
  "info",
  "generator",
  "header",
  "footer",
  "pict",
  "object",
  "fldinst",
  "listtable",
  "listoverridetable",
  "filetbl",
  "datastore",
  "themedata",
  "xmlnstbl",
  "footnote",
  "annotation",
  "shppict",
  "nonshppict",
]);
const specialCharacters: Record<string, string> = {
  tab: "\t",
  line: "\n",
  emdash: "—",
  endash: "–",
  bullet: "•",
  lquote: "‘",
  rquote: "’",
  ldblquote: "“",
  rdblquote: "”",
  "~": "\u00a0",
  _: "\u2011",
  "-": "\u00ad",
  "{": "{",
  "}": "}",
  "\\": "\\",
};

function decoderFor(codePage: number): TextDecoder {
  const label =
    {
      65001: "utf-8",
      932: "shift_jis",
      936: "gbk",
      949: "euc-kr",
      950: "big5",
    }[codePage] ?? `windows-${codePage}`;
  try {
    return new TextDecoder(label);
  } catch {
    return new TextDecoder("windows-1252");
  }
}

export function readRtfChunk(buffer: ArrayBuffer): EditorParagraphNode[] {
  // Keep one character per byte so \bin lengths and hexadecimal escapes agree.
  const input = new TextDecoder("windows-1252").decode(buffer);
  if (!/^\s*\{\\rtf\d/.test(input)) return [];
  const bytes = new Uint8Array(buffer);
  const paragraphs: EditorParagraphNode[] = [];
  const fonts = new Map<number, string>();
  const colors: (string | null)[] = [];
  const stack: RtfState[] = [];
  let state: RtfState = {
    text: {},
    paragraph: {},
    destination: "body",
    font: 0,
    unicodeFallback: 1,
  };
  let decoder = decoderFor(1252);
  let defaultFont = 0;
  let fallback = 0;
  let pageBreakBefore = false;
  let rgb = [0, 0, 0];
  let hasColor = false;
  let runs: { text: string; styles: EditorTextStyle }[] = [];
  let paragraphStyle: EditorParagraphStyle = {};

  function finishParagraph(): void {
    const paragraph = createEditorParagraphFromRuns(runs);
    paragraph.style = pageBreakBefore
      ? { ...paragraphStyle, pageBreakBefore }
      : paragraphStyle;
    pageBreakBefore = false;
    paragraphs.push(paragraph);
    runs = [];
  }

  function append(value: string): void {
    if (state.destination === "font") {
      for (const part of value.split(/(?<=;)/)) {
        const name = (fonts.get(state.font) ?? "") + part.replace(/;$/, "");
        fonts.set(state.font, name);
      }
      return;
    }
    if (state.destination === "color") {
      for (const character of value) {
        if (character !== ";") continue;
        colors.push(
          hasColor
            ? "#" +
                rgb
                  .map((channel) => channel.toString(16).padStart(2, "0"))
                  .join("")
            : null,
        );
        rgb = [0, 0, 0];
        hasColor = false;
      }
      return;
    }
    if (state.destination !== "body" || !value) return;
    if (!state.text.fontFamily && fonts.has(defaultFont)) {
      state.text = {
        ...state.text,
        fontFamily: fonts.get(defaultFont)?.trim(),
      };
    }
    paragraphStyle = state.paragraph;
    const last = runs.at(-1);
    if (last?.styles === state.text) last.text += value;
    else runs.push({ text: value, styles: state.text });
  }

  function control(word: string, number: number): void {
    if (state.destination === "skip") return;
    if (word === "*" || skippedGroups.has(word)) {
      state.destination = "skip";
      return;
    }
    if (word === "fonttbl") state.destination = "font";
    if (word === "colortbl") state.destination = "color";
    if (state.destination === "font") {
      if (word === "f") state.font = number;
      return;
    }
    if (state.destination === "color") {
      const index = ["red", "green", "blue"].indexOf(word);
      if (index >= 0) {
        rgb[index] = Math.max(0, Math.min(255, number));
        hasColor = true;
      }
      return;
    }
    const enabled = number !== 0;
    const text = state.text;
    const paragraph = state.paragraph;
    switch (word) {
      case "ansicpg":
        decoder = decoderFor(number);
        break;
      case "deff":
        defaultFont = number;
        break;
      case "uc":
        state.unicodeFallback = Math.max(0, number);
        break;
      case "u":
        append(String.fromCharCode(number));
        fallback = state.unicodeFallback;
        break;
      case "par":
        paragraphStyle = paragraph;
        finishParagraph();
        break;
      case "page":
        if (runs.length) finishParagraph();
        pageBreakBefore = true;
        break;
      case "pard":
        state.paragraph = {};
        break;
      case "plain":
        state.text = { fontFamily: fonts.get(defaultFont)?.trim() };
        break;
      case "b":
        state.text = { ...text, bold: enabled };
        break;
      case "i":
        state.text = { ...text, italic: enabled };
        break;
      case "ul":
        state.text = { ...text, underline: enabled };
        break;
      case "ulnone":
        state.text = { ...text, underline: false };
        break;
      case "strike":
        state.text = { ...text, strike: enabled };
        break;
      case "super":
      case "sub":
      case "nosupersub":
        state.text = {
          ...text,
          superscript: word === "super",
          subscript: word === "sub",
        };
        break;
      case "fs":
        if (number > 0) state.text = { ...text, fontSize: (number * 2) / 3 };
        break;
      case "f":
        state.text = { ...text, fontFamily: fonts.get(number)?.trim() };
        break;
      case "cf":
        state.text = { ...text, color: colors[number] ?? null };
        break;
      case "highlight":
        state.text = { ...text, highlight: colors[number] ?? null };
        break;
      case "ql":
      case "qr":
      case "qc":
      case "qj":
        state.paragraph = {
          ...paragraph,
          align: { ql: "left", qr: "right", qc: "center", qj: "justify" }[
            word
          ] as EditorParagraphStyle["align"],
        };
        break;
      case "sb":
        state.paragraph = { ...paragraph, spacingBefore: number / 15 };
        break;
      case "sa":
        state.paragraph = { ...paragraph, spacingAfter: number / 15 };
        break;
      case "li":
        state.paragraph = { ...paragraph, indentLeft: number / 15 };
        break;
      case "ri":
        state.paragraph = { ...paragraph, indentRight: number / 15 };
        break;
      case "fi":
        state.paragraph = { ...paragraph, indentFirstLine: number / 15 };
        break;
      default:
        if (Object.hasOwn(specialCharacters, word))
          append(specialCharacters[word]!);
    }
  }

  const tokens =
    /\{|\}|(?:\\'[\da-fA-F]{2})+|\\([a-z]+)(-?\d+)? ?|\\([^\r\n])|[^{}\\\r\n]+/g;
  for (let match = tokens.exec(input); match; match = tokens.exec(input)) {
    const token = match[0];
    if (token === "{") {
      stack.push(state);
      state = { ...state };
    } else if (token === "}") {
      state = stack.pop() ?? state;
      fallback = 0;
    } else if (token.startsWith("\\'")) {
      const encoded = token.match(/[\da-fA-F]{2}/g) ?? [];
      const skip = Math.min(fallback, encoded.length);
      fallback -= skip;
      append(
        decoder.decode(
          Uint8Array.from(encoded.slice(skip), (hex) => parseInt(hex, 16)),
        ),
      );
    } else if (token.startsWith("\\")) {
      const word = match[1] ?? match[3]!;
      const number = Number(match[2] ?? 1);
      if (word === "bin") tokens.lastIndex += Math.max(0, number);
      else if (fallback) fallback--;
      else control(word, number);
    } else {
      const skip = Math.min(fallback, token.length);
      fallback -= skip;
      append(
        decoder.decode(bytes.subarray(match.index + skip, tokens.lastIndex)),
      );
    }
  }
  if (runs.length || !paragraphs.length) finishParagraph();
  return paragraphs;
}
