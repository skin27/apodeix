<script lang="ts">
  import { goto } from '$app/navigation';
  import { onDestroy } from 'svelte';
  import { RunningCheck } from '#lib/check.svelte.ts';
  import { MAX_WORDS } from '#lib/report.ts';
  import ReportView from '#lib/ReportView.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  const EXAMPLES = [
    { name: 'Descartes', file: 'descartes' },
    { name: 'Wet street', file: 'rain' },
    { name: 'Ham sandwich', file: 'sandwich' },
    { name: 'The barber', file: 'barber' },
    { name: 'Freud', file: 'freud' },
  ];
  const texts = import.meta.glob<string>('/examples/*.txt', { query: '?raw', import: 'default', eager: true });

  // Measured on short texts and one of 177 words. Good enough to tell cents from dollars.
  const DOLLARS_PER_WORD = 0.0014;

  let text = $state('');
  let maxDollars = $state(1);
  let address = $state('');
  let fetching = $state(false);
  let pageProblem = $state<string | null>(null);
  const check = new RunningCheck();
  onDestroy(() => check.stop());

  const words = $derived(text.split(/\s+/).filter(Boolean).length);
  const estimate = $derived(Math.max(0.05, words * DOLLARS_PER_WORD));

  async function getPage(event: SubmitEvent) {
    event.preventDefault();
    fetching = true;
    pageProblem = null;
    try {
      const response = await fetch('/api/page', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ address }),
      });
      const answer: { text?: string; message?: string } = await response.json();
      if (answer.text === undefined) throw new Error(answer.message);
      text = answer.text;
    } catch (error) {
      pageProblem = error instanceof Error ? error.message : String(error);
    } finally {
      fetching = false;
    }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const id = await check.start(text, maxDollars, false);
    if (id) await goto(`/report/${id}`);
  }
</script>

<svelte:head><title>apodeix</title></svelte:head>

{#if check.report}
  <ReportView report={check.report}>
    {#snippet actions()}<button class="button" onclick={() => check.stop()}>Stop</button>{/snippet}
    {#snippet details()}About ${check.report?.costInDollars.toFixed(2)} so far{/snippet}
  </ReportView>
{:else}
  <div class="columns">
    <div class="input">
      <form class="page" onsubmit={getPage}>
        <label for="address">Web page</label>
        <input id="address" bind:value={address} disabled={check.running || fetching} required inputmode="url" autocomplete="off" spellcheck="false" placeholder="Address of an article, to get its text" />
        <button class="button" disabled={check.running || fetching}>{fetching ? 'Getting text…' : 'Get text'}</button>
        {#if pageProblem}<p class="problem" role="alert">{pageProblem}</p>{/if}
      </form>
      <form onsubmit={submit}>
        <label for="text">Text to check</label>
        <textarea id="text" bind:value={text} disabled={check.running || fetching} placeholder="Paste an argument in English. An empty line starts a new paragraph."></textarea>
        <p class="examples">
          Or try:
          {#each EXAMPLES as { name, file } (file)}
            <button type="button" disabled={check.running || fetching} onclick={() => (text = texts[`/examples/${file}.txt`] ?? '')}>{name}</button>
          {/each}
        </p>
        {#if check.problem}<p class="problem" role="alert">{check.problem}</p>{/if}
        <div class="bar">
          {#if check.running}
            <button class="button" type="button" onclick={() => check.stop()}>Stop</button>
            <span role="status">Looking for the arguments…</span>
          {:else}
            <button class="button primary" disabled={fetching || words === 0 || words > MAX_WORDS}>Check the reasoning</button>
            <span class={{ problem: words > MAX_WORDS }}>
              {words.toLocaleString('en')} of {MAX_WORDS.toLocaleString('en')} words{#if words > 0 && words <= MAX_WORDS}, roughly ${estimate.toFixed(2)}{:else if words > MAX_WORDS}. Keep only the part you want to check.{/if}
            </span>
            <label class="limit">Stop at $<input type="number" min="0.05" max="100" step="any" required bind:value={maxDollars} /></label>
          {/if}
        </div>
      </form>
    </div>

    <div class="side">
      <section>
        <h2>What it does</h2>
        <p>Claude finds the steps of the argument and puts them into logic. Lean, a proof checker, then decides whether each conclusion has to be true if its premises are.</p>
        <p>It judges the reasoning, not the facts. Everything the text takes for granted is listed, so you can see exactly where you disagree.</p>
      </section>
      {#if data.saved.length > 0}
        <section>
          <h2>Earlier reports</h2>
          <ul>
            {#each data.saved as { id, start, score, createdAt } (id)}
              <li>
                <a href="/report/{id}">{start}</a>
                <span>{score ? `${score.valid} of ${score.decided} valid` : 'no score'}, {new Date(createdAt).toLocaleDateString('en', { day: 'numeric', month: 'short' })}</span>
              </li>
            {/each}
          </ul>
        </section>
      {/if}
    </div>
  </div>
{/if}

<style>
  .columns {
    display: grid;
    grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
    gap: clamp(1.5rem, 4vw, 3.5rem);
  }

  .input {
    display: grid;
    align-content: start;
    gap: 1.5rem;
  }

  .page {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .page label,
  .page p {
    grid-column: 1 / -1;
  }

  .page input {
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--surface);
  }

  form {
    display: grid;
    align-content: start;
    gap: 0.75rem;
  }

  form > label {
    font-weight: 600;
  }

  textarea {
    min-height: min(26rem, 50vh);
    padding: 1rem 1.25rem;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--surface);
    font: 1.1rem/1.7 var(--serif);
    resize: vertical;
  }

  .examples,
  .bar span,
  .limit {
    color: var(--muted);
    font-size: 0.9rem;
  }

  .examples button {
    margin-left: 0.6rem;
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    text-decoration: underline;
    text-underline-offset: 0.2em;
  }

  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem 1.25rem;
  }

  .limit {
    margin-left: auto;
  }

  .limit input {
    width: 4.5rem;
    margin-left: 0.15rem;
    padding: 0.3rem 0.4rem;
    border: 1px solid var(--line);
    border-radius: 4px;
    background: var(--surface);
    color: var(--ink);
  }

  .problem,
  .bar span.problem {
    color: var(--invalid);
  }

  .side,
  .side section {
    display: grid;
    align-content: start;
    gap: 0.6rem;
  }

  .side {
    gap: 2rem;
  }

  h2 {
    font: 600 1.15rem/1.3 var(--serif);
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: grid;
    padding: 0.5rem 0;
    border-top: 1px solid var(--line);
  }

  li a {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  li span {
    color: var(--muted);
    font-size: 0.85rem;
  }

  @media (max-width: 50rem) {
    .columns {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
