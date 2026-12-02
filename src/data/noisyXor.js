// Noisy XOR data for /revision's random-features sandbox (RANDOM_FEATURES_SPEC.md §4.3): the
// same quadrant layout as xor.js (blue top-right and bottom-left, red in the other two), with
// Gaussian noise so the classes overlap a little near the axes. Same pattern as
// noisyCircles.js: seeded PRNG, N_TRAIN / N_TEST points, noise in unit-square units, scaled by
// SCALE to fill the plot. Pure JS, so scripts can import it from Node.
import { EXTENT } from "./circles.js";
import { mulberry32, gauss, SCALE, DEFAULT_NOISE, N_TRAIN } from "./noisyCircles.js";

export const XOR_TRAIN_SEED = 26;
export const XOR_TEST_SEED = 4376;
// Each point's distance from the axes (before noise), in unit-square units: the four clusters
// fill [MIN_C, MAX_C] in each quadrant.
const MIN_C = 0.15;
const MAX_C = 1.35;
const MAX_ABS = EXTENT - 0.1; // keep every point inside the plot border

// n points, half blue and half red (blue first); quadrants alternate within each class.
export function makeNoisyXor({ n = N_TRAIN, noise = DEFAULT_NOISE, seed = XOR_TRAIN_SEED } = {}) {
	const rand = mulberry32(seed);
	const points = [];
	const nBlue = Math.floor(n / 2);
	for (let i = 0; i < n; i++) {
		const label = i < nBlue ? "blue" : "red";
		const flip = i % 2 === 0 ? 1 : -1;
		// blue: (+,+) or (−,−); red: (+,−) or (−,+)
		const sx = flip;
		const sy = label === "blue" ? flip : -flip;
		let x1, x2;
		do {
			const u = MIN_C + (MAX_C - MIN_C) * rand();
			const v = MIN_C + (MAX_C - MIN_C) * rand();
			x1 = SCALE * (sx * u + noise * gauss(rand));
			x2 = SCALE * (sy * v + noise * gauss(rand));
		} while (Math.abs(x1) > MAX_ABS || Math.abs(x2) > MAX_ABS);
		points.push({ x1, x2, label });
	}
	return points;
}
