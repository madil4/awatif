---
type: regex
target: {source: file, path: models/civ312-building/model.ts}
match: not_contains
---
templateId:\s*["'](point-load|distributed-load)["']
