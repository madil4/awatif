# Scope

Awatif is a harness for structural frame analysis. Agents check every request against this file before modeling. Anything not listed under **Supported** is out of scope for now.

## Supported

- 3D frame models: `points` + `lines` (beams, columns, braces, trusses)
- Linear static analysis: load cases, combinations, supports, releases, local axes, imperfections, mesh
- Eurocode 3 steel-member design (`steel-member`: IPE / HEA / HEB, S235–S460)
- `generic-member` stiffness placeholders for everything else

## When a request is out of scope

1. Say plainly that it is out of scope for now (planned), and cite the matching file below.
2. Offer the nearest supported alternative (e.g. model the frame only), if it helps.
3. Never approximate it: no hand calcs presented as results, no faking shells with lines, no editing loads to dodge it.
4. If part of the request is in scope, do that part and name what was left out.

## Already decided

Each file in [`.out-of-scope/`](./.out-of-scope/) records one unsupported concept, why, and what to do instead:

- [`shell-analysis.md`](./.out-of-scope/shell-analysis.md)
- [`nonlinear-analysis.md`](./.out-of-scope/nonlinear-analysis.md)
- [`design-components.md`](./.out-of-scope/design-components.md)
