<script>
	// Accuracy readout shared by the "Try it yourself" steps (4.1 line, 4.3 plane) and the
	// sandbox (step 10). Optional props, used by the sandbox:
	//   label       heading text (default "Accuracy")
	//   celebrate   turn green at 100% (default true; the sandbox's test readout passes false so
	//               it never looks like a success badge)
	//   best        best `correct` so far: drawn as a tick on the bar with a "Best so far" note,
	//               so a drop from it is easy to see (null = not shown)
	//   showCount   the "… of … points on the correct side" line (default true). /revision design
	//               rule (user decision): accuracy labels show the percentage only, no point count.
	let {
		correct,
		total,
		label = "Accuracy",
		celebrate = true,
		best = null,
		showCount = true
	} = $props();

	const pct = $derived(Math.round((correct / total) * 100));
	const bestPct = $derived(best === null ? null : Math.round((best / total) * 100));
	const belowBest = $derived(bestPct !== null && pct < bestPct);
	const perfect = $derived(celebrate && correct === total);
</script>

<div class="readout" class:perfect aria-live="polite">
	<span class="readout-label">{label}</span>
	<span class="readout-value">{pct}%</span>
	<div class="bar-wrap">
		<div class="bar">
			<div class="bar-fill" style:width="{pct}%"></div>
		</div>
		{#if bestPct !== null}
			<div class="best-tick" style:left="{bestPct}%" aria-hidden="true"></div>
		{/if}
	</div>
	{#if showCount}
		<span class="readout-note">
			{#if perfect}
				All {total} points are on the correct side.
			{:else}
				{correct} of {total} points on the correct side
			{/if}
		</span>
	{/if}
	{#if bestPct !== null}
		<span class="best-note" class:below={belowBest}>
			Best so far: {bestPct}%{#if belowBest}, {bestPct - pct}
				{bestPct - pct === 1 ? "point" : "points"} higher than now{/if}
		</span>
	{/if}
</div>

<style>
	.readout {
		display: grid;
		grid-template-columns: auto 1fr;
		align-items: baseline;
		gap: 0.25rem 1rem;
		margin-top: 1rem;
		padding-top: 1rem;
		border-top: 1px solid var(--color-border);
		font-family: var(--font-sans);
	}

	.readout-label {
		font-size: var(--14px, 14px);
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--color-fg-light);
	}

	.readout-value {
		justify-self: end;
		font-size: var(--32px, 32px);
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}

	.bar-wrap {
		position: relative;
		grid-column: 1 / -1;
	}

	/* "best so far" tick: sticks out above and below the bar */
	.best-tick {
		position: absolute;
		top: -4px;
		bottom: -4px;
		width: 3px;
		margin-left: -1.5px;
		background: #d9a400;
		border-radius: 2px;
	}

	.best-note {
		grid-column: 1 / -1;
		font-size: var(--14px, 14px);
		color: #7a5c00;
	}

	.best-note.below {
		font-weight: 700;
	}

	.bar {
		grid-column: 1 / -1;
		height: 0.5rem;
		background: var(--color-gray-200);
		border-radius: 999px;
		overflow: hidden;
	}

	.bar-fill {
		height: 100%;
		background: var(--color-gray-800);
		transition: width calc(var(--1s) * 0.15);
	}

	.perfect .bar-fill {
		background: #228833;
	}

	.readout-note {
		grid-column: 1 / -1;
		font-size: var(--14px, 14px);
		color: var(--color-fg-light);
	}

	.perfect .readout-note {
		color: #228833;
		font-weight: 700;
	}
</style>
