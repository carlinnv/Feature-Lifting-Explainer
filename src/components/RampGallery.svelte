<script>
	// /revision random-features sandbox (RANDOM_FEATURES_SPEC.md §5.2): tiles for the N ramps with
	// the biggest |weight| in the current fit. Each tile shows the ramp's value over the plot
	// (neutral tint, darker = bigger), its hinge line, and "ramp 12 · weight +0.42". Hovering or
	// focusing a tile sets `highlight` (bindable) to that ramp's index, which HingeLines.svelte
	// draws thicker in the 2D view. Plain HTML canvases, no Threlte.
	import { EXTENT } from "$data/circles.js";

	let { ramps = [], weights = [], n = 3, highlight = $bindable(null) } = $props();

	const SIZE = 64; // canvas pixels
	const ACCENT = "#7b3fa0"; // same as HingeLines.svelte's highlight

	const top = $derived(
		Array.from(weights, (w, j) => ({ j, w }))
			.sort((a, b) => Math.abs(b.w) - Math.abs(a.w))
			.slice(0, n)
	);

	const fmtW = (w) => {
		const a = Math.abs(w);
		const v = a >= 100 ? a.toFixed(0) : a >= 10 ? a.toFixed(1) : a.toFixed(2);
		return `${w < 0 ? "−" : "+"}${v}`;
	};

	function draw(canvas, { ramp, active }) {
		const ctx = canvas.getContext("2d");
		const img = ctx.createImageData(SIZE, SIZE);
		const cell = (2 * EXTENT) / SIZE;
		const vals = new Float32Array(SIZE * SIZE);
		let max = 0;
		for (let py = 0; py < SIZE; py++) {
			const x2 = EXTENT - (py + 0.5) * cell; // canvas y runs down
			for (let px = 0; px < SIZE; px++) {
				const x1 = -EXTENT + (px + 0.5) * cell;
				const v = Math.max(0, ramp.a1 * x1 + ramp.a2 * x2 + ramp.b);
				vals[py * SIZE + px] = v;
				if (v > max) max = v;
			}
		}
		for (let i = 0; i < vals.length; i++) {
			// neutral gray-violet, alpha by value (white where the ramp is 0)
			img.data[4 * i] = 90;
			img.data[4 * i + 1] = 90;
			img.data[4 * i + 2] = 110;
			img.data[4 * i + 3] = max > 0 ? Math.round((0.6 * 255 * vals[i]) / max) : 0;
		}
		ctx.clearRect(0, 0, SIZE, SIZE);
		ctx.putImageData(img, 0, 0);
		// hinge line: two far-apart points on it, in canvas pixels
		const toPx = (x1, x2) => [((x1 + EXTENT) / (2 * EXTENT)) * SIZE, ((EXTENT - x2) / (2 * EXTENT)) * SIZE];
		const nrm = Math.hypot(ramp.a1, ramp.a2);
		if (nrm > 1e-12) {
			const p0 = [(-ramp.b * ramp.a1) / (nrm * nrm), (-ramp.b * ramp.a2) / (nrm * nrm)];
			const d = [-ramp.a2 / nrm, ramp.a1 / nrm];
			const L = 4 * EXTENT;
			const a = toPx(p0[0] - L * d[0], p0[1] - L * d[1]);
			const b = toPx(p0[0] + L * d[0], p0[1] + L * d[1]);
			ctx.strokeStyle = active ? ACCENT : "#555";
			ctx.lineWidth = active ? 2.5 : 1.25;
			ctx.beginPath();
			ctx.moveTo(...a);
			ctx.lineTo(...b);
			ctx.stroke();
		}
	}

	// Svelte action: redraw whenever the ramp or the highlight changes.
	function tile(canvas, params) {
		draw(canvas, params);
		return { update: (p) => draw(canvas, p) };
	}
</script>

<div class="gallery" role="group" aria-label="Ramps with the biggest weights">
	{#each top as { j, w } (j)}
		<button
			class="tile"
			class:active={highlight === j}
			aria-label="Ramp {j + 1}, weight {fmtW(w)}. Highlights its hinge line on the plot."
			onmouseenter={() => (highlight = j)}
			onmouseleave={() => (highlight = null)}
			onfocus={() => (highlight = j)}
			onblur={() => (highlight = null)}
		>
			<canvas width={SIZE} height={SIZE} use:tile={{ ramp: ramps[j], active: highlight === j }}
			></canvas>
			<!-- two lines so the label fits narrow tiles -->
			<span class="tile-label">ramp {j + 1}<br />weight {fmtW(w)}</span>
		</button>
	{/each}
</div>

<style>
	.gallery {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
		gap: 0.5rem;
		margin-top: 0.75rem;
	}

	.tile {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.25rem;
		padding: 0.4rem;
		background: var(--color-bg);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-sm);
		cursor: default;
	}

	.tile:hover,
	.tile:focus-visible,
	.tile.active {
		border-color: #7b3fa0;
		outline: none;
	}

	canvas {
		width: 4rem;
		height: 4rem;
		border: 1px solid var(--color-gray-200);
	}

	.tile-label {
		font-family: var(--font-sans);
		font-size: 12px;
		color: var(--color-fg-light);
		font-variant-numeric: tabular-nums;
		line-height: 1.3;
		text-align: center;
		white-space: nowrap;
	}
</style>
