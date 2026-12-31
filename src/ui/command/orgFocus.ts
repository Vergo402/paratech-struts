import { offsetWithin } from './OrgConnectors';

/**
 * The x to center a too-wide chart on, in canvas px: one position, or by default the
 * Incident Commander with the command staff beside them (when both fit in `maxWidth`).
 */
export function orgFocusX(canvas: HTMLElement, id?: string | null, maxWidth = Infinity): number {
  const span = (el: HTMLElement) => {
    const { x } = offsetWithin(el, canvas);
    return { left: x, right: x + el.offsetWidth };
  };
  const target = id && canvas.querySelector<HTMLElement>(`[data-org-node="${id}"]`);
  if (target) {
    const { left, right } = span(target);
    return (left + right) / 2;
  }
  const root = canvas.querySelector<HTMLElement>('[data-org-node]');
  if (!root) return canvas.offsetWidth / 2;
  const staff = root.parentElement?.querySelector<HTMLElement>(':scope > .fs-org-staff');
  const { left, right } = span(root);
  const outer = staff ? span(staff).right : right;
  return (left + (outer - left <= maxWidth ? outer : right)) / 2;
}
