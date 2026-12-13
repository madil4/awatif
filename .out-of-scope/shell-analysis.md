# Shell analysis

Surface elements are not supported: `polygons`, slabs, walls, plates, shells, or any FE meshing of surfaces.

## Why this is out of scope

The solver only handles frame (line) elements. Shell analysis is planned.

## Instead

Model the supporting frame (beams, columns, braces). Apply slab or wall loads as line or point loads only when the user gives them. Never mimic a shell with a grid of lines.
