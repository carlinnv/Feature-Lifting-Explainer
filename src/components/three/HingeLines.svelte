<script>
	// /revision random-features sandbox (RANDOM_FEATURES_SPEC.md §5.1): each ramp's hinge line
	// a1·x1 + a2·x2 + b = 0, clipped to the plot square, thin gray, under the boundary and the
	// points. All lines share one LineSegments geometry (up to 1,000 lines). Opacity falls as
	// the number of lines grows, min(0.5, 3/√k), so 1,000 lines don't black out the plot.
	// `highlight`: index of one ramp to draw thicker in an accent colour (from the ramp gallery).
	import { T, useThrelte } from "@threlte/core";
	import { MeshLineGeometry, MeshLineMaterial } from "@threlte/extras";
	import { BufferGeometry, BufferAttribute, Vector3 } from "three";
	import { EXTENT } from "$data/circles.js";

	let { ramps = [], highlight = null, opacity = null } = $props();

	const Z = 0.01; // above the shading, below the points (0.05) and the boundary (0.3)
	const HIGHLIGHT_Z = 0.25;
	const HIGHLIGHT_COLOR = "#7b3fa0"; // same accent as RampGallery.svelte

	// The two points where the line meets the edge of the plot square, or null if it misses.
	function clip(r) {
		const E = EXTENT;
		const pts = [];
		if (Math.abs(r.a2) > 1e-12) {
			for (const x of [-E, E]) {
				const y = -(r.a1 * x + r.b) / r.a2;
				if (Math.abs(y) <= E) pts.push([x, y]);
			}
		}
		if (Math.abs(r.a1) > 1e-12) {
			for (const y of [-E, E]) {
				const x = -(r.a2 * y + r.b) / r.a1;
				if (Math.abs(x) <= E) pts.push([x, y]);
			}
		}
		if (pts.length < 2) return null;
		// farthest pair (a corner can be found twice)
		let best = [pts[0], pts[1]];
		let bestD = -1;
		for (let i = 0; i < pts.length; i++)
			for (let j = i + 1; j < pts.length; j++) {
				const d = (pts[i][0] - pts[j][0]) ** 2 + (pts[i][1] - pts[j][1]) ** 2;
				if (d > bestD) {
					bestD = d;
					best = [pts[i], pts[j]];
				}
			}
		return bestD > 1e-9 ? best : null;
	}

	const segments = $derived(ramps.map(clip));

	const geometry = new BufferGeometry();
	const { invalidate } = useThrelte();
	$effect(() => {
		const segs = segments.filter(Boolean);
		const pos = new Float32Array(segs.length * 6);
		segs.forEach(([a, b], i) => pos.set([a[0], a[1], Z, b[0], b[1], Z], i * 6));
		geometry.setAttribute("position", new BufferAttribute(pos, 3));
		geometry.computeBoundingSphere();
		invalidate();
	});

	const lineOpacity = $derived(opacity ?? Math.min(0.5, 3 / Math.sqrt(Math.max(1, ramps.length))));
	const hl = $derived(highlight === null ? null : segments[highlight]);
</script>

<T.LineSegments {geometry} frustumCulled={false}>
	<T.LineBasicMaterial color="#555555" transparent opacity={lineOpacity} depthWrite={false} />
</T.LineSegments>

{#if hl}
	<T.Mesh>
		<MeshLineGeometry points={hl.map(([x, y]) => new Vector3(x, y, HIGHLIGHT_Z))} />
		<MeshLineMaterial color={HIGHLIGHT_COLOR} width={4} attenuate={false} depthWrite={false} />
	</T.Mesh>
{/if}
