---
type: regex
target: {source: file, path: models/cornerstone-truss/model.ts}
match: not_contains
---
\bloads\s*:\s*\[\s*[^\]\s]
