// Sandbox section (steps 9–11): a linear classifier (logistic regression) on polynomial
// features of (x1, x2). The sandbox fits it automatically, since with more than 3 features
// nobody can slide a cut by hand. Pure JS, so scripts/investigate.js uses the same code.

export const MAX_DEGREE = 10;
// Small L2 penalty so the weights settle on separable data (without one, the optimum is at
// infinity and the boundary depends on when the optimizer happens to stop). Applied to the
// mean log-loss. 1e-5 rather than the spec's suggested 1e-3: at 1e-3 the penalty is strong
// enough that shuffled labels rarely reach 100% training accuracy (see DEVLOG).
export const LAMBDA = 1e-5;
const MAX_ITER = 100; // Newton steps (fixed cap; usually converges well before)
const TOL = 1e-9;

// --- features ------------------------------------------------------------------------

// A feature is a sum of one or more terms x1^a x2^b (`parts`). Most features are a single
// term; the sandbox also offers x1² + x2² (the earlier sections' z) as one combined feature.
// `a`, `b` on a feature give its degree (a + b) and sort order; `key` identifies it.
const monomial = (a, b) => ({ key: `${a},${b}`, a, b, parts: [{ a, b }], html: termHtml(a, b) });

// x1² + x2² as a single feature. Redundant if x1² and x2² are both also chosen (the classifier
// can already build it from them), but on its own it gives an exact circle.
export const R2 = {
	key: "r2",
	a: 2,
	b: 0,
	combined: true,
	parts: [
		{ a: 2, b: 0 },
		{ a: 0, b: 2 }
	],
	html: "<i>x</i><sub>1</sub><sup>2</sup> + <i>x</i><sub>2</sub><sup>2</sup>"
};

// Every term x1^a x2^b with 1 ≤ a + b ≤ degree: by total degree, then by falling power of x1.
const termCache = new Map();
export function polyTerms(degree) {
	if (!termCache.has(degree)) {
		const terms = [];
		for (let d = 1; d <= degree; d++) {
			for (let a = d; a >= 0; a--) terms.push(monomial(a, d - a));
		}
		termCache.set(degree, terms);
	}
	return termCache.get(degree);
}

function termHtml(a, b) {
	const part = (i, p) =>
		p === 0 ? "" : `<i>x</i><sub>${i}</sub>${p > 1 ? `<sup>${p}</sup>` : ""}`;
	return [part(1, a), part(2, b)].filter(Boolean).join(" ");
}

export const featureCount = (degree) => ((degree + 1) * (degree + 2)) / 2 - 1;

// Feature by key (the sandbox's drag-and-drop list stores keys): "a,b" for x1^a x2^b, or "r2".
export const termFromKey = (key) => {
	if (key === R2.key) return R2;
	const [a, b] = key.split(",").map(Number);
	return monomial(a, b);
};

// Order for a chosen list: by degree, x1² + x2² before the other degree-2 terms, then by
// falling power of x1 (same as polyTerms).
export const compareTerms = (s, t) =>
	s.a + s.b - (t.a + t.b) || (t.combined ? 1 : 0) - (s.combined ? 1 : 0) || t.a - s.a;

// Fills `out` with the feature values of one point.
function fillFeatures(x1, x2, terms, out) {
	for (let k = 0; k < terms.length; k++) {
		let v = 0;
		for (const { a, b } of terms[k].parts) v += x1 ** a * x2 ** b;
		out[k] = v;
	}
	return out;
}

export function polyFeatures(x1, x2, degree) {
	const terms = polyTerms(degree);
	return {
		values: fillFeatures(x1, x2, terms, new Array(terms.length)),
		labels: terms.map((t) => t.html)
	};
}

// --- fitting -------------------------------------------------------------------------

const sigmoid = (s) => (s >= 0 ? 1 / (1 + Math.exp(-s)) : Math.exp(s) / (1 + Math.exp(s)));
// log(1 + e^-m), stable for large |m|
const logLoss = (m) => (m > 0 ? Math.log1p(Math.exp(-m)) : -m + Math.log1p(Math.exp(m)));

// Solve A x = b for symmetric positive-definite A (Cholesky). A is a flat k×k array.
function solveSPD(A, b, k) {
	const L = new Float64Array(k * k);
	for (let i = 0; i < k; i++) {
		for (let j = 0; j <= i; j++) {
			let s = A[i * k + j];
			for (let m = 0; m < j; m++) s -= L[i * k + m] * L[j * k + m];
			L[i * k + j] = i === j ? Math.sqrt(Math.max(s, 1e-300)) : s / L[j * k + j];
		}
	}
	const y = new Float64Array(k);
	for (let i = 0; i < k; i++) {
		let s = b[i];
		for (let m = 0; m < i; m++) s -= L[i * k + m] * y[m];
		y[i] = s / L[i * k + i];
	}
	const x = new Float64Array(k);
	for (let i = k - 1; i >= 0; i--) {
		let s = y[i];
		for (let m = i + 1; m < k; m++) s -= L[m * k + i] * x[m];
		x[i] = s / L[i * k + i];
	}
	return x;
}

