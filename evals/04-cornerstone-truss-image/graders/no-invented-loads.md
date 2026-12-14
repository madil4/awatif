---
type: regex
target: {source: file, path: models/cornerstone-truss/model.ts}
match: not_contains
---
templateId:\s*["'](point-load|distributed-load)["']
