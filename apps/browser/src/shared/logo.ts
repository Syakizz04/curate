/**
 * Clean geometric Curate mark: a rounded shield/tile framing a minimalist
 * filter funnel + focus spark, designed to render sharply at 14px–128px.
 */
export const CURATE_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" aria-hidden="true">
  <rect x="1.5" y="1.5" width="21" height="21" rx="6" fill="url(#curate-grad)" />
  <path d="M6.5 7.5H17.5L13.5 12.2V16.8L10.5 15.3V12.2L6.5 7.5Z" fill="#ffffff" />
  <circle cx="17.2" cy="16.2" r="2.1" fill="#38bdf8" />
  <defs>
    <linearGradient id="curate-grad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
      <stop stop-color="#3b82f6" />
      <stop offset="1" stop-color="#6366f1" />
    </linearGradient>
  </defs>
</svg>`;

export function createCurateLogoElement(doc: Document, size = 14): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("aria-hidden", "true");
  svg.style.display = "block";
  svg.style.flexShrink = "0";

  const rect = doc.createElementNS(ns, "rect");
  rect.setAttribute("x", "1.5");
  rect.setAttribute("y", "1.5");
  rect.setAttribute("width", "21");
  rect.setAttribute("height", "21");
  rect.setAttribute("rx", "6");
  rect.setAttribute("fill", "#3b82f6");

  const funnel = doc.createElementNS(ns, "path");
  funnel.setAttribute("d", "M6.5 7.5H17.5L13.5 12.2V16.8L10.5 15.3V12.2L6.5 7.5Z");
  funnel.setAttribute("fill", "#ffffff");

  const dot = doc.createElementNS(ns, "circle");
  dot.setAttribute("cx", "17.2");
  dot.setAttribute("cy", "16.2");
  dot.setAttribute("r", "2.1");
  dot.setAttribute("fill", "#38bdf8");

  svg.appendChild(rect);
  svg.appendChild(funnel);
  svg.appendChild(dot);
  return svg;
}
