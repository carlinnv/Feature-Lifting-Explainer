<script>
	// /revision's last step, "Some things to take away:" (user request): a slowly rotating 3D
	// surface that morphs between the features from the page: our bowl z = x1² + x2², the XOR
	// saddle z = x1·x2, one random ramp, and 300 random ramps added up (the guided path's stage E
	// fit, a rough bowl built from flat pieces). The original circles points ride the surface.
	// The surface is drawn over a disk (radius R, around the data) so the saddle's corners don't
	// shoot off; each shape is scaled so its tallest point reaches the same display height.
	// With prefers-reduced-motion, it shows the bowl, still.
	// `onshape(i)` reports which shape is showing (for the caption outside the canvas).
	import { T, useThrelte, useTask } from "@threlte/core";
	import { untrack } from "svelte";
	import { gsap } from "gsap";
	import { RingGeometry, DoubleSide } from "three";
	import { circles } from "$data/circles.js";
	import { makeNoisyCircles, TRAIN_SEED } from "$data/noisyCircles.js";
	import { makeRamps, fit, rampValue } from "$utils/randomFeatures.js";
	import { VIEW_3D, viewToPosition } from "$utils/camera.js";
	import Points from "./Points.svelte";

	let { onshape = () => {} } = $props();

	const R = 2.9; // disk radius: just past the red ring
	const DISPLAY_MAX = 2.2;
	const HOLD_S = 2.4;
	const MORPH_S = 1.6;
	const SPIN = 0.18; // radians per second

	// --- the shapes ------------------------------------------------------------------------
	const ramps = makeRamps(671);
	const rampFit = fit(makeNoisyCircles({ seed: TRAIN_SEED }), ramps, 300);
	const oneRamp = makeRamps(1, 1)[0]; // step 9's first ramp
	const SHAPES = [
		(x, y) => x * x + y * y,
		(x, y) => x * y,
		(x, y) => rampValue(oneRamp, x, y),
		(x, y) => rampFit.score(x, y)
	];

	const geometry = new RingGeometry(0.001, R, 96, 36);
	const pos = geometry.attributes.position;
	const n = pos.count;

	// heights per shape for every surface vertex and every point, scaled to DISPLAY_MAX
	function heightsFor(fn) {
		const surf = new Float32Array(n);
		let max = 0;
		for (let i = 0; i < n; i++) {
			const v = fn(pos.getX(i), pos.getY(i));
			surf[i] = v;
			if (Math.abs(v) > max) max = Math.abs(v);
		}
		const s = max > 0 ? DISPLAY_MAX / max : 1;
		for (let i = 0; i < n; i++) surf[i] *= s;
		const pts = circles.map((p) => s * fn(p.x1, p.x2));
		return { surf, pts };
	}
	const H = SHAPES.map(heightsFor);

	// --- morph between consecutive shapes --------------------------------------------------
	// (not named `state`: that would turn `$state(...)` below into a store subscription)
	const morph = { from: 0, t: 0 };
	let pointHeights = $state(H[0].pts.slice());
	const { invalidate } = useThrelte();

	function apply() {
		const a = H[morph.from];
		const b = H[(morph.from + 1) % H.length];
		const t = morph.t;
		for (let i = 0; i < n; i++) pos.setZ(i, a.surf[i] + (b.surf[i] - a.surf[i]) * t);
		pos.needsUpdate = true;
		geometry.computeBoundingSphere();
		pointHeights = a.pts.map((h, i) => h + (b.pts[i] - h) * t);
		invalidate();
	}
	apply();

	const reduce =
		typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

	$effect(() => {
		if (reduce) return;
		let tl;
		untrack(() => {
			tl = gsap.timeline({ repeat: -1 });
			for (let k = 0; k < H.length; k++) {
				tl.call(() => {
					morph.from = k;
					morph.t = 0;
					apply();
					onshape(k);
				});
				tl.to({}, { duration: HOLD_S });
				// report the next shape halfway through the morph
				tl.to(morph, { t: 1, duration: MORPH_S, ease: "power2.inOut", onUpdate: apply });
				tl.call(() => onshape((k + 1) % H.length), [], `-=${MORPH_S / 2}`);
			}
		});
		return () => tl?.kill();
	});

	// --- slow spin ---------------------------------------------------------------------------
	let group = $state();
	useTask((delta) => {
		if (reduce || !group) return;
		group.rotation.z += SPIN * delta;
	});

	const { size } = useThrelte();
	const VIEW = { ...VIEW_3D, phi: 1.05, tz: 0.2 };
	const zoom = $derived(Math.min($size.width, $size.height) / (2 * (R + 1.2)));
</script>

<T.OrthographicCamera
	makeDefault
	position={viewToPosition(VIEW)}
	up={[0, 0, 1]}
	{zoom}
	oncreate={(cam) => cam.lookAt(0, 0, VIEW.tz)}
/>

<T.Group bind:ref={group}>
	<T.Mesh {geometry}>
		<T.MeshBasicMaterial color="#8a8a8a" transparent opacity={0.1} side={DoubleSide} depthWrite={false} />
	</T.Mesh>
	<T.Mesh {geometry}>
		<T.MeshBasicMaterial color="#6a6a7a" wireframe transparent opacity={0.28} depthWrite={false} />
	</T.Mesh>
	<Points points={circles} heights={pointHeights} lift={1} />
</T.Group>
