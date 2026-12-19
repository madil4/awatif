// Linear static 2D membrane solver: four-node isoparametric membrane quads
// (orthotropic in-plane rigidity per unit length), two-node axial bars,
// grounded springs in any in-plane direction and fixed degrees of freedom.
// Two DOF per node (ux, uy). The stiffness is factorised once and every load
// case is solved against that factorisation.
//
// Units are the caller's: rigidities are force per length (N = A * strain),
// bar EA is force, spring k is force per length, loads are force.
//
// Membrane rigidity per quad: A11, A22, A12, A66 with
//   Nx  = A11 ex + A12 ey
//   Ny  = A12 ex + A22 ey
//   Nxy = A66 gxy             (gxy = du/dy + dv/dx, engineering shear strain)
//
// Integration: 0 = full 2x2 Gauss; 1 = selective (normal terms 2x2, shear
// term at the centre point), which removes parasitic shear in coarse meshes.

#define EIGEN_STACK_ALLOCATION_LIMIT 0

#include <Eigen/Dense>
#include <Eigen/Sparse>
#include <Eigen/SparseCholesky>
#include <Eigen/SparseLU>
#include <cmath>
#include <cstdlib>
#include <vector>

namespace
{
    typedef Eigen::Triplet<double> Trip;

    // Shape-function derivatives with respect to xi, eta at (xi, eta).
    void dN(double xi, double eta, double dxi[4], double deta[4])
    {
        dxi[0] = -0.25 * (1 - eta);
        dxi[1] = 0.25 * (1 - eta);
        dxi[2] = 0.25 * (1 + eta);
        dxi[3] = -0.25 * (1 + eta);
        deta[0] = -0.25 * (1 - xi);
        deta[1] = -0.25 * (1 + xi);
        deta[2] = 0.25 * (1 + xi);
        deta[3] = 0.25 * (1 - xi);
    }

    // Strain-displacement matrix (3 x 8) and Jacobian determinant at (xi, eta).
    // Returns false when the element is inverted or degenerate there.
    bool bMatrix(const double x[4], const double y[4], double xi, double eta,
                 Eigen::Matrix<double, 3, 8> &B, double &detJ)
    {
        double dxi[4], deta[4];
        dN(xi, eta, dxi, deta);
        double J11 = 0, J12 = 0, J21 = 0, J22 = 0;
        for (int i = 0; i < 4; i++)
        {
            J11 += dxi[i] * x[i];
            J12 += dxi[i] * y[i];
            J21 += deta[i] * x[i];
            J22 += deta[i] * y[i];
        }
        detJ = J11 * J22 - J12 * J21;
        if (!(detJ > 1e-14))
            return false;
        B.setZero();
        for (int i = 0; i < 4; i++)
        {
            const double dx = (J22 * dxi[i] - J12 * deta[i]) / detJ;
            const double dy = (-J21 * dxi[i] + J11 * deta[i]) / detJ;
            B(0, 2 * i) = dx;
            B(1, 2 * i + 1) = dy;
            B(2, 2 * i) = dy;
            B(2, 2 * i + 1) = dx;
        }
        return true;
    }

    bool quadStiffness(const double x[4], const double y[4], const double p[4], int integration,
                       Eigen::Matrix<double, 8, 8> &K)
    {
        Eigen::Matrix3d Dn = Eigen::Matrix3d::Zero(); // normal part
        Dn(0, 0) = p[0];
        Dn(1, 1) = p[1];
        Dn(0, 1) = Dn(1, 0) = p[2];
        Eigen::Matrix3d Ds = Eigen::Matrix3d::Zero(); // shear part
        Ds(2, 2) = p[3];
        K.setZero();
        const double g = 1.0 / std::sqrt(3.0);
        const double pts[2] = {-g, g};
        Eigen::Matrix<double, 3, 8> B;
        double detJ;
        for (int a = 0; a < 2; a++)
            for (int b = 0; b < 2; b++)
            {
                if (!bMatrix(x, y, pts[a], pts[b], B, detJ))
                    return false;
                K += B.transpose() * (integration == 1 ? Dn : Eigen::Matrix3d(Dn + Ds)) * B * detJ;
            }
        if (integration == 1)
        {
            if (!bMatrix(x, y, 0.0, 0.0, B, detJ))
                return false;
            K += B.transpose() * Ds * B * (4.0 * detJ);
        }
        return true;
    }
}

