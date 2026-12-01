<script>
	// Sandbox step 11: average accuracy over 50 random datasets for each number of features
	// (data from scripts/investigate.js). Three lines with light 25th–75th percentile bands,
	// labelled directly at their right ends. SVG + d3 scales, no Threlte.
	// Colours checked with the dataviz palette validator (light surface, all pairs pass);
	// none of them is the blue/red class colour.
	import { scaleLinear, line as d3line, area as d3area } from "d3";
	import data from "$data/investigation.json";

	// highlightDegree: the sandbox's current degree, marked with dots (null = no marker)
	// sandboxFeatures: where the sandbox's own range ends (/revision's takeaway); everything to
	// the right of it is shaded as "beyond the sandbox" (null = no marker)
	let { highlightDegree = null, sandboxFeatures = null } = $props();

	const SERIES = [
		{
			key: "train",
			label: "Training",
			sub: "real labels",
			color: "#6A4C93",
			dash: null
		},
		{
			key: "test",
			label: "New test points",
			sub: "real labels",
			color: "#009988",
			dash: null
		},
		{
			key: "shuffled",
			label: "Training",
			sub: "shuffled labels",
			color: "#B8650A",
			dash: "6 4"
		}
	];

	let width = $state(600);
	let height = $state(400);
	const margin = $derived({
		top: 28,
		right: width < 480 ? 104 : 132,
		bottom: 52,
		left: 48
	});
	const iw = $derived(Math.max(10, width - margin.left - margin.right));
	const ih = $derived(Math.max(10, height - margin.top - margin.bottom));

	const rows = data.rows;
	const N = data.nTrain;
	const x = $derived(scaleLinear().domain([0, 66]).range([0, iw]));
	const y = $derived(scaleLinear().domain([0.4, 1]).range([ih, 0]));
	// Every feature count gets a tick mark; labels skip any that would crowd the previous one
	// (on a phone, 2 / 5 / 9 are only a few pixels apart).
	const xTicks = rows.map((r) => r.features);
	const MIN_TICK_GAP = 22;
	const labelledTicks = $derived.by(() => {
		const out = new Set();
		let lastX = -Infinity;
		for (const t of xTicks) {
			if (x(t) - lastX >= MIN_TICK_GAP) {
				out.add(t);
				lastX = x(t);
			}
		}
		return out;
	});
	const yTicks = [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];

	const linePath = (key) =>
		d3line()
			.x((r) => x(r.features))
			.y((r) => y(r[key].mean))(rows);
	const bandPath = (key) =>
		d3area()
			.x((r) => x(r.features))
			.y0((r) => y(r[key].p25))
			.y1((r) => y(r[key].p75))(rows);

	// End labels: start at each line's last value, then push apart so they never overlap.
	const LABEL_GAP = 30;
	const endLabels = $derived.by(() => {
		const last = rows.at(-1);
		const items = SERIES.map((s) => ({ ...s, ty: y(last[s.key].mean) })).sort(
			(a, b) => a.ty - b.ty
		);
		for (let i = 1; i < items.length; i++) {
			items[i].ty = Math.max(items[i].ty, items[i - 1].ty + LABEL_GAP);
		}
		return items;
	});

	const pct = (v) => `${Math.round(v * 100)}%`;
	const highlightRow = $derived(
		rows.find((r) => r.degree === highlightDegree) ?? null
	);

	// hover: nearest feature count
	let hover = $state(null);
	function onMove(e) {
		const rect = e.currentTarget.getBoundingClientRect();
		const px = e.clientX - rect.left;
		let best = rows[0];
		for (const r of rows)
			if (Math.abs(x(r.features) - px) < Math.abs(x(best.features) - px))
				best = r;
		hover = best;
	}
</script>

