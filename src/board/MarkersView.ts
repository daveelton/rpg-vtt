import { Group, type Object3D } from "three";
import type { Marker } from "../scene/Marker.ts";
import type { BoardView } from "./BoardView.ts";
import { NameLabel } from "./NameLabel.ts";
import { WalkLine } from "./WalkLine.ts";

/** Shows the map's suggestions for tokens, and where the players start, as names that can be clicked. */
export class MarkersView {
  readonly group = new Group();
  private readonly labels = new Map<Marker, NameLabel>();

  constructor(markers: readonly Marker[], board: BoardView) {
    for (const marker of markers) {
      const label = new NameLabel(marker.isStart ? `${marker.name} start here` : `+ ${marker.name}`, 0.014, { paper: "#ffffffd0", ink: "#51636c" });
      const { x, y } = marker.square.spot;
      label.position.set(x, y, WalkLine.heightOn(marker.square, x, y) + 0.6);
      label.userData.marker = marker;
      this.labels.set(marker, label);
      this.group.add(label);
    }
    board.watchZoom((scale) => { for (const label of this.labels.values()) label.fit(scale, 0); });
  }

  filter(isShown: (marker: Marker) => boolean): void {
    for (const [marker, label] of this.labels) label.visible = isShown(marker);
  }

  /** The names to point at. */
  get targets(): Object3D[] {
    return this.group.children.filter((label) => label.visible);
  }
}
