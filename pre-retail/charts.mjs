// Pre-retail phone charts: drawn at the host's real pixel width so labels stay
// legible, with a tap/drag/arrow-key readout instead of tiny static labels.
const NS = "http://www.w3.org/2000/svg";
const euro = value => Math.round(value).toLocaleString("fi-FI") + " €";

function svg(tag, attrs = {}, text) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  if (text !== undefined) node.textContent = text;
  return node;
}

function niceStep(span) {
  const raw = span / 4, power = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 2.5, 5, 10].map(f => f * power).find(step => step >= raw) ?? raw;
}

function axisLabel(value, step) {
  const clean = Math.abs(value) < Math.abs(step) / 1e6 ? 0 : value; // never print "−0"
  if (Math.abs(step) >= 1000) return (clean / 1000).toLocaleString("fi-FI", {maximumFractionDigits: 1}) + "k";
  return clean.toLocaleString("fi-FI", {maximumFractionDigits: step < 1 ? 2 : 0});
}

/**
 * Draw a 0–52 weekend chart into `host`.
 * options: {series:[{n,...}], lines:[{key,label,color,dashed}], title, xLabel,
 *   choice:n|null, markers:[{n,label,color}], zeroLine:boolean,
 *   format:value=>string, describe:point=>string}
 */
export function weekendChart(host, options) {
  const state = {...options, picked: options.choice ?? 0};
  host.classList.add("retail-chart");
  host.replaceChildren();
  const readout = document.createElement("p");
  readout.className = "retail-chart-readout";
  readout.setAttribute("aria-live", "polite");
  const figure = document.createElement("div");
  figure.className = "retail-chart-figure";
  const legend = document.createElement("ul");
  legend.className = "retail-chart-legend";
  for (const line of state.lines) {
    const item = document.createElement("li");
    item.style.setProperty("--line", line.color);
    item.dataset.dashed = line.dashed ? "true" : "false";
    item.textContent = line.label;
    legend.append(item);
  }
  host.append(readout, figure, legend);

  const format = state.format ?? euro;
  const describe = point => state.describe?.(point) ??
    `${point.n} työviikonloppua: ` + state.lines
      .filter(line => Number.isFinite(point[line.key]))
      .map(line => `${line.label} ${format(point[line.key])}`).join(" · ");

  function draw() {
    const width = Math.max(260, Math.round(figure.clientWidth || host.clientWidth || 320));
    const height = Math.round(Math.min(300, Math.max(210, width * 0.64)));
    const pad = {l: 46, r: 12, t: 12, b: 34};
    const values = state.series.flatMap(point => state.lines.map(line => point[line.key]))
      .filter(Number.isFinite);
    if (state.zeroLine) values.push(0);
    if (!values.length) { figure.replaceChildren(); readout.textContent = "Ei laskettavia arvoja."; return; }
    let lo = Math.min(...values), hi = Math.max(...values);
    if (hi === lo) { hi += 1; lo -= 1; }
    const step = niceStep(hi - lo);
    lo = Math.floor(lo / step) * step;
    hi = Math.ceil(hi / step) * step;
    const x = n => pad.l + n / 52 * (width - pad.l - pad.r);
    const y = v => pad.t + (hi - v) / (hi - lo) * (height - pad.t - pad.b);
    const root = svg("svg", {
      viewBox: `0 0 ${width} ${height}`, width, height, role: "img", tabindex: 0,
      "aria-label": state.title + ". Napauta tai käytä nuolinäppäimiä nähdäksesi arvot."
    });
    for (let v = lo; v <= hi + step / 2; v += step) {
      root.append(svg("line", {class: "grid", x1: pad.l, x2: width - pad.r, y1: y(v), y2: y(v)}));
      root.append(svg("text", {x: pad.l - 6, y: y(v) + 4, "text-anchor": "end"}, axisLabel(v, step)));
    }
    if (state.zeroLine && lo < 0 && hi > 0) {
      root.append(svg("line", {class: "zero", x1: pad.l, x2: width - pad.r, y1: y(0), y2: y(0)}));
    }
    for (const n of [0, 13, 26, 39, 52]) {
      root.append(svg("text", {x: x(n), y: height - 18, "text-anchor": "middle"}, n));
    }
    root.append(svg("text", {x: (pad.l + width - pad.r) / 2, y: height - 3, "text-anchor": "middle", class: "axis-title"},
      state.xLabel ?? "Työviikonloppuja vuodessa"));
    for (const marker of state.markers ?? []) {
      if (!Number.isInteger(marker.n) || marker.n < 0 || marker.n > 52) continue;
      root.append(svg("line", {class: "limit", x1: x(marker.n), x2: x(marker.n), y1: pad.t, y2: height - pad.b, stroke: marker.color}));
      root.append(svg("text", {class: "limit-label", x: x(marker.n) + 3, y: pad.t + 10, fill: marker.color}, marker.label));
    }
    for (const line of state.lines) {
      const points = state.series.filter(point => Number.isFinite(point[line.key]))
        .map(point => `${x(point.n).toFixed(1)},${y(point[line.key]).toFixed(1)}`);
      if (points.length < 2) continue;
      root.append(svg("polyline", {class: "line", points: points.join(" "), stroke: line.color,
        ...(line.dashed ? {"stroke-dasharray": "6 5"} : {})}));
    }
    const guide = svg("line", {class: "guide", y1: pad.t, y2: height - pad.b});
    const dots = svg("g");
    root.append(guide, dots);
    if (Number.isInteger(state.choice)) {
      root.append(svg("text", {class: "choice-label", x: x(state.choice), y: height - pad.b - 4, "text-anchor": "middle"}, "oma"));
    }
    function pick(n) {
      state.picked = Math.max(0, Math.min(52, n));
      const point = state.series.find(item => item.n === state.picked);
      guide.setAttribute("x1", x(state.picked));
      guide.setAttribute("x2", x(state.picked));
      dots.replaceChildren();
      if (!point) return;
      for (const line of state.lines) {
        if (!Number.isFinite(point[line.key])) continue;
        dots.append(svg("circle", {cx: x(point.n), cy: y(point[line.key]), r: 5, fill: line.color}));
      }
      readout.textContent = describe(point);
      readout.classList.toggle("is-choice", state.picked === state.choice);
    }
    const fromEvent = event => {
      const box = root.getBoundingClientRect();
      const px = (event.clientX - box.left) * width / box.width;
      return Math.round((px - pad.l) / (width - pad.l - pad.r) * 52);
    };
    root.addEventListener("pointerdown", event => { root.setPointerCapture?.(event.pointerId); pick(fromEvent(event)); });
    root.addEventListener("pointermove", event => { if (event.buttons || event.pointerType === "mouse") pick(fromEvent(event)); });
    root.addEventListener("keydown", event => {
      const delta = {ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1, PageDown: -5, PageUp: 5}[event.key];
      if (event.key === "Home") pick(0);
      else if (event.key === "End") pick(52);
      else if (delta) pick(state.picked + delta);
      else return;
      event.preventDefault();
    });
    figure.replaceChildren(root);
    pick(state.picked);
  }
  draw();
  if (!host._retailResize && "ResizeObserver" in window) {
    let last = 0;
    host._retailResize = new ResizeObserver(() => {
      // Measure the live figure: a redraw from a new call replaces the old one.
      const width = Math.round(host._retailFigure?.clientWidth || 0);
      if (width && width !== last) { last = width; host._retailRedraw?.(); }
    });
    host._retailResize.observe(host);
  }
  host._retailFigure = figure;
  host._retailRedraw = draw;
  return {pick: n => { state.picked = n; draw(); }};
}

