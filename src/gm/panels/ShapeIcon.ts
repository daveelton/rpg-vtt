import type { RegionKind } from "../../regions/RuleSet.ts";

/** Small line drawings of the shapes, for their buttons. */
export class ShapeIcon {
  private static readonly LINES: Record<RegionKind | "more", string> = {
    sphere: '<circle cx="12" cy="12" r="8.5"/><ellipse cx="12" cy="12" rx="8.5" ry="3"/>',
    cone: '<path d="M3 12 19 4.5M3 12l16 7.5"/><ellipse cx="19" cy="12" rx="2.6" ry="7.5"/>',
    cube: '<path d="M12 3.5 20 8v8.5l-8 4.5-8-4.5V8zM4 8l8 4.5L20 8M12 12.5V21"/>',
    cylinder: '<ellipse cx="12" cy="5.5" rx="6.5" ry="2.5"/><path d="M5.5 5.5v13c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5v-13"/>',
    line: '<path d="M3.5 17.5 17.500 3.500l3 3L6.500 20.500z"/>',
    wall: '<path d="M3 8.500l7-3.500 4 5 7-3v9l-7 3-4-5-7 3.500zM10 5v9M14 10v9"/>',
    painted: '<path d="M4 4h5.300v5.300H4zM9.300 9.300h5.300v5.300H9.300zM9.300 4h5.300v5.300M14.600 14.600h5.300V20h-5.300zM9.300 14.600V20h5.300"/>',
    more: '<circle cx="6" cy="12" r="1.200"/><circle cx="12" cy="12" r="1.200"/><circle cx="18" cy="12" r="1.200"/>',
  };

  static make(name: RegionKind | "more"): SVGSVGElement {
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = ShapeIcon.LINES[name];
    return icon;
  }
}
