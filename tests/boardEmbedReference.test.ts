import { describe, expect, it } from "vitest";
import { boardEmbedDisplayEdit, boardEmbedEditTransaction, boardEmbedMarkdown, parseBoardEmbed, updateBoardEmbedPaths } from "../src/core/BoardEmbedReference";

describe("article board references", () => {
  it("removes only the selected duplicate block and puts the caret in surrounding text", () => {
    const source = '{"path":"board.llc2d"}';
    const block = "```canvas-2d\r\n" + source + "\r\n```\r\n";
    const note = block + "\r\nMiddle\r\n" + block + "After";
    const edit = boardEmbedEditTransaction(note, source, note.lastIndexOf(source), { start: 0, end: 0 })!;
    const result = note.slice(0, edit.start) + edit.text + note.slice(edit.end);
    expect(result).toBe(block + "\r\nMiddle\r\nAfter");
    expect(result.slice(edit.caret)).toBe("After");
  });

  it("moves a caret outside a board block when applying display settings at EOF", () => {
    const source = '{"path":"board.llc2d"}';
    const note = "```canvas-2d\n" + source + "\n```";
    const pos = note.indexOf(source);
    const edit = boardEmbedEditTransaction(note, source, pos, { start: pos, end: pos }, { height: 500 })!;
    const result = note.slice(0, edit.start) + edit.text + note.slice(edit.end);
    expect(result).toBe("```canvas-2d\n" + '{"path":"board.llc2d","height":500}' + "\n```\n");
    expect(edit.caret).toBe(result.length);
  });
  it("keeps a fixed camera when a later edit changes only the frame height", () => {
    const camera = { x: 10, y: -25, scale: 1.5 };
    const source = JSON.stringify({ path: "board.llc2d", height: 420, camera });
    const markdown = "```canvas-2d\n" + source + "\n```";
    const edit = boardEmbedDisplayEdit(markdown, source, 0, { height: 6400 });
    expect(parseBoardEmbed(edit!.text)).toMatchObject({ height: 6400, camera });
    expect(() => parseBoardEmbed(source.replace("1.5", "0"))).toThrow(/camera/);
  });
  it("changes only the selected duplicate embed and preserves extra fields", () => {
    const source = '{"path":"board.llc2d","extra":true}';
    const block = "```canvas-2d\n" + source + "\n```";
    const note = block + "\n\n" + block;
    const edit = boardEmbedDisplayEdit(note, source, note.lastIndexOf(source), {
      height: 550, region: { x: 20, y: 30, width: 100, height: 120 },
    });
    expect(edit?.start).toBe(note.lastIndexOf(source));
    expect(JSON.parse(edit!.text)).toEqual({
      path: "board.llc2d", extra: true, height: 550, region: { x: 20, y: 30, width: 100, height: 120 },
    });
    expect(boardEmbedDisplayEdit(note, source, undefined, { height: 550 })).toBeNull();
    const changed = note.replace(source, '{"path":"other.llc2d"}');
    expect(boardEmbedDisplayEdit(changed, source, 0, { height: 550 })).toBeNull();
  });
  it("parses an inserted board path and constrains display geometry", () => {
    const block = boardEmbedMarkdown('流程/決定 "A".llc2d');
    expect(parseBoardEmbed(block.split("\n")[2])).toEqual({ path: '流程/決定 "A".llc2d', height: 420 });
    expect(parseBoardEmbed('{"path":"board.llc2d","height":9999}').height).toBe(9999);
    expect(() => parseBoardEmbed('{"path":"board.llc2d","region":{"width":0}}')).toThrow(/region/);
  });

  it("moves references while preserving display settings and fenced examples", () => {
    const source = [
      "Intro",
      "````md",
      "> Example",
      "```canvas-2d",
      '{"path":"Old/board.llc2d"}',
      "```",
      "````",
      "```canvas-2d",
      '{"path":"Old/board.llc2d","height":380,"region":{"x":0,"y":10,"width":40,"height":50}}',
      "```",
      "End",
    ].join("\r\n");
    const moved = updateBoardEmbedPaths(source, "Old", "New", true);
    expect(moved).toBe(source.replace('"Old/board.llc2d","height"', '"New/board.llc2d","height"'));
    expect(updateBoardEmbedPaths(moved, "Missing", "New", true)).toBe(moved);
  });

  it.each([
    ["> [!note] Diagram", "> ", "> "],
    ["100. Diagram", "     ", "     "],
    ["- List", "    ", "    "],
  ])("locates references under %s and preserves their Markdown prefix", (heading, prefix, closingPrefix) => {
    const source = '{"path":"Old/board.llc2d"}';
    const note = heading + "\n" + prefix + "```canvas-2d\n" + prefix + source + "\n" + closingPrefix + "```\n";
    const moved = updateBoardEmbedPaths(note, "Old", "New", true);
    const newSource = '{"path":"New/board.llc2d"}';
    expect(moved).toBe(note.replace(source, newSource));
    const edit = boardEmbedEditTransaction(moved, newSource, moved.indexOf(newSource), { start: 0, end: 0 }, { height: 1400 })!;
    expect(edit.text).toBe(prefix + '{"path":"New/board.llc2d","height":1400}\n');
    expect(edit.savedSource).toBe('{"path":"New/board.llc2d","height":1400}');
    const removal = boardEmbedEditTransaction(moved, newSource, moved.indexOf(newSource), { start: 0, end: 0 })!;
    expect(moved.slice(0, removal.start) + removal.text + moved.slice(removal.end)).toBe(heading + "\n");
  });

  it("ignores indented code examples outside a list", () => {
    const note = '    ```canvas-2d\n    {"path":"Old/board.llc2d"}\n    ```\n';
    expect(updateBoardEmbedPaths(note, "Old", "New", true)).toBe(note);
  });
});
