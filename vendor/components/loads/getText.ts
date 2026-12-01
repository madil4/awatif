// Duplicated from awatif/ui/viewer/text/getText.ts to keep @awatif/components self-contained.
// If you update one, update the other.
import * as THREE from "three";

const textureCache = new Map<string, THREE.CanvasTexture>();

export function getText(
  text: string,
  position: [number, number, number],
  color: string = "#ffffff",
  size: number = 0.3,
  options: {
    backgroundColor?: string;
    borderRadius?: number;
    padding?: number;
  } = {}
): THREE.Sprite {
  const { backgroundColor, borderRadius = 20, padding = 20 } = options;

  const fontSize = 48;
  const lineHeight = fontSize * 1.2;
  const lines = text.split("\n");

  const cacheKey = `${text}|${color}|${backgroundColor}|${borderRadius}|${padding}`;

  let texture = textureCache.get(cacheKey);

  if (!texture) {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d")!;

    context.font = `bold ${fontSize}px Inter, system-ui, -apple-system, sans-serif`;

    const textWidth = Math.max(
      ...lines.map((line) => context.measureText(line).width),
    );
    const textHeight = fontSize + (lines.length - 1) * lineHeight;

    canvas.width = textWidth + padding * 2;
    canvas.height = textHeight + padding * 2;

    context.clearRect(0, 0, canvas.width, canvas.height);

    if (backgroundColor) {
      context.fillStyle = backgroundColor;
      context.strokeStyle = "rgba(255, 255, 255, 0.1)";
      context.lineWidth = 2;

      const x = 2;
      const y = 2;
      const w = canvas.width - 4;
      const h = canvas.height - 4;
      const r = borderRadius;

      context.beginPath();
      context.moveTo(x + r, y);
      context.lineTo(x + w - r, y);
      context.quadraticCurveTo(x + w, y, x + w, y + r);
      context.lineTo(x + w, y + h - r);
      context.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      context.lineTo(x + r, y + h);
      context.quadraticCurveTo(x, y + h, x, y + h - r);
      context.lineTo(x, y + r);
      context.quadraticCurveTo(x, y, x + r, y);
      context.closePath();

      context.fill();
      context.stroke();
    }

    context.font = `bold ${fontSize}px Inter, system-ui, -apple-system, sans-serif`;
    context.fillStyle = color;
    context.textAlign = "center";
    context.textBaseline = "middle";

    lines.forEach((line, index) => {
      context.fillText(
        line,
        canvas.width / 2,
        padding + fontSize / 2 + index * lineHeight,
      );
    });

    texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    texture.minFilter = THREE.LinearFilter;

    textureCache.set(cacheKey, texture);
  }

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
  });

  const sprite = new THREE.Sprite(material);
  sprite.position.set(position[0], position[1], position[2]);

  // Scale so `size` is the height of a single line, letting a multi-line label
  // grow proportionally instead of being squashed into `size`
  const unitsPerPixel = size / (fontSize + padding * 2);
  sprite.scale.set(
    texture.image.width * unitsPerPixel,
    texture.image.height * unitsPerPixel,
    1,
  );

  sprite.renderOrder = 100;

  return sprite;
}

export function clearTextCache(): void {
  textureCache.forEach((texture) => texture.dispose());
  textureCache.clear();
}
