/**
 * Unified "Surgical Shear" monochrome mark and Shadow DOM isolated in-feed UI controls.
 *
 * Canonical viewBox: 0 0 24 24
 * - Top-left shard:     M5.6 5.6 H16.8 L5.6 16.8 V5.6 Z
 * - Bottom-right shard: M18.4 18.4 H7.2 L18.4 7.2 V18.4 Z
 * - Diagonal cut line:  (3.8, 20.2) -> (20.2, 3.8)  [length = 23.19px; dash = 26 -> 0]
 */
export const SURGICAL_SHEAR_SHARD_TL = "M5.6 5.6H16.8L5.6 16.8V5.6Z";
export const SURGICAL_SHEAR_SHARD_BR = "M18.4 18.4H7.2L18.4 7.2V18.4Z";

const SHADOW_CONTROL_CSS = `
:host {
  all: initial;
  display: inline-flex;
  align-items: center;
  margin: 6px 0 4px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}

.curate-dismiss-btn {
  all: unset;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 26px;
  padding: 4px 11px 4px 7px;
  border-radius: 999px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  letter-spacing: -0.01em;
  line-height: 1;
  cursor: pointer;
  user-select: none;
  border: 1px solid var(--c-border);
  background: var(--c-bg);
  color: var(--c-fg);
  transition:
    background-color 0.16s ease,
    border-color 0.16s ease,
    color 0.16s ease,
    transform 0.12s ease;
}

.curate-dismiss-btn:hover,
.curate-dismiss-btn:focus-visible {
  background: var(--c-bg-hover);
  border-color: var(--c-border-hover);
  color: var(--c-fg-hover);
}

.curate-dismiss-btn:focus-visible {
  outline: 2px solid var(--c-fg-hover);
  outline-offset: 2px;
}

.curate-dismiss-btn:active {
  transform: scale(0.96);
}

.curate-shear-mark {
  display: block;
  flex-shrink: 0;
  overflow: visible;
}

.curate-shear-mark * {
  transition:
    transform 0.24s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.2s ease,
    stroke-dashoffset 0.24s cubic-bezier(0.22, 1, 0.36, 1);
  transform-box: fill-box;
  transform-origin: center;
}

.curate-shear-cut {
  stroke-dasharray: 26;
  stroke-dashoffset: 26;
}

.curate-dismiss-btn:hover .curate-shard-tl,
.curate-dismiss-btn:focus-visible .curate-shard-tl {
  transform: translate(-1.6px, -1.6px);
}

.curate-dismiss-btn:hover .curate-shard-br,
.curate-dismiss-btn:focus-visible .curate-shard-br {
  transform: translate(1.6px, 1.6px);
  opacity: 0.38;
}

.curate-dismiss-btn:hover .curate-shear-cut,
.curate-dismiss-btn:focus-visible .curate-shear-cut {
  stroke-dashoffset: 0;
}

.curate-undo-bar {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-height: 28px;
  padding: 4px 8px 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--c-border-hover);
  background: var(--c-bg);
  color: var(--c-fg-hover);
  font-family: inherit;
  font-size: 12px;
  line-height: 1;
}

.curate-undo-btn {
  all: unset;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  min-height: 22px;
  padding: 0 9px;
  border-radius: 999px;
  background: var(--c-fg-hover);
  color: var(--c-undo-fg);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.curate-undo-btn:focus-visible {
  outline: 2px solid var(--c-fg-hover);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .curate-dismiss-btn,
  .curate-shear-mark * {
    transition: none;
  }
}
`;

function detectDarkSurface(doc: Document): boolean {
  const win = doc.defaultView;
  if (!win) {
    return false;
  }
  try {
    const candidates = [doc.body, doc.documentElement].filter(Boolean) as Element[];
    for (const el of candidates) {
      const bg = win.getComputedStyle(el).backgroundColor;
      const match = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (match) {
        const alpha = match[4] !== undefined ? Number(match[4]) : 1;
        if (alpha === 0) continue;
        const r = Number(match[1]);
        const g = Number(match[2]);
        const b = Number(match[3]);
        const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        return luminance < 0.45;
      }
    }
    return win.matchMedia?.("(prefers-color-scheme: dark)")?.matches ?? false;
  } catch {
    return false;
  }
}

