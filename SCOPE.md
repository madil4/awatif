# Scope

Awatif is a harness for structural frame analysis. Agents check every request against this file before modeling. Anything not listed under **Supported** is out of scope for now.

## Supported

- 3D frame models: `points` + `lines` (beams, columns, braces, trusses)
- Linear static analysis: load cases, combinations, supports, releases, local axes, imperfections, mesh
- Eurocode 3 steel-member design (`steel-member`: IPE / HEA / HEB, S235–S460)
- `generic-member` stiffness placeholders for everything else

## When a request is out of scope

1. Say plainly that it is out of scope for now (planned), and cite the matching section below.
2. Offer the nearest supported alternative (e.g. model the frame only), if it helps.
3. Never approximate it: no hand calcs presented as results, no faking shells with lines, no editing loads to dodge it.
4. If part of the request is in scope, do that part and name what was left out.

## Already decided

Each section below records one unsupported concept, why, and what to do instead.

### Shell analysis

Surface elements are not supported: `polygons`, slabs, walls, plates, shells, or any FE meshing of surfaces.

**Why:** The solver only handles frame (line) elements. Shell analysis is planned.

**Instead:** Model the supporting frame (beams, columns, braces). Apply slab or wall loads as line or point loads only when the user gives them. Never mimic a shell with a grid of lines.

### Nonlinear analysis

Only linear static analysis is supported. This covers `analysis: "nonlinear"`, P-Δ / second-order effects, material nonlinearity, dynamic or modal analysis, and buckling eigenvalue analysis.

**Why:** The solver runs linear static frame analysis only. Nonlinear frame analysis is planned.

**Instead:** Run linear static analysis and say that second-order or dynamic effects are not captured. EC3 `imperfections` are still allowed.

### Design components

The only design check supported is the built-in Eurocode 3 `steel-member`. This covers everything else: concrete, timber, masonry, connections, foundations, other codes (AISC, CSA, …), and steel sections outside IPE / HEA / HEB.

**Why:** A pluggable design-tool platform is planned, so users can bring their own design checks. Until it exists, no other design components will be added.

**Instead:** Use `generic-member` (named as a placeholder) for the analysis, then report member forces and reactions. Do not hand-compute design checks and present them as harness results.
