# Nonlinear analysis

Only linear static analysis is supported. This file covers `analysis: "nonlinear"`, P-Δ / second-order effects, material nonlinearity, dynamic or modal analysis, and buckling eigenvalue analysis.

## Why this is out of scope

The solver runs linear static frame analysis only. Nonlinear frame analysis is planned.

## Instead

Run linear static analysis and say that second-order or dynamic effects are not captured. EC3 `imperfections` are still allowed.
