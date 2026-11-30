<script>
	// Sandbox step 10: build the classifier's feature list by tapping.
	// Tap a feature in the list to add it to "Your features"; tap one in "Your features" to
	// remove it. (User decision: tap only. An earlier drag-and-drop version was sometimes laggy
	// and didn't always drop into the box.) Each row also has an "+ all" button.
	import { sandbox } from "$stores/explainer.svelte.js";
	import { polyTerms, R2 } from "$utils/polyClassifier.js";

	// Rows of features up to x^4 terms (user decision: higher powers removed from the sandbox;
	// at most 14 single terms + x1² + x2²).
	const PALETTE_DEGREE = 4;

	const rows = Array.from({ length: PALETTE_DEGREE }, (_, i) => {
		const d = i + 1;
		const terms = polyTerms(d).filter((t) => t.a + t.b === d);
		// x1² + x2² (the earlier sections' z) leads the degree-2 row as its own chip
		return { degree: d, terms: d === 2 ? [R2, ...terms] : terms };
	});

	const isSelected = (t) => sandbox.selected.includes(t.key);
	// "+ all" adds every single term of that degree; x1² + x2² is a combination, so it's left out
	// (the feature counts then match "every term up to degree d")
	const singleTerms = (row) => row.terms.filter((t) => !t.combined);
	const rowFull = (row) => singleTerms(row).every(isSelected);
	const plain = (t) => t.html.replace(/<[^>]+>/g, "");

	function addRow(row) {
		for (const t of singleTerms(row)) sandbox.add(t.key);
	}
</script>

{#snippet chip(t, from)}
	{@const key = t.key}
	{@const placed = from === "palette" && isSelected(t)}
	<button
		class="chip"
		class:placed
		class:zone-chip={from === "zone"}
		disabled={placed}
		aria-label={from === "zone" ? `Remove ${plain(t)}` : `Add ${plain(t)}`}
		onclick={() =>
			from === "palette" ? sandbox.add(key) : sandbox.remove(key)}
	>
		{@html t.html}
		{#if from === "zone"}<span class="x" aria-hidden="true">×</span>{/if}
	</button>
{/snippet}

{#snippet paletteRow(row)}
	<div class="row">
		<div class="row-chips">
			{#each row.terms as t (t.key)}
				{@render chip(t, "palette")}
			{/each}
		</div>
		<!-- no "degree" labels (user decision: the term would be new and unexplained here) -->
		<button
			class="add-all"
			aria-label="Add every feature in this row"
			disabled={rowFull(row)}
			onclick={() => addRow(row)}>+ all</button
		>
	</div>
{/snippet}

<div class="picker">
	<div class="zone">
		<div class="zone-head">
			<span class="zone-title">Your features</span>
			<button class="reset" onclick={() => sandbox.reset()}>Reset</button>
		</div>
		<div class="zone-chips">
			{#each sandbox.terms as t (t.key)}
				{@render chip(t, "zone")}
			{:else}
				<span class="empty"
					>No features: the classifier can only guess one color.</span
				>
			{/each}
		</div>
	</div>

	<div class="palette">
		<p class="palette-title">Tap a feature to add it</p>
		{#each rows as row (row.degree)}
			{@render paletteRow(row)}
		{/each}
	</div>
</div>

<style>
	.picker {
		margin-top: 1rem;
		font-family: var(--font-sans);
		font-size: var(--14px, 14px);
	}

	.zone {
		padding: 0.6rem 0.75rem 0.75rem;
		background: var(--color-gray-50);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
	}

	.zone-head {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		margin-bottom: 0.5rem;
	}

	.zone-title {
		font-weight: 700;
	}

	.reset {
		padding: 0;
		font-size: var(--14px, 14px);
		color: var(--color-fg-light);
		background: none;
		border: none;
		text-decoration: underline;
		cursor: pointer;
	}

	.zone-chips,
	.row-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		min-height: 2rem;
	}

	/* with dozens of features the list scrolls, so the scores below stay in view */
	.zone-chips {
		max-height: 6.5rem;
		overflow-y: auto;
		align-content: flex-start;
	}

	.empty {
		align-self: center;
		color: var(--color-fg-light);
	}

	.palette {
		margin-top: 0.75rem;
	}

	.palette-title {
		margin: 0 0 0.4rem;
		color: var(--color-fg-light);
	}

	.row {
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: start;
		gap: 0.5rem;
		padding: 0.3rem 0;
		border-top: 1px solid var(--color-border);
	}

	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.2rem 0.6rem;
		font-family: var(--font-serif);
		font-size: var(--16px, 16px);
		color: var(--color-fg);
		background: var(--color-bg);
		border: 1px solid var(--color-gray-400);
		border-radius: 999px;
		cursor: pointer;
	}

	.chip:hover:not(:disabled) {
		border-color: var(--color-gray-800);
	}

	.chip.placed {
		opacity: 0.35;
		cursor: default;
		border-style: dashed;
	}

	.chip.zone-chip {
		color: var(--color-white);
		background: var(--color-gray-900);
		border-color: var(--color-gray-900);
	}

	.x {
		font-family: var(--font-sans);
		font-size: 14px;
		opacity: 0.7;
	}

	.add-all {
		padding: 0.2rem 0.55rem;
		font-size: 12px;
		font-weight: 700;
		color: var(--color-fg);
		background: var(--color-bg);
		border: 1px solid var(--color-gray-400);
		border-radius: 999px;
		cursor: pointer;
		white-space: nowrap;
	}

	.add-all:disabled {
		opacity: 0.35;
		cursor: default;
	}
</style>
