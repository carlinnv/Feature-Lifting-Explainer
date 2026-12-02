// /revision's random-features sandbox (RANDOM_FEATURES_SPEC.md §2–§3).
//
// A random feature is a ramp, relu(a1·x1 + a2·x2 + b): 0 on one side of its hinge line
// a1·x1 + a2·x2 + b = 0, rising linearly on the other. a1, a2, b ~ N(0, 1) (as in the
// lecture notes). The classifier is a flat cut in ramp space, fitted by least squares with a
// tiny ridge penalty, solved in the dual form so it works for any number of ramps k:
//   α = (ΦΦᵀ + λI)⁻¹ y   (n × n, n = training points),   w = Φᵀ α
// where each row of Φ is [1, ramp_1(x), …, ramp_k(x)] and y is −1 (blue) / +1 (red).
// As λ → 0 this is ordinary least squares for k + 1 < n and the smallest-weight exact fit for
// k + 1 > n (the "smallest weights that fit the training points" in the step text).
// Pure JS, so scripts/investigate-random.js uses the same code as the page.
import { mulberry32, gauss } from "../data/noisyCircles.js";

export const MAX_K = 1000;
// Tiny on purpose: with λ = 1e-3 the test-accuracy crash at k = number of training points
// mostly disappears (RANDOM_FEATURES_SPEC.md §1).
export const LAMBDA = 1e-6;

const relu = (v) => (v > 0 ? v : 0);

// MAX_K ramps from one seed. Using k ramps means the first k of this list, so raising k adds
// ramps instead of redrawing them all.
export function makeRamps(seed, n = MAX_K) {
	const rand = mulberry32(seed);
	const ramps = [];
	for (let j = 0; j < n; j++) ramps.push({ a1: gauss(rand), a2: gauss(rand), b: gauss(rand) });
	return ramps;
}

export const rampValue = (r, x1, x2) => relu(r.a1 * x1 + r.a2 * x2 + r.b);

// Solve A x = y for a symmetric positive-definite A (row-major Float64Array, n × n) by
// Cholesky. A is overwritten.
function choleskySolve(A, y, n) {
	for (let j = 0; j < n; j++) {
		let d = A[j * n + j];
		for (let k = 0; k < j; k++) d -= A[j * n + k] * A[j * n + k];
		if (!(d > 0)) throw new Error("randomFeatures: matrix not positive definite");
		const L = Math.sqrt(d);
		A[j * n + j] = L;
		for (let i = j + 1; i < n; i++) {
			let s = A[i * n + j];
			for (let k = 0; k < j; k++) s -= A[i * n + k] * A[j * n + k];
			A[i * n + j] = s / L;
		}
	}
	const z = new Float64Array(n);
	for (let i = 0; i < n; i++) {
		let s = y[i];
		for (let k = 0; k < i; k++) s -= A[i * n + k] * z[k];
		z[i] = s / A[i * n + i];
	}
	const x = new Float64Array(n);
	for (let i = n - 1; i >= 0; i--) {
		let s = z[i];
		for (let k = i + 1; k < n; k++) s -= A[k * n + i] * x[k];
		x[i] = s / A[i * n + i];
	}
	return x;
}

// Fit on `points` using the first k of `ramps`. Returns { ramps, weights, bias, score }:
// score(x1, x2) > 0 → red.
export function fit(points, ramps, k, { lambda = LAMBDA } = {}) {
	const used = ramps.slice(0, k);
	const n = points.length;
	const p = k + 1; // bias column first
	const Phi = new Float64Array(n * p);
	for (let i = 0; i < n; i++) {
		const { x1, x2 } = points[i];
		Phi[i * p] = 1;
		for (let j = 0; j < k; j++) Phi[i * p + 1 + j] = rampValue(used[j], x1, x2);
	}
	const K = new Float64Array(n * n);
	for (let i = 0; i < n; i++) {
		for (let l = 0; l <= i; l++) {
			let s = 0;
			for (let c = 0; c < p; c++) s += Phi[i * p + c] * Phi[l * p + c];
			K[i * n + l] = s;
			K[l * n + i] = s;
		}
		K[i * n + i] += lambda;
	}
	const y = Float64Array.from(points, (pt) => (pt.label === "red" ? 1 : -1));
	const alpha = choleskySolve(K, y, n);
	const w = new Float64Array(p);
	for (let c = 0; c < p; c++) {
		let s = 0;
		for (let i = 0; i < n; i++) s += Phi[i * p + c] * alpha[i];
		w[c] = s;
	}
	const bias = w[0];
	const weights = w.subarray(1);
	const score = (x1, x2) => {
		let s = bias;
		for (let j = 0; j < k; j++) {
			const v = used[j].a1 * x1 + used[j].a2 * x2 + used[j].b;
			if (v > 0) s += weights[j] * v;
		}
		return s;
	};
	return { ramps: used, weights, bias, score };
}

export function accuracy(model, points) {
	let correct = 0;
	for (const pt of points) {
		if ((model.score(pt.x1, pt.x2) > 0 ? "red" : "blue") === pt.label) correct++;
	}
	return { correct, total: points.length };
}

// Slider stops for the number of ramps (log scale), shared by the sandbox and the sweep script.
export const K_STOPS = [1, 2, 3, 5, 7, 10, 15, 20, 25, 30, 35, 40, 50, 75, 100, 150, 200, 300, 500, 1000];
