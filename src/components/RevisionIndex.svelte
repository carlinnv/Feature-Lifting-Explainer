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
	import HingeLines from "$components/three/HingeLines.svelte";
	import RampScene3D from "$components/three/RampScene3D.svelte";
	import EndingScene3D from "$components/three/EndingScene3D.svelte";
	import RampGallery from "$components/RampGallery.svelte";
	import RandomFeaturesChart from "$components/RandomFeaturesChart.svelte";
	import {
		makeRamps,
		fit as rfFit,
		accuracy as rfAccuracy,
		K_STOPS
	} from "$utils/randomFeatures.js";
	import { N_TEST, N_TRAIN } from "$data/noisyCircles.js";
	import { makeNoisyXor, XOR_TRAIN_SEED, XOR_TEST_SEED } from "$data/noisyXor.js";
	import { FEATURES, featureById, featureRange } from "$utils/features.js";
	import { xor } from "$data/xor.js";
	import { fade } from "svelte/transition";
	import { circles } from "$data/circles.js";
	import { scorePlane, planeBowlCircle } from "$utils/lift.js";
	import { gsap } from "gsap";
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

	// Entering the "How can a flat cut…?" step snaps the plane to the middle of the 100% range
	// (user decision), so the sentence above describes a clean split. /revision: this step has no
	// slider, and the plane always goes to the middle, even if the reader's height was already
	// 100% (user decision). The perfect range is found once by scanning the slider's own steps.
	// If the plane was moved, a short note says so.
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

	// (/revision: the "faint rings" hover/tap flash was removed by user decision.)
	function snapToPerfectCut() {
		if (perfectRange.lo === null) return;
		// middle of the perfect range, on the slider's step grid (user decision: clearer split)
		const to = Math.round((perfectRange.lo + perfectRange.hi) / 2 / PLANE_STEP) * PLANE_STEP;
		if (Math.abs(plane.t - to) < 1e-6) return;
		snappedFrom = plane.t;
		gsap.to(plane, { t: to, duration: 0.7, ease: "power2.inOut" });
	}

	const lineCorrect = $derived(Math.round(lineScore.current.accuracy * circles.length));
	const planeCorrect = $derived(planeScore.current.correct);

	// Section 4.4: at step 5 the user clicks "Collapse into 2D", which splits the visual into the
	// 3D view (left) and a clone that collapses into 2D (right). Kept through step 8 (tilt).
	const split = $derived(step >= 5 && step <= 7 && collapse.on);
	const showCollapseButton = $derived(step === 5 && !collapse.on);

	// Step 6 (/revision): optional tilt. Readout, equation and 2D circle use the tilted plane.
	const TILT_STEP = 0.05;
	const tiltedCorrect = $derived(tiltedPlaneScore.current.correct);
	const tiltCircle = $derived(planeBowlCircle(plane.t, plane.tilt));
	// the equation dropdown; c and a appear in the slider labels only while it is open
	let eqOpen = $state(false);

	// Section 4.5: the XOR challenge (step 8) replaces the visual with its own 3D (left) and 2D
	// (right) views. The main scene stays mounted underneath (hidden) so scrolling back is seamless.
	// The random-features sandbox (steps 9–11, RANDOM_FEATURES_SPEC.md) does the same with its
	// own view on top; step 12 shows the chart. (It replaced the feature-count sandbox; that one
	// is still on /.)
	const inChallenge = $derived(step === 8);
	const covered = $derived(step >= 8);
	// step 11's Sweep view shows the chart in place of the 2D plot (SWEEP_TOGGLE_SPEC.md)
	const sweepView = $derived(step === 11 && free.view === "sweep");
	const inSandbox = $derived(step >= 9 && step <= 11 && !sweepView);
	const inTakeaway = $derived(step === 12);
	// Step 13: the ending (user request), a rotating surface morphing between the page's features.
	const inEnding = $derived(step === 13);
	const ENDING_CAPTIONS = [
		"<i>z</i> = <i>x</i><sub>1</sub><sup>2</sup> + <i>x</i><sub>2</sub><sup>2</sup>: our bowl",
		"<i>z</i> = <i>x</i><sub>1</sub> · <i>x</i><sub>2</sub>: the XOR feature",
		"one random ramp",
		"300 random ramps, added up"
	];
	let endingShape = $state(0);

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
			// percentage only, like the readouts (user design rule)
			const pct = Math.round((100 * challengeCorrect) / xor.length);
			submitMessage = `Not quite: ${pct}% of the points are on the correct side. Try moving the cut or picking a different feature. Get every point right to unlock the 3D view.`;
		}
	}
	$effect(() => {
		challenge.featureId;
		challenge.t;
		submitMessage = "";
	});

	// ---- Random-features sandbox (steps 9–12, RANDOM_FEATURES_SPEC.md). Step text is draft
	// wording by Claude Code. Data: the same noisy circles as before (sandbox.train / .test).

	// Step 9: one ramp, shaded by its value. "Roll a new ramp" moves to the next seed. Seed 1's
	// hinge passes near the centre and splits the points 13 / 17 (checked in Node).
	let oneRampSeed = $state(1);
	const oneRamp = $derived(makeRamps(oneRampSeed, 1)[0]);

	// Step 10: guided path, one fixed ramp set (seed 671, user decision: training rises
	// gradually and first reaches 100% at stage D). Train / test % checked in Node (DEVLOG):
	// A 57/46, B 73/73, C 93/83, D 100/47, E 100/81.
	const GUIDED_RAMP_SEED = 671;
	const GUIDED_KS = [1, 3, 10, 30, 300];
	const guidedRamps = makeRamps(GUIDED_RAMP_SEED, GUIDED_KS.at(-1));
	const GUIDED = GUIDED_KS.map((k) => {
		const model = rfFit(sandbox.train, guidedRamps, k);
		return { k, model, train: rfAccuracy(model, sandbox.train), test: rfAccuracy(model, sandbox.test) };
	});
	const LAST_STAGE = GUIDED.length - 1;
	let stage = $state(0);
	const guided = $derived(GUIDED[stage]);
	const nextStage = () => (stage = Math.min(stage + 1, LAST_STAGE));
	const scrollToFreePlay = () => {
		const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		freePlayEl?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
	};
	let freePlayEl = $state();
	// last settled step, so step 10 knows which way the reader came from
	let prevStep = 0;

	// Ramp gallery hover/focus → highlighted hinge line in the 2D view (steps 10–11).
	let highlight = $state(null);

	// Step 11: free play. k on a log-scale slider (K_STOPS), reroll, dataset, two checkboxes.
	const xorData = {
		train: makeNoisyXor({ n: N_TRAIN, seed: XOR_TRAIN_SEED }),
		test: makeNoisyXor({ n: N_TEST, seed: XOR_TEST_SEED })
	};
	const circlesData = { train: sandbox.train, test: sandbox.test };
	const free = $state({
		kIndex: 0,
		seed: GUIDED_RAMP_SEED,
		dataset: "circles",
		showHinges: true,
		// SWEEP_TOGGLE_SPEC.md: "boundary" (2D plot) | "sweep" (the averaged chart, with a marker)
		view: "boundary",
		showTest: false
	});
	const freeK = $derived(K_STOPS[free.kIndex]);
	const K30_INDEX = K_STOPS.indexOf(N_TRAIN);
	const SHOW_DATASET_TOGGLE = false; // user decision: hide Noisy XOR for now
	function setView(v) {
		free.view = v;
		if (v === "sweep") highlight = null;
	}
	const freeData = $derived(free.dataset === "xor" ? xorData : circlesData);
	const freeRamps = $derived(makeRamps(free.seed));
	const freeModel = $derived(rfFit(freeData.train, freeRamps, freeK));
	const freeTrain = $derived(rfAccuracy(freeModel, freeData.train));
	const freeTest = $derived(rfAccuracy(freeModel, freeData.test));
	// (The "Best so far" note and tick on the test readout were removed by user decision.)
	function setDataset(d) {
		free.dataset = d;
	}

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
			if (s < 8) challenge.revealed = false;
			// Tilt only exists in step 6; leaving it (either way) levels the plane again, so step 7
			// and the 4.3 readout always show the untilted plane.
			if (s !== 6 && plane.tilt !== 0) gsap.to(plane, { tilt: 0, duration: 0.4, ease: "power2.out" });
			// Step 10 (guided ramps) starts at stage A, except coming back up from free play (last stage).
			if (s === 10 && prevStep !== 10) stage = prevStep >= 11 ? LAST_STAGE : 0;
			if (s !== 10 && s !== 11) highlight = null;
			// step 11 always (re)starts in the Boundary view; leaving it resets the toggle too
			if (s !== prevStep && (s === 11 || prevStep === 11)) free.view = "boundary";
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
			<!-- Random-features sandbox (steps 9–11): its own 2D view on top of everything else. -->
			{#if step === 9}
				<!-- Step 9: one ramp, 2D (left) next to the same ramp drawn as height (right, rotatable;
				     user request). -->
				<div class="view view-top view-ramp-2d" transition:fade={{ duration: 400 }}>
					<Canvas toneMapping={NoToneMapping}>
						<SandboxScene2D points={sandbox.train} shadeRamp={oneRamp}>
							<HingeLines ramps={[oneRamp]} opacity={0.9} />
						</SandboxScene2D>
					</Canvas>
					<span class="view-label">2D: <i>x</i><sub>1</sub>, <i>x</i><sub>2</sub></span>
				</div>
				<div class="view view-top view-ramp-3d" transition:fade={{ duration: 400 }}>
					<Canvas toneMapping={NoToneMapping}>
						<RampScene3D ramp={oneRamp} points={sandbox.train} />
					</Canvas>
					<span class="view-label">3D: <i>x</i><sub>1</sub>, <i>x</i><sub>2</sub>, ramp value</span>
				</div>
			{:else if inSandbox}
				<div class="view view-top" transition:fade={{ duration: 400 }}>
					<Canvas toneMapping={NoToneMapping}>
						{#if step === 10}
							<SandboxScene2D points={sandbox.train} score={guided.model.score}>
								<HingeLines ramps={guided.model.ramps} {highlight} />
							</SandboxScene2D>
						{:else}
							<SandboxScene2D
								points={freeData.train}
								test={freeData.test}
								showTest={free.showTest}
								score={freeModel.score}
							>
								{#if free.showHinges}
									<HingeLines ramps={freeModel.ramps} {highlight} />
								{/if}
							</SandboxScene2D>
						{/if}
					</Canvas>
					<span class="view-label">2D: <i>x</i><sub>1</sub>, <i>x</i><sub>2</sub></span>
				</div>
			{/if}
			<!-- Step 11's Sweep view: the same chart, with the reader's k and their own test score
			     marked, for the current dataset. -->
			{#if sweepView}
				<div class="view view-top view-chart view-chart-docked" transition:fade={{ duration: 400 }}>
					<RandomFeaturesChart
						dataset={free.dataset}
						currentK={freeK}
						currentTest={freeTest.correct / freeTest.total}
					/>
				</div>
			{/if}
			<!-- Step 11: Boundary | Sweep switch under the graph (user decision), shown in both views
			     so the reader can switch back from the chart. -->
			{#if step === 11}
				<div class="view-dock" transition:fade={{ duration: 400 }}>
					<div class="features view-toggle" role="group" aria-label="View">
						<button
							class="feature-btn"
							aria-pressed={free.view === "boundary"}
							onclick={() => setView("boundary")}>Boundary</button
						>
						<button
							class="feature-btn"
							aria-pressed={free.view === "sweep"}
							onclick={() => setView("sweep")}>Sweep</button
						>
					</div>
				</div>
			{/if}
			<!-- Step 13: the ending, a slowly rotating surface that morphs between the page's features -->
			{#if inEnding}
				<div class="view view-top view-ending" transition:fade={{ duration: 400 }}>
					<Canvas toneMapping={NoToneMapping}>
						<EndingScene3D onshape={(i) => (endingShape = i)} />
					</Canvas>
					{#key endingShape}
						<span class="ending-caption" in:fade={{ duration: 400 }}>{@html ENDING_CAPTIONS[endingShape]}</span>
					{/key}
				</div>
			{/if}
			<!-- Step 12: the sweep chart (50 random datasets + ramp sets). -->
			{#if inTakeaway}
				<div class="view view-top view-chart" transition:fade={{ duration: 400 }}>
					<RandomFeaturesChart />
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
							centerDot={step === 6 && Math.abs(plane.tilt) > 0.001 ? 1 : 0}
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
						<Readout correct={lineCorrect} total={circles.length} showCount={false} />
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
						     Restore by uncommenting this and the .dropdown styles from Index.svelte.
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
						<Readout correct={planeCorrect} total={circles.length} showCount={false} />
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

				<!-- 4.4, step 6: move the plane, watch the 2D boundary. /revision: tilt slider with a one-
				     sentence note (user wording) and the live boundary equation in a dropdown, hidden by
				     default; the sliders only show c and a while it is open (user decision). Tilt is along
				     x1 only; leaving this step levels the plane. -->
				<div class="step" class:active={step === 6}>
					<div class="card">
						<p>
							<strong>Try it yourself:</strong> move the plane up and down. Watch how the circle
							changes in the 2D view.
						</p>
						<label class="slider">
							<span class="slider-label">Plane height{#if eqOpen}&nbsp;<i>z</i>{/if}</span>
							<input
								type="range"
								min={PLANE_MIN}
								max={PLANE_MAX}
								step="0.05"
								bind:value={plane.t}
							/>
							<span class="slider-value">{plane.t.toFixed(2)}</span>
						</label>
						<p class="tilt-note">
							We can also tilt the plane. As you can see, it slides the circle around!
						</p>
						<label class="slider">
							<span class="slider-label">Tilt{#if eqOpen}&nbsp;<i>a</i>{/if}</span>
							<input
								type="range"
								min={-TILT_MAX}
								max={TILT_MAX}
								step={TILT_STEP}
								bind:value={plane.tilt}
							/>
							<span class="slider-value">{fmt(plane.tilt)}</span>
						</label>
						<!-- Live boundary equation (draft by Claude Code): where the tilted plane meets the bowl.
						     The height is called z, as in the earlier steps (user decision; in lift.js it is t).
						     a/2 sets the centre, z + a²/4 the radius squared. -->
						<details class="dropdown" bind:open={eqOpen}>
							<summary>Show the equation</summary>
						<div class="equation" aria-label="Boundary equation">
							<p>
								(<i>x</i><sub>1</sub> − <span class="eq-a"><i>a</i>/2</span>)<sup>2</sup> +
								<i>x</i><sub>2</sub><sup>2</sup> =
								<span class="eq-z"><i>z</i> + <i>a</i><sup>2</sup>/4</span>
							</p>
							<p>
								(<i>x</i><sub>1</sub> {tiltCircle.cx < -0.0025 ? "+" : "−"}
								<span class="eq-a">{fmt(Math.abs(tiltCircle.cx))}</span>)<sup>2</sup> +
								<i>x</i><sub>2</sub><sup>2</sup> =
								<span class="eq-z">{(tiltCircle.r * tiltCircle.r).toFixed(2)}</span>
							</p>
						</div>
						<!-- user wording -->
						<p class="eq-note">
							Tilting along only one direction is shown for simplicity, but the plane can be tilted
							either way.
						</p>
						</details>
						<Readout correct={tiltedCorrect} total={circles.length} showCount={false} />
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
							<!-- the snapped plane height (shared plane.t); no slider on this step in /revision -->
							here, points with <i>z</i> &lt; {cutValue} are predicted
							<strong style:color={COLORS.blue}>blue</strong>, and points with <i>z</i> &gt;
							{cutValue} are predicted <strong style:color={COLORS.red}>red</strong>.
						</p>
						{#if snappedFrom !== null}
							<p class="snap-note" transition:fade={{ duration: 300 }}>
								(We moved the plane to the middle of the heights where every point is correctly
								classified.)
							</p>
						{/if}
						<p>
							Each of the faint rings marks every spot with the same <i>z</i>, like the contour lines on a hiking map. Hover over one to see its <i>z</i>.
						</p>
						<p>
							Notice that the classifier's boundary is just the spots where <i>z</i> = {cutValue} exactly, so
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
					</div>
				</div>

				<!-- 4.5, step 8: XOR challenge — choose the constructed feature, then slide the plane -->
				<div class="step" class:active={step === 8}>
					<div class="card">
						<p><strong>Your turn.</strong> Here's a new dataset.</p>
						<p>
							This time the <strong style:color={COLORS.blue}>blue</strong> and
							<strong style:color={COLORS.red}>red</strong> points are separated into four corners. Our old feature
							<i>z</i> = <i>x</i><sub>1</sub><sup>2</sup> + <i>x</i><sub>2</sub><sup>2</sup> is
							selected below. Can it separate them?
						</p>
						<p>
							<!-- No plane is visible before solving (3D view is hidden), so this talks about the
							     cut value and the gold boundary instead (wording by Claude Code). -->
							<strong>Try it yourself:</strong> pick a feature, then slide the cut value. Points on one side of the boundary are predicted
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
							<Readout correct={challengeCorrect} total={xor.length} showCount={false} />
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

				<!-- Step 9 (RANDOM_FEATURES_SPEC.md §4.1): one random ramp. Draft wording from the spec. -->
				<div class="step" class:active={step === 9}>
					<div class="card">
						<h3 class="card-title">What if the features were random?</h3>
						<p>
							So far, we've picked our features by looking at the data. Another option is to let the
							computer make features at random. Each random feature is a <strong>ramp</strong>: pick a
							random line across the plot. On the white side of the line, the feature is 0. On the
							shaded side, it grows the farther a point is from the line.
						</p>
						<!-- ties the ramp to the bowl from 4.2 (user request; draft wording by Claude Code) -->
						<p>
							This works just like our first feature,
							<i>z</i> = <i>x</i><sub>1</sub><sup>2</sup> + <i>x</i><sub>2</sub><sup>2</sup>. That
							feature gave every point a number, and when we drew that number as height, the points
							formed a bowl. A ramp also gives every point a number. Drawn as height (the 3D view), it
							makes a flat floor on the white side and a straight slope on the gradient side, like a
							ramp. Drag the 3D view to rotate it.
						</p>
						<p>
							On their own, these ramps don't know anything about our data. So can a classifier built
							from random ramps still find the circle?
						</p>
						<button class="card-btn" onclick={() => oneRampSeed++}>Roll a new ramp</button>
					</div>
				</div>

				<!-- Step 10 (§4.2): guided path, one button per stage. Stage texts: draft wording from the
				     spec with the seed-671 numbers filled in; the "smallest weights" line is required by
				     §3 ("as closely as it can" added by Claude Code, since below 30 ramps it can't fit
				     every point). -->
				<div class="step" class:active={step === 10}>
					<div class="card">
						<h3 class="card-title">Adding ramps</h3>
						<p class="rf-how">
							Each time, the computer finds the cut with the smallest weights that fits the training
							points (as closely as it can).
						</p>
						{#key stage}
							<div in:fade={{ duration: 300 }}>
								{#if stage === 0}
									<p>
										One ramp gives one bend at most, so the boundary is a straight line. The gray line
										is the ramp's hinge.
									</p>
								{:else if stage === 1}
									<p>
										The boundary is made of straight pieces. It can only change direction where it
										crosses a gray hinge line.
									</p>
								{:else if stage === 2}
									<p>
										With 10 ramps, the straight pieces start to look like a circle. Test accuracy: 83%.
										<!-- bowl connection (user request; draft wording by Claude Code). Checked in
										     Node: at k = 10 the weighted sum is lowest at the centre and rises
										     outward (−1.7 at r = 0, +0.7 at r = 2, +2.3 at r = 3). -->
										Add up the ramps, each times its weight, and draw the total as height: it's low in
										the middle and rises toward the edges, a rough bowl built from flat pieces.
									</p>
								{:else if stage === 3}
									<p>
										30 ramps for 30 training points. Training hits 100%, but the boundary goes wild and
										test accuracy drops to 47%. With exactly as many ramps as points, only one cut fits
										every point, and the classifier has to use it.
									</p>
								{:else}
									<p>
										Now there are far more ramps than points, and test accuracy goes back
										<strong>up</strong> to 81%. With so many ramps, many cuts fit the training points,
										and the computer picks the one with the smallest weights, the smoothest one.
									</p>
								{/if}
							</div>
						{/key}
						<p class="rf-k">{guided.k} {guided.k === 1 ? "ramp" : "ramps"}</p>
						<Readout
							label="Training points (the ones it learned from)"
							correct={guided.train.correct}
							total={guided.train.total}
							showCount={false}
						/>
						<Readout
							label="New test points (never seen)"
							correct={guided.test.correct}
							total={guided.test.total}
							celebrate={false}
							showCount={false}
						/>
						{#if stage >= 1}
							<p class="gallery-label">Ramps with the biggest weights (hover to find their hinge):</p>
							<RampGallery
								ramps={guided.model.ramps}
								weights={guided.model.weights}
								n={3}
								bind:highlight
							/>
						{/if}
						{#if stage === 0}
							<button class="card-btn" onclick={nextStage}>Add 2 more ramps</button>
						{:else if stage === 1}
							<button class="card-btn" onclick={nextStage}>Go to 10 ramps</button>
						{:else if stage === 2}
							<button class="card-btn" onclick={nextStage}>Go to 30 ramps</button>
						{:else if stage === 3}
							<button class="card-btn" onclick={nextStage}>Go to 300 ramps</button>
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

				<!-- Step 11 (§4.3): free play, where the P5 investigation happens live. Intro text: draft
				     wording from the spec. -->
				<div class="step" class:active={step === 11} bind:this={freePlayEl}>
					<div class="card">
						<h3 class="card-title">Try it yourself</h3>
						<p>
							Drag the number of ramps from 1 to 1,000 and watch the test score.
							Flip to <strong>Sweep</strong> to see the same experiment repeated on 50 random datasets
							and ramp sets.
						</p>
						<label class="slider">
							<span class="slider-label">Ramps</span>
							<input
								type="range"
								min="0"
								max={K_STOPS.length - 1}
								step="1"
								bind:value={free.kIndex}
								aria-valuetext="{freeK} ramps"
							/>
							<span class="slider-value">{freeK.toLocaleString("en-US")}</span>
						</label>
						<!-- tick under the slider at k = number of training points (log-scale stops) -->
						<div class="k-tick-row" aria-hidden="true">
							<span class="k-tick" style:left="{(100 * K30_INDEX) / (K_STOPS.length - 1)}%">
								<span class="k-tick-mark"></span>
								<span class="k-tick-label">{N_TRAIN} = number of training points</span>
							</span>
						</div>
						<!-- Reroll: centered under the slider, in its own colour (user decision) -->
						<div class="reroll-row">
							<button class="reroll-btn" onclick={() => free.seed++}>Reroll ramps</button>
						</div>
						<!-- Dataset toggle hidden for now (user decision: hide Noisy XOR; a lone "Noisy
						     circles" button would do nothing). The XOR data, sweep and setDataset() stay. -->
						{#if SHOW_DATASET_TOGGLE}
							<div class="features" role="group" aria-label="Dataset">
								<button
									class="feature-btn"
									aria-pressed={free.dataset === "circles"}
									onclick={() => setDataset("circles")}>Noisy circles</button
								>
								<button
									class="feature-btn"
									aria-pressed={free.dataset === "xor"}
									onclick={() => setDataset("xor")}>Noisy XOR</button
								>
							</div>
						{/if}
						<!-- these only affect the 2D plot, so they show in the Boundary view only (user decision) -->
						{#if free.view === "boundary"}
							<label class="checkbox">
								<input type="checkbox" bind:checked={free.showHinges} />
								Show hinge lines
							</label>
							<label class="checkbox">
								<input type="checkbox" bind:checked={free.showTest} />
								Show test points (faint hollow dots)
							</label>
						{/if}
						<Readout
							label="Training points (the ones it learned from)"
							correct={freeTrain.correct}
							total={freeTrain.total}
							showCount={false}
						/>
						<Readout
							label="New test points (never seen)"
							correct={freeTest.correct}
							total={freeTest.total}
							celebrate={false}
							showCount={false}
						/>
						{#if free.view === "boundary"}
							<!-- user's draft wording; sits with the gallery, which shows each ramp's weight -->
							<p class="weight-note">
								Each ramp gets a weight: how strongly it counts. A big weight makes that ramp rise
								steeply; a small one makes it rise gently.
							</p>
							<p class="gallery-label">Ramps with the biggest weights (hover to find their hinge):</p>
							<RampGallery ramps={freeModel.ramps} weights={freeModel.weights} n={6} bind:highlight />
						{/if}
					</div>
				</div>

				<!-- Step 12 (§4.4): what happened. Draft wording from the spec; numbers from
				     src/data/randomFeatures.json (peak 80% at 10 ramps, 60% at 30, 73% at 1,000). -->
				<div class="step" class:active={step === 12}>
					<div class="card">
						<h3 class="card-title">What happened?</h3>
						<p>
							This chart repeats the experiment on 50 random datasets and ramp sets. Test accuracy
							rises (to about 80% at 10 ramps), crashes right where the number of ramps equals the
							number of training points (60% at 30), then climbs back up as ramps keep increasing
							(73% at 1,000). This pattern is called <strong>double descent</strong>.
						</p>
						<p>
							At exactly 30 ramps, only one cut fits all 30 points, so the classifier must use it,
							however wild. With far more ramps than points, many cuts fit, and the computer picks the
							one with the smallest weights, the smoothest. That's why adding random features doesn't
							automatically mean memorizing the data.
						</p>
					</div>
				</div>

				<!-- Step 13: the ending, its own section (user request). Heading text from the user; the
				     points are Claude Code's draft, from the earlier takeaway paragraphs. -->
				<div class="step" class:active={step === 13}>
					<div class="card">
						<h3 class="card-title">Some things to take away:</h3>
						<ul class="takeaways">
							<li>
								The classifier itself never changed: it only ever made one flat cut. What changed was
								the features we gave it.
							</li>
							<li>
								A feature we chose by looking at the data, the distance from the center, solved the
								ring in one step. Random ramps knew nothing about the data, but with enough of them,
								they found the circle too.
							</li>
							<li>
								The real test is the new points the classifier has never seen, not the training
								points. Once it has enough features, it can get every training point right, and that
								alone doesn't tell you whether it learned the pattern.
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

	/* Sandbox (steps 9–11) and chart (12): full-panel view above the challenge views. */
	.view-top {
		left: 0;
		width: 100%;
		z-index: calc(var(--z-base) + 1);
		background: var(--color-bg);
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

	/* Step 6: tilt sentence, and the equation dropdown (same styles as Index.svelte's
	   commented-out .dropdown) */
	.tilt-note {
		margin: 1rem 0 0;
	}

	.dropdown {
		margin-top: 1rem;
		font-family: var(--font-sans);
		font-size: var(--14px, 14px);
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

	.equation {
		margin-top: 0.5rem;
		font-family: var(--font-serif);
		font-size: var(--16px, 16px);
		padding: 0.5rem 0.75rem;
		text-align: center;
		background: var(--color-gray-50);
		border-radius: var(--radius-sm);
		font-variant-numeric: tabular-nums;
	}

	.equation p {
		margin: 0.15rem 0;
	}

	/* a (tilt) parts and z (height) parts, so the reader can see which number each slider moves */
	.eq-a {
		color: #8a5a00;
		font-weight: 700;
	}

	.eq-z {
		color: #2f5f8a;
		font-weight: 700;
	}

	.eq-note {
		margin: 0.5rem 0 0;
		font-weight: 400;
		color: var(--color-fg-light);
	}

	/* Part 1: what to do and what Submit unlocks */
	.gate-note {
		margin: 1rem 0 0;
		font-family: var(--font-sans);
		font-size: var(--14px, 14px);
		color: var(--color-fg-light);
	}

	/* Step 10: text-style buttons ("Start over", "Now it's your turn…") */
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

	/* Random-features sandbox (steps 10–11) */
	.rf-how {
		font-family: var(--font-sans);
		font-size: var(--14px, 14px);
		color: var(--color-fg-light);
	}

	.rf-k {
		margin: 0.75rem 0 0;
		font-family: var(--font-sans);
		font-size: var(--14px, 14px);
		font-weight: 700;
	}

	.weight-note {
		margin: 1rem 0 0;
	}

	.gallery-label {
		margin: 1rem 0 0;
		font-family: var(--font-sans);
		font-size: var(--14px, 14px);
		color: var(--color-fg-light);
	}

	/* Step 11: Boundary | Sweep switch, docked at the bottom of the visual panel, under the plot
	   (the plot ends at 50% + 39cqmin of the panel, well above this) and under the chart (which
	   leaves room for it, see .view-chart-docked). */
	.view-dock {
		position: absolute;
		left: 50%;
		bottom: 1.25rem;
		transform: translateX(-50%);
		z-index: calc(var(--z-base) + 3);
	}

	.view-toggle {
		margin-top: 0;
		justify-content: center;
	}

	.view-chart-docked {
		padding-bottom: 3.75rem;
		box-sizing: border-box;
	}

	/* Step 11: Reroll, centered under the slider, in the accent colour so it stands apart from
	   the toggle buttons */
	.reroll-row {
		display: flex;
		justify-content: center;
		margin-top: 0.5rem;
	}

	.reroll-btn {
		padding: 0.45rem 1.25rem;
		font-family: var(--font-sans);
		font-size: var(--14px, 14px);
		font-weight: 700;
		color: var(--color-white);
		background: #7b3fa0;
		border: none;
		border-radius: 999px;
		cursor: pointer;
	}

	.reroll-btn:hover,
	.reroll-btn:focus-visible {
		background: #632f83;
	}

	/* "= number of training points" tick under the ramps slider. The slider sits between its
	   label and value columns, so the row is inset to roughly the same span. */
	.k-tick-row {
		position: relative;
		height: 2.2rem;
		margin: 0.15rem 3.25rem 0 3.75rem;
	}

	.k-tick {
		position: absolute;
		top: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		transform: translateX(-50%);
	}

	.k-tick-mark {
		width: 2px;
		height: 0.5rem;
		background: var(--color-gray-700);
	}

	.k-tick-label {
		font-family: var(--font-sans);
		font-size: 12px;
		color: var(--color-fg-light);
		white-space: nowrap;
	}

	/* Step 9: 2D (left half) and 3D ramp (right half) side by side */
	.view-ramp-2d {
		width: 50%;
	}

	.view-ramp-3d {
		left: 50%;
		width: 50%;
		border-left: 1px solid var(--color-border);
	}

	/* Step 13: the ending */
	.takeaways {
		margin: 0;
		padding-left: 1.25rem;
	}

	.takeaways li {
		margin-bottom: 0.6rem;
	}

	.view-ending {
		z-index: calc(var(--z-base) + 2);
	}

	/* names the shape on screen; sits under the surface */
	.ending-caption {
		position: absolute;
		left: 50%;
		bottom: calc(50% - 46cqmin);
		transform: translateX(-50%);
		padding: 0.25rem 0.75rem;
		font-family: var(--font-serif);
		font-size: var(--16px, 16px);
		color: var(--color-fg);
		background: var(--color-bg);
		border: 1px solid var(--color-border);
		border-radius: 999px;
		white-space: nowrap;
		pointer-events: none;
	}

	/* Step 12: the chart sits above the sandbox view */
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