<div class="chart">
	<figure>
		<div class="plot" bind:clientWidth={width} bind:clientHeight={height}>
			<svg {width} {height} role="img" aria-labelledby="summary-title">
				<title id="summary-title">
					Average accuracy over {data.seeds} datasets as features are added: training
					accuracy and test accuracy with real labels, and training accuracy with
					shuffled labels.
				</title>
				<g transform="translate({margin.left},{margin.top})">
					<!-- /revision: feature counts beyond the sandbox's range, lightly shaded (under everything) -->
					{#if sandboxFeatures !== null}
						<rect
							class="beyond"
							x={x(sandboxFeatures)}
							y="0"
							width={Math.max(0, iw - x(sandboxFeatures))}
							height={ih}
						/>
					{/if}
					<!-- grid + y axis -->
					{#each yTicks as t (t)}
						<line class="grid" x1="0" x2={iw} y1={y(t)} y2={y(t)} />
						<text class="tick" x="-8" y={y(t)} dy="0.32em" text-anchor="end"
							>{pct(t)}</text
						>
					{/each}
					<!-- "guessing" line at 50% -->
					<line class="guess" x1="0" x2={iw} y1={y(0.5)} y2={y(0.5)} />
					<text class="guess-label" x="6" y={y(0.5)} dy="-0.4em">guessing</text>

					<!-- x axis -->
					<line class="axis" x1="0" x2={iw} y1={ih} y2={ih} />
					{#each xTicks as t (t)}
						<line class="axis" x1={x(t)} x2={x(t)} y1={ih} y2={ih + 4} />
						<text class="tick" x={x(t)} y={ih + 16} text-anchor="middle"
							>{labelledTicks.has(t) ? t : ""}</text
						>
					{/each}
					<text class="axis-title" x={iw / 2} y={ih + 40} text-anchor="middle"
						>Number of features</text
					>

					<!-- /revision: the sandbox's range ends here -->
					{#if sandboxFeatures !== null}
						<line class="sandbox-end" x1={x(sandboxFeatures)} x2={x(sandboxFeatures)} y1="0" y2={ih} />
						<!-- in the empty area under the training lines, above the test line's band -->
						<text class="marker-label" x={x(sandboxFeatures) + 6} y={y(0.7)}>← the sandbox</text>
						<text class="marker-label" x={x(sandboxFeatures) + 6} y={y(0.7) + 15}>went up to here</text>
					{/if}

					<!-- marker at features = training points -->
					<line class="marker" x1={x(N)} x2={x(N)} y1="0" y2={ih} />
					<!-- bottom of the plot, where the lines never go (they stay above 50%) -->
					<text class="marker-label" x={x(N) + 6} y={ih - 24}>= number of</text>
					<text class="marker-label" x={x(N) + 6} y={ih - 9}>training points ({N})</text>

					<!-- bands under lines -->
					{#each SERIES as s (s.key)}
						<path d={bandPath(s.key)} fill={s.color} opacity="0.12" />
					{/each}
					{#each SERIES as s (s.key)}
						<path
							d={linePath(s.key)}
							fill="none"
							stroke={s.color}
							stroke-width="2.5"
							stroke-dasharray={s.dash}
							stroke-linejoin="round"
						/>
					{/each}

					<!-- the sandbox's current degree -->
					{#if highlightRow}
						<line
							class="current"
							x1={x(highlightRow.features)}
							x2={x(highlightRow.features)}
							y1="0"
							y2={ih}
						/>
						{#each SERIES as s (s.key)}
							<circle
								cx={x(highlightRow.features)}
								cy={y(highlightRow[s.key].mean)}
								r="5"
								fill={s.color}
								stroke="white"
								stroke-width="2"
							/>
						{/each}
					{/if}

					<!-- direct labels at the line ends -->
					{#each endLabels as s (s.key)}
						<line
							x1={x(rows.at(-1).features) + 4}
							x2={iw + 8}
							y1={y(rows.at(-1)[s.key].mean)}
							y2={s.ty}
							stroke={s.color}
							stroke-width="1"
						/>
						<circle cx={iw + 10} cy={s.ty} r="3" fill={s.color} />
						<text class="end-label" x={iw + 16} y={s.ty} dy="-0.1em"
							>{s.label}</text
						>
						<text class="end-sub" x={iw + 16} y={s.ty} dy="1.05em">{s.sub}</text
						>
					{/each}

					<!-- hover layer -->
					{#if hover}
						<line
							class="crosshair"
							x1={x(hover.features)}
							x2={x(hover.features)}
							y1="0"
							y2={ih}
						/>
					{/if}
					<rect
						class="hit"
						width={iw}
						height={ih}
						role="presentation"
						onpointermove={onMove}
						onpointerleave={() => (hover = null)}
					/>
				</g>
			</svg>
			{#if hover}
				<div
					class="tooltip"
					style:left="{margin.left + x(hover.features)}px"
					style:top="{margin.top}px"
					class:flip={x(hover.features) > iw / 2}
				>
					<strong>{hover.features} features</strong> (degree {hover.degree})
					{#each SERIES as s (s.key)}
						<div class="tt-row">
							<span class="swatch" style:background={s.color}></span>
							{s.label}, {s.sub}: <b>{pct(hover[s.key].mean)}</b>
						</div>
					{/each}
				</div>
			{/if}
		</div>
		<figcaption>
			Average over {data.seeds} random datasets ({data.nTrain} training points, {data.nTest}
			test points each). Shaded bands: middle half of the datasets.
			{#if highlightRow}Dots: your slider's setting ({highlightRow.features} features).{/if}
		</figcaption>
	</figure>
	<details class="numbers">
		<summary>Show the numbers</summary>
		<table>
			<thead>
				<tr
					><th>Features</th><th>Training</th><th>Test</th><th
						>Training, shuffled</th
					></tr
				>
			</thead>
			<tbody>
				{#each rows as r (r.degree)}
					<tr>
						<td>{r.features}</td>
						<td>{pct(r.train.mean)}</td>
						<td>{pct(r.test.mean)}</td>
						<td>{pct(r.shuffled.mean)}</td>
					</tr>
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
		margin: 0;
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

	.beyond {
		fill: #000;
		opacity: 0.035;
	}

	.sandbox-end {
		stroke: #b88a00;
		stroke-width: 1.5;
	}

	.current {
		stroke: #bbb;
	}

	.end-label {
		font-size: 13px;
		font-weight: 700;
		fill: #222;
	}

	.end-sub {
		font-size: 12px;
		fill: #666;
	}

	.crosshair {
		stroke: #888;
		pointer-events: none;
	}

	.hit {
		fill: transparent;
	}

	.tooltip {
		position: absolute;
		transform: translateX(12px);
		padding: 0.5rem 0.65rem;
		font-size: 13px;
		background: var(--color-bg);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-sm);
		box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
		pointer-events: none;
		white-space: nowrap;
	}

	.tooltip.flip {
		transform: translateX(calc(-100% - 12px));
	}

	.tt-row {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		margin-top: 0.2rem;
	}

	.swatch {
		width: 0.7rem;
		height: 0.2rem;
		border-radius: 2px;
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
