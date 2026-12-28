<script lang="ts">
  import { goto } from '$app/navigation';
  import { onDestroy } from 'svelte';
  import { RunningCheck } from '#lib/check.svelte.ts';
  import CopyButton from '#lib/CopyButton.svelte';
  import { formalReport, readableReport } from '#lib/export.ts';
  import ReportView from '#lib/ReportView.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  const EXPORTS = [
    { kind: 'readable', name: 'Readable report', use: 'to read or share', write: readableReport },
    { kind: 'formal', name: 'Formal report', use: 'with the logic and Lean proofs, for an AI', write: formalReport },
  ];

  const check = new RunningCheck();
  onDestroy(() => check.stop());
  const report = $derived(check.report ?? data.saved.report);
  /** Room for a different course than last time, without letting it run away. */
  const limit = $derived(Math.max(3, Math.ceil(data.saved.report.costInDollars * 2)));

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
    {#if !check.running}
      <ul>
        {#each EXPORTS as { kind, name, use, write } (kind)}
          <li>
            <span><b>{name}</b> <small>{use}</small></span>
            <CopyButton name={name.toLowerCase()} text={() => write(data.saved)} />
            <a class="icon" href="/report/{data.saved.id}/{kind}.md" download="apodeix-{kind}.md" aria-label="Download {name.toLowerCase()}" title="Download {name.toLowerCase()}">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" /></svg>
            </a>
          </li>
        {/each}
      </ul>
    {/if}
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
  ul {
    width: 100%;
    margin: 0.75rem 0 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.25rem 0;
    border-top: 1px solid var(--line);
  }

  li > span {
    flex: 1;
  }

  small {
    color: var(--muted);
  }

  p {
    width: 100%;
    color: var(--invalid);
  }
</style>
