/** A page that always fits its window, like an app's. */
export class FixedPage {
  /**
   * Keeps a pinch on a trackpad from magnifying the page, which pushes the panels out of sight. On the board
   * it still zooms the map. The browser's own zoom, with Ctrl or Cmd and + or -, is left alone.
   */
  static hold(): void {
    // Browsers report a pinch as the wheel turning with Ctrl held.
    addEventListener("wheel", (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
    // Safari has events of its own for it.
    for (const kind of ["gesturestart", "gesturechange"]) addEventListener(kind, (e) => e.preventDefault(), { passive: false });
  }
}