export const chartCss = `
.retail-chart{margin:8px 0 0;min-width:0}
.retail-chart-figure{width:100%;min-width:0;touch-action:pan-y}
.retail-chart svg{display:block;width:100%;height:auto;cursor:crosshair;user-select:none;-webkit-user-select:none}
.retail-chart svg:focus-visible{outline:2px solid #9bc8ff;outline-offset:2px;border-radius:6px}
.retail-chart text{fill:#c5c6cb;font:12px system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-variant-numeric:tabular-nums}
.retail-chart .axis-title{font-size:11px}
.retail-chart .grid{stroke:#34363d;stroke-width:1}
.retail-chart .zero{stroke:#c5c6cb;stroke-width:1.2;stroke-dasharray:5 4}
.retail-chart .line{fill:none;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
.retail-chart .limit{stroke-width:1.4;stroke-dasharray:3 4;opacity:.85}
.retail-chart .limit-label{font-size:11px;font-weight:700}
.retail-chart .guide{stroke:#fafafa;stroke-width:1;opacity:.55}
.retail-chart circle{stroke:#09090b;stroke-width:2}
.retail-chart .choice-label{font-size:10px;fill:#fafafa;opacity:.7}
.retail-chart-readout{margin:0 0 4px;min-height:2.6em;font-size:.86rem;line-height:1.3;color:#fafafa;font-variant-numeric:tabular-nums}
.retail-chart-readout.is-choice::after{content:" (oma valinta)";color:#c5c6cb}
.retail-chart-legend{display:flex;flex-wrap:wrap;gap:4px 14px;margin:6px 0 0;padding:0;list-style:none;font-size:.8rem;color:#c5c6cb}
.retail-chart-legend li{display:flex;align-items:center;gap:6px}
.retail-chart-legend li::before{content:"";width:18px;height:0;border-top:3px solid var(--line)}
.retail-chart-legend li[data-dashed="true"]::before{border-top-style:dashed}
`;
