<script lang="ts">
  import { goto } from '$app/navigation';
  import { onDestroy } from 'svelte';
  import { RunningCheck } from '#lib/check.svelte.ts';
  import ReportView from '#lib/ReportView.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  const check = new RunningCheck();
  onDestroy(() => check.stop());
  const report = $derived(check.report ?? data.saved.report);
  /** Room for a different course than last time, without letting it run away. */
  const limit = $derived(Math.max(1, Math.ceil(data.saved.report.costInDollars * 2)));

  async function again() {
    const id = await check.start(data.saved.text, limit, true);
    if (id) await goto(`/report/${id}`);
  }
</script>

<svelte:head><title>{data.saved.text.trim().slice(0, 40)} | apodeix</title></svelte:head>

<ReportView {report}>
  {#snippet actions()}
    <a class="button" href="/">Check another text</a>
    {#if check.running}
      <button class="button" onclick={() => check.stop()}>Stop</button>
    {:else}
      <button class="button" onclick={again} title="Claude may translate the text differently this time. Stops at ${limit}.">Run again</button>
    {/if}
    {#if check.problem}<p role="alert">{check.problem}</p>{/if}
  {/snippet}
  {#snippet details()}
    {#if check.running}
      {check.report ? `About $${check.report.costInDollars.toFixed(2)} so far` : 'Looking for the arguments again. Until then, this is the earlier report.'}
    {:else}
      Checked on {new Date(data.saved.createdAt).toLocaleString('en', { dateStyle: 'long', timeStyle: 'short' })} in {data.saved.seconds} seconds, for about ${report.costInDollars.toFixed(2)}
    {/if}
  {/snippet}
</ReportView>

<style>
  p {
    width: 100%;
    color: var(--invalid);
  }
</style>
