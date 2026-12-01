import { beforeAll, describe, test, expect } from "vitest";
import type { Mesh } from "../../data-model";
import {
  getPositionsAndForcesCpp,
  initPositionsAndForcesCpp,
} from "./getPositionsAndForcesCpp";

describe("getPositionsAndForcesCpp", () => {
  const genericMemberProps = {
    elasticity: 32_836_000, // kN/m² (32836 MPa × 1e3)
    area: 0.0625, // m² (625 cm² / 1e4)
    momentInertiaZ: 0.00032552,
    momentInertiaY: 0.00032552, // m⁴ (32552 cm⁴ / 1e8)
    shearModulus: 0,
    torsionalConstant: 0,
  };

  beforeAll(async () => {
    await initPositionsAndForcesCpp();
  });

  test("1- Cantilever column: single vertical member with horizontal tip load", () => {
    const nodes: Mesh["nodes"]["val"] = [
      [0, 0, 0],
      [0, 0, 3],
    ];
    const elements: Mesh["elements"]["val"] = [[0, 1]];
    const supports: Mesh["supports"]["val"] = new Map([
      [0, [true, true, true, true, true, true]],
    ]);
    const loads: Mesh["loads"]["val"] = new Map([
      [1, [10, 0, -2000, 0, 0, 0]],
    ]);
    const elementsProps: Mesh["elementsProps"]["val"] = new Map(
      elements.map((_, i) => [i, { ...genericMemberProps }]),
    );

    const { positions, internalForces } = getPositionsAndForcesCpp(
      nodes,
      elements,
      loads,
      supports,
      elementsProps,
    );

    expect(positions.length).toBe(nodes.length * 3);
    expect(positions[0]).toBeCloseTo(0);
    expect(positions[1]).toBeCloseTo(0);
    expect(positions[2]).toBeCloseTo(0);
    expect(positions[3]).toBeCloseTo(0.008420048355177607);
    expect(positions[4]).toBeCloseTo(0);
    expect(positions[5]).toBeCloseTo(2.997076379583384);

    const f0 = internalForces.get(0)!;
    expect(f0.N[0]).toBeCloseTo(2000);
    expect(f0.N[1]).toBeCloseTo(2000);
    expect(f0.Vy[0]).toBeCloseTo(0);
    expect(f0.Vy[1]).toBeCloseTo(0);
    expect(f0.Vz[0]).toBeCloseTo(-10); // flipped section-shear convention
    expect(f0.Vz[1]).toBeCloseTo(-10);
    expect(f0.Mx[0]).toBeCloseTo(0);
    expect(f0.Mx[1]).toBeCloseTo(0);
    expect(f0.My[0]).toBeCloseTo(30); // flipped section-moment convention
    expect(f0.My[1]).toBeCloseTo(0);
    expect(f0.Mz[0]).toBeCloseTo(0);
    expect(f0.Mz[1]).toBeCloseTo(0);
  });

  test("2- Portal frame: pin and roller supports with horizontal and vertical loads", () => {
    const nodes: Mesh["nodes"]["val"] = [
      [0, 0, 0],
      [0, 0, 4],
      [6, 0, 4],
      [6, 0, 0],
    ];
    const elements: Mesh["elements"]["val"] = [
      [0, 1],
      [1, 2],
      [2, 3],
    ];
    const supports: Mesh["supports"]["val"] = new Map([
      [0, [true, true, true, false, false, false]],
      [3, [false, true, true, false, false, false]],
    ]);
    const loads: Mesh["loads"]["val"] = new Map([
      [1, [10, 0, -500, 0, 0, 0]],
    ]);
    const elementsProps: Mesh["elementsProps"]["val"] = new Map(
      elements.map((_, i) => [i, { ...genericMemberProps }]),
    );

    const { positions, internalForces } = getPositionsAndForcesCpp(
      nodes,
      elements,
      loads,
      supports,
      elementsProps,
    );

    expect(positions.length).toBe(nodes.length * 3);
    expect(positions[0]).toBeCloseTo(0);
    expect(positions[1]).toBeCloseTo(0);
    expect(positions[2]).toBeCloseTo(0);
    expect(positions[3]).toBeCloseTo(0.049264214577594834);
    expect(positions[4]).toBeCloseTo(0);
    expect(positions[5]).toBeCloseTo(3.9990384537296464);
    expect(positions[6]).toBeCloseTo(6.049264214577595);
    expect(positions[7]).toBeCloseTo(0);
    expect(positions[8]).toBeCloseTo(3.9999870061314815);
    expect(positions[9]).toBeCloseTo(6.064865557699131);
    expect(positions[10]).toBeCloseTo(0);
    expect(positions[11]).toBeCloseTo(0);

    const f0 = internalForces.get(0)!;
    expect(f0.N[0]).toBeCloseTo(493.3333333333349);
    expect(f0.N[1]).toBeCloseTo(493.3333333333349);
    expect(f0.Vz[0]).toBeCloseTo(-9.999999999997627);
    expect(f0.Vz[1]).toBeCloseTo(-9.999999999997627);
    expect(f0.My[0]).toBeCloseTo(0);
    expect(f0.My[1]).toBeCloseTo(-39.99999999999049);

    const f1 = internalForces.get(1)!;
    expect(f1.N[0]).toBeCloseTo(0);
    expect(f1.N[1]).toBeCloseTo(0);
    expect(f1.Vz[0]).toBeCloseTo(6.666666666665087);
    expect(f1.Vz[1]).toBeCloseTo(6.666666666665087);
    expect(f1.My[0]).toBeCloseTo(-39.999999999990514);
    expect(f1.My[1]).toBeCloseTo(0);

    const f2 = internalForces.get(2)!;
    expect(f2.N[0]).toBeCloseTo(6.6666666666650825);
    expect(f2.N[1]).toBeCloseTo(6.6666666666650825);
    expect(f2.Vz[0]).toBeCloseTo(0);
    expect(f2.Vz[1]).toBeCloseTo(0);
    expect(f2.My[0]).toBeCloseTo(0);
    expect(f2.My[1]).toBeCloseTo(0);
  });

  test("3- 2-story frame: fixed supports with releases on beams", () => {
    const nodes: Mesh["nodes"]["val"] = [
      [0, 0, 0],
      [6, 0, 0],
      [0, 0, 4],
      [6, 0, 4],
      [0, 0, 8],
      [6, 0, 8],
    ];
    const elements: Mesh["elements"]["val"] = [
      [0, 2],
      [1, 3],
      [2, 3],
      [2, 4],
      [3, 5],
      [4, 5],
    ];
    const supports: Mesh["supports"]["val"] = new Map([
      [0, [true, true, true, true, true, true]],
      [1, [true, true, true, true, true, true]],
    ]);
    const loads: Mesh["loads"]["val"] = new Map([
      [2, [10, 0, -500, 0, 0, 0]],
      [4, [10, 0, -500, 0, 0, 0]],
    ]);
    const elementsProps: Mesh["elementsProps"]["val"] = new Map(
      elements.map((_, i) => [i, { ...genericMemberProps }]),
    );
    const releases: Mesh["releases"]["val"] = new Map([
      [2, [true, true, true, true]],
      [5, [false, false, true, true]],
    ]);

    const { positions, internalForces } = getPositionsAndForcesCpp(
      nodes,
      elements,
      loads,
      supports,
      elementsProps,
      releases,
    );

    expect(positions.length).toBe(nodes.length * 3);
    expect(positions[0]).toBeCloseTo(0);
    expect(positions[1]).toBeCloseTo(0);
    expect(positions[2]).toBeCloseTo(0);
    expect(positions[3]).toBeCloseTo(6);
    expect(positions[4]).toBeCloseTo(0);
    expect(positions[5]).toBeCloseTo(0);
    expect(positions[6]).toBeCloseTo(0.023267154105259393);
    expect(positions[7]).toBeCloseTo(0);
    expect(positions[8]).toBeCloseTo(3.9980610563981953);
    expect(positions[9]).toBeCloseTo(6.023233100725922);
    expect(positions[10]).toBeCloseTo(0);
    expect(positions[11]).toBeCloseTo(3.999989863324061);
    expect(positions[12]).toBeCloseTo(0.05807289754970511);
    expect(positions[13]).toBeCloseTo(0);
    expect(positions[14]).toBeCloseTo(7.997096652935262);
    expect(positions[15]).toBeCloseTo(6.058072905791333);
    expect(positions[16]).toBeCloseTo(0);
    expect(positions[17]).toBeCloseTo(7.999979726648122);

    const beam1 = internalForces.get(2)!;
    expect(beam1.My[0]).toBeCloseTo(0);
    expect(beam1.Mz[0]).toBeCloseTo(0);
    expect(beam1.My[1]).toBeCloseTo(0);
    expect(beam1.Mz[1]).toBeCloseTo(0);

    const roofBeam = internalForces.get(5)!;
    expect(roofBeam.My[1]).toBeCloseTo(0);
    expect(roofBeam.Mz[1]).toBeCloseTo(0);

    const f0 = internalForces.get(0)!;
    expect(f0.N[0]).toBeCloseTo(994.7992517009686);
    expect(f0.Vz[0]).toBeCloseTo(-8.35514435598531);
    expect(f0.My[0]).toBeCloseTo(42.22736355047718);
    expect(f0.My[1]).toBeCloseTo(8.80678612653594);

    const f1 = internalForces.get(1)!;
    expect(f1.N[0]).toBeCloseTo(5.200748299031218);
    expect(f1.Vz[0]).toBeCloseTo(-11.64485564401214);
    expect(f1.My[0]).toBeCloseTo(46.568146655322266);
    expect(f1.My[1]).toBeCloseTo(-0.011275920726276922);

    const f3 = internalForces.get(3)!;
    expect(f3.N[0]).toBeCloseTo(494.7992517009686);
    expect(f3.Vz[0]).toBeCloseTo(-10.002818980180823);
    expect(f3.My[0]).toBeCloseTo(8.806786126535933);
    expect(f3.My[1]).toBeCloseTo(-31.204489794187324);

    const f4 = internalForces.get(4)!;
    expect(f4.N[0]).toBeCloseTo(5.200748299031218);
    expect(f4.Vz[0]).toBeCloseTo(0.0028189801815585724);
    expect(f4.My[0]).toBeCloseTo(-0.011275920726291133);
    expect(f4.My[1]).toBeCloseTo(0);

    expect(roofBeam.N[0]).toBeCloseTo(-0.0028189801814733073);
    expect(roofBeam.Vz[0]).toBeCloseTo(5.200748299031219);
    expect(roofBeam.My[0]).toBeCloseTo(-31.20448979418731);
    expect(roofBeam.My[1]).toBeCloseTo(0);
  });

  test("4- 3D portal frame: out-of-plane bending and torsion", () => {
    // Same geometry as case 2 but both bases fixed and 3D loads applied at top-left node:
    // Fy=10 kN (out-of-plane), Fz=-500 kN (axial compression), Mx=20 kN·m (torsion).
    // Section properties match a 0.25 m × 0.25 m square (physical values):
    //   A = a², I = a⁴/12, J = 0.140577 a⁴, G = E / (2(1+ν)) with ν = 0.2
    const props3D = {
      elasticity: 32_836_000,
      area: 0.0625,
      momentInertiaZ: 0.00032552,
      momentInertiaY: 0.0003255208333333333,
      shearModulus: 13_681_666.666666666,
      torsionalConstant: 0.000549128125,
    };

    const nodes: Mesh["nodes"]["val"] = [
      [0, 0, 0],
      [0, 0, 4],
      [6, 0, 4],
      [6, 0, 0],
    ];
    const elements: Mesh["elements"]["val"] = [
      [0, 1],
      [1, 2],
      [2, 3],
    ];
    const supports: Mesh["supports"]["val"] = new Map([
      [0, [true, true, true, true, true, true]],
      [3, [true, true, true, true, true, true]],
    ]);
    const loads: Mesh["loads"]["val"] = new Map([
      [1, [0, 10, -500, 20, 0, 0]],
    ]);
    const elementsProps: Mesh["elementsProps"]["val"] = new Map(
      elements.map((_, i) => [i, { ...props3D }]),
    );

    const { positions, internalForces } = getPositionsAndForcesCpp(
      nodes,
      elements,
      loads,
      supports,
      elementsProps,
    );

    expect(positions.length).toBe(nodes.length * 3);
    expect(positions[0]).toBeCloseTo(0);
    expect(positions[1]).toBeCloseTo(0);
    expect(positions[2]).toBeCloseTo(0);
    expect(positions[3]).toBeCloseTo(-0.0002597571124434302);
    expect(positions[4]).toBeCloseTo(0.004530214794008334);
    expect(positions[5]).toBeCloseTo(3.9990256853447326);
    expect(positions[6]).toBeCloseTo(5.999740242887556);
    expect(positions[7]).toBeCloseTo(0.00045944349054136054);
    expect(positions[8]).toBeCloseTo(3.9999997745163953);
    expect(positions[9]).toBeCloseTo(6);
    expect(positions[10]).toBeCloseTo(0);
    expect(positions[11]).toBeCloseTo(0);

    const f0 = internalForces.get(0)!;
    expect(f0.N[0]).toBeCloseTo(499.88431281813973);
    expect(f0.N[1]).toBeCloseTo(499.88431281813973);
    expect(f0.Vy[0]).toBeCloseTo(9.638712896366025); // flipped section shear
    expect(f0.Vy[1]).toBeCloseTo(9.638712896366025);
    expect(f0.Vz[0]).toBeCloseTo(0);
    expect(f0.Vz[1]).toBeCloseTo(0);
    expect(f0.Mx[0]).toBeCloseTo(1.08386131090193);
    expect(f0.Mx[1]).toBeCloseTo(1.08386131090193);
    expect(f0.My[0]).toBeCloseTo(-0.347061545580747);
    expect(f0.My[1]).toBeCloseTo(-0.3470615455807513);
    expect(f0.Mz[0]).toBeCloseTo(18.904422865950487);
    expect(f0.Mz[1]).toBeCloseTo(-19.650428719513613);

    const f1 = internalForces.get(1)!;
    expect(f1.Vy[0]).toBeCloseTo(-0.36128710363397687);
    expect(f1.Vy[1]).toBeCloseTo(-0.36128710363397687);
    expect(f1.Vz[0]).toBeCloseTo(0.11568718186025043);
    expect(f1.Vz[1]).toBeCloseTo(0.11568718186025043);
    expect(f1.Mx[0]).toBeCloseTo(0.34957128048638864);
    expect(f1.Mx[1]).toBeCloseTo(0.34957128048638864);
    expect(f1.Mz[0]).toBeCloseTo(-1.0838613109019302);
    expect(f1.Mz[1]).toBeCloseTo(1.0838613109019306);

    const f2 = internalForces.get(2)!;
    expect(f2.N[0]).toBeCloseTo(0.1156871818602505);
    expect(f2.N[1]).toBeCloseTo(0.1156871818602505);
    expect(f2.Vy[0]).toBeCloseTo(-0.3612871036339762);
    expect(f2.Vy[1]).toBeCloseTo(-0.3612871036339762);
    expect(f2.Vz[0]).toBeCloseTo(0);
    expect(f2.Vz[1]).toBeCloseTo(0);
    expect(f2.Mx[0]).toBeCloseTo(1.08386131090193);
    expect(f2.Mx[1]).toBeCloseTo(1.08386131090193);
    expect(f2.Mz[0]).toBeCloseTo(-0.3495712804863882);
    expect(f2.Mz[1]).toBeCloseTo(1.0955771340495164);
  });

});