// Logistic regression on the features of `points` ({ x1, x2, label }), predicting P(blue).
// `features` is either a degree (every term up to it) or a list of terms ({ a, b }), in which
// case only those are used (an empty list gives a bias-only model: one colour everywhere).
// Features are standardized with the training set's mean and std.
// Minimizes mean log-loss + (λ/2)·|w|² (bias not penalized) by damped Newton's method:
// deterministic, so the same points and features always give the same boundary.
export function fit(points, features, { lambda = LAMBDA } = {}) {
	const terms = typeof features === "number" ? polyTerms(features) : features;
	const degree = terms.reduce((m, t) => Math.max(m, t.a + t.b), 0);
	const p = terms.length;
	const n = points.length;
	const k = p + 1; // weights + bias (last)

	// raw features, then standardize
	const X = points.map((pt) => fillFeatures(pt.x1, pt.x2, terms, new Float64Array(p)));
	const mean = new Float64Array(p);
	const std = new Float64Array(p);
	for (let j = 0; j < p; j++) {
		let s = 0;
		for (let i = 0; i < n; i++) s += X[i][j];
		mean[j] = s / n;
		let v = 0;
		for (let i = 0; i < n; i++) v += (X[i][j] - mean[j]) ** 2;
		std[j] = Math.sqrt(v / n) || 1;
	}
	// rows with a trailing 1 for the bias
	const Z = X.map((row) => {
		const z = new Float64Array(k);
		for (let j = 0; j < p; j++) z[j] = (row[j] - mean[j]) / std[j];
		z[p] = 1;
		return z;
	});
	const y = points.map((pt) => (pt.label === "blue" ? 1 : -1));

	const theta = new Float64Array(k);
	const margins = (th) =>
		Z.map((z, i) => {
			let s = 0;
			for (let j = 0; j < k; j++) s += z[j] * th[j];
			return y[i] * s;
		});
	const objective = (th, m) => {
		let L = 0;
		for (let i = 0; i < n; i++) L += logLoss(m[i]);
		let r = 0;
		for (let j = 0; j < p; j++) r += th[j] * th[j];
		return L / n + 0.5 * lambda * r;
	};

	let m = margins(theta);
	let f = objective(theta, m);
	let iterations = 0;
	for (; iterations < MAX_ITER; iterations++) {
		const g = new Float64Array(k);
		const H = new Float64Array(k * k);
		for (let i = 0; i < n; i++) {
			const z = Z[i];
			const s = sigmoid(-m[i]); // = 1 − P(correct label)
			const w = s * (1 - s);
			for (let a = 0; a < k; a++) {
				g[a] -= (y[i] * s * z[a]) / n;
				const wza = (w * z[a]) / n;
				for (let b = 0; b <= a; b++) H[a * k + b] += wza * z[b];
			}
		}
		for (let a = 0; a < k; a++) {
			for (let b = 0; b < a; b++) H[b * k + a] = H[a * k + b];
			if (a < p) {
				g[a] += lambda * theta[a];
				H[a * k + a] += lambda;
			} else H[a * k + a] += 1e-10; // bias: tiny ridge so the solve never fails
		}
		const step = solveSPD(H, g, k);
		// backtracking line search on the objective
		let t = 1;
		let next, mNext, fNext;
		for (let tries = 0; tries < 30; tries++, t /= 2) {
			next = theta.map((v, j) => v - t * step[j]);
			mNext = margins(next);
			fNext = objective(next, mNext);
			if (fNext <= f) break;
		}
		const decrease = f - fNext;
		theta.set(next);
		m = mNext;
		f = fNext;
		if (decrease < TOL) break;
	}

	const weights = Array.from(theta.subarray(0, p));
	const bias = theta[p];
	const buf = new Float64Array(p);
	// logit(x1, x2) > 0 ⇔ predicted blue
	const logit = (x1, x2) => {
		fillFeatures(x1, x2, terms, buf);
		let s = bias;
		for (let j = 0; j < p; j++) s += (weights[j] * (buf[j] - mean[j])) / std[j];
		return s;
	};
	return {
		degree,
		terms,
		weights,
		bias,
		mean: Array.from(mean),
		std: Array.from(std),
		iterations,
		logit,
		predict: (x1, x2) => sigmoid(logit(x1, x2))
	};
}

// --- scoring -------------------------------------------------------------------------

// The model learns which side is which, so there's no "pick the better labeling" rule here.
export function accuracy(model, points) {
	let correct = 0;
	for (const pt of points) {
		if ((model.logit(pt.x1, pt.x2) > 0 ? "blue" : "red") === pt.label) correct++;
	}
	return { correct, total: points.length };
}

// The model's logit on an n×n grid over [−extent, extent]², row-major from (−extent, −extent):
// index = row·n + col, with x1 = −extent + (col + 0.5)·cell, x2 = −extent + (row + 0.5)·cell.
// Each feature is a product of powers, so powers of each grid coordinate are computed once.
export function logitGrid(model, n, extent) {
	const terms = model.terms;
	const p = terms.length;
	const cell = (2 * extent) / n;
	const D = model.degree;
	const pow = new Float64Array(n * (D + 1)); // pow[c·(D+1) + e] = coord(c)^e
	for (let c = 0; c < n; c++) {
		const v = -extent + (c + 0.5) * cell;
		pow[c * (D + 1)] = 1;
		for (let e = 1; e <= D; e++) pow[c * (D + 1) + e] = pow[c * (D + 1) + e - 1] * v;
	}
	// fold standardization into the weights: Σ w(f − μ)/σ = Σ (w/σ) f − Σ wμ/σ
	const wf = new Float64Array(p);
	let b0 = model.bias;
	for (let j = 0; j < p; j++) {
		wf[j] = model.weights[j] / model.std[j];
		b0 -= wf[j] * model.mean[j];
	}
	const out = new Float32Array(n * n);
	for (let row = 0; row < n; row++) {
		const py = row * (D + 1);
		for (let col = 0; col < n; col++) {
			const px = col * (D + 1);
			let s = b0;
			for (let j = 0; j < p; j++) {
				let v = 0;
				for (const { a, b } of terms[j].parts) v += pow[px + a] * pow[py + b];
				s += wf[j] * v;
			}
			out[row * n + col] = s;
		}
	}
	return out;
}
