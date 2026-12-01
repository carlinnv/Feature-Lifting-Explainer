<script>
	import { Canvas } from "@threlte/core";
	import { NoToneMapping } from "three";
	import Scrolly from "$components/helpers/Scrolly.svelte";
	import Scene from "$components/three/Scene.svelte";
	import Readout from "$components/Readout.svelte";
	import {
		lineScore,
		planeScore,
		plane,
		PLANE_MIN,
		PLANE_MAX,
		TILT_MAX,
		tiltedPlaneScore,
		collapse,
		liftStep,
		challenge,
		challengeScore,
		selectFeature,
		sandbox,
		COLORS
	} from "$stores/explainer.svelte.js";
	import CollapseScene from "$components/three/CollapseScene.svelte";
	import ChallengeScene3D from "$components/three/ChallengeScene3D.svelte";
	import ChallengeScene2D from "$components/three/ChallengeScene2D.svelte";
	import SandboxScene2D from "$components/three/SandboxScene2D.svelte";
	import FeaturePicker from "$components/FeaturePicker.svelte";
	import SummaryChart from "$components/SummaryChart.svelte";
	import {
		fit,
		accuracy,
		termFromKey,
		compareTerms,
		polyTerms,
		featureCount
	} from "$utils/polyClassifier.js";
	import { shuffleLabels } from "$data/noisyCircles.js";
	import { FEATURES, featureById, featureRange } from "$utils/features.js";
	import { xor } from "$data/xor.js";
	import { fade } from "svelte/transition";
	import { circles } from "$data/circles.js";
	import { scorePlane, planeBowlCircle } from "$utils/lift.js";
	import { gsap } from "gsap";
	import { untrack } from "svelte";
	import { resolve } from "$app/paths";

	// Title arrow: glide down to the first section (jump instead if the reader prefers
	// reduced motion).
	let explainerEl = $state();
	function scrollToStart() {
		const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		explainerEl?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
	}

	let scrollIndex = $state(undefined);

	// 4.2: the "distance from the center" answer is hidden behind a Reveal answer button.
	let answerShown = $state(false);
	// Before any step is in view, show the first step's visual.
	const step = $derived(scrollIndex ?? 0);

	// The reader's chosen plane height as plain text (2.90 → "2.9", 5.00 → "5"), for the
	// "How can a flat cut make a circle?" step's "points with z < … are predicted blue" sentence.
	const cutValue = $derived(String(Number(plane.t.toFixed(2))));

	// Entering the "How can a flat cut…?" step snaps the plane to a 100% cut (user decision), so the
	// sentence above describes a perfect split. The perfect range is found once by scanning the
	// slider's own steps; the plane glides to the middle of that range. If it was moved, a
	// short note says so.
	const PLANE_STEP = 0.05;
	const perfectRange = (() => {
		let lo = null;
		let hi = null;
		for (let t = PLANE_MIN; t <= PLANE_MAX + 1e-9; t += PLANE_STEP) {
			const v = Math.round(t / PLANE_STEP) * PLANE_STEP;
			if (scorePlane(v, 0, circles).correct === circles.length) {
				lo ??= v;
				hi = v;
			}
		}
		return { lo, hi };
	})();
	let snappedFrom = $state(null);

	// "faint rings" text cue: each bump flashes the rings in the 4.4 2D view (CollapseScene).
	let ringFlash = $state(0);
	const flashRings = () => ringFlash++;
	function snapToPerfectCut() {
		if (perfectRange.lo === null || planeScore.current.correct === circles.length) return;
		const from = plane.t;
		// middle of the perfect range, on the slider's step grid (user decision: clearer split)
		const to = Math.round((perfectRange.lo + perfectRange.hi) / 2 / PLANE_STEP) * PLANE_STEP;
		snappedFrom = from;
		gsap.to(plane, { t: to, duration: 0.7, ease: "power2.inOut" });
	}

	const lineCorrect = $derived(Math.round(lineScore.current.accuracy * circles.length));
	const planeCorrect = $derived(planeScore.current.correct);

	// Section 4.4: at step 5 the user clicks "Collapse into 2D", which splits the visual into the
	// 3D view (left) and a clone that collapses into 2D (right). Kept through step 8 (tilt).
	const split = $derived(step >= 5 && step <= 8 && collapse.on);
	const showCollapseButton = $derived(step === 5 && !collapse.on);

	// Step 8 (/revision): the plane can tilt. Readout and 2D circle use the tilted plane.
	const TILT_STEP = 0.05;
	const tiltedCorrect = $derived(tiltedPlaneScore.current.correct);
	const tiltCircle = $derived(planeBowlCircle(plane.t, plane.tilt));

	// Section 4.5: the XOR challenge (step 9) replaces the visual with its own 3D (left) and 2D
	// (right) views; step 10 ("What we've learned so far") keeps them as the reader left them.
	// The main scene stays mounted underneath (hidden) so scrolling back is seamless.
	// The sandbox (steps 11–13) does the same with its own view on top; step 14 shows the chart.
	const inChallenge = $derived(step === 9 || step === 10);
	const covered = $derived(step >= 9);
	const inSandbox = $derived(step >= 11 && step <= 13);
	const inTakeaway = $derived(step === 14);

	const challengeCorrect = $derived(challengeScore.current.correct);
	const challengeFeature = $derived(featureById(challenge.featureId));
	const challengeRange = $derived(featureRange(xor, challengeFeature.fn));
	// The 3D view (and the side shading) appears only when the user presses Submit with every
	// point right (user decision); it then stays. A wrong submit shows a short message, which
	// clears as soon as the feature or plane height changes.
	let submitMessage = $state("");
	function submitChallenge() {
		if (challengeCorrect === xor.length) {
			challenge.revealed = true;
			submitMessage = "";
		} else {
			submitMessage = `Not quite: ${challengeCorrect} of ${xor.length} points are on the correct side. Try moving the cut or picking a different feature. Get all ${xor.length} right to unlock the 3D view.`;
		}
	}
	$effect(() => {
		challenge.featureId;
		challenge.t;
		submitMessage = "";
	});

	// Step 12: guided path. Fixed stages, each one change; separate from the reader's own picks
	// in step 13 (user decision), so sandbox.selected is never touched here. Stage C includes
	// x1, x2 (user decision, "for now"). Stage D shuffles the training labels (user decision).
	// Numbers checked in Node (see DEVLOG): A 90/88, B 100/85, C 100/83, D 100/46.
	const ALL_KEYS = ["r2", ...polyTerms(4).map((t) => t.key)];
	const shuffledTrain = shuffleLabels(sandbox.train);
	const terms = (keys) => keys.map(termFromKey).sort(compareTerms);
	const GUIDED = [
		{ keys: ["r2"], points: sandbox.train },
		{ keys: ["r2", "2,0", "1,1", "0,2"], points: sandbox.train },
		{ keys: ALL_KEYS, points: sandbox.train },
		{ keys: ALL_KEYS, points: shuffledTrain }
	].map((g) => {
		const model = fit(g.points, terms(g.keys));
		return { ...g, model, train: accuracy(model, g.points), test: accuracy(model, sandbox.test) };
	});
	const LAST_STAGE = GUIDED.length - 1;
	let stage = $state(0);
	const guided = $derived(GUIDED[stage]);
	// "best so far" for the guided path: the best test score among the stages seen
	const guidedBest = $derived(Math.max(...GUIDED.slice(0, stage + 1).map((g) => g.test.correct)));
	const nextStage = () => (stage = Math.min(stage + 1, LAST_STAGE));
	const scrollToFreePlay = () => {
		const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		freePlayEl?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
	};
	let freePlayEl = $state();
	// last settled step, so step 12 knows which way the reader came from
	let prevStep = 0;

	// Sandbox (steps 11–13). Draft wording by Claude Code; the user will revise.
	const nFeatures = $derived(sandbox.terms.length);
	// the straight-line fit is exactly the starting x1, x2 pair
	// Keep the sandbox's best test score so far (for the "Best so far" marker).
	$effect(() => {
		const c = sandbox.testScore.correct;
		untrack(() => sandbox.recordTest(c));
	});
	const isLine = $derived(
		nFeatures === 2 && sandbox.terms.every((t) => t.a + t.b === 1)
	);

	// 2-decimal display without "-0.00" (the x1·x2 slider passes through tiny negatives near 0)
	const fmt = (v) => (Math.abs(v) < 0.005 ? 0 : v).toFixed(2);

	// Only react once the step has settled: Scrolly can report a neighbouring step for a moment
	// while jumping (e.g. 4 → 6 → 5 on narrow screens), which must not trigger these.
	const SETTLE_MS = 300;
	$effect(() => {
		const s = step;
		const timer = setTimeout(() => {
			// Scrolling back above 4.4 resets it, so the button is offered again next time.
			if (s < 5) collapse.on = false;
			// Step 6's controls need the 2D view; if the user scrolled past without clicking, collapse now.
			else if (s >= 6) collapse.on = true;
			// Scrolling back above 4.5 hides its 3D view again, so it's re-earned next time.
			if (s < 9) challenge.revealed = false;
			// Tilt only exists in step 8; leaving it (either way) levels the plane again, so steps
			// 6–7 and the 4.3 readout always show the untilted plane.
			if (s !== 8 && plane.tilt !== 0) gsap.to(plane, { tilt: 0, duration: 0.4, ease: "power2.out" });
			// Step 12 starts at stage A, except coming back up from free play (last stage).
			if (s === 12 && prevStep !== 12) stage = prevStep >= 13 ? LAST_STAGE : 0;
			prevStep = s;
			// 4.2's lift: reset above it (button offered again); if the reader scrolled on to
			// step 3 without clicking, lift anyway since the bowl step needs the 3D view.
			if (s === 7) snapToPerfectCut();
			else snappedFrom = null;
			if (s < 2) {
				liftStep.lifted = false;
				answerShown = false;
			}
			else if (s >= 3) liftStep.lifted = true;
		}, SETTLE_MS);
		return () => clearTimeout(timer);
	});