extern "C"
{
    // status_out: 0 ok, 1 factorisation failed (mechanism or unrestrained
    // free body), 2 solve failed, 4 inverted or degenerate quad (index in
    // bad_out), 5 zero-length bar (index in bad_out), 6 bad index in input.
    //
    // Outputs (allocated with malloc, freed by the caller):
    //   disp_out      n_cases * 2 * n_nodes   (ux, uy per node)
    //   quad_out      n_cases * n_quads * 3   (Nx, Ny, Nxy at the centre)
    //   bar_out       n_cases * n_bars        (axial force, tension +)
    //   spring_out    n_cases * n_springs     (spring force, + when the node
    //                                          moves along the spring direction)
    //   react_out     n_cases * n_fixed       (reaction at each fixed DOF)
    void mSolve(int n_nodes, double *xy,
                int n_quads, int *quads, double *quad_props, int integration,
                int n_bars, int *bars, double *bar_ea,
                int n_springs, int *spring_node, double *spring_dir, double *spring_k,
                int n_fixed, int *fixed_dof,
                int n_cases, double *loads,
                double **disp_out, double **quad_out, double **bar_out,
                double **spring_out, double **react_out,
                int *status_out, int *bad_out)
    {
        *status_out = 0;
        *bad_out = -1;
        *disp_out = *quad_out = *bar_out = *spring_out = *react_out = nullptr;
        const int ndof = 2 * n_nodes;

        std::vector<Trip> trips;
        trips.reserve((size_t)n_quads * 64 + (size_t)n_bars * 16 + (size_t)n_springs * 4);

        // quads
        for (int e = 0; e < n_quads; e++)
        {
            double x[4], y[4];
            for (int i = 0; i < 4; i++)
            {
                const int n = quads[4 * e + i];
                if (n < 0 || n >= n_nodes)
                {
                    *status_out = 6;
                    *bad_out = e;
                    return;
                }
                x[i] = xy[2 * n];
                y[i] = xy[2 * n + 1];
            }
            Eigen::Matrix<double, 8, 8> K;
            if (!quadStiffness(x, y, quad_props + 4 * e, integration, K))
            {
                *status_out = 4;
                *bad_out = e;
                return;
            }
            for (int i = 0; i < 8; i++)
                for (int j = 0; j < 8; j++)
                {
                    const int gi = 2 * quads[4 * e + i / 2] + i % 2;
                    const int gj = 2 * quads[4 * e + j / 2] + j % 2;
                    trips.push_back(Trip(gi, gj, K(i, j)));
                }
        }

        // bars
        std::vector<double> barC(n_bars), barS(n_bars), barKL(n_bars);
        for (int b = 0; b < n_bars; b++)
        {
            const int n0 = bars[2 * b], n1 = bars[2 * b + 1];
            if (n0 < 0 || n0 >= n_nodes || n1 < 0 || n1 >= n_nodes)
            {
                *status_out = 6;
                *bad_out = b;
                return;
            }
            const double dx = xy[2 * n1] - xy[2 * n0], dy = xy[2 * n1 + 1] - xy[2 * n0 + 1];
            const double L = std::sqrt(dx * dx + dy * dy);
            if (!(L > 1e-12))
            {
                *status_out = 5;
                *bad_out = b;
                return;
            }
            const double c = dx / L, s = dy / L, k = bar_ea[b] / L;
            barC[b] = c;
            barS[b] = s;
            barKL[b] = k;
            const double m[4] = {c, s, -c, -s};
            const int d[4] = {2 * n1, 2 * n1 + 1, 2 * n0, 2 * n0 + 1};
            for (int i = 0; i < 4; i++)
                for (int j = 0; j < 4; j++)
                    trips.push_back(Trip(d[i], d[j], k * m[i] * m[j]));
        }

        // springs
        std::vector<double> spC(n_springs), spS(n_springs);
        for (int s = 0; s < n_springs; s++)
        {
            const int n = spring_node[s];
            if (n < 0 || n >= n_nodes)
            {
                *status_out = 6;
                *bad_out = s;
                return;
            }
            double cx = spring_dir[2 * s], cy = spring_dir[2 * s + 1];
            const double L = std::sqrt(cx * cx + cy * cy);
            cx = L > 0 ? cx / L : 1.0;
            cy = L > 0 ? cy / L : 0.0;
            spC[s] = cx;
            spS[s] = cy;
            const double k = spring_k[s];
            trips.push_back(Trip(2 * n, 2 * n, k * cx * cx));
            trips.push_back(Trip(2 * n, 2 * n + 1, k * cx * cy));
            trips.push_back(Trip(2 * n + 1, 2 * n, k * cx * cy));
            trips.push_back(Trip(2 * n + 1, 2 * n + 1, k * cy * cy));
        }

        Eigen::SparseMatrix<double> Kfull(ndof, ndof);
        Kfull.setFromTriplets(trips.begin(), trips.end());

        // free / fixed partition
        std::vector<int> fixedMask(ndof, 0);
        for (int i = 0; i < n_fixed; i++)
        {
            if (fixed_dof[i] < 0 || fixed_dof[i] >= ndof)
            {
                *status_out = 6;
                *bad_out = i;
                return;
            }
            fixedMask[fixed_dof[i]] = 1;
        }
        std::vector<int> toFree(ndof, -1), freeIdx;
        for (int i = 0; i < ndof; i++)
            if (!fixedMask[i])
            {
                toFree[i] = (int)freeIdx.size();
                freeIdx.push_back(i);
            }
        const int nf = (int)freeIdx.size();

        std::vector<Trip> ftrips;
        ftrips.reserve(trips.size());
        for (int k = 0; k < Kfull.outerSize(); ++k)
            for (Eigen::SparseMatrix<double>::InnerIterator it(Kfull, k); it; ++it)
            {
                const int r = toFree[it.row()], c = toFree[it.col()];
                if (r >= 0 && c >= 0)
                    ftrips.push_back(Trip(r, c, it.value()));
            }
        Eigen::SparseMatrix<double> Kf(nf, nf);
        Kf.setFromTriplets(ftrips.begin(), ftrips.end());

        Eigen::MatrixXd F(nf, n_cases);
        for (int c = 0; c < n_cases; c++)
            for (int i = 0; i < nf; i++)
                F(i, c) = loads[(size_t)c * ndof + freeIdx[i]];

        Eigen::MatrixXd Uf(nf, n_cases);
        if (nf > 0)
        {
            Eigen::SimplicialLDLT<Eigen::SparseMatrix<double>> ldlt;
            ldlt.compute(Kf);
            bool ok = ldlt.info() == Eigen::Success;
            if (ok)
            {
                // a singular stiffness can still factorise: reject tiny pivots
                const Eigen::VectorXd D = ldlt.vectorD();
                const double dmax = D.cwiseAbs().maxCoeff();
                ok = D.minCoeff() > dmax * 1e-13;
            }
            if (!ok)
            {
                *status_out = 1;
                return;
            }
            Uf = ldlt.solve(F);
            if (ldlt.info() != Eigen::Success)
            {
                *status_out = 2;
                return;
            }
        }

        *disp_out = (double *)malloc(sizeof(double) * (size_t)n_cases * ndof);
        *quad_out = (double *)malloc(sizeof(double) * ((size_t)n_cases * n_quads * 3 + 1));
        *bar_out = (double *)malloc(sizeof(double) * ((size_t)n_cases * n_bars + 1));
        *spring_out = (double *)malloc(sizeof(double) * ((size_t)n_cases * n_springs + 1));
        *react_out = (double *)malloc(sizeof(double) * ((size_t)n_cases * n_fixed + 1));

        Eigen::VectorXd u(ndof);
        for (int c = 0; c < n_cases; c++)
        {
            u.setZero();
            for (int i = 0; i < nf; i++)
                u(freeIdx[i]) = Uf(i, c);
            for (int i = 0; i < ndof; i++)
                (*disp_out)[(size_t)c * ndof + i] = u(i);

            // quad centre resultants
            for (int e = 0; e < n_quads; e++)
            {
                double x[4], y[4];
                Eigen::Matrix<double, 8, 1> ue;
                for (int i = 0; i < 4; i++)
                {
                    const int n = quads[4 * e + i];
                    x[i] = xy[2 * n];
                    y[i] = xy[2 * n + 1];
                    ue(2 * i) = u(2 * n);
                    ue(2 * i + 1) = u(2 * n + 1);
                }
                Eigen::Matrix<double, 3, 8> B;
                double detJ;
                bMatrix(x, y, 0.0, 0.0, B, detJ);
                const Eigen::Vector3d eps = B * ue;
                const double *p = quad_props + 4 * e;
                double *o = *quad_out + ((size_t)c * n_quads + e) * 3;
                o[0] = p[0] * eps(0) + p[2] * eps(1);
                o[1] = p[2] * eps(0) + p[1] * eps(1);
                o[2] = p[3] * eps(2);
            }

            // bars
            for (int b = 0; b < n_bars; b++)
            {
                const int n0 = bars[2 * b], n1 = bars[2 * b + 1];
                const double du = u(2 * n1) - u(2 * n0), dv = u(2 * n1 + 1) - u(2 * n0 + 1);
                (*bar_out)[(size_t)c * n_bars + b] = barKL[b] * (barC[b] * du + barS[b] * dv);
            }

            // springs
            for (int s = 0; s < n_springs; s++)
            {
                const int n = spring_node[s];
                (*spring_out)[(size_t)c * n_springs + s] =
                    spring_k[s] * (spC[s] * u(2 * n) + spS[s] * u(2 * n + 1));
            }

            // reactions at fixed DOFs: R = K u - f
            if (n_fixed > 0)
            {
                const Eigen::VectorXd Ku = Kfull * u;
                for (int i = 0; i < n_fixed; i++)
                {
                    const int d = fixed_dof[i];
                    (*react_out)[(size_t)c * n_fixed + i] = Ku(d) - loads[(size_t)c * ndof + d];
                }
            }
        }
    }
}
