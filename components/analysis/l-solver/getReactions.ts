import type { Mesh } from "../../../data-model.ts";

export function getReactions(
  nodes: Mesh["nodes"]["val"],
  elements: Mesh["elements"]["val"],
  internalForces: Mesh["internalForces"]["val"],
  loads: Mesh["loads"]["val"],
  supports: Mesh["supports"]["val"],
): Mesh["reactions"]["val"] {
  if (!nodes?.length) return [];

  const globalForces = Array.from(
    { length: nodes.length },
    (): [number, number, number, number, number, number] => [0, 0, 0, 0, 0, 0],
  );

  elements?.forEach((element, elementIndex) => {
    const forces = internalForces.get(elementIndex);
    if (!forces) return;

    const [startNode, endNode] = element;
    const lambda = getRotationMatrix(nodes[startNode], nodes[endNode]); // 3x3 global → local

    // Reconstruct the 12-DOF local nodal-force vector. Stored transverse shear
    // and bending use the opposite sign from the solver's nodal actions
    // (sagging section moment is negative), so invert them here.
    const fLocal = [
      forces.N[0],
      -forces.Vy[0],
      -forces.Vz[0],
      forces.Mx[0],
      -forces.My[0],
      -forces.Mz[0],
      -forces.N[1],
      forces.Vy[1],
      forces.Vz[1],
      -forces.Mx[1],
      forces.My[1],
      forces.Mz[1],
    ];

    // Rotate each 3-component force/moment block from local → global via lambda^T
    for (let block = 0; block < 4; block++) {
      const target = block < 2 ? globalForces[startNode] : globalForces[endNode];
      const dstOff = (block % 2) * 3;
      const srcOff = block * 3;
      for (let i = 0; i < 3; i++) {
        target[dstOff + i] +=
          lambda[0][i] * fLocal[srcOff] +
          lambda[1][i] * fLocal[srcOff + 1] +
          lambda[2][i] * fLocal[srcOff + 2];
      }
    }
  });

  // Reaction = element forces at node - applied load, only at restrained DOFs
  return globalForces.map((forces, nodeIndex) => {
    const support = supports?.get(nodeIndex);
    const load = loads?.get(nodeIndex);

    return [
      reactionDof(support?.[0], forces[0], load?.[0]),
      reactionDof(support?.[1], forces[1], load?.[1]),
      reactionDof(support?.[2], forces[2], load?.[2]),
      reactionDof(support?.[3], forces[3], load?.[3]),
      reactionDof(support?.[4], forces[4], load?.[4]),
      reactionDof(support?.[5], forces[5], load?.[5]),
    ] as [number, number, number, number, number, number];
  });
}

// 3x3 global-to-local direction-cosine matrix for a 3D frame element
function getRotationMatrix(start: number[], end: number[]): number[][] {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const dz = end[2] - start[2];
  const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const l = dx / length;
  const m = dy / length;
  const n = dz / length;

  if (n === 1) {
    return [
      [0, 0, 1],
      [0, 1, 0],
      [-1, 0, 0],
    ];
  }
  if (n === -1) {
    return [
      [0, 0, -1],
      [0, 1, 0],
      [1, 0, 0],
    ];
  }
  const D = Math.sqrt(l * l + m * m);
  return [
    [l, m, n],
    [-m / D, l / D, 0],
    [(-l * n) / D, (-m * n) / D, D],
  ];
}

function reactionDof(
  isRestrained: boolean | undefined,
  elementForce: number,
  appliedLoad = 0,
): number {
  if (!isRestrained) return 0;
  const value = elementForce - appliedLoad;
  return Math.abs(value) < 1e-9 ? 0 : value;
}
