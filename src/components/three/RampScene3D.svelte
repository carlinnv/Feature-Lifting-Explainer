<script>
	// /revision step 9, "What if the features were random?": one ramp drawn as height, next to
	// the 2D view (user request: show what one ramp looks like in 3D, like the bowl in 4.2).
	// The training points are lifted to their ramp value, over the ramp's surface: a flat floor
	// on one side of the hinge line and a straight slope on the other. The hinge line is drawn
	// on the floor. Rotatable, like the XOR challenge's 3D view. A new ramp animates each point
	// from its old height to its new one.
	import { T, useThrelte } from "@threlte/core";
	import { OrbitControls, MeshLineGeometry, MeshLineMaterial } from "@threlte/extras";
	import { BufferGeometry, BufferAttribute, DoubleSide, Vector3 } from "three";
	import { untrack } from "svelte";
	import { gsap } from "gsap";
	import { EXTENT } from "$data/circles.js";
	import { rampValue } from "$utils/randomFeatures.js";
	import { VIEW_3D, viewToPosition } from "$utils/camera.js";
	import Axes from "./Axes.svelte";
	import Points from "./Points.svelte";


	let { ramp, points } = $props();

	const { size } = useThrelte();

	// The ramp's highest point on the plot (always a corner, since it is linear on the slope)
	// is drawn at this display height, whatever the ramp's steepness.
	const DISPLAY_MAX = 2.6;
	const MORPH_S = 0.9;
	const VIEW = { ...VIEW_3D, tz: 0.4 };

	const fn = $derived((x1, x2) => rampValue(ramp, x1, x2));
	const zScale = $derived.by(() => {
		const E = EXTENT;
		const max = Math.max(fn(-E, -E), fn(-E, E), fn(E, -E), fn(E, E));
		return max > 0 ? DISPLAY_MAX / max : 1;
	});
	const targetHeights = $derived(points.map((p) => zScale * fn(p.x1, p.x2)));

	// Displayed heights morph toward the target when the ramp changes.
	let heights = $state(untrack(() => targetHeights.slice()));
	let morph;
	$effect(() => {
		const to = targetHeights;
		untrack(() => {
			const from = heights.slice();
			const k = { v: 0 };
			morph?.kill();
			morph = gsap.to(k, {
				v: 1,
				duration: MORPH_S,
				ease: "power2.inOut",
				onUpdate: () => (heights = from.map((h, i) => h + (to[i] - h) * k.v))
			});
		});
		return () => morph?.kill();
	});

	// --- the surface, drawn exactly: the plot square cut along the hinge line into a flat floor
	// (ramp = 0) and a flat slope (ramp > 0). Both pieces are convex, so each is a triangle fan.
	const E = EXTENT;
	const SQUARE = [
		[-E, -E],
		[E, -E],
		[E, E],
		[-E, E]
	];
	const lin = (p) => ramp.a1 * p[0] + ramp.a2 * p[1] + ramp.b;
	// Sutherland–Hodgman against one half-plane: keep points with sign·lin(p) ≥ 0
	function clipHalf(poly, sign) {
		const out = [];
		for (let i = 0; i < poly.length; i++) {
			const a = poly[i];
			const b = poly[(i + 1) % poly.length];
			const va = sign * lin(a);
			const vb = sign * lin(b);
			if (va >= 0) out.push(a);
			if ((va >= 0) !== (vb >= 0)) {
				const t = va / (va - vb);
				out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
			}
		}
		return out;
	}
	const toV = ([x, y]) => [x, y, zScale * fn(x, y)];
	const floorPoly = $derived(clipHalf(SQUARE, -1).map(toV));
	const slopePoly = $derived(clipHalf(SQUARE, 1).map(toV));

	function fan(poly) {
		const g = new BufferGeometry();
		const pos = [];
		for (let i = 1; i + 1 < poly.length; i++) pos.push(...poly[0], ...poly[i], ...poly[i + 1]);
		g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
		g.computeBoundingSphere();
		return g;
	}
	const floorGeom = $derived(fan(floorPoly));
	const slopeGeom = $derived(fan(slopePoly));
	const outline = (poly) => (poly.length ? [...poly, poly[0]].map((p) => new Vector3(...p)) : []);
	// the crease: the hinge line itself, where floor and slope meet (height 0)
	const crease = $derived(
		floorPoly.filter((p) => Math.abs(lin(p)) < 1e-9).map((p) => new Vector3(p[0], p[1], 0.01))
	);

	const zoom = $derived((Math.min($size.width, $size.height) / (2 * (EXTENT + 0.9))) * 0.82);
</script>

<T.OrthographicCamera makeDefault position={viewToPosition(VIEW)} up={[0, 0, 1]} {zoom}>
	<OrbitControls
		target={[0, 0, VIEW.tz]}
		enableZoom={false}
		enablePan={false}
		minPolarAngle={0}
		maxPolarAngle={Math.PI / 2}
	/>
</T.OrthographicCamera>

<Axes lift={1} zLabel="ramp value" />

<!-- floor (ramp = 0) and slope (ramp > 0): faint fills with thin outlines -->
{#each [floorGeom, slopeGeom] as geometry, i (i)}
	{#if geometry.attributes.position.count}
		<T.Mesh {geometry}>
			<T.MeshBasicMaterial color="#5a5a6e" transparent opacity={0.1} side={DoubleSide} depthWrite={false} />
		</T.Mesh>
	{/if}
{/each}
{#each [floorPoly, slopePoly] as poly, i (i)}
	{#if poly.length > 2}
		<T.Mesh>
			<MeshLineGeometry points={outline(poly)} />
			<MeshLineMaterial color="#8a8a96" width={1.5} attenuate={false} transparent opacity={0.8} depthWrite={false} />
		</T.Mesh>
	{/if}
{/each}
{#if crease.length === 2}
	<T.Mesh>
		<MeshLineGeometry points={crease} />
		<MeshLineMaterial color="#333333" width={2.5} attenuate={false} depthWrite={false} />
	</T.Mesh>
{/if}

<Points {points} {heights} lift={1} />
