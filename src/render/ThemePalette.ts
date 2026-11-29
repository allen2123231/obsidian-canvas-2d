import type { CanvasColor } from "../core/types";

export interface ThemePalette {
  background: string;
  dotColor: string;
  cardBg: string;
  cardBorder: string;
  groupBg: string;
  groupBorder: string;
  textNormal: string;
  textMuted: string;
  textHeading: string;
  accent: string;
  linkColor: string;
  codeBg: string;
  codeText: string;
  edgeDefault: string;
  edgeLabelBg: string;
  fontSans: string;
  fontMono: string;
  canvasColors: Record<string, string>;
}

/** Antigravity Nord fallback palette */
export const DEFAULT_NORD_PALETTE: ThemePalette = {
  background: "#2E3440",
  dotColor: "rgba(212, 218, 229, 0.12)",
  cardBg: "#383D49",
  cardBorder: "#4C566A",
  groupBg: "rgba(59, 66, 82, 0.42)",
  groupBorder: "#4C566A",
  textNormal: "#D4DAE5",
  textMuted: "#9AA5B8",
  textHeading: "#ECEFF4",
  accent: "#88C0D0",
  linkColor: "#88C0D0",
  codeBg: "rgba(46, 52, 64, 0.72)",
  codeText: "#8FBCBB",
  edgeDefault: "#6C7A96",
  edgeLabelBg: "#2E3440",
  fontSans:
    '"Inter", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, -apple-system, sans-serif',
  fontMono: '"JetBrains Mono", "Fira Code", ui-monospace, monospace',
  canvasColors: {
    "1": "#BF616A", // Red
    "2": "#D08770", // Orange
    "3": "#EBCB8B", // Yellow
    "4": "#A3BE8C", // Green
    "5": "#88C0D0", // Cyan
    "6": "#B48EAD", // Purple
  },
};

function readCssVar(style: CSSStyleDeclaration, name: string): string {
  return style.getPropertyValue(name).trim();
}

/**
 * Normalizes Obsidian CSS color values, including RGB triplets like "136, 192, 208".
 */
export function normalizeCssColor(raw: string, fallback: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (/^\d+\s*,\s*\d+\s*,\s*\d+$/.test(trimmed)) {
    return `rgb(${trimmed})`;
  }
  return trimmed;
}

/**
 * Converts a hex (#RGB / #RRGGBB) or rgb(r, g, b) / "r, g, b" color string to rgba(..., alpha).
 */
export function withAlpha(color: string, alpha: number): string {
  const c = color.trim();
  const clamped = Math.max(0, Math.min(1, alpha));

  if (/^\d+\s*,\s*\d+\s*,\s*\d+$/.test(c)) {
    return `rgba(${c}, ${clamped})`;
  }

  const rgbMatch = c.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${clamped})`;
  }

  const hex = c.startsWith("#") ? c.slice(1) : "";
  if (hex.length === 3) {
    const r = parseInt(hex[0] + hex[0], 16);
    const g = parseInt(hex[1] + hex[1], 16);
    const b = parseInt(hex[2] + hex[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${clamped})`;
  }
  if (hex.length === 6) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${clamped})`;
  }

  return c;
}

export function resolveCanvasColor(
  color: CanvasColor | undefined,
  palette: ThemePalette,
): string | null {
  if (!color) return null;
  const preset = palette.canvasColors[color];
  if (preset) return preset;
  return normalizeCssColor(color, palette.accent);
}

/**
 * Reads live theme tokens from Obsidian's computed CSS variables with Antigravity Nord fallbacks.
 */
export function resolveThemePalette(hostEl?: HTMLElement | null): ThemePalette {
  if (typeof window === "undefined" || !hostEl) {
    return DEFAULT_NORD_PALETTE;
  }

  const style = window.getComputedStyle(hostEl);
  const canvasColors: Record<string, string> = { ...DEFAULT_NORD_PALETTE.canvasColors };
  for (let i = 1; i <= 6; i++) {
    const key = String(i);
    const raw = readCssVar(style, `--canvas-color-${key}`);
    if (raw) {
      canvasColors[key] = normalizeCssColor(raw, canvasColors[key]);
    }
  }

  const accent = normalizeCssColor(
    readCssVar(style, "--color-accent") || readCssVar(style, "--interactive-accent"),
    DEFAULT_NORD_PALETTE.accent,
  );

  return {
    background: normalizeCssColor(
      readCssVar(style, "--canvas-background") || readCssVar(style, "--background-primary"),
      DEFAULT_NORD_PALETTE.background,
    ),
    dotColor: withAlpha(
      normalizeCssColor(readCssVar(style, "--text-faint"), "#D4DAE5"),
      0.16,
    ),
    cardBg: normalizeCssColor(
      readCssVar(style, "--background-secondary"),
      DEFAULT_NORD_PALETTE.cardBg,
    ),
    cardBorder: normalizeCssColor(
      readCssVar(style, "--background-modifier-border"),
      DEFAULT_NORD_PALETTE.cardBorder,
    ),
    groupBg: withAlpha(
      normalizeCssColor(readCssVar(style, "--background-secondary-alt"), "#3B4252"),
      0.42,
    ),
    groupBorder: normalizeCssColor(
      readCssVar(style, "--background-modifier-border"),
      DEFAULT_NORD_PALETTE.groupBorder,
    ),
    textNormal: normalizeCssColor(
      readCssVar(style, "--text-normal"),
      DEFAULT_NORD_PALETTE.textNormal,
    ),
    textMuted: normalizeCssColor(
      readCssVar(style, "--text-muted"),
      DEFAULT_NORD_PALETTE.textMuted,
    ),
    textHeading: normalizeCssColor(
      readCssVar(style, "--h1-color") || readCssVar(style, "--text-normal"),
      DEFAULT_NORD_PALETTE.textHeading,
    ),
    accent,
    linkColor: normalizeCssColor(
      readCssVar(style, "--link-color") || accent,
      DEFAULT_NORD_PALETTE.linkColor,
    ),
    codeBg: normalizeCssColor(
      readCssVar(style, "--code-background"),
      DEFAULT_NORD_PALETTE.codeBg,
    ),
    codeText: normalizeCssColor(
      readCssVar(style, "--code-normal") || accent,
      DEFAULT_NORD_PALETTE.codeText,
    ),
    edgeDefault: normalizeCssColor(
      readCssVar(style, "--canvas-color") || readCssVar(style, "--text-faint"),
      DEFAULT_NORD_PALETTE.edgeDefault,
    ),
    edgeLabelBg: normalizeCssColor(
      readCssVar(style, "--canvas-background") || readCssVar(style, "--background-primary"),
      DEFAULT_NORD_PALETTE.edgeLabelBg,
    ),
    fontSans: readCssVar(style, "--font-text") || DEFAULT_NORD_PALETTE.fontSans,
    fontMono: readCssVar(style, "--font-monospace") || DEFAULT_NORD_PALETTE.fontMono,
    canvasColors,
  };
}
