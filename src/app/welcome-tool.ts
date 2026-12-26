// Live sizing tool on the welcome page (#442). It calls the app's own engine, so the
// page cannot show a strut, a rating, or a cut length that the app would not.
import { findStrutCombinations } from '@core/load/engine';
import { plateHeight, WEDGE_DEDUCTION, woodHeight } from '@core/load/plates';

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

/** Scale drawing: header, plates, strut and footer between the two slabs. */
function drawing(opening: number, wood: ToolWood, r: Sized): string {
  const k = 4.6; // drawing units per inch
  // Shaft and collar are gold: the real LongShore is anodized end to end.
  const rect = (x: number, y: number, w: number, h: number, fill: string) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
  const woodH = r.height * k;
  const length = r.exact * k;
  // Shaft out = strut length minus its collapsed length; a stub always shows.
  const shaft = Math.min(length * 0.34, Math.max(0, r.exact - (r.best?.adjCollapsed ?? r.exact)) * k + 26);
  const topY = 26 + woodH + TOP * k;
  const footY = topY + length + BOTTOM * k;
  const end = footY + woodH;
  let thread = '';
  for (let y = topY + 6; y < topY + shaft - 4; y += 5) thread += `M138 ${y}h24`;
  const name = wood.replace('x', '×');
  const label = (y: number, text: string) =>
    `<text class="wood-label" x="50" y="${y}" fill="#1b1206" font-size="14" font-weight="600">${text}</text>`;
  return (
    `<svg viewBox="0 0 300 ${end + 26}" role="img" aria-label="Scale drawing: a ${inchText(r.required)} strut between a ${name} header and footer in a ${inchText(opening)} opening">` +
    rect(20, 0, 260, 26, '#33393f') +
    rect(40, 26, 220, woodH, '#b98b55') +
    rect(116, 26 + woodH, 68, TOP * k, '#a9afb6') +
    rect(138, topY, 24, shaft + 8, '#c08c1c') +
    `<path d="${thread}" stroke="#7d5a0c"/>` +
    rect(136, topY + shaft, 28, length - shaft, '#d4a017') +
    rect(130, topY + shaft - 4, 40, 18, '#8f6a0c') +
    rect(116, topY + length, 68, BOTTOM * k, '#a9afb6') +
    rect(40, footY, 220, woodH, '#b98b55') +
    rect(20, end, 260, 26, '#33393f') +
    label(26 + woodH / 2 + 5, `${name} header`) +
    label(footY + woodH / 2 + 5, `${name} footer`) +
    `<text class="num" x="186" y="${topY + length * 0.62}" fill="#f2f1ee" font-size="22">${inchText(r.required)}</text></svg>`
  );
}

export function initTool(root: HTMLElement): void {
  const range = root.querySelector<HTMLInputElement>('#tool-range');
  const output = root.querySelector<HTMLElement>('#tool-opening');
  const dia = root.querySelector<HTMLElement>('#tool-dia');
  if (!range || !output || !dia) return;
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
    dia.innerHTML = drawing(opening, wood, r); // numbers and constants only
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
  render();
}
