export interface BoardEmbedReference {
  path: string;
  height?: number;
  region?: { x: number; y: number; width: number; height: number };
  camera?: { x: number; y: number; scale: number };
}

export type BoardDisplay = Pick<BoardEmbedReference, "height" | "region" | "camera">;

export const BOARD_PREVIEW_MIN_HEIGHT = 240;
export const BOARD_PREVIEW_DEFAULT_HEIGHT = 420;

export function clampBoardPreviewHeight(height: number): number {
  return Number.isFinite(height) ? Math.max(BOARD_PREVIEW_MIN_HEIGHT, height) : BOARD_PREVIEW_DEFAULT_HEIGHT;
}

export function parseBoardEmbed(source: string): BoardEmbedReference {
  const value = JSON.parse(source) as BoardEmbedReference | null;
  if (!value || typeof value.path !== "string" || !value.path.trim()) {
    throw new Error("Specify the vault path of a .llc2d board.");
  }
  const { region, camera } = value;
  if (region && (![region.x, region.y, region.width, region.height].every(Number.isFinite)
    || region.width <= 0 || region.height <= 0)) throw new Error("The board region requires finite coordinates and a positive size.");
  if (camera && (![camera.x, camera.y, camera.scale].every(Number.isFinite)
    || camera.scale < 0.08 || camera.scale > 4)) throw new Error("Invalid board camera.");
  return {
    ...value,
    height: typeof value.height === "number" && Number.isFinite(value.height)
      ? clampBoardPreviewHeight(value.height) : BOARD_PREVIEW_DEFAULT_HEIGHT,
  };
}

export function boardEmbedMarkdown(path: string): string {
  return "\n```canvas-2d\n" + JSON.stringify({ path }) + "\n```\n";
}

export function relocatedBoardPath(path: string, oldPath: string, newPath: string, folder: boolean): string {
  if (!folder) return path === oldPath ? newPath : path;
  return path.startsWith(oldPath + "/") ? newPath + path.slice(oldPath.length) : path;
}

export function boardEmbedPathEdits(markdown: string, oldPath: string, newPath: string, folder = false) {
  const changes: { start: number; end: number; text: string }[] = [];
  for (const block of boardEmbedBlocks(markdown)) {
    try {
      const config = JSON.parse(block.body);
      const path = typeof config?.path === "string"
        ? relocatedBoardPath(config.path, oldPath, newPath, folder) : undefined;
      if (path && path !== config.path) {
        changes.push({ start: block.start, end: block.end, text: block.bodyPrefix + JSON.stringify({ ...config, path }) + block.newline });
      }
    } catch { /* Keep malformed source available for correction. */ }
  }
  return changes;
}

