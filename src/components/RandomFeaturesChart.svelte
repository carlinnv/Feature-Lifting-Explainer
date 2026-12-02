<script>
	// /revision step 12, "What happened?" (RANDOM_FEATURES_SPEC.md §4.4): average training and test
	// accuracy over 50 random datasets + ramp sets, for each number of ramps (log scale), from
	// scripts/investigate-random.js. Light 25th–75th percentile band on the test line, a dashed
	// line at k = number of training points, a faint "guessing" line at 50%, lines labelled
	// directly. Same look and colours as SummaryChart.svelte (neither is the class blue/red).
	//
	// Optional props (SWEEP_TOGGLE_SPEC.md §2–§3, step 11's Sweep view), all off by default so
	// step 12 renders as before:
	//   dataset      "circles" (default, top-level rows) | "xor" (data.xor.rows)
	//   currentK     faint vertical line at that k, filled dots on both average lines, "{k} ramps"
	//   currentTest  0–1: hollow dot at (currentK, currentTest), the reader's own run, "your ramps"
	import { scaleLog, scaleLinear, line as d3line, area as d3area } from "d3";
	import data from "$data/randomFeatures.json";

	let { dataset = "circles", currentK = null, currentTest = null } = $props();

	const SERIES = [
		{ key: "train", label: "Training points", color: "#6A4C93" },
		{ key: "test", label: "New test points", color: "#009988" }
	];

	let width = $state(600);
	let height = $state(400);
	const margin = $derived({ top: 24, right: width < 480 ? 92 : 118, bottom: 52, left: 48 });
	const iw = $derived(Math.max(10, width - margin.left - margin.right));
	const ih = $derived(Math.max(10, height - margin.top - margin.bottom));

	const rows = $derived(dataset === "xor" ? data.xor.rows : data.rows);
	const N = data.nTrain;
	const x = $derived(scaleLog().domain([1, 1000]).range([0, iw]));
	const y = $derived(scaleLinear().domain([0.4, 1]).range([ih, 0]));
	const xTicks = [1, 3, 10, 30, 100, 300, 1000];
	const yTicks = [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
	const pct = (v) => `${Math.round(v * 100)}%`;
	const fmtK = (k) => (k >= 1000 ? "1,000" : String(k));

	// marker: the average row at the reader's k (k is always one of the slider stops)
	const markRow = $derived(currentK === null ? null : (rows.find((r) => r.k === currentK) ?? null));
	const mx = $derived(markRow ? x(markRow.k) : 0);
	// "{k} ramps" sits above the plot; anchored so it never runs past either end
	const kAnchor = $derived(mx < 40 ? "start" : mx > iw - 40 ? "end" : "middle");
	// "your ramps" sits left of the hollow dot (right of the dashed "= number of training
	// points" label side), unless the dot is too close to the left edge
	const yourLeft = $derived(mx > 80);

	const linePath = (key) =>
		d3line()
			.x((r) => x(r.k))
			.y((r) => y(r[key].mean))(rows);
	const testBand = $derived(
		d3area()
			.x((r) => x(r.k))
			.y0((r) => y(r.test.p25))
			.y1((r) => y(r.test.p75))(rows)
	);

	// end labels, pushed apart so they never overlap
	const LABEL_GAP = 22;
	const endLabels = $derived.by(() => {
		const last = rows.at(-1);
		const items = SERIES.map((s) => ({ ...s, ty: y(last[s.key].mean) })).sort((a, b) => a.ty - b.ty);
		for (let i = 1; i < items.length; i++) items[i].ty = Math.max(items[i].ty, items[i - 1].ty + LABEL_GAP);
		return items;
	});
</script>

<div class="chart">
	<figure>
		<div class="plot" bind:clientWidth={width} bind:clientHeight={height}>
			<svg {width} {height} role="img" aria-labelledby="rf-title">
				<title id="rf-title">
					Average training and test accuracy over {data.seeds} random datasets as the number of
					random ramp features grows from 1 to 1,000. Test accuracy rises, drops near {N} ramps,
					then rises again.
				</title>
				<g transform="translate({margin.left},{margin.top})">
					{#each yTicks as t (t)}
						<line class="grid" x1="0" x2={iw} y1={y(t)} y2={y(t)} />
						<text class="tick" x="-8" y={y(t)} dy="0.32em" text-anchor="end">{pct(t)}</text>
					{/each}
					<line class="guess" x1="0" x2={iw} y1={y(0.5)} y2={y(0.5)} />
					<text class="guess-label" x={iw - 4} y={y(0.5)} dy="-0.4em" text-anchor="end">guessing</text>

					<line class="axis" x1="0" x2={iw} y1={ih} y2={ih} />
					{#each xTicks as t (t)}
						<line class="axis" x1={x(t)} x2={x(t)} y1={ih} y2={ih + 4} />
						<text class="tick" x={x(t)} y={ih + 16} text-anchor="middle">{fmtK(t)}</text>
					{/each}
					<text class="axis-title" x={iw / 2} y={ih + 40} text-anchor="middle"
						>Number of ramps (log scale)</text
					>

					<!-- k = number of training points -->
					<line class="marker" x1={x(N)} x2={x(N)} y1="0" y2={ih} />
					<text class="marker-label" x={x(N) + 6} y={ih - 24}>= number of</text>
					<text class="marker-label" x={x(N) + 6} y={ih - 9}>training points ({N})</text>

					<path d={testBand} fill="#009988" opacity="0.14" />
					{#each SERIES as s (s.key)}
						<path class="series" data-key={s.key} d={linePath(s.key)} fill="none" stroke={s.color} stroke-width="2.5" stroke-linejoin="round" />
					{/each}

					<!-- the reader's k: faint line, dots on the averages, hollow dot for their own run -->
					{#if markRow}
						<line class="current" x1={mx} x2={mx} y1="0" y2={ih} />
						<text class="current-label" x={mx} y="-8" text-anchor={kAnchor}
							>{markRow.k.toLocaleString("en-US")} {markRow.k === 1 ? "ramp" : "ramps"}</text
						>
						{#each SERIES as s (s.key)}
							<circle class="avg-dot" data-key={s.key} cx={mx} cy={y(markRow[s.key].mean)} r="5" fill={s.color} stroke="white" stroke-width="2" />
						{/each}
						{#if currentTest !== null}
							<circle class="your-dot" cx={mx} cy={y(currentTest)} r="6" fill="white" stroke="#009988" stroke-width="2.5" />
							<text
								class="your-label"
								x={yourLeft ? mx - 10 : mx + 10}
								y={y(currentTest)}
								dy="0.32em"
								text-anchor={yourLeft ? "end" : "start"}>your ramps</text
							>
						{/if}
					{/if}

					{#each endLabels as s (s.key)}
						<circle cx={iw + 10} cy={s.ty} r="3" fill={s.color} />
						<text class="end-label" x={iw + 16} y={s.ty} dy="0.32em">{s.label}</text>
					{/each}
				</g>
			</svg>
		</div>
		<figcaption>
			Average over {data.seeds} random datasets, each with its own random ramps ({data.nTrain} training
			points, {data.nTest} test points). Shaded band: middle half of the datasets.
		</figcaption>
	</figure>
	<details class="numbers">
		<summary>Show the numbers</summary>
		<table>
			<thead><tr><th>Ramps</th><th>Training</th><th>Test</th></tr></thead>
			<tbody>
				{#each rows as r (r.k)}
					<tr><td>{fmtK(r.k)}</td><td>{pct(r.train.mean)}</td><td>{pct(r.test.mean)}</td></tr>
				{/each}
			</tbody>
		</table>
	</details>
</div>

<style>
	.chart {
		display: flex;
		flex-direction: column;
		height: 100%;
		padding: 1.5rem 1.5rem 1rem;
		font-family: var(--font-sans);
		box-sizing: border-box;
	}

	figure {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
		margin: 0;
	}

	.plot {
		position: relative;
		flex: 1;
		min-height: 0;
	}

	svg {
		position: absolute;
		inset: 0;
		overflow: visible;
	}

	.grid {
		stroke: #ececec;
	}

	.axis {
		stroke: #999;
	}

	.tick {
		font-size: 12px;
		fill: #666;
		font-variant-numeric: tabular-nums;
	}

	.axis-title {
		font-size: 13px;
		fill: #444;
	}

	.guess {
		stroke: #aaa;
		stroke-dasharray: 2 3;
	}

	.guess-label {
		font-size: 12px;
		fill: #777;
	}

	.marker {
		stroke: #555;
		stroke-dasharray: 5 4;
	}

	.marker-label {
		font-size: 12px;
		fill: #444;
	}

	.current {
		stroke: #bbb;
		stroke-width: 1.5;
	}

	.current-label {
		font-size: 12px;
		font-weight: 700;
		fill: #444;
	}

	.your-label {
		font-size: 12px;
		font-weight: 700;
		fill: #007a6d;
		paint-order: stroke;
		stroke: white;
		stroke-width: 3px;
	}

	.end-label {
		font-size: 13px;
		font-weight: 700;
		fill: #222;
	}

	figcaption {
		margin-top: 0.5rem;
		font-size: 13px;
		color: var(--color-fg-light);
	}

	.numbers {
		margin-top: 0.25rem;
		font-size: 13px;
	}

	.numbers summary {
		cursor: pointer;
		color: var(--color-fg-light);
	}

	.numbers table {
		margin-top: 0.4rem;
		border-collapse: collapse;
		font-variant-numeric: tabular-nums;
	}

	.numbers th,
	.numbers td {
		padding: 0.1rem 0.6rem;
		text-align: right;
		border-bottom: 1px solid var(--color-border);
	}
</style>
