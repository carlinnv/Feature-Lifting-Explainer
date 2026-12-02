<script>
	// Sandbox section (steps 9–10): the noisy-circles training points on the flat 2D plot, with
	// the fitted classifier's blue/red predicted regions and its gold boundary.
	//
	// The model can have up to 65 learned weights, so (unlike FeatureRegions2D, which writes one
	// GLSL expression per feature) the model is evaluated on a GRID × GRID grid in JS every time
	// it refits. The grid becomes a texture for the shading, and d3.contours at logit 0
	// (probability 0.5) gives the boundary, drawn with MeshLine. Same colours, tint and line
	// width as section 4.5.
	import { T, useThrelte } from "@threlte/core";
	import { MeshLineGeometry, MeshLineMaterial } from "@threlte/extras";
	import {
		DataTexture,
		RGBAFormat,
		LinearFilter,
		SRGBColorSpace,
		RingGeometry,
		MeshBasicMaterial,
		Object3D,
		Color,
		Vector3
	} from "three";
	import { contours } from "d3";
	import { EXTENT } from "$data/circles.js";
	import { N_TEST } from "$data/noisyCircles.js";
	import { COLORS } from "$stores/explainer.svelte.js";
	import { logitGrid } from "$utils/polyClassifier.js";
	import { VIEW_2D, viewToPosition } from "$utils/camera.js";
	import Axes from "./Axes.svelte";
	import Points from "./Points.svelte";

	// model: a fitted polyClassifier model. points: training points (coloured by their current,
	// possibly shuffled, labels). test: test points, drawn as faint hollow dots when showTest.
	// /revision's random-features sandbox (RANDOM_FEATURES_SPEC.md §5.1) adds, all optional so
	// the original page is unchanged:
	//   score      a function (x1, x2) → number, > 0 = red (randomFeatures.js); used instead of
	//              `model` when given
	//   shadeRamp  one ramp { a1, a2, b }: shade the plot by its value in a neutral tint, no
	//              boundary (step 9, "What if the features were random?")
	//   children   extra layers inside the scene (hinge lines)
	let {
		model = null,
		points,
		test = [],
		showTest = false,
		score = null,
		shadeRamp = null,
		children
	} = $props();

	const GRID = 160;
	const TINT = 0.14; // same as FeatureRegions2D
	const LINE_COLOR = "#b88a00";
	const LINE_PX = 4;
	const SHADING_Z = -0.03; // under the grid lines and points
	const LINE_Z = 0.3; // over the points
	const TEST_Z = 0.02;

	const { size, invalidate } = useThrelte();
	const zoom = $derived(
		Math.min($size.width, $size.height) / (2 * (EXTENT + 0.9))
	);

	const cell = (2 * EXTENT) / GRID;

	// Same grid layout as logitGrid: index = row·GRID + col, x1 from col, x2 from row; > 0 = blue.
	function gridFrom(fn) {
		const out = new Float64Array(GRID * GRID);
		for (let row = 0; row < GRID; row++) {
			const x2 = -EXTENT + (row + 0.5) * cell;
			for (let col = 0; col < GRID; col++) out[row * GRID + col] = fn(-EXTENT + (col + 0.5) * cell, x2);
		}
		return out;
	}
	const rampOf = (r) => (x1, x2) => Math.max(0, r.a1 * x1 + r.a2 * x2 + r.b);
	const logits = $derived(
		shadeRamp
			? gridFrom(rampOf(shadeRamp))
			: score
				? gridFrom((x1, x2) => -score(x1, x2))
				: logitGrid(model, GRID, EXTENT)
	);

	// --- shading -------------------------------------------------------------------------
	const texData = new Uint8Array(GRID * GRID * 4);
	const texture = new DataTexture(texData, GRID, GRID, RGBAFormat);
	texture.colorSpace = SRGBColorSpace;
	texture.magFilter = LinearFilter;
	texture.minFilter = LinearFilter;
	const rgb = (hex) => new Color(hex).getRGB(new Color(), SRGBColorSpace);
	const BLUE = rgb(COLORS.blue);
	const RED = rgb(COLORS.red);
	const shadingMaterial = new MeshBasicMaterial({
		map: texture,
		transparent: true,
		depthWrite: false
	});

	// neutral tint for a single ramp's value (not blue/red, which mean the classes)
	const RAMP = rgb("#5a5a6e");
	const RAMP_MAX_ALPHA = 0.45;
	$effect(() => {
		const L = logits;
		if (shadeRamp) {
			let max = 0;
			for (let i = 0; i < L.length; i++) if (L[i] > max) max = L[i];
			for (let i = 0; i < L.length; i++) {
				texData[4 * i] = Math.round(RAMP.r * 255);
				texData[4 * i + 1] = Math.round(RAMP.g * 255);
				texData[4 * i + 2] = Math.round(RAMP.b * 255);
				texData[4 * i + 3] = max > 0 ? Math.round((RAMP_MAX_ALPHA * L[i] * 255) / max) : 0;
			}
			texture.needsUpdate = true;
			invalidate();
			return;
		}
		for (let i = 0; i < L.length; i++) {
			const c = L[i] > 0 ? BLUE : RED;
			texData[4 * i] = Math.round(c.r * 255);
			texData[4 * i + 1] = Math.round(c.g * 255);
			texData[4 * i + 2] = Math.round(c.b * 255);
			texData[4 * i + 3] = Math.round(TINT * 255);
		}
		texture.needsUpdate = true;
		invalidate();
	});

	// --- boundary ------------------------------------------------------------------------
	// d3.contours closes each region along the edge of the grid; those edge pieces aren't part
	// of the boundary, so each ring is cut into runs of points strictly inside the grid.
	const inside = ([x, y]) => x > 0 && x < GRID && y > 0 && y < GRID;
	const toWorld = ([x, y]) =>
		new Vector3(-EXTENT + x * cell, -EXTENT + y * cell, LINE_Z);

	function boundaryLines(L) {
		const lines = [];
		const [geom] = contours().size([GRID, GRID]).thresholds([0])(Array.from(L));
		for (const polygon of geom.coordinates) {
			for (const ring of polygon) {
				const pts = ring.slice(0, -1); // d3 repeats the first point at the end
				const firstOut = pts.findIndex((p) => !inside(p));
				if (firstOut === -1) {
					lines.push([...pts, pts[0]].map(toWorld)); // closed loop inside the plot
					continue;
				}
				// walk once around the ring starting at an outside point, splitting at outside points
				let run = [];
				for (let k = 1; k <= pts.length; k++) {
					const p = pts[(firstOut + k) % pts.length];
					if (inside(p)) run.push(p);
					else {
						if (run.length >= 2) lines.push(run.map(toWorld));
						run = [];
					}
				}
			}
		}
		return lines;
	}
	// no features = one colour everywhere, so there is no boundary to draw; a single ramp's
	// shading has no boundary either
	const lines = $derived(
		shadeRamp ? [] : score || model.terms.length ? boundaryLines(logits) : []
	);

	// --- test points (hollow, faint) -----------------------------------------------------
	const testGeometry = new RingGeometry(0.045, 0.07, 20);
	const testMaterial = new MeshBasicMaterial({
		transparent: true,
		opacity: 0.5,
		depthWrite: false
	});
	const dummy = new Object3D();
	const tmpColor = new Color();
	let testMesh = $state();
	$effect(() => {
		if (!testMesh) return;
		test.forEach((p, i) => {
			dummy.position.set(p.x1, p.x2, TEST_Z);
			dummy.updateMatrix();
			testMesh.setMatrixAt(i, dummy.matrix);
			testMesh.setColorAt(i, tmpColor.set(COLORS[p.label]));
		});
		testMesh.count = test.length;
		testMesh.instanceMatrix.needsUpdate = true;
		if (testMesh.instanceColor) testMesh.instanceColor.needsUpdate = true;
		testMaterial.needsUpdate = true; // recompile once instance colours exist
		invalidate();
	});
</script>

<T.OrthographicCamera
	makeDefault
	position={viewToPosition(VIEW_2D)}
	up={[0, 0, 1]}
	{zoom}
	oncreate={(cam) => cam.lookAt(0, 0, 0)}
/>

<T.Mesh material={shadingMaterial} position.z={SHADING_Z}>
	<T.PlaneGeometry args={[2 * EXTENT, 2 * EXTENT]} />
</T.Mesh>

<Axes lift={0} />

<T.InstancedMesh
	bind:ref={testMesh}
	args={[testGeometry, testMaterial, N_TEST]}
	visible={showTest}
	frustumCulled={false}
/>

<Points {points} lift={0} heights={points.map(() => 0)} />

{@render children?.()}

{#each lines as linePoints, i (i)}
	<T.Mesh>
		<MeshLineGeometry points={linePoints} />
		<MeshLineMaterial
			color={LINE_COLOR}
			width={LINE_PX}
			attenuate={false}
			depthWrite={false}
		/>
	</T.Mesh>
{/each}