function* boardEmbedBlocks(markdown: string) {
  const quotePrefix = /^(?:[ \t]{0,3}>[ \t]?)+/;
  const fenceLine = /^(`{3,}|~{3,})(.*)$/;
  let listIndents: number[] = [];
  let quoteDepth = 0;
  let fence: { delimiter: string; isBoard: boolean; start: number; offset: number; listIndent: number;
    inlineList: boolean; body: string[]; bodyPrefix?: string } | undefined;
  for (const match of markdown.matchAll(/^([^\r\n]*)(\r?\n|$)/gm)) {
    const [, line, newline] = match;
    const offset = match.index;
    let prefix = line.match(quotePrefix)?.[0] ?? "";
    let depth = prefix.split(">").length - 1;
    if (fence && depth > quoteDepth) {
      // An extra quote marker inside a fence is literal content, not a new container.
      prefix = [...prefix.matchAll(/[ \t]{0,3}>[ \t]?/g)].slice(0, quoteDepth).map(match => match[0]).join("");
      depth = quoteDepth;
    }
    const bodyLine = line.slice(prefix.length);
    const indentation = bodyLine.match(/^\s*/)?.[0] ?? "";
    let content = bodyLine.slice(indentation.length);
    let indent = indentation.replace(/\t/g, "    ").length;
    if (depth !== quoteDepth) {
      listIndents = [];
      fence = undefined;
      quoteDepth = depth;
    }
    if (fence && bodyLine.trim() && indent < fence.listIndent) fence = undefined;
    if (fence) {
      const closing = content.match(fenceLine);
      if (closing && indent <= fence.listIndent + 3 && closing[1][0] === fence.delimiter[0]
        && closing[1].length >= fence.delimiter.length && !closing[2].trim()) {
        if (fence.isBoard) {
          const body = fence.body.join("");
          yield { start: fence.start, end: offset, offset: fence.offset, closing: offset + line.trimEnd().length,
            after: offset + line.length + newline.length, body, bodyPrefix: fence.bodyPrefix ?? prefix + indentation,
            inlineList: fence.inlineList, newline: body.endsWith("\r\n") ? "\r\n" : "\n" };
        }
        fence = undefined;
      } else if (fence.isBoard) {
        if (content && fence.bodyPrefix === undefined) fence.bodyPrefix = prefix + indentation;
        fence.body.push(bodyLine + newline);
      }
      continue;
    }
    if (!content) continue;
    while (listIndents.length && indent < listIndents.at(-1)!) listIndents.pop();
    const marker = indent <= (listIndents.at(-1) ?? 0) + 3
      ? content.match(/^(?:[-+*]|\d{1,9}[.)])[ \t]+(?=\S)/)?.[0] ?? "" : "";
    if (marker) {
      indent += marker.replace(/\t/g, "    ").length;
      listIndents.push(indent);
      content = content.slice(marker.length);
    }
    const listIndent = listIndents.at(-1) ?? 0;
    const opening = indent <= listIndent + 3 ? content.match(fenceLine) : null;
    if (!opening) continue;
    fence = { delimiter: opening[1], isBoard: opening[2].trim() === "canvas-2d",
      start: offset + line.length + newline.length,
      offset: marker ? offset + prefix.length + indentation.length + marker.length : offset,
      listIndent, inlineList: !!marker, body: [] };
  }
}

function findEmbed(markdown: string, source: string, offset?: number) {
  const blocks = [...boardEmbedBlocks(markdown)];
  const expected = JSON.stringify(JSON.parse(source));
  const matches = blocks.filter(block => {
    try { return JSON.stringify(JSON.parse(block.body)) === expected; } catch { return false; }
  });
  const block = blocks.find(block => offset !== undefined && offset >= block.offset && offset <= block.closing)
    ?? (matches.length === 1 ? matches[0] : undefined);
  return block && matches.includes(block) ? block : null;
}

export function boardEmbedDisplayEdit(markdown: string, source: string, offset: number | undefined,
  display: BoardDisplay) {
  const block = findEmbed(markdown, source, offset);
  if (!block) return null;
  const config = { ...JSON.parse(block.body), ...display };
  return { start: block.start, end: block.end, text: block.bodyPrefix + JSON.stringify(config) + block.newline };
}

export function boardEmbedEditTransaction(markdown: string, source: string, offset: number | undefined,
  selection: { start: number; end: number }, display?: BoardDisplay) {
  const block = findEmbed(markdown, source, offset);
  if (!block) return null;
  if (!display) return { start: block.offset, end: block.after, text: block.inlineList ? block.newline : "", caret: block.offset };
  const savedSource = JSON.stringify({ ...JSON.parse(block.body), ...display });
  const text = block.bodyPrefix + savedSource + block.newline;
  const delta = text.length - (block.end - block.start);
  if (selection.end < block.offset || selection.start > block.closing) {
    return { start: block.start, end: block.end, text, savedSource };
  }
  if (block.after > block.closing && markdown[block.after - 1] === "\n") {
    return { start: block.start, end: block.end, text, caret: block.after + delta, savedSource };
  }
  if (block.offset > 0) {
    const before = markdown.slice(0, block.offset).replace(/\r?\n$/, "");
    return { start: block.start, end: block.end, text, caret: before.length, savedSource };
  }
  const withBlankLine = text + markdown.slice(block.end, block.after) + block.newline;
  return { start: block.start, end: block.after, text: withBlankLine, caret: block.start + withBlankLine.length, savedSource };
}

export function updateBoardEmbedPaths(markdown: string, oldPath: string, newPath: string, folder = false): string {
  const changes = boardEmbedPathEdits(markdown, oldPath, newPath, folder);
  for (const { start, end, text } of changes.reverse()) {
    markdown = markdown.slice(0, start) + text + markdown.slice(end);
  }
  return markdown;
}
