export type TextSpanKind = "text" | "bold" | "code" | "wikilink";

export interface InlineSpan {
  kind: TextSpanKind;
  text: string;
  /** Target note path for `wikilink` spans (without alias). */
  target?: string;
}

export interface LayoutSpanRun {
  kind: TextSpanKind;
  text: string;
  x: number;
  width: number;
  font: string;
  target?: string;
}

export interface LayoutLine {
  y: number;
  height: number;
  baselineOffset: number;
  indentX: number;
  isHeading: boolean;
  headingLevel: 0 | 1 | 2 | 3;
  isBullet: boolean;
  runs: LayoutSpanRun[];
}

export interface WikilinkHitBox {
  /** Local coordinates relative to node's (x, y) */
  x: number;
  y: number;
  width: number;
  height: number;
  target: string;
  display: string;
}

export interface CachedNodeTextLayout {
  cacheKey: string;
  title: string;
  summary: string;
  lines: LayoutLine[];
  wikilinks: WikilinkHitBox[];
  contentHeight: number;
}

export type TextMeasurer = (text: string, font: string) => number;

const INLINE_TOKEN_RE = /\[\[([^\]]+)\]\]|\*\*([^*]+)\*\*|`([^`]+)`/g;
const CJK_CHAR_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\u3000-\u303F\uFF00-\uFFEF]/;

/**
 * Parses a single Markdown-lite line into inline spans (`[[wikilink]]`, `**bold**`, `` `code` ``).
 */
export function parseInlineSpans(line: string): InlineSpan[] {
  const spans: InlineSpan[] = [];
  let lastIndex = 0;
  INLINE_TOKEN_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = INLINE_TOKEN_RE.exec(line)) !== null) {
    if (match.index > lastIndex) {
      spans.push({ kind: "text", text: line.slice(lastIndex, match.index) });
    }

    if (match[1] !== undefined) {
      const inner = match[1];
      const pipeIdx = inner.indexOf("|");
      const target = (pipeIdx >= 0 ? inner.slice(0, pipeIdx) : inner).trim();
      const display = (pipeIdx >= 0 ? inner.slice(pipeIdx + 1) : inner).trim();
      spans.push({ kind: "wikilink", text: display || target, target });
    } else if (match[2] !== undefined) {
      spans.push({ kind: "bold", text: match[2] });
    } else if (match[3] !== undefined) {
      spans.push({ kind: "code", text: match[3] });
    }

    lastIndex = INLINE_TOKEN_RE.lastIndex;
  }

  if (lastIndex < line.length) {
    spans.push({ kind: "text", text: line.slice(lastIndex) });
  }

  return spans;
}

/**
 * Splits a string into CJK-aware wrap tokens (each CJK character is its own token,
 * while Latin words and whitespace stay grouped).
 */
export function tokenizeForWrap(text: string): string[] {
  const tokens: string[] = [];
  let buf = "";

  for (const ch of text) {
    if (CJK_CHAR_RE.test(ch)) {
      if (buf) {
        tokens.push(buf);
        buf = "";
      }
      tokens.push(ch);
    } else if (ch === " " || ch === "\t") {
      if (buf) {
        tokens.push(buf);
        buf = "";
      }
      tokens.push(ch);
    } else {
      buf += ch;
    }
  }

  if (buf) {
    tokens.push(buf);
  }
  return tokens;
}

export function extractCardTitleAndSummary(rawText: string): {
  title: string;
  summary: string;
} {
  const rawLines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length === 0) {
    return { title: "", summary: "" };
  }

  const clean = (s: string) =>
    s
      .replace(/^#{1,6}\s+/, "")
      .replace(/^[-*]\s+/, "")
      .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
      .replace(/\[\[([^\]]+)\]\]/g, "$1")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .trim();

  const title = clean(rawLines[0]);
  const summary = rawLines.length > 1 ? clean(rawLines[1]) : "";
  return { title, summary };
}

/**
 * Caches CJK + Latin wrapped line layouts and wikilink hitboxes per node.
 * Guarantees zero `measureText` calls during pan & zoom frames.
 */
export class TextLayoutCache {
  private cache = new Map<string, CachedNodeTextLayout>();
  private maxEntries: number;

  constructor(maxEntries = 512) {
    this.maxEntries = maxEntries;
  }

  public clear(): void {
    this.cache.clear();
  }

  public getOrCompute(
    nodeId: string,
    rawText: string,
    nodeWidth: number,
    fontSans: string,
    fontMono: string,
    measure: TextMeasurer,
    paddingX = 16,
    paddingTop = 14,
  ): CachedNodeTextLayout {
    const quantizedWidth = Math.round(nodeWidth);
    const cacheKey = `${nodeId}|${quantizedWidth}|${fontSans}|${rawText}`;
    const existing = this.cache.get(cacheKey);
    if (existing) {
      return existing;
    }

    const layout = this.computeLayout(
      cacheKey,
      rawText,
      quantizedWidth,
      fontSans,
      fontMono,
      measure,
      paddingX,
      paddingTop,
    );

    if (this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(cacheKey, layout);
    return layout;
  }

  private computeLayout(
    cacheKey: string,
    rawText: string,
    nodeWidth: number,
    fontSans: string,
    fontMono: string,
    measure: TextMeasurer,
    paddingX: number,
    paddingTop: number,
  ): CachedNodeTextLayout {
    const { title, summary } = extractCardTitleAndSummary(rawText);
    const maxLineWidth = Math.max(40, nodeWidth - paddingX * 2);
    const lines: LayoutLine[] = [];
    const wikilinks: WikilinkHitBox[] = [];

    const paragraphs = rawText.split(/\r?\n/);
    let cursorY = paddingTop;

    for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
      const rawLine = paragraphs[pIdx];
      const trimmed = rawLine.trim();

      if (trimmed.length === 0) {
        cursorY += 8;
        continue;
      }

      let headingLevel: 0 | 1 | 2 | 3 = 0;
      let isBullet = false;
      let bodyText = trimmed;

      const headingMatch = trimmed.match(/^(#{1,3})\s+(.*)$/);
      if (headingMatch) {
        headingLevel = headingMatch[1].length as 1 | 2 | 3;
        bodyText = headingMatch[2];
      } else if (/^[-*]\s+/.test(trimmed)) {
        isBullet = true;
        bodyText = trimmed.slice(2);
      }

      const fontSize =
        headingLevel === 1 ? 20 : headingLevel === 2 ? 17 : headingLevel === 3 ? 15.5 : 13.5;
      const lineHeight =
        headingLevel === 1 ? 28 : headingLevel === 2 ? 24 : headingLevel === 3 ? 22 : 20;
      const baselineOffset = Math.round(lineHeight * 0.74);
      const baseWeight = headingLevel > 0 ? "600" : "400";
      const indentX = isBullet ? 14 : 0;
      const availWidth = Math.max(30, maxLineWidth - indentX);

      const spans = parseInlineSpans(bodyText);
      const wrappedRuns: LayoutSpanRun[][] = [[]];
      let currentLineX = 0;

      const pushNewLine = () => {
        wrappedRuns.push([]);
        currentLineX = 0;
      };

      for (const span of spans) {
        const font =
          span.kind === "code"
            ? `400 ${Math.max(11.5, fontSize - 1)}px ${fontMono}`
            : span.kind === "bold" || headingLevel > 0
              ? `600 ${fontSize}px ${fontSans}`
              : `${baseWeight} ${fontSize}px ${fontSans}`;

        const extraPad = span.kind === "code" ? 8 : 0;
        const tokens =
          span.kind === "wikilink" || span.kind === "code"
            ? [span.text]
            : tokenizeForWrap(span.text);

        for (const token of tokens) {
          // Skip leading whitespace at the start of a wrapped line
          if (currentLineX === 0 && (token === " " || token === "\t")) {
            continue;
          }

          const tokenWidth = measure(token, font) + extraPad;

          if (currentLineX > 0 && currentLineX + tokenWidth > availWidth) {
            pushNewLine();
            if (token === " " || token === "\t") {
              continue;
            }
          }

          // If a single long non-CJK token or wikilink exceeds availWidth on an empty line,
          // split by character so it never overflows the card.
          if (currentLineX === 0 && tokenWidth > availWidth && token.length > 1) {
            let chunk = "";
            let chunkWidth = 0;
            for (const ch of token) {
              const w = measure(ch, font);
              if (chunk.length > 0 && chunkWidth + w + extraPad > availWidth) {
                wrappedRuns[wrappedRuns.length - 1].push({
                  kind: span.kind,
                  text: chunk,
                  x: paddingX + indentX + currentLineX,
                  width: chunkWidth + extraPad,
                  font,
                  target: span.target,
                });
                pushNewLine();
                chunk = ch;
                chunkWidth = w;
              } else {
                chunk += ch;
                chunkWidth += w;
              }
            }
            if (chunk.length > 0) {
              const finalW = chunkWidth + extraPad;
              wrappedRuns[wrappedRuns.length - 1].push({
                kind: span.kind,
                text: chunk,
                x: paddingX + indentX + currentLineX,
                width: finalW,
                font,
                target: span.target,
              });
              currentLineX += finalW;
            }
            continue;
          }

          const currentLine = wrappedRuns[wrappedRuns.length - 1];
          const prev = currentLine[currentLine.length - 1];

          // Coalesce adjacent plain/bold runs on the same line to minimize fillText calls
          if (
            prev &&
            prev.kind === span.kind &&
            prev.font === font &&
            (span.kind === "text" || span.kind === "bold")
          ) {
            prev.text += token;
            prev.width += tokenWidth;
          } else {
            currentLine.push({
              kind: span.kind,
              text: token,
              x: paddingX + indentX + currentLineX,
              width: tokenWidth,
              font,
              target: span.target,
            });
          }

          currentLineX += tokenWidth;
        }
      }

      for (let i = 0; i < wrappedRuns.length; i++) {
        const runs = wrappedRuns[i];
        lines.push({
          y: cursorY,
          height: lineHeight,
          baselineOffset,
          indentX,
          isHeading: headingLevel > 0,
          headingLevel,
          isBullet: isBullet && i === 0,
          runs,
        });

        for (const run of runs) {
          if (run.kind === "wikilink" && run.target) {
            wikilinks.push({
              x: run.x - 2,
              y: cursorY,
              width: run.width + 4,
              height: lineHeight,
              target: run.target,
              display: run.text,
            });
          }
        }

        cursorY += lineHeight;
      }

      // Small paragraph gap after headings
      if (headingLevel > 0) {
        cursorY += 4;
      }
    }

    return {
      cacheKey,
      title,
      summary,
      lines,
      wikilinks,
      contentHeight: cursorY + 10,
    };
  }
}