</script>

<!-- Full-screen title, separate from the first section; the arrow glides down to it. -->
<header class="intro">
	<!-- Switch between the original (P4) and revised versions. Full reload, so the two versions
	     never share scroll state (they use the same stores). -->
	<a class="version-link" href={resolve("/")} data-sveltekit-reload>View original version</a>
	<div class="intro-inner">
		<h1>Feature Lifting</h1>
		<p class="dek">
			A linear classifier is one of the simplest tools in machine learning. It sorts data into two groups by drawing a straight line between them, which works well until the two groups are arranged in a way no straight line can split.
			<br> <br> Rather than switching to a more complicated classifier, we can keep our linear one and give it more information about each point. If we build new features out of the ones we already have, we can <mark class="key-term">lift the data</mark> into a higher dimension where a flat cut can separate the two groups.
		</p>
		<button class="scroll-arrow" aria-label="Start the explainer" onclick={scrollToStart}>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<path d="M6 9l6 6 6-6" />
			</svg>
		</button>
	</div>
</header>

<svelte:boundary onerror={(e) => console.error(e)}>
	<section class="explainer" bind:this={explainerEl}>
		<div class="visual" class:split class:covered>
			{#if inChallenge}
				<!-- 3D view only after the challenge is solved; the 2D view then slides to the right half -->
				{#if challenge.revealed}
					<div class="view view-left" transition:fade={{ duration: 600, delay: 300 }}>
						<Canvas toneMapping={NoToneMapping}>
							<ChallengeScene3D />
						</Canvas>
						<span class="view-label">3D: <i>x</i><sub>1</sub>, <i>x</i><sub>2</sub>, <i>z</i></span>
					</div>
				{/if}
				<div
					class="view view-right"
					class:half={challenge.revealed}
					transition:fade={{ duration: 400 }}
				>
					<Canvas toneMapping={NoToneMapping}>
						<ChallengeScene2D />
					</Canvas>
					<span class="view-label">2D: <i>x</i><sub>1</sub>, <i>x</i><sub>2</sub></span>
				</div>
			{/if}
			<!-- Sandbox (steps 11–13): its own 2D view on top of everything else. -->
			{#if inSandbox}
				<div class="view view-top" transition:fade={{ duration: 400 }}>
					<Canvas toneMapping={NoToneMapping}>
						{#if step === 11}
							<SandboxScene2D model={sandbox.baseline} points={sandbox.train} />
						{:else if step === 12}
							<SandboxScene2D model={guided.model} points={guided.points} />
						{:else}
							<SandboxScene2D
								model={sandbox.model}
								points={sandbox.train}
								test={sandbox.test}
								showTest={sandbox.showTest}
							/>
						{/if}
					</Canvas>
					<span class="view-label">2D: <i>x</i><sub>1</sub>, <i>x</i><sub>2</sub></span>
					{#if step === 13}
						<!-- ties back to the main linear-vs-curved idea (draft wording by Claude Code) -->
						<p class="plot-note">
							{#if nFeatures === 0}
								With no features, the classifier can't tell any points apart.
							{:else if nFeatures === 1}
								With one feature, the flat cut is just a cut at one value of that feature, like the
								plane height earlier.
							{:else if isLine}
								Your classifier is cutting the 2D plot with a straight line.
							{:else}
								Your classifier is cutting a {nFeatures}-dimensional space with a flat cut.
								{#if nFeatures > 3}We can't draw that, but the cut is still flat.{/if}
							{/if}
						</p>
					{/if}
				</div>
			{/if}
			<!-- Step 14: the takeaway chart (50 random datasets), in place of the sandbox plot. -->
			{#if inTakeaway}
				<div class="view view-top view-chart" transition:fade={{ duration: 400 }}>
					<!-- the chart counts single terms only: up to 4th powers = 14 (x1² + x2² not counted) -->
					<SummaryChart sandboxFeatures={featureCount(4)} />
				</div>
			{/if}
			<div class="view view-main">
				<Canvas toneMapping={NoToneMapping}>
					<Scene {step} />
				</Canvas>
				{#if split}
					<span class="view-label" transition:fade>3D: <i>x</i><sub>1</sub>, <i>x</i><sub>2</sub>, <i>z</i></span>
				{/if}
				{#if showCollapseButton}
					<button class="collapse-btn" transition:fade onclick={() => (collapse.on = true)}>
						Collapse into 2D
					</button>
				{/if}
			</div>
			{#if split}
				<div class="view view-collapse" transition:fade={{ duration: 400 }}>
					<Canvas toneMapping={NoToneMapping}>
						<CollapseScene
							contours={step === 7 ? 1 : 0}
							flashKey={ringFlash}
							reference={step === 8 ? 1 : 0}
						/>
					</Canvas>
					<span class="view-label">2D: <i>x</i><sub>1</sub>, <i>x</i><sub>2</sub></span>
				</div>
			{/if}
		</div>

		<div class="steps">
			<Scrolly bind:value={scrollIndex}>
				<!-- 4.1, step 0: meet the data -->
				<div class="step" class:active={step === 0}>
					<div class="card">
						<p>
							Here is a dataset with two features, <i>x</i><sub>1</sub> and <i>x</i><sub>2</sub>.
							Each point belongs to one of two classes:
							<strong style:color={COLORS.blue}>blue</strong> or
							<strong style:color={COLORS.red}>red</strong>.
						</p>
						<p>
							The blue points cluster around the origin, and the red points form a ring around
							them.
						</p>
					</div>
				</div>

				<!-- 4.1, step 1: try to split with a line -->
				<div class="step" class:active={step === 1}>
					<div class="card">
						<p>
							A <strong>linear classifier</strong> splits the plane with a straight line: everything
							on one side is predicted one class, everything on the other side the other class.
						</p>
						<p>
							<strong>Try it yourself:</strong> drag the two white handles to move the line. Can you
							find a line that separates the red points from the blue ones?
						</p>
						<Readout correct={lineCorrect} total={circles.length} />
					</div>
				</div>

				<!-- 4.2, step 2: lift into 3D -->
				<div class="step" class:active={step === 2}>
					<div class="card">
						<!-- Before the lift: the whole introduction + button. After the lift, the card
						     shows only the "Each point now sits…" paragraph (user decision). -->
						{#if !liftStep.lifted}
						<p>
							A straight line can't do it. But what if we gave the classifier a third feature?
							Look at the plot again: what's the one thing that sets every
							<strong style:color={COLORS.blue}>blue</strong> point apart from every
							<strong style:color={COLORS.red}>red</strong> one?
						</p>
						<!-- The answer stays hidden until the reader asks for it (user decision). -->
						{#if answerShown}
							<p transition:fade={{ duration: 300 }}>
								That's right, it's each point's distance from the center! The blue points are a lot closer to the origin than the red points.
							</p>
						{:else}
							<button class="reveal-btn" onclick={() => (answerShown = true)}>
								Reveal answer
							</button>
						{/if}
						<p>
							We can turn that into a feature using the two we already have:
							<i>z</i> = <i>x</i><sub>1</sub><sup>2</sup> + <i>x</i><sub>2</sub><sup>2</sup>, the
							squared distance from the origin. Every point gets its own <i>z</i>, just by plugging
							in its <i>x</i><sub>1</sub> and <i>x</i><sub>2</sub>.
							<strong>Hover over any point</strong> on the graph to see its <i>z</i>.
						</p>
						<!-- Removed for now by user decision (wording felt confusing; to be revisited).
						     Restore by uncommenting this and the .dropdown styles below.
						<details class="note dropdown">
							<summary>Wait, are we allowed to do that?</summary>
							<p>
								Yes. A feature is just a number we compute from a data point. The classifier doesn't
								care where its inputs come from, so
								<i>x</i><sub>1</sub><sup>2</sup> + <i>x</i><sub>2</sub><sup>2</sup> is as valid an
								input as <i>x</i><sub>1</sub> itself.
							</p>
						</details>
						-->
							<p>
								To visualize our new feature more clearly, we'll draw each point's <i>z</i> as its <strong>height</strong>: the greater a point's <i>z</i>,
								the higher we lift it.
							</p>
							<button class="card-btn" onclick={() => (liftStep.lifted = true)}>
								Lift each point to height <i>z</i>
							</button>
						{:else}
							<p class="after-lift" in:fade={{ duration: 400 }}>
								Each point now sits at a height based on its <i>z</i>. Points near the center barely
								leave the floor, while points farther out rise high.
							</p>
						{/if}
					</div>
				</div>

				<!-- 4.2, step 3: rotate and see the bowl -->
				<div class="step" class:active={step === 3}>
					<div class="card">
						<p><strong>Try it yourself:</strong> drag the plot to rotate it.</p>
						<p>
							Using <i>z</i> as the height makes the points form a bowl shape. Points close to the
							origin have a small <i>z</i>, so the
							<strong style:color={COLORS.blue}>blue</strong> points stay near the bottom. Points
							farther out have a larger <i>z</i>, so the
							<strong style:color={COLORS.red}>red</strong> points rise up the sides.
						</p>
					</div>
				</div>

				<!-- 4.3, step 4: slide a plane to separate the classes -->
				<div class="step" class:active={step === 4}>
					<div class="card">
						<p>
							In 3D, a linear classifier splits the space with a flat <strong>plane</strong> instead
							of a line. Here, points below the plane are predicted
							<strong style:color={COLORS.blue}>blue</strong> and points above it are predicted
							<strong style:color={COLORS.red}>red</strong>. For now, we'll only slide the plane up
							and down. A plane can also tilt, and we'll come back to that.
						</p>
						<p>
							<strong>Try it yourself:</strong> slide the plane up and down. Can you separate the
							classes now?
						</p>
						<label class="slider">
							<span class="slider-label">Plane height <i>z</i></span>
							<input
								type="range"
								min={PLANE_MIN}
								max={PLANE_MAX}
								step="0.05"
								bind:value={plane.t}
							/>
							<span class="slider-value">{plane.t.toFixed(2)}</span>
						</label>
						<Readout correct={planeCorrect} total={circles.length} />
					</div>
				</div>

				<!-- 4.4, step 5: collapse back into 2D -->
				<div class="step" class:active={step === 5}>
					<div class="card">
						<p>So what does this split look like back in our original 2D plot?</p>
						<p>
							Click <strong>Collapse into 2D</strong> above the graph to see the 2D view of this split.
						</p>
						<!-- Hidden until the user collapses the graph, then appears right away (user decision).
						     Reworded so the circle is the dashed line where the plane meets the bowl, not the
						     whole plane (wording by Claude Code). -->
						{#if collapse.on}
							<p in:fade={{ duration: 300 }}>
								The dashed line where the plane cuts through the bowl drops straight down onto the
								plot as a <strong>circle</strong>. Points inside the circle are predicted
								<strong style:color={COLORS.blue}>blue</strong>, and points outside are predicted
								<strong style:color={COLORS.red}>red</strong>.
							</p>
						{/if}
					</div>
				</div>

				<!-- 4.4, step 6: move the plane, watch the 2D boundary.
				     A "Plane tilt" slider (bind:value={plane.tilt}, range ±TILT_MAX) was removed for now
				     by user decision (possible confusion); the tilt support in the scenes is kept. -->
				<div class="step" class:active={step === 6}>
					<div class="card">
						<p>
							<strong>Try it yourself:</strong> move the plane up and down. Watch how the circle
							changes in the 2D view.
						</p>
						<label class="slider">
							<span class="slider-label">Plane height</span>
							<input
								type="range"
								min={PLANE_MIN}
								max={PLANE_MAX}
								step="0.05"
								bind:value={plane.t}
							/>
							<span class="slider-value">{plane.t.toFixed(2)}</span>
						</label>
						<Readout correct={planeCorrect} total={circles.length} />
					</div>
				</div>

				<!-- 4.4, step 7: why the circle still comes from a linear classifier (part of the main flow).
				     The plane is a cut at one z value; the contour rings (z = 1…6) in the 2D view show
				     every such cut is a circle. Draft wording by Claude Code. -->
				<div class="step" class:active={step === 7}>
					<div class="card">
						<h3 class="card-title">How can a linear classifier produce a circle?</h3>
						<p>
							To the classifier, the plane is just <strong>a cut at one value of <i>z</i></strong>:
							<!-- uses the plane height the reader chose (shared plane.t), live -->
							points with <i>z</i> &lt; {cutValue} are predicted
							<strong style:color={COLORS.blue}>blue</strong>, and points with <i>z</i> &gt;
							{cutValue} are predicted <strong style:color={COLORS.red}>red</strong>.
						</p>
						{#if snappedFrom !== null}
							<p class="snap-note" transition:fade={{ duration: 300 }}>
								(We moved the plane to a
								height where every point is correctly classified.)
							</p>
						{/if}
						<p>
							Each of the
							<!-- hovering / focusing / tapping this flashes every ring in the 2D view -->
							<span
								class="ring-cue"
								role="button"
								tabindex="0"
								onmouseenter={flashRings}
								onfocus={flashRings}
								onclick={flashRings}
								onkeydown={(e) => (e.key === "Enter" || e.key === " ") && flashRings()}
								>faint rings</span
							>
							marks every spot with the same <i>z</i>, like the contour lines on a hiking map
							(hover over one to see its <i>z</i>). Because <i>z</i> only depends on how far a spot
							is from the center, every ring is a circle.
						</p>
						<p>
							The classifier's boundary is just the spots where <i>z</i> = {cutValue} exactly, so
							it's a ring like these.
						</p>
						<!-- Replaces "The cut is flat; the circle comes from the feature." (user found it
						     confusing). Draft wording by Claude Code. -->
						<p>
							So the classifier is still linear: in the features it's given (<i>x</i><sub>1</sub>,
							<i>x</i><sub>2</sub> and <i>z</i>), its boundary is perfectly flat. The circle only
							appears when we look back at the original <i>x</i><sub>1</sub>, <i>x</i><sub>2</sub>
							plot.
						</p>
						<label class="slider">
							<span class="slider-label">Plane height</span>
							<input
								type="range"
								min={PLANE_MIN}
								max={PLANE_MAX}
								step="0.05"
								bind:value={plane.t}
							/>
							<span class="slider-value">{plane.t.toFixed(2)}</span>
						</label>
					</div>
				</div>

				<!-- Step 8 (/revision, Part 3): the plane can tilt. Draft wording from FEEDBACK_FIXES_SPEC.md
				     (tilt sentence reworded by user decision). Tilt is along x1 only. -->
				<div class="step" class:active={step === 8}>
					<div class="card">
						<h3 class="card-title">What if the plane tilts?</h3>
						<p>
							So far we've only slid the plane up and down. But a flat plane can also tilt.
							<strong>Try it yourself:</strong> tilt the plane and watch the 2D view.
						</p>
						<label class="slider">
							<span class="slider-label">Plane height</span>
							<input
								type="range"
								min={PLANE_MIN}
								max={PLANE_MAX}
								step="0.05"
								bind:value={plane.t}
							/>
							<span class="slider-value">{plane.t.toFixed(2)}</span>
						</label>
						<label class="slider">
							<span class="slider-label">Plane tilt</span>
							<input
								type="range"
								min={-TILT_MAX}
								max={TILT_MAX}
								step={TILT_STEP}
								bind:value={plane.tilt}
								aria-valuetext="tilt {fmt(plane.tilt)}"
							/>
							<span class="slider-value">{fmt(plane.tilt)}</span>
						</label>
						<div class="tilt-ends" aria-hidden="true">
							<span>← Tilt left</span><span>Tilt right →</span>
						</div>
						<Readout correct={tiltedCorrect} total={circles.length} />
						<p>
							Tilting doesn't bend the circle. It just slides it sideways (the faint circle shows
							where it was) and makes it a little bigger. However you move or tilt a flat plane, the
							cut through the bowl always lands as a circle. The circle shape comes from the bowl,
							that is, from our feature <i>z</i>. The plane only decides where the circle sits and
							how big it is.
						</p>
						<p>
							For this dataset, tilting can't beat a level plane, because the blue points are
							centered on the origin. That's why we kept the plane level until now.
						</p>
						<details class="note dropdown">
							<summary>Show the math</summary>
							<p>
								A tilted plane is <i>z</i> = <i>c</i> + <i>a</i>·<i>x</i><sub>1</sub>, where
								<i>c</i> is the height and <i>a</i> is the tilt. The boundary is where the bowl meets
								the plane:
							</p>
							<p class="math">
								<i>x</i><sub>1</sub><sup>2</sup> + <i>x</i><sub>2</sub><sup>2</sup> = <i>c</i> +
								<i>a</i>·<i>x</i><sub>1</sub>
							</p>
							<p>Moving terms around (completing the square) gives</p>
							<p class="math">
								(<i>x</i><sub>1</sub> − <i>a</i>/2)<sup>2</sup> + <i>x</i><sub>2</sub><sup>2</sup> =
								<i>c</i> + <i>a</i><sup>2</sup>/4
							</p>
							<p>
								which is still a circle. Its center moves to <i>x</i><sub>1</sub> = <i>a</i>/2 and
								its radius grows to √(<i>c</i> + <i>a</i><sup>2</sup>/4). Tilting along
								<i>x</i><sub>2</sub> as well (<i>z</i> = <i>c</i> + <i>a</i>·<i>x</i><sub>1</sub> +
								<i>b</i>·<i>x</i><sub>2</sub>) moves the center to (<i>a</i>/2, <i>b</i>/2).
							</p>
							<p>
								Right now: center <i>x</i><sub>1</sub> = {fmt(tiltCircle.cx)}, radius
								{tiltCircle.r.toFixed(2)}.
							</p>
							<p>
								In words: the classifier weighs <i>x</i><sub>1</sub>, <i>x</i><sub>2</sub> and
								<i>z</i> and compares the total to a cut-off. Its weights tilt the plane, and the
								cut-off sets the height. That weighted sum is what "linear" means.
							</p>
						</details>
					</div>
				</div>

				<!-- 4.5, step 9: XOR challenge — choose the constructed feature, then slide the plane -->
				<div class="step" class:active={step === 9}>
					<div class="card">
						<p><strong>Your turn.</strong> Here's a new dataset.</p>
						<p>
							This time the <strong style:color={COLORS.blue}>blue</strong> points sit in the
							top-right and bottom-left corners, and the
							<strong style:color={COLORS.red}>red</strong> points in the other two. Our old feature
							<i>z</i> = <i>x</i><sub>1</sub><sup>2</sup> + <i>x</i><sub>2</sub><sup>2</sup> is
							selected below. Can it separate them?
						</p>
						<p>
							<!-- No plane is visible before solving (3D view is hidden), so this talks about the
							     cut value and the gold boundary instead (wording by Claude Code). -->
							<strong>Try it yourself:</strong> pick a feature, then slide the cut value. The gold
							boundary marks every spot where <i>z</i> equals the cut. Points on one side are predicted
							<strong style:color={COLORS.blue}>blue</strong> and points on the other side
							<strong style:color={COLORS.red}>red</strong>, whichever way gets more points right.
							Can you find a feature that gets every point right?
						</p>
						<p>As before, we only move the cut up and down.</p>
						<p class="features-label">New feature <i>z</i> =</p>
						<div class="features" role="group" aria-label="Constructed feature z">
							{#each FEATURES as f (f.id)}
								<button
									class="feature-btn"
									aria-pressed={challenge.featureId === f.id}
									onclick={() => selectFeature(f.id)}
								>
									{@html f.html}
								</button>
							{/each}
						</div>
						<label class="slider">
							<span class="slider-label">Cut at <i>z</i> =</span>
							<input
								type="range"
								min={challengeRange.min}
								max={challengeRange.max}
								step={(challengeRange.max - challengeRange.min) / 200}
								bind:value={challenge.t}
							/>
							<span class="slider-value">{fmt(challenge.t)}</span>
						</label>
						<!-- Accuracy is hidden until a correct Submit (user decision), so the user commits
						     to an answer; a wrong Submit still reports the score in its message. -->
						{#if challenge.revealed}
							<Readout correct={challengeCorrect} total={xor.length} />
						{/if}
						{#if !challenge.revealed}
							<!-- Part 1: say what to do and what Submit unlocks -->
							<p class="gate-note">
								Get every point right, then press <strong>Submit</strong> to unlock the 3D view and
								see why it works. Your score stays hidden until you press Submit.
							</p>
							<button class="submit-btn" onclick={submitChallenge}>Submit</button>
							{#if submitMessage}
								<p class="submit-msg" role="status" transition:fade={{ duration: 200 }}>
									{submitMessage}
								</p>
							{/if}
						{/if}
						{#if challenge.revealed}
							<p class="note reveal" transition:fade>
								<strong>Why does it work?</strong> The 3D view on the left shows the points lifted
								to their new height <i>z</i>. With <i>z</i> = <i>x</i><sub>1</sub> · <i>x</i><sub
									>2</sub
								>, the <strong style:color={COLORS.blue}>blue</strong> points rise above the plane and
								the <strong style:color={COLORS.red}>red</strong> points drop below it, so one flat cut
								separates them.
								<!-- Ties back to the main idea (wording by Claude Code). "Hugs the axes" rather than
								     "hyperbola": at a cut of exactly 0 the boundary x1·x2 = 0 is the axes themselves. -->
								Back on the 2D plot, that same flat cut is the gold boundary where
								<i>x</i><sub>1</sub> · <i>x</i><sub>2</sub> equals the cut you found, which hugs the two
								axes instead of forming a circle. A different feature gives a different shape, but the
								classifier is still just one flat cut. Try the other features to see why they can't do
								the same.
							</p>
						{/if}
					</div>
				</div>

				<!-- Step 10 (/revision, Part 4): summary before the more-features section. Draft wording
				     from FEEDBACK_FIXES_SPEC.md. Visual: the XOR view as the reader left it. -->
				<div class="step" class:active={step === 10}>
					<div class="card">
						<h3 class="card-title">What we've learned so far</h3>
						<ol class="takeaways">
							<li>
								<strong>A linear classifier can only make a flat cut</strong>: a line in 2D, a plane
								in 3D. It can't bend.
							</li>
							<li>
								<strong>We get to choose the features it sees.</strong> A new feature, like
								<i>z</i> = <i>x</i><sub>1</sub><sup>2</sup> + <i>x</i><sub>2</sub><sup>2</sup>, is
								just a number computed from the ones we already have.
							</li>
							<li>
								<strong>The curve comes from the feature, not the classifier.</strong> The cut stays
								flat in the lifted view. It only looks curved (a circle, or the cross from
								<i>x</i><sub>1</sub> · <i>x</i><sub>2</sub>) when we look back at the original 2D
								data.
							</li>
							<li>
								<strong>Different data needs different features.</strong> The circle feature solved
								the ring but not the corners. <i>x</i><sub>1</sub> · <i>x</i><sub>2</sub> solved the
								corners.
							</li>
						</ol>
						<p>
							So adding a good feature can turn an impossible problem into a perfect score. Next:
							what if we keep adding features?
						</p>
					</div>
				</div>

				<!-- Sandbox, step 11: adding many features, and why "more is better" seems reasonable.
				     Leads into step 10, which tests that assumption. (User decision: no prediction
				     buttons.) Draft wording by Claude Code. -->
				<div class="step" class:active={step === 11}>
					<div class="card">
						<h3 class="card-title">How many features should we add?</h3>
						<p>
							So far, we've added one new feature at a time. But nothing stops us from adding several
							at once: <i>x</i><sub>1</sub><sup>2</sup>, <i>x</i><sub>2</sub><sup>2</sup>,
							<i>x</i><sub>1</sub> · <i>x</i><sub>2</sub>, <i>x</i><sub>1</sub><sup>3</sup>, and so
							on. Each new feature gives the flat cut one more direction to tilt in, so back on the
							2D plot its boundary can bend into more and more shapes.
						</p>
						<p>
							That makes it tempting to think that more features are always better. One good feature
							took us from no straight line working to a perfect score. And if a feature turns out to
							be useless, the classifier can just ignore it, so adding it shouldn't hurt.
						</p>
						<p>
							Here's a new dataset, laid out like the first one but messier: the
							<strong style:color={COLORS.blue}>blue</strong> and
							<strong style:color={COLORS.red}>red</strong> points overlap a little, like real data
							usually does. The gold line is the best straight line the computer could find using
							just <i>x</i><sub>1</sub> and <i>x</i><sub>2</sub>.
						</p>
						<p>
							Next, we'll add features one step at a time and see what happens. Then you'll get to
							choose your own.
						</p>
					</div>
				</div>

				<!-- Step 12 (/revision, Part 5): guided path, one change per click, no choices. Stage
				     texts: draft wording from FEEDBACK_FIXES_SPEC.md; stage D text and the label
				     explanation by Claude Code. -->
				<div class="step" class:active={step === 12}>
					<div class="card">
						<h3 class="card-title">Adding features one step at a time</h3>
						{#key stage}
							<div in:fade={{ duration: 300 }}>
								{#if stage === 0}
									<p>
										This is our circle feature from before,
										<i>x</i><sub>1</sub><sup>2</sup> + <i>x</i><sub>2</sub><sup>2</sup>. It gets most
										training points right, and 88% of new points it has never seen.
									</p>
								{:else if stage === 1}
									<p>
										Training jumps to 100%! But look at the new test points: the score went
										<strong>down</strong>. The boundary bent to catch a few noisy training points, and
										that doesn't carry over to new data.
									</p>
								{:else if stage === 2}
									<p>
										Still 100% on training, but the boundary is getting wiggly and the test score
										keeps dropping. The classifier is memorizing the training points, noise included.
									</p>
								{:else}
									<p>
										We kept every point where it was, but dealt the
										<strong style:color={COLORS.blue}>blue</strong> and
										<strong style:color={COLORS.red}>red</strong> labels back out at random. These
										labels are now random: there's no pattern to find. The classifier still scores
										100% on the training points, so a high training score alone doesn't prove it
										learned anything. On new points it does worse than guessing.
									</p>
								{/if}
							</div>
						{/key}
						<Readout
							label="Training points (the ones it learned from)"
							correct={guided.train.correct}
							total={guided.train.total}
						/>
						<Readout
							label="New test points (never seen)"
							correct={guided.test.correct}
							total={guided.test.total}
							celebrate={false}
							best={guidedBest}
						/>
						{#if stage === 0}
							<button class="card-btn" onclick={nextStage}>
								Add <i>x</i><sub>1</sub><sup>2</sup>, <i>x</i><sub>2</sub><sup>2</sup>,
								<i>x</i><sub>1</sub> · <i>x</i><sub>2</sub>
							</button>
						{:else if stage === 1}
							<button class="card-btn" onclick={nextStage}>
								Add every remaining feature (<i>x</i><sub>1</sub>, <i>x</i><sub>2</sub>, cubes, 4th
								powers)
							</button>
						{:else if stage === 2}
							<button class="card-btn" onclick={nextStage}>Shuffle the labels</button>
						{:else}
							<p class="guided-end">
								<button class="link-btn" onclick={scrollToFreePlay}>
									Now it's your turn to explore. ↓
								</button>
							</p>
						{/if}
						{#if stage > 0}
							<button class="link-btn start-over" onclick={() => (stage = 0)}>Start over</button>
						{/if}
					</div>
				</div>

				<!-- Sandbox, step 13: Try it yourself. Tap features to give them to the classifier and watch the
				     boundary and both accuracies. Draft wording by Claude Code. -->
				<div class="step" class:active={step === 13} bind:this={freePlayEl}>
					<div class="card">
						<h3 class="card-title">Try it yourself</h3>
						<!-- Goal: option (a) chosen by the user after the 88% check (no feature set reaches
						     100% training and 88% on new points). -->
						<p>
							Now pick the features yourself. Tap a feature to add it to
							<strong>Your features</strong>, tap it again there to remove it. Each time, the computer
							finds the best flat cut, tilting it in every direction it has. Can you find a set of
							features that gets <strong>100% on the training points</strong> and still gets
							<strong>88% on new points</strong>?
						</p>
						<p>
							Keep an eye on the score for new test points. The gold mark shows the best it has
							been so far.
						</p>
						<FeaturePicker />
						<Readout
							label="Training points (the ones it learned from)"
							correct={sandbox.trainScore.correct}
							total={sandbox.trainScore.total}
						/>
						<Readout
							label="New test points (never seen)"
							correct={sandbox.testScore.correct}
							total={sandbox.testScore.total}
							celebrate={false}
							best={sandbox.bestTest}
						/>
						<label class="checkbox">
							<input type="checkbox" bind:checked={sandbox.showTest} />
							Show test points (faint hollow dots)
						</label>
					</div>
				</div>

				<!-- Step 14 (/revision, Part 5): the takeaway. Draft wording from FEEDBACK_FIXES_SPEC.md.
				     Visual: SummaryChart (50 random datasets). -->
				<div class="step" class:active={step === 14}>
					<div class="card">
						<h3 class="card-title">The takeaway</h3>
						<p>
							More features let a flat cut bend into more shapes back in 2D. That's how one good
							feature solved the ring. But each feature also gives it more freedom to fit the noise in
							the training points.
						</p>
						<p>
							The chart repeats the experiment on 50 different random datasets. Training accuracy
							climbs to 100% and stays there, while accuracy on new points falls.
						</p>
						<p>So:</p>
						<ul class="takeaways">
							<li>
								<strong>100% on the training data isn't the goal.</strong> What matters is how well the
								classifier does on data it hasn't seen.
							</li>
							<li>
								<strong>The best features are the ones that match the pattern</strong>, not the most
								features.
							</li>
							<li>
								In real problems there are many more than two features, so we can't plot the data and
								spot the right one by eye. Choosing features takes experience, and modern models often
								learn their own.
							</li>
						</ul>
					</div>
				</div>
			</Scrolly>
		</div>
	</section>
</svelte:boundary>

<style>
	/* Title screen: fills the first viewport so it reads as its own page, with a rule
	   separating it from the first section. */
	.intro {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		min-height: 100vh;
		min-height: 100svh;
		padding: 0 1.5rem;
		text-align: center;
		border-bottom: 1px solid var(--color-border);
	}

	/* "View original/revised version" link, top right of the title screen */
	.version-link {
		position: absolute;
		top: 1rem;
		right: 1.5rem;
		font-family: var(--font-sans);
		font-size: var(--14px, 14px);
		color: var(--color-fg-light);
	}

	.version-link:hover,
	.version-link:focus-visible {
		color: var(--color-fg);
	}

	.intro-inner {
		max-width: 40rem;
	}

	.intro h1 {
		margin: 0 0 1rem;
		font-size: clamp(2.5rem, 7vw, 4.5rem);
		line-height: 1.05;
	}

	.dek {
		margin: 0;
		color: var(--color-fg-light);
		font-size: var(--20px, 20px);
	}

	/* Highlighted key term in the intro, in the same gold as the plane/boundary visuals. */
	.key-term {
		padding: 0 0.15em;
		color: var(--color-fg);
		font-weight: 700;
		background: linear-gradient(
			transparent 55%,
			rgba(217, 164, 0, 0.35) 55%
		);
		border-radius: 0.1em;
	}

	/* sits directly under the description */
	.scroll-arrow {
		margin: 2.5rem auto 0;
		display: grid;
		place-items: center;
		width: 3rem;
		height: 3rem;
		padding: 0;
		color: var(--color-fg);
		background: var(--color-bg);
		border: 1px solid var(--color-border);
		border-radius: 50%;
		cursor: pointer;
	}

	.scroll-arrow:hover,
	.scroll-arrow:focus-visible {
		border-color: var(--color-gray-800);
	}

	.scroll-arrow svg {
		width: 1.5rem;
		height: 1.5rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	@media (prefers-reduced-motion: no-preference) {
		.scroll-arrow {
			animation: arrow-bob 1.8s ease-in-out infinite;
		}
	}

	@keyframes arrow-bob {
		0%,
		100% {
			transform: translateY(0);
		}
		50% {
			transform: translateY(6px);
		}
	}

	.explainer {
		display: grid;
		grid-template-columns: 1fr 1fr;
	}

	.visual {
		position: sticky;
		top: 0;
		height: 100vh;
	}

	/* Section 4.4: the main view slides to the left half; the collapse view takes the right. */
	.view {
		position: absolute;
		top: 0;
		height: 100%;
		/* lets labels/buttons be placed relative to the plot via cqmin units */
		container-type: size;
	}

	.view-main {
		left: 0;
		width: 100%;
		transition: width calc(var(--1s) * 0.6) ease-in-out;
	}

	.split .view-main {
		width: 50%;
	}

	/* Section 4.5: challenge views on top; the main scene is hidden underneath. */
	.covered .view-main {
		visibility: hidden;
	}

	.view-left {
		left: 0;
		width: 50%;
		z-index: var(--z-base);
		background: var(--color-bg);
	}

	/* 4.5's 2D view: full width until the challenge is solved, then the right half */
	.view-right {
		right: 0;
		width: 100%;
		z-index: var(--z-base);
		background: var(--color-bg);
		transition: width calc(var(--1s) * 0.6) ease-in-out;
	}

	.view-right.half {
		width: 50%;
		border-left: 1px solid var(--color-border);
	}

	/* Sandbox (steps 11–13) and chart (14): full-panel view above the challenge views. */
	.view-top {
		left: 0;
		width: 100%;
		z-index: calc(var(--z-base) + 1);
		background: var(--color-bg);
	}

	/* "Your classifier is cutting a …-dimensional space" note, just under the plot. The
	   sandbox plot reaches 39cqmin from the centre (EXTENT / (EXTENT + 0.9) of the half-view). */
	.plot-note {
		position: absolute;
		top: calc(50% + 40cqmin + 0.4rem);
		left: 50%;
		transform: translateX(-50%);
		width: min(90%, 30rem);
		margin: 0;
		font-family: var(--font-sans);
		font-size: var(--14px, 14px);
		text-align: center;
		color: var(--color-fg-light);
	}

	/* the global reset hides native checkboxes; bring this one back */
	.checkbox input {
		appearance: auto;
		padding: 0;
		width: 1rem;
		height: 1rem;
		margin: 0;
		accent-color: #d9a400;
	}

	.checkbox {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-top: 0.75rem;
		font-family: var(--font-sans);
		font-size: var(--14px, 14px);
	}

	.features {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 0.75rem;
	}

	.feature-btn {
		padding: 0.35rem 0.8rem;
		font-family: var(--font-serif);
		font-size: var(--16px, 16px);
		color: var(--color-fg);
		background: var(--color-bg);
		border: 1px solid var(--color-gray-400);
		border-radius: 999px;
		cursor: pointer;
	}

	.feature-btn:hover {
		border-color: var(--color-gray-800);
	}

	.feature-btn[aria-pressed="true"] {
		color: var(--color-white);
		background: var(--color-gray-900);
		border-color: var(--color-gray-900);
	}

	.features-label {
		margin: 1rem 0 0;
		font-family: var(--font-sans);
		font-size: var(--14px, 14px);
		color: var(--color-fg-light);
	}

	.view-collapse {
		right: 0;
		width: 50%;
		border-left: 1px solid var(--color-border);
	}

	/* The scene fits the plot into the view's shorter side (min(w, h) = 100cqmin), centred,
	   so 50% − 50cqmin is the top of the plot's framing box. Labels and the button sit just
	   above it instead of at the top of the whole panel. */
	.view-label,
	.collapse-btn {
		position: absolute;
		top: calc(50% - 50cqmin + 0.5rem);
		left: 50%;
		transform: translate(-50%, -100%);
	}

	.collapse-btn {
		/* the 3D view is zoomed out to 82% (Scene.svelte), so its framing box is smaller */
		top: calc(50% - 41cqmin);
		padding: 0.5rem 1rem;
		font-family: var(--font-sans);
		font-size: var(--16px, 16px);
		font-weight: 700;
		color: var(--color-white);
		background: var(--color-gray-900);
		border: none;
		border-radius: 999px;
		cursor: pointer;
		z-index: var(--z-top);
	}

	.collapse-btn:hover,
	.collapse-btn:focus-visible {
		background: var(--color-gray-700);
	}

	.view-label {
		padding: 0.2rem 0.6rem;
		font-family: var(--font-sans);
		font-size: var(--14px, 14px);
		color: var(--color-fg-light);
		background: var(--color-bg);
		border: 1px solid var(--color-border);
		border-radius: 999px;
		white-space: nowrap;
		pointer-events: none;
	}

	.steps {
		padding: 0 1.5rem 50vh;
	}

	.step {
		min-height: 90vh;
		display: flex;
		align-items: center;
	}

	.card {
		max-width: 30rem;
		padding: 1.25rem 1.5rem;
		background: var(--color-bg);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
		opacity: 0.35;
		transition: opacity calc(var(--1s) * 0.3);
	}

	.step.active .card {
		opacity: 1;
	}

	.note {
		padding: 0.75rem 1rem;
		background: var(--color-gray-50);
		border-left: 3px solid var(--color-gray-400);
		border-radius: var(--radius-sm);
		font-size: var(--16px, 16px);
	}

	.note.reveal {
		margin-top: 1rem;
	}

	/* "faint rings": hover/focus/tap to flash the rings in the 2D view */
	.ring-cue {
		font-weight: 700;
		text-decoration: underline dotted;
		text-underline-offset: 0.2em;
		cursor: pointer;
	}

	.ring-cue:hover,
	.ring-cue:focus-visible {
		background: var(--color-gray-100);
		border-radius: 0.2em;
		outline: none;
	}

	.snap-note {
		margin-top: -0.25rem;
		font-family: var(--font-sans);
		font-size: var(--14px, 14px);
		color: var(--color-fg-light);
	}

	/* Heading inside a step card (the "How can a flat cut make a circle?" explainer). */
	.card-title {
		margin: 0 0 0.75rem;
		font-size: var(--20px, 20px);
		line-height: 1.25;
	}

	/* Collapsible note: step 8's "Show the math" (/revision). 4.2's "Wait, are we allowed to
	   do that?" dropdown stays removed (user decision). */
	.dropdown {
		margin: 0 0 1rem;
	}

	.dropdown summary {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-weight: 700;
		cursor: pointer;
		list-style: none;
	}

	.dropdown summary::-webkit-details-marker {
		display: none;
	}

	/* chevron that turns when open */
	.dropdown summary::before {
		content: "";
		flex: none;
		width: 0.45rem;
		height: 0.45rem;
		border-right: 2px solid currentColor;
		border-bottom: 2px solid currentColor;
		transform: rotate(-45deg);
		transition: transform calc(var(--1s) * 0.2);
	}

	.dropdown[open] summary::before {
		transform: rotate(45deg);
	}

	.dropdown p {
		margin: 0.6rem 0 0;
	}

	.dropdown {
		margin-top: 1rem;
	}

	.dropdown .math {
		text-align: center;
	}

	/* "← Tilt left / Tilt right →" under the tilt slider */
	.tilt-ends {
		display: flex;
		justify-content: space-between;
		margin-top: 0.25rem;
		font-family: var(--font-sans);
		font-size: var(--14px, 14px);
		color: var(--color-fg-light);
	}

	/* Part 1: what to do and what Submit unlocks */
	.gate-note {
		margin: 1rem 0 0;
		font-family: var(--font-sans);
		font-size: var(--14px, 14px);
		color: var(--color-fg-light);
	}

	.takeaways {
		margin: 0 0 1rem;
		padding-left: 1.25rem;
	}

	.takeaways li {
		margin-bottom: 0.5rem;
	}

	/* Step 12: text-style buttons ("Start over", "Now it's your turn…") */
	.link-btn {
		padding: 0;
		font-family: var(--font-sans);
		font-size: var(--14px, 14px);
		color: var(--color-fg);
		background: none;
		border: none;
		text-decoration: underline;
		text-underline-offset: 0.2em;
		cursor: pointer;
	}

	.guided-end {
		margin: 1rem 0 0;
	}

	.guided-end .link-btn {
		font-size: var(--16px, 16px);
		font-weight: 700;
	}

	.start-over {
		display: block;
		margin-top: 0.75rem;
		color: var(--color-fg-light);
	}

	/* Step 14: the chart sits above the sandbox view */
	.view-chart {
		z-index: calc(var(--z-base) + 2);
	}

	.submit-btn,
	.card-btn {
		margin-top: 1rem;
		padding: 0.5rem 1.25rem;
		font-family: var(--font-sans);
		font-size: var(--16px, 16px);
		font-weight: 700;
		color: var(--color-white);
		background: var(--color-gray-900);
		border: none;
		border-radius: 999px;
		cursor: pointer;
	}

	.submit-btn:hover,
	.submit-btn:focus-visible,
	.card-btn:hover,
	.card-btn:focus-visible {
		background: var(--color-gray-700);
	}

	/* 4.2's after-lift card holds a single paragraph, so drop its bottom margin. */
	.after-lift {
		margin: 0;
	}

	/* Secondary, outlined button (4.2's "Reveal answer"), lighter than the main actions. */
	.reveal-btn {
		margin: 0 0 1rem;
		padding: 0.35rem 0.9rem;
		font-family: var(--font-sans);
		font-size: var(--14px, 14px);
		font-weight: 700;
		color: var(--color-fg);
		background: var(--color-bg);
		border: 1px solid var(--color-gray-400);
		border-radius: 999px;
		cursor: pointer;
	}

	.reveal-btn:hover,
	.reveal-btn:focus-visible {
		border-color: var(--color-gray-800);
	}

	.submit-msg {
		margin: 0.75rem 0 0;
		font-family: var(--font-sans);
		font-size: var(--14px, 14px);
		color: #b3261e;
	}

	.slider {
		display: grid;
		grid-template-columns: auto 1fr auto;
		align-items: center;
		gap: 0.75rem;
		margin-top: 1rem;
		font-family: var(--font-sans);
		font-size: var(--14px, 14px);
	}

	.slider-label {
		color: var(--color-fg-light);
	}

	.slider input {
		width: 100%;
		accent-color: #d9a400;
	}

	.slider-value {
		min-width: 2.5rem;
		text-align: right;
		font-variant-numeric: tabular-nums;
	}

	/* phones/narrow screens: visual pinned to the top half, text scrolls underneath */
	@media (max-width: 800px) {
		.explainer {
			grid-template-columns: 1fr;
		}

		.visual {
			height: 55vh;
			z-index: var(--z-top);
			background: var(--color-bg);
		}

		.step {
			min-height: 70vh;
			align-items: flex-end;
		}

		.card {
			opacity: 1;
		}
	}
</style>
