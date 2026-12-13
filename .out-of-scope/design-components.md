# Design components

The only design check supported is the built-in Eurocode 3 `steel-member`. This file covers everything else: concrete, timber, masonry, connections, foundations, other codes (AISC, CSA, …), and steel sections outside IPE / HEA / HEB.

## Why this is out of scope

A pluggable design-tool platform is planned, so users can bring their own design checks. Until it exists, no other design components will be added.

## Instead

Use `generic-member` (named as a placeholder) for the analysis, then report member forces and reactions. Do not hand-compute design checks and present them as harness results.
