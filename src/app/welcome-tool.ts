// Live sizing tool on the welcome page (#442). It calls the app's own engine, so the
// page cannot show a strut, a rating, or a cut length that the app would not.
import { findStrutCombinations } from '@core/load/engine';
import { plateHeight, WEDGE_DEDUCTION, woodHeight } from '@core/load/plates';
import parts from './welcome-tool-parts.json';

export type ToolWood = '4x4' | '6x6';

// Index 2 is the 4:1 working load, the app default (SP_SAFETY_FACTOR_INDEX).
const SAFETY_FACTOR_INDEX = 2;
const TOP = plateHeight('swivel6');
const BOTTOM = plateHeight('rigid6');
const EIGHTHS = ['', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞'];

const floorEighth = (inches: number) => Math.floor(inches * 8) / 8;

export function inchText(inches: number): string {
  const eighths = Math.round(inches * 8);
  const whole = Math.floor(eighths / 8);
  const part = EIGHTHS[eighths % 8] ?? '';
  return `${whole || !part ? whole : ''}${part}″`;
}

export function sizeOpening(opening: number, wood: ToolWood) {
  const height = woodHeight(wood);
  // Null inventory = the whole Paratech catalog, the same as Quick Find.
  const fits = findStrutCombinations(opening, 0, SAFETY_FACTOR_INDEX, null, null, {
    header: height,
    sole: height,
    topPlate: TOP,
    bottomPlate: BOTTOM,
  });
  const exact = opening - 2 * height - TOP - BOTTOM;
  return {
    height,
    exact,
    required: floorEighth(exact),
    cut: Math.max(0, floorEighth(opening - 2 * height - WEDGE_DEDUCTION)),
    count: fits.length,
    best: fits[0],
  };
}

type Sized = ReturnType<typeof sizeOpening>;

/** Every text value the tool prints, keyed by its data-out name in welcome.html. */
export function toolText(opening: number, wood: ToolWood, r: Sized = sizeOpening(opening, wood)) {
  const b = r.best;
  return {
    opening: inchText(opening),
    wood: wood.replace('x', '×'),
    header: `−${inchText(r.height)}`,
    top: `−${TOP}″`,
    bottom: `−${BOTTOM}″`,
    footer: `−${inchText(r.height)}`,
    exact: `${Number(r.exact.toFixed(3))}″`,
    required: inchText(r.required),
    model: b ? b.strut.model : 'No strut fits',
    detail: b
      ? `${b.strut.system}${b.extensions.length ? ' with an extension' : ''}. Rated ${b.capacity.toLocaleString('en-US')} lb at this length. ${r.count} struts fit.${b.boundaryWarning ? ' Fully extended, zero margin.' : ''}`
      : 'Change the opening or the wood.',
    cut: inchText(r.cut),
  };
}

/** x, y, width and height of each rendered part, in inches. scene.py writes this file. */
export const PARTS = parts as unknown as Record<string, [number, number, number, number]>;
const TILT = Math.cos((6 * Math.PI) / 180); // the render camera looks down 6 degrees

const image = (name: string) => {
  const [x, y, w, h] = PARTS[name]!;
  return `<image data-part="${name}" href="/media/welcome/tool/${name}.webp" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
};
const images = (start: string) => Object.keys(PARTS).filter((n) => n.startsWith(start)).map(image).join('');

/** All parts stay loaded, so a change of strut or wood shows at once. One unit = one inch, footer top at y = 0. */
const PICTURE =
  '<svg role="img" preserveAspectRatio="xMidYMax slice"><defs>' +
  '<clipPath id="tool-clip"><rect x="-6" width="12"/></clipPath>' +
  '<linearGradient id="tool-shade" x2="0" y2="1"><stop stop-opacity=".62"/><stop offset="1" stop-opacity="0"/></linearGradient></defs>' +
  images('back') +
  '<g data-up><rect x="-70" y="-11" width="140" height="34" fill="url(#tool-shade)"/></g>' +
  images('sole') +
  `<g clip-path="url(#tool-clip)">${image('shaft')}</g>` +
  `<g data-up>${images('tube')}${images('head')}</g>` +
  '<path stroke="#f4efe4"/><rect class="tag" fill="#f4efe4"/>' +
  '<text class="num" text-anchor="middle" fill="#111"></text><text class="num" fill="#f4efe4"></text><text fill="#d9d5cb"></text></svg>';

/** The rendered parts that show for one result. */
export const partsFor = (wood: ToolWood, r: Sized) => [
  `back-${wood}`,
  `sole-${wood}`,
  `head-${wood}`,
  'shaft',
  `tube-${r.best?.strut.model.replace('LS ', '')}`,
];

function draw(dia: HTMLElement, opening: number, wood: ToolWood, r: Sized) {
  const svg = dia.querySelector('svg')!;
  const set = (el: Element, a: Record<string, string | number>) =>
    Object.entries(a).forEach(([k, v]) => el.setAttribute(k, String(v)));
  const on = partsFor(wood, r);
  svg.querySelectorAll<SVGElement>('[data-part]').forEach((p) => {
    p.style.visibility = on.includes(p.dataset.part!) ? 'visible' : 'hidden';
  });

  // The view moves back slowly as the opening grows: the strut stays large, and you still see it grow.
  const view = 78 + (opening - 48) * 0.75;
  const width = (view * dia.clientWidth) / dia.clientHeight || view * 0.75;
  set(svg, {
    viewBox: `${-width / 2} ${r.height + 7 - view} ${width} ${view}`,
    'aria-label': `Picture to scale: ${r.best?.strut.model ?? 'no'} strut at ${inchText(r.required)} between a ${wood.replace('x', '×')} header and footer in a ${inchText(opening)} opening`,
  });

  // The tube, its collar, the swivel base and the header go up together. The shaft stays on its base.
  const top = -(opening - 2 * r.height) * TILT;
  svg.querySelectorAll('[data-up]').forEach((g) => set(g, { transform: `translate(0 ${top})` }));
  const inTube = top + (r.best?.strut.collapsed ?? 0) / 2; // the shaft ends out of sight, inside the tube
  set(svg.querySelector('#tool-clip rect')!, { y: inTube, height: 2 - inTube });

  // Two measures: the opening on the left, the strut on the right.
  const t = view * 0.01;
  const mark = (x: number, a: number, b: number) => `M${x - t} ${a}h${2 * t}M${x - t} ${b}h${2 * t}M${x} ${a}V${b}`;
  const left = view * 0.07 - width / 2;
  const right = 5.2 + view * 0.012;
  const [a, b] = [top - r.height * TILT, r.height * TILT];
  const [c, d] = [top + TOP * TILT, -BOTTOM * TILT];
  set(svg.querySelector('path')!, { d: mark(left, a, b) + mark(right, c, d), 'stroke-width': view * 0.0026 });
  const size = view * 0.032;
  set(svg.querySelector('.tag')!, { x: left - size * 1.2, y: (a + b) / 2 - size * 0.8, width: size * 3.4, height: size * 1.6 });
  const put = (n: number, text: string, x: number, y: number, s: number) => {
    const el = svg.querySelectorAll('text')[n]!;
    set(el, { x, y, 'font-size': s });
    el.textContent = text;
  };
  put(0, inchText(opening), left + size * 0.5, (a + b) / 2 + size * 0.36, size);
  put(1, inchText(r.required), right + view * 0.02, (c + d) / 2, view * 0.052);
  put(2, r.best?.strut.model ?? '', right + view * 0.021, (c + d) / 2 + view * 0.034, view * 0.026);
}

export function initTool(root: HTMLElement): void {
  const range = root.querySelector<HTMLInputElement>('#tool-range');
  const output = root.querySelector<HTMLElement>('#tool-opening');
  const dia = root.querySelector<HTMLElement>('#tool-dia');
  if (!range || !output || !dia) return;
  dia.innerHTML = PICTURE;
  // With no signal the pictures do not load. Hide each one: the measures and numbers still work.
  dia.addEventListener('error', (e) => ((e.target as SVGElement).style.display = 'none'), true);
  let wood: ToolWood = '6x6';

  const render = () => {
    const opening = range.valueAsNumber;
    const r = sizeOpening(opening, wood);
    const text: Record<string, string> = toolText(opening, wood, r);
    output.textContent = inchText(opening);
    range.setAttribute('aria-valuetext', inchText(opening));
    root.querySelectorAll<HTMLElement>('[data-out]').forEach((el) => {
      const next = text[el.dataset.out ?? ''];
      // Unchanged text stays untouched so the live region does not repeat it.
      if (next !== undefined && el.textContent !== next) el.textContent = next;
    });
    draw(dia, opening, wood, r);
  };

  range.addEventListener('input', render);
  root.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) =>
    b.addEventListener('click', () => {
      range.valueAsNumber += Number(b.dataset.step); // the range clamps to its own min and max
      render();
    }),
  );
  const woods = root.querySelectorAll<HTMLButtonElement>('[data-wood]');
  woods.forEach((b) =>
    b.addEventListener('click', () => {
      wood = b.dataset.wood as ToolWood;
      woods.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      render();
    }),
  );
  addEventListener('resize', render);
  render();
}
