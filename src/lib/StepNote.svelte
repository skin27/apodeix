<script lang="ts">
  import CopyButton from './CopyButton.svelte';
  import { isAboutPossibility, readableFinding, saidElsewhere } from './export.ts';
  import { labelOf, toneOf, type CheckedStep, type Level, type Sentence } from './report.ts';

  interface Props {
    step: CheckedStep;
    sentences: Sentence[];
    selected: boolean;
    onselect: () => void;
  }
  let { step, sentences, selected, onselect }: Props = $props();

  const outcome = $derived(step.outcome);
  const note = $derived(outcome?.missingPremiseNote);
  const saidIn = $derived(saidElsewhere(step, sentences));
  const aboutPossibility = $derived(isAboutPossibility(step));
</script>

{#snippet claims(level: Level)}
  {#if aboutPossibility}<span class="level">{level}</span>{/if}
{/snippet}

<article id="note-{step.id}" class={[toneOf(step), { selected }]}>
  <h3>
    <button onclick={onselect} aria-pressed={selected} title="Highlight the sentences this is about">
      <span class="id">{step.id}</span>
      <span class="label">{labelOf(step)}</span>
      {#if step.restsOnFailedStep}<span class="rests">rests on a failed step</span>{/if}
    </button>
  </h3>
  {#if !step.pending}
    <div class="copy"><CopyButton name="finding {step.id}" text={() => readableFinding(step, sentences)} /></div>
  {/if}

  <dl>
    <dt>Assumes</dt>
    {#each step.premises as premise, index (index)}
      <dd>{premise.text}{#if premise.fromStep}{' '}<span class="from">from {premise.fromStep}</span>{/if} {@render claims(premise.level)}</dd>
    {:else}
      <dd>nothing that the text states</dd>
    {/each}
    <dt>Concludes</dt>
    <dd>{step.conclusion.text} {@render claims(step.conclusion.level)}</dd>
    {#if outcome?.reading && outcome.uncertainTranslation}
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
      <p class="added"><strong>It would follow if you also assume:</strong> {outcome.missingPremise}
        {#if saidIn}<span class="from">The text says something like this elsewhere: “{saidIn}”</span>
        {:else}<span class="from">Added by apodeix, not said in the text.</span>{/if}
        {#if note}<span class="opinion"><strong>{note.obvious ? 'Easy to accept:' : 'Needs an argument:'}</strong> {note.why}</span>{/if}
      </p>
    {/if}
    {#if outcome.lean}
      <details>
        <summary>Show formal version</summary>
        {#if outcome.reading && !outcome.uncertainTranslation}<p class="from">In words: {outcome.reading}</p>{/if}
        {#if outcome.logic}<p class="from">Logic used: {outcome.logic}. Checked by Lean.</p>{/if}
        <pre>{outcome.lean}</pre>
      </details>
    {/if}
  {:else if step.pending}
    <p class="from">Waiting for the result…</p>
  {:else if step.assessment}
    <dl>
      <dt>Takes for granted</dt>
      <dd>{step.assessment.assumption}</dd>
      <dt>For it</dt>
      <dd>{step.assessment.support}</dd>
      <dt>Against it</dt>
      <dd>{step.assessment.objection}</dd>
      <dt>Would make it stronger</dt>
      <dd>{step.assessment.improvement}</dd>
    </dl>
    <p class="from">Weighed by Claude. This is an opinion, because reasoning of this kind cannot be proven.</p>
  {:else}
    <p class="from">This kind of reasoning is never valid or invalid. It was not weighed.</p>
  {/if}
</article>

<style>
  article {
    position: relative;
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
    padding-right: 2rem;
    font-size: 1rem;
  }

  .copy {
    position: absolute;
    top: 0.6rem;
    right: 0.7rem;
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

  .level {
    padding: 0 0.4em;
    border-radius: 4px;
    background: var(--paper);
    color: var(--muted);
    font-size: 0.8rem;
    white-space: nowrap;
  }

  .opinion {
    display: block;
    margin-top: 0.4rem;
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
