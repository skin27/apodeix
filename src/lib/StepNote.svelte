<script lang="ts">
  import { labelOf, toneOf, type CheckedStep } from './report.ts';

  interface Props {
    step: CheckedStep;
    selected: boolean;
    onselect: () => void;
  }
  let { step, selected, onselect }: Props = $props();

  const outcome = $derived(step.outcome);
</script>

<article id="note-{step.id}" class={[toneOf(step), { selected }]}>
  <h3>
    <button onclick={onselect} aria-pressed={selected} title="Highlight the sentences this is about">
      <span class="id">{step.id}</span>
      <span class="label">{labelOf(step)}</span>
      {#if step.restsOnFailedStep}<span class="rests">rests on a failed step</span>{/if}
    </button>
  </h3>

  <dl>
    <dt>Assumes</dt>
    {#each step.premises as premise, index (index)}
      <dd>{premise.text}{#if premise.fromStep}{' '}<span class="from">from {premise.fromStep}</span>{/if}</dd>
    {:else}
      <dd>nothing that the text states</dd>
    {/each}
    <dt>Concludes</dt>
    <dd>{step.conclusion.text}</dd>
    {#if outcome?.reading}
      <dt>I read this as</dt>
      <dd>{outcome.reading}</dd>
    {/if}
  </dl>

  {#if outcome}
    {#if outcome.uncertainTranslation}
      <p class="warning"><strong>Translation uncertain.</strong> {outcome.uncertainTranslation}</p>
    {/if}
    <p>{outcome.explanation}</p>
    {#if outcome.fallacy}
      <p><strong>Known mistake:</strong> {outcome.fallacy}</p>
    {/if}
    {#if outcome.missingPremise}
      <p class="added"><strong>It would follow if you also assume:</strong> {outcome.missingPremise} <span class="from">Added by apodeix, not said in the text.</span></p>
    {/if}
    {#if outcome.lean}
      <details>
        <summary>Show formal version</summary>
        {#if outcome.logic}<p class="from">Logic used: {outcome.logic}. Checked by Lean.</p>{/if}
        <pre>{outcome.lean}</pre>
      </details>
    {/if}
  {:else if step.pending}
    <p class="from">Waiting for the verdict…</p>
  {:else}
    <p class="from">This kind of reasoning can be strong or weak, but it is never valid or invalid. So it is not judged.</p>
  {/if}
</article>

<style>
  article {
    display: grid;
    /* Lets long lines in the formal version scroll instead of widening the page. */
    grid-template-columns: minmax(0, 1fr);
    gap: 0.6rem;
    padding: 0.9rem 1.1rem;
    border: 1px solid var(--line);
    border-left: 4px solid var(--tone);
    border-radius: 6px;
    background: var(--surface);
    font-size: 0.95rem;
    scroll-margin: 1rem;
  }

  article.selected {
    border-color: var(--tone);
  }

  h3 {
    font-size: 1rem;
  }

  h3 button {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.5rem;
    width: 100%;
    padding: 0;
    border: 0;
    background: none;
    text-align: left;
  }

  .id {
    color: var(--muted);
    font-weight: 400;
  }

  .label {
    color: var(--tone);
    font-weight: 700;
  }

  h3 button:hover .label {
    text-decoration: underline;
  }

  .rests {
    color: var(--missing);
    font-size: 0.85rem;
    font-weight: 400;
  }

  dl {
    margin: 0;
  }

  dt {
    margin-top: 0.35rem;
    color: var(--muted);
    font-size: 0.8rem;
  }

  dd {
    margin: 0;
  }

  dd + dd {
    margin-top: 0.2rem;
  }

  .from {
    color: var(--muted);
    font-size: 0.85rem;
  }

  .warning strong {
    color: var(--missing);
  }

  .added {
    padding: 0.6rem 0.8rem;
    border: 1px dashed var(--missing);
    border-radius: 6px;
  }

  summary {
    color: var(--muted);
    font-size: 0.85rem;
    cursor: pointer;
  }

  pre {
    margin: 0.4rem 0 0;
    padding: 0.75rem;
    overflow-x: auto;
    border-radius: 4px;
    background: var(--paper);
    font: 0.8rem/1.5 var(--mono);
  }
</style>
