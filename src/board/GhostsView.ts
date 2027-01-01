import { Color, DoubleSide, Group, Mesh, MeshBasicMaterial, type Material, type MeshStandardMaterial, type Object3D, type Plane } from "three";

/**
 * Draws rooms that are out of view as see-through copies. The rooms themselves stay hidden, so that
 * nothing else takes them for rooms on show.
 */
export class GhostsView {
  readonly group = new Group();
  private static readonly OPACITY = 0.6;
  /** A glow, or brown timber would be lost against brown ground. */
  private static readonly GLOW = new Color("#3f6f96");
  /** After all else that can be seen through, such as the squares, so that none of it is lost behind a ghost. */
  private static readonly ORDER = 10;
  /** Made when first wanted. */
  private readonly ghosts = new Map<Object3D, { copy: Mesh; of: Mesh }[]>();

  /** cut: hides whatever is above it, if it is anywhere. */
  show(models: readonly Object3D[], cut: Plane): void {
    for (const model of models) if (!this.ghosts.has(model)) this.ghosts.set(model, this.copy(model));
    const planes = Number.isFinite(cut.constant) ? [cut] : null;
    for (const [model, parts] of this.ghosts) {
      const isShown = models.includes(model);
      for (const { copy, of } of parts) {
        copy.visible = isShown;
        if (!isShown) continue;
        of.updateWorldMatrix(true, false);
        copy.matrix.copy(of.matrixWorld); // a door may have swung since
        for (const material of [copy.material].flat()) material.clippingPlanes = planes;
      }
    }
  }

  clear(): void {
    for (const { copy } of [...this.ghosts.values()].flat()) for (const material of [copy.material].flat()) material.dispose();
    this.ghosts.clear();
    this.group.clear();
  }

  /** Each part twice: first only its depth, so that just the nearest surface shows and not everything inside and behind it. */
  private copy(model: Object3D): { copy: Mesh; of: Mesh }[] {
    const parts: { copy: Mesh; of: Mesh }[] = [];
    const add = (of: Mesh, order: number, change: (material: Material) => Material) => {
      const copy = of.clone(false);
      copy.material = Array.isArray(of.material) ? of.material.map(change) : change(of.material);
      copy.matrixAutoUpdate = false;
      copy.layers.set(0); // not among the heights that ledges are found from
      copy.renderOrder = GhostsView.ORDER + order;
      this.group.add(copy);
      parts.push({ copy, of });
    };
    model.traverse((node) => {
      if (!(node as Mesh).isMesh) return;
      add(node as Mesh, 0, () => new MeshBasicMaterial({ colorWrite: false, transparent: true, side: DoubleSide }));
      add(node as Mesh, 1, (material) => GhostsView.faded(material));
    });
    return parts;
  }

  private static faded(material: Material): Material {
    const faded = Object.assign(material.clone(), { transparent: true, opacity: material.opacity * GhostsView.OPACITY, side: DoubleSide });
    const { emissive, emissiveMap } = faded as Material as MeshStandardMaterial;
    if (emissive && !emissiveMap) emissive.add(GhostsView.GLOW);
    return faded;
  }
}
