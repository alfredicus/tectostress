// andersonian.ts
// Andersonian misfit landscape: the misfit of the data for every stress state with one principal
// axis vertical (Anderson, 1951), as a function of two numbers only:
//   - R′, the regime stress ratio of Delvaux et al. (1997), from 0 to 3:
//       R′ = R       normal faulting   (σ1 vertical),   0 ≤ R′ ≤ 1
//       R′ = 2 − R   strike-slip        (σ2 vertical),   1 ≤ R′ ≤ 2
//       R′ = 2 + R   thrust faulting    (σ3 vertical),   2 ≤ R′ ≤ 3
//     with R = (σ2 − σ3) / (σ1 − σ3); the tensor is continuous at R′ = 1 and 2;
//   - θ, the azimuth of SHmax, from North, clockwise, 0–180°.
// A simpler picture than the 4-parameter landscape, meaningful when the solution has an axis close
// to the vertical.

import * as stressLib from '@alfredo-taboada/stress';
import { Axis, shMaxAzimuth, stressRegime, Vec3 } from './compare';

export type AndersonianRegime = 'NF' | 'SS' | 'TF';

const rad = (d: number) => (d * Math.PI) / 180;
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * The stress state at (R′, θ): its regime, its stress ratio R, and the rotation of the stress library
 * (rows: σ1, σ3, σ2 as unit vectors in East, North, Up; right-handed, σ2 = σ1 × σ3)
 */
export function andersonianState(rPrime: number, theta: number): { regime: AndersonianRegime; R: number; Hrot: [Vec3, Vec3, Vec3] } {
    const r = Math.min(3, Math.max(0, rPrime));
    const t = rad(theta);
    const sh: Vec3 = [Math.sin(t), Math.cos(t), 0];      // SHmax direction
    const shmin: Vec3 = [Math.cos(t), -Math.sin(t), 0];  // Shmin, 90° clockwise
    const up: Vec3 = [0, 0, 1];
    let regime: AndersonianRegime, R: number, s1: Vec3, s3: Vec3;
    if (r <= 1) { regime = 'NF'; R = r; s1 = up; s3 = shmin; }            // σ2 along SHmax
    else if (r <= 2) { regime = 'SS'; R = 2 - r; s1 = sh; s3 = shmin; }   // σ2 vertical
    else { regime = 'TF'; R = r - 2; s1 = sh; s3 = up; }                  // σ2 along Shmin
    return { regime, R, Hrot: [s1, s3, cross(s1, s3)] };
}

/** R′ of a stress state given its vertical axis and R */
export const rPrimeOf = (vertical: 'σ1' | 'σ2' | 'σ3', R: number) =>
    vertical === 'σ1' ? R : vertical === 'σ2' ? 2 - R : 2 + R;

export interface AndersonianGrid {
    /** Cells along R′ (columns) and θ (rows) */
    nR: number;
    nTheta: number;
    /** values[iTheta * nR + iR]: misfit at the cell's centre, in display units (° for ANGLE) */
    values: Float32Array;
    min: number;
    max: number;
    /** The cell of least misfit */
    best: { rPrime: number; theta: number; misfit: number };
    unit: '°' | '';
}

/**
 * Misfit of `data` (stress-library data objects) on the (R′, θ) grid: the mean cost over the data,
 * or over the best `keep` data when the inversion fitted only those (as the inversion itself does)
 */
export function andersonianGrid(
    data: { cost: (p: { stress: any }) => number }[],
    criterion: 'ANGLE' | 'DOT' = 'ANGLE',
    { nR = 60, nTheta = 36, keep }: { nR?: number; nTheta?: number; keep?: number } = {},
): AndersonianGrid {
    // In the library, not yet in its published type declarations
    const engine = new (stressLib as any).HomogeneousEngine();
    const values = new Float32Array(nR * nTheta);
    const scale = criterion === 'ANGLE' ? 180 : 1;           // ANGLE costs are angle / π
    const k = keep && keep > 0 && keep < data.length ? keep : data.length;
    let best = { rPrime: 0, theta: 0, misfit: Infinity }, min = Infinity, max = -Infinity;
    const costs = new Float64Array(data.length);
    for (let j = 0; j < nTheta; j++) {
        const theta = ((j + 0.5) * 180) / nTheta;
        for (let i = 0; i < nR; i++) {
            const rPrime = ((i + 0.5) * 3) / nR;
            const s = andersonianState(rPrime, theta);
            engine.setHypotheticalStress(s.Hrot as any, s.R);
            const stress = engine.stress([0, 0, 0] as any);
            for (let d = 0; d < data.length; d++) costs[d] = data[d].cost({ stress });
            let sum = 0;
            if (k === data.length) for (let d = 0; d < data.length; d++) sum += costs[d];
            else { const sorted = Array.from(costs).sort((a, b) => a - b); for (let d = 0; d < k; d++) sum += sorted[d]; }
            const v = k ? (sum / k) * scale : NaN;
            values[j * nR + i] = v;
            if (v < min) min = v;
            if (v > max) max = v;
            if (v < best.misfit) best = { rPrime, theta, misfit: v };
        }
    }
    return { nR, nTheta, values, min, max, best, unit: criterion === 'ANGLE' ? '°' : '' };
}

/**
 * Where an inversion's solution lies on the map: R′ from its axis closest to the vertical, θ its
 * SHmax; `fromVertical` says how far that axis is from the vertical (the map assumes it is)
 */
export function solutionPosition(axes: { s1: Axis; s2: Axis; s3: Axis }, R: number):
    { rPrime: number; theta: number; fromVertical: number; vertical: 'σ1' | 'σ2' | 'σ3' } | null {
    const theta = shMaxAzimuth(axes);
    if (theta === null || !Number.isFinite(R)) return null;
    const { vertical } = stressRegime(axes);
    return { rPrime: rPrimeOf(vertical.axis, R), theta, fromVertical: vertical.fromVertical, vertical: vertical.axis };
}
