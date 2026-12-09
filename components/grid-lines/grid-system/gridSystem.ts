import type { GridLine, GridSystemParams, GridSystemTemplate } from "../data-model.ts";

type Axis = keyof GridSystemParams;

const line = (id: string, ordinate: number, bubble: GridLine["bubble"]): GridLine => ({
  id,
  ordinate,
  visible: true,
  bubble,
});

// A, B, ... Z, AA, AB, ...
function letters(index: number): string {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26))
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

// Same defaults as SAP2000: X labels at the end, Y at the start
const LABELS: Record<Axis, (i: number) => string> = {
  x: letters,
  y: (i) => `${i + 1}`,
  z: (i) => `Z${i + 1}`,
};
const BUBBLE: Record<Axis, GridLine["bubble"]> = {
  x: "end",
  y: "start",
  z: "end",
};

function generate(axis: Axis, count: number, spacing: number): GridLine[] {
  return Array.from({ length: count }, (_, i) =>
    line(LABELS[axis](i), i * spacing, BUBBLE[axis]),
  );
}

export const gridSystem: GridSystemTemplate = {
  name: "Grid System",
  defaultParams: {
    x: generate("x", 3, 5),
    y: generate("y", 3, 5),
    z: [line("Z1", 0, "end")],
  },
};