function applyAdaptiveThemeVars(host: HTMLElement, isDark: boolean): void {
  if (isDark) {
    host.style.setProperty("--c-bg", "#141418");
    host.style.setProperty("--c-bg-hover", "#222228");
    host.style.setProperty("--c-border", "#3f3f46");
    host.style.setProperty("--c-border-hover", "#fafafa");
    host.style.setProperty("--c-fg", "#e4e4e7");
    host.style.setProperty("--c-fg-hover", "#ffffff");
    host.style.setProperty("--c-undo-fg", "#09090b");
  } else {
    host.style.setProperty("--c-bg", "#ffffff");
    host.style.setProperty("--c-bg-hover", "#f4f4f5");
    host.style.setProperty("--c-border", "#a1a1aa");
    host.style.setProperty("--c-border-hover", "#09090b");
    host.style.setProperty("--c-fg", "#27272a");
    host.style.setProperty("--c-fg-hover", "#09090b");
    host.style.setProperty("--c-undo-fg", "#fafafa");
  }
}

export function createCurateLogoElement(doc: Document, size = 15): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg");
  svg.setAttribute("class", "curate-shear-mark");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("aria-hidden", "true");

  const shardTl = doc.createElementNS(ns, "path");
  shardTl.setAttribute("class", "curate-shard-tl");
  shardTl.setAttribute("d", SURGICAL_SHEAR_SHARD_TL);
  shardTl.setAttribute("fill", "currentColor");

  const shardBr = doc.createElementNS(ns, "path");
  shardBr.setAttribute("class", "curate-shard-br");
  shardBr.setAttribute("d", SURGICAL_SHEAR_SHARD_BR);
  shardBr.setAttribute("fill", "currentColor");

  const cut = doc.createElementNS(ns, "line");
  cut.setAttribute("class", "curate-shear-cut");
  cut.setAttribute("x1", "3.8");
  cut.setAttribute("y1", "20.2");
  cut.setAttribute("x2", "20.2");
  cut.setAttribute("y2", "3.8");
  cut.setAttribute("stroke", "currentColor");
  cut.setAttribute("stroke-width", "1.6");
  cut.setAttribute("stroke-linecap", "round");

  svg.appendChild(shardTl);
  svg.appendChild(shardBr);
  svg.appendChild(cut);
  return svg;
}

function stopHostEvent(event: Event): void {
  event.stopPropagation();
}

export interface IsolatedDismissControl {
  host: HTMLElement;
  showUndoState(onUndo: () => void): void;
  destroy(): void;
}

/**
 * Mounts the monochrome `[Surgical Shear] Dismiss` pill inside an isolated Shadow DOM host
 * so host site CSS resets cannot break layout, contrast, or hover-to-shear animations.
 */
export function createIsolatedDismissControl(
  doc: Document,
  onDismiss: () => void,
): IsolatedDismissControl {
  const host = doc.createElement("div");
  host.setAttribute("data-curate-controls", "true");
  applyAdaptiveThemeVars(host, detectDarkSurface(doc));

  // Block pointerdown/mousedown from bubbling into pressable Threads/Reddit wrappers
  host.addEventListener("pointerdown", stopHostEvent);
  host.addEventListener("mousedown", stopHostEvent);

  const shadow = host.attachShadow({ mode: "open" });

  const style = doc.createElement("style");
  style.textContent = SHADOW_CONTROL_CSS;
  shadow.appendChild(style);

  const container = doc.createElement("div");
  shadow.appendChild(container);

  const renderDismissButton = () => {
    container.innerHTML = "";
    const btn = doc.createElement("button");
    btn.type = "button";
    btn.className = "curate-dismiss-btn";
    btn.setAttribute("data-curate-dismiss", "true");
    btn.setAttribute("aria-label", "Dismiss this post with Curate");
    btn.title = "Dismiss with Curate and help learn what to filter";

    const logo = createCurateLogoElement(doc, 15);
    const label = doc.createElement("span");
    label.textContent = "Dismiss";

    btn.appendChild(logo);
    btn.appendChild(label);

    btn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      onDismiss();
    });

    container.appendChild(btn);
  };

  renderDismissButton();

  return {
    host,
    showUndoState(onUndo: () => void) {
      container.innerHTML = "";
      const bar = doc.createElement("div");
      bar.className = "curate-undo-bar";
      bar.setAttribute("role", "status");

      const text = doc.createElement("span");
      text.textContent = "Dismissed with Curate";

      const undoBtn = doc.createElement("button");
      undoBtn.type = "button";
      undoBtn.className = "curate-undo-btn";
      undoBtn.setAttribute("data-curate-undo", "true");
      undoBtn.textContent = "Undo";
      undoBtn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        onUndo();
      });

      bar.appendChild(text);
      bar.appendChild(undoBtn);
      container.appendChild(bar);
    },
    destroy() {
      host.remove();
    },
  };
}
