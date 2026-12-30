import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace } from "three";

export interface LabelLook { paper: string; ink: string }

/** A name that hangs over a place on the board, the same size on screen however far off it is. */
export class NameLabel extends Sprite {
  private readonly fullSize: { x: number; y: number };

  /** height: as a share of the window's height, near enough. */
  constructor(name: string, height: number, { paper, ink }: LabelLook) {
    const canvas = document.createElement("canvas");
    const pen = canvas.getContext("2d")!;
    const font = "600 44px system-ui, sans-serif";
    pen.font = font;
    canvas.width = Math.ceil(pen.measureText(name).width) + 36;
    canvas.height = 64;
    pen.font = font; // resizing a canvas resets it
    pen.fillStyle = paper;
    pen.beginPath();
    pen.roundRect(0, 0, canvas.width, canvas.height, 18);
    pen.fill();
    pen.fillStyle = ink;
    pen.textBaseline = "middle";
    pen.fillText(name, 18, 34);
    const picture = new CanvasTexture(canvas);
    picture.colorSpace = SRGBColorSpace;
    super(new SpriteMaterial({ map: picture, depthTest: false, sizeAttenuation: false }));
    this.fullSize = { x: (height * canvas.width) / canvas.height, y: height };
    this.renderOrder = 20;
    this.fit(1, 0);
  }

  /** scale: what keeps it the same size on screen. raised: metres to move it up the screen by, when seen from above. */
  fit(scale: number, raised: number): void {
    this.scale.set(this.fullSize.x * scale, this.fullSize.y * scale, 1);
    this.center.set(0.5, -raised / this.scale.y);
  }
}
