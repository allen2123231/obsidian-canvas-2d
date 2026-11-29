import { describe, expect, it } from "vitest";
import {
  extractCardTitleAndSummary,
  parseInlineSpans,
  TextLayoutCache,
  tokenizeForWrap,
} from "../src/render/TextLayoutCache";

describe("TextLayoutCache", () => {
  it("parses wikilinks with aliases, bold text, and inline code", () => {
    const spans = parseInlineSpans(
      "**核心**：請看 `v0.6.5` 與 [[開發與實驗/控制面報告|開啟主報告]]",
    );
    expect(spans).toEqual([
      { kind: "bold", text: "核心" },
      { kind: "text", text: "：請看 " },
      { kind: "code", text: "v0.6.5" },
      { kind: "text", text: " 與 " },
      {
        kind: "wikilink",
        text: "開啟主報告",
        target: "開發與實驗/控制面報告",
      },
    ]);
  });

  it("tokenizes mixed CJK and Latin text for clean line wrapping", () => {
    const tokens = tokenizeForWrap("AutoCAD 跨圖面恢復");
    expect(tokens).toEqual(["AutoCAD", " ", "跨", "圖", "面", "恢", "復"]);
  });

  it("caches layout and records wikilink hitboxes with zero re-measurement on cache hit", () => {
    const cache = new TextLayoutCache(64);
    let measureCalls = 0;
    const fakeMeasure = (text: string) => {
      measureCalls++;
      return text.length * 10;
    };

    const text =
      "### 改善規畫\n控制面與更新改善的分階段目標與門檻\n→ [[架構與決策/改善規畫|開啟正文]]";

    const first = cache.getOrCompute(
      "doc_arch_plan",
      text,
      260,
      "sans-serif",
      "monospace",
      fakeMeasure,
    );
    expect(measureCalls).toBeGreaterThan(0);
    expect(first.title).toBe("改善規畫");
    expect(first.wikilinks).toHaveLength(1);
    expect(first.wikilinks[0].target).toBe("架構與決策/改善規畫");
    expect(first.wikilinks[0].display).toBe("開啟正文");

    const callsAfterFirst = measureCalls;
    const second = cache.getOrCompute(
      "doc_arch_plan",
      text,
      260,
      "sans-serif",
      "monospace",
      fakeMeasure,
    );
    expect(second).toBe(first);
    expect(measureCalls).toBe(callsAfterFirst);
  });

  it("extracts clean card title and summary without markdown punctuation", () => {
    const res = extractCardTitleAndSummary(
      "### 🟢 v0.6.5-beta.1\n- [[使用與發布/紀錄|發布紀錄]]\n",
    );
    expect(res.title).toBe("🟢 v0.6.5-beta.1");
    expect(res.summary).toBe("發布紀錄");
  });
});
