<script>
	// /revision: the version revised after the P4 feedback (FEEDBACK_FIXES_SPEC.md). The original
	// stays at /, unchanged apart from a link here.
	import { setContext } from "svelte";
	import Meta from "$components/Meta.svelte";
	import RevisionIndex from "$components/RevisionIndex.svelte";
	import copy from "$data/copy.json";
	import "$utils/version.js";

	let { data } = $props();

	const { title, description, url, keywords } = copy.meta;
	setContext("copy", copy);
	setContext("data", data);
</script>

<Meta title="{title} (revised)" {description} {url} {keywords} />
<RevisionIndex />
