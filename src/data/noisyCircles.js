// Noisy "circles" data for the sandbox section (steps 9–11): the same layout as circles.js
// (a blue cluster inside a red ring), but with Gaussian noise so the classes overlap a little.
// Generated from a seeded PRNG, so every visitor sees exactly the same points.
//
// Shape follows scikit-learn's make_circles (the preliminary check in SANDBOX_SPEC.md):
// red points on a circle of radius 1, blue on a circle of radius FACTOR, then Gaussian noise
// with standard deviation `noise` added to each coordinate, all in those unit-circle units.
// The result is scaled by SCALE to fill the same plot as the earlier sections.
// Pure JS (no Svelte), so scripts/investigate.js can import it from Node.

import { EXTENT } from "./circles.js";

export const FACTOR = 0.5; // blue circle radius, as a fraction of the red one
export const SCALE = 2; // unit circle → plot units (red ring at radius 2)
export const DEFAULT_NOISE = 0.2;
export const N_TRAIN = 30; // 15 per class: deliberately small, so overfitting shows quickly
export const N_TEST = 500;
export const TRAIN_SEED = 25; // picked as a clear example; see DEVLOG (the chart averages 50 seeds)
export const TEST_SEED = 4375;
export const SHUFFLE_SEED = 77;

const MAX_ABS = EXTENT - 0.1; // keep every point inside the plot border

// mulberry32: small deterministic PRNG (same as circles.js)
export function mulberry32(a) {
	return function () {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

// Standard normal sample (Box–Muller). Exported for noisyXor.js and randomFeatures.js.
export function gauss(rand) {
	return Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
}

// n points, half blue and half red (blue first), with `noise` in unit-circle units.
export function makeNoisyCircles({ n = N_TRAIN, noise = DEFAULT_NOISE, seed = TRAIN_SEED } = {}) {
	const rand = mulberry32(seed);
	const points = [];
	const nBlue = Math.floor(n / 2);
	for (let i = 0; i < n; i++) {
		const label = i < nBlue ? "blue" : "red";
		const r = label === "blue" ? FACTOR : 1;
		let x1, x2;
		// resample the rare point that the noise pushes past the plot border
		do {
			const theta = rand() * 2 * Math.PI;
			x1 = SCALE * (r * Math.cos(theta) + noise * gauss(rand));
			x2 = SCALE * (r * Math.sin(theta) + noise * gauss(rand));
		} while (Math.abs(x1) > MAX_ABS || Math.abs(x2) > MAX_ABS);
		points.push({ x1, x2, label });
	}
	return points;
}

// The same points with their labels randomly reassigned (a seeded permutation, so the class
// sizes stay 15/15 and the result is repeatable).
export function shuffleLabels(points, seed = SHUFFLE_SEED) {
	const rand = mulberry32(seed);
	const labels = points.map((p) => p.label);
	for (let i = labels.length - 1; i > 0; i--) {
		const j = Math.floor(rand() * (i + 1));
		[labels[i], labels[j]] = [labels[j], labels[i]];
	}
	return points.map((p, i) => ({ ...p, label: labels[i] }));
}
