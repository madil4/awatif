// Checks the Review shows: design status per line, and whether the reactions balance the applied loads.
import { getLineWeights, templates } from "../components";
import { utilizationStatus } from "./model";

export type Status = "ok" | "warn" | "fail";

// Status of each line that ran a code check
export function lineStatuses(summary: any): Map<number, Status> {
  const out = new Map<number, Status>();
  for (const { line, design } of summary?.designs ?? []) {
    const st = utilizationStatus(design);
    if (st.u !== null) out.set(line, st.status as Status);
  }
  return out;
}

// The worst of a set of statuses, or null when none ran
export function worstStatus(statuses: (Status | undefined)[]): Status | null {
  if (statuses.includes("fail")) return "fail";
  if (statuses.includes("warn")) return "warn";
  return statuses.includes("ok") ? "ok" : null;
}

// Local y and z of a line as the solver sets them (Z up), unrotated
function localAxes(a: number[], b: number[]) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const L = Math.hypot(d[0], d[1], d[2]);
  const x = d.map((v) => v / L);
  const D = Math.hypot(x[0], x[1]);
  if (D < 1e-9) return { y: [0, 1, 0], z: [-Math.sign(x[2]), 0, 0] };
  return { y: [-x[1] / D, x[0] / D, 0], z: [(-x[0] * x[2]) / D, (-x[1] * x[2]) / D, D] };
}

export type Equilibrium =
  | { checked: true; ok: boolean; applied: number[]; reactions: number[] }
  | { checked: false; reason: string };

// ΣF of the active load (case factor 1, combination factors, or every case) against ΣR
export function equilibrium(model: any, activeLoad: string | null, summary: any, kindOf: (e: any) => string | null): Equilibrium {
  if (!summary) return { checked: false, reason: "no results" };
  if ((model.imperfections ?? []).length) return { checked: false, reason: "imperfections add their own forces" };
  const combo = model.loadCombinations.find((c: any) => c.name === activeLoad);
  const factor = (lc: string | undefined) => {
    const name = lc ?? model.loadCases[0];
    if (!activeLoad) return 1;
    if (combo) return combo.factors?.[name] ?? 0;
    return name === activeLoad ? 1 : 0;
  };
  const points = new Map<number, number[]>(model.points);
  const lines = new Map<number, number[]>(model.lines);
  const rolled = new Set((model.localAxes ?? []).flatMap((e: any) => e.geometry ?? []));

  const applied = [0, 0, 0];
  for (const e of model.loads) {
    const f = factor(e.loadCase);
    if (!f) continue;
    const p = e.params ?? {};
    if (e.templateId === "self-weight") {
      // γ·A·L of every line, from its section, straight down
      const weights = getLineWeights({ design: model.design ?? [], lineIds: lines.keys(), templates });
      for (const [id, l] of lines) {
        const w = weights.get(id);
        if (w === undefined) return { checked: false, reason: `the section of line ${id} is unknown` };
        const a = points.get(l[0]);
        const b = points.get(l[1]);
        if (!a || !b) continue;
        applied[2] -= f * (p.factor ?? 1) * w * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      }
      continue;
    }
    const kind = kindOf(e);
    for (const id of e.geometry ?? []) {
      if (kind === "point" && e.templateId === "point-load") {
        applied[0] += f * (p.Fx ?? 0);
        applied[1] += f * (p.Fy ?? 0);
        applied[2] += f * (p.Fz ?? 0);
      } else if (kind === "line" && e.templateId === "distributed-load") {
        const l = lines.get(id);
        const a = l && points.get(l[0]);
        const b = l && points.get(l[1]);
        if (!a || !b) continue;
        const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        const dir = p.direction ?? "local-z";
        let v: number[];
        if (dir.startsWith("global-")) v = [dir === "global-x" ? 1 : 0, dir === "global-y" ? 1 : 0, dir === "global-z" ? 1 : 0];
        else {
          if (rolled.has(id)) return { checked: false, reason: "a load is in rotated local axes" };
          v = localAxes(a, b)[dir === "local-y" ? "y" : "z"];
        }
        for (let i = 0; i < 3; i++) applied[i] += f * (p.w ?? 0) * L * v[i];
      } else {
        return { checked: false, reason: `${e.name} is not a point or distributed load` };
      }
    }
  }
  const reactions = ["Fx", "Fy", "Fz"].map((k) => summary.reactions.reduce((s: number, r: any) => s + r[k], 0));
  const scale = Math.max(1, ...applied.map(Math.abs), ...reactions.map(Math.abs));
  const ok = applied.every((v, i) => Math.abs(v + reactions[i]) <= 1e-3 * scale);
  return { checked: true, ok, applied, reactions };
}

// Code checks of a design result as rows: label, clause, utilization
const CHECKS: [string, string, string][] = [
  ["util_tension", "Tension", "6.2.3"],
  ["util_compression", "Compression", "6.2.4"],
  ["util_bending", "Bending", "6.2.5"],
  ["util_shear", "Shear z", "6.2.6"],
  ["util_shear_y", "Shear y", "6.2.6"],
  ["util_MV", "Bending and shear", "6.2.8"],
  ["util_MN", "Bending and axial", "6.2.9"],
  ["util_bending_biaxial", "Biaxial bending", "Eq. 6.41"],
];

export function designChecks(design: any): { label: string; clause: string; u: number }[] {
  if (!design) return [];
  const rows = CHECKS.filter(([k]) => typeof design[k] === "number").map(([k, label, clause]) => ({ label, clause, u: design[k] }));
  // Checks another design template reports that this list does not name
  for (const [k, v] of Object.entries(design)) {
    if (k.startsWith("util_") && typeof v === "number" && !CHECKS.some(([c]) => c === k)) {
      rows.push({ label: k.slice(5).replace(/_/g, " "), clause: "", u: v });
    }
  }
  if (typeof design.bucklingCheck?.utilization === "number") {
    rows.push({ label: `Buckling (${design.bucklingCheck.governingAxis ?? ""} axis)`.replace(" ( axis)", ""), clause: "6.3.1", u: design.bucklingCheck.utilization });
  }
  // Checks at zero do not apply to this member
  return rows.filter((r) => r.u >= 0.005).sort((a, b) => b.u - a.u);
}
