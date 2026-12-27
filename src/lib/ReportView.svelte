<script lang="ts">
  import type { Snippet } from 'svelte';
  import { labelOf, toneOf, type CheckedStep, type Report } from './report.ts';
  import StepNote from './StepNote.svelte';

  interface Props {
    report: Report;
    /** Shown above the text. */
    actions: Snippet;
    /** Shown below the score, for example how long the check took. */
    details: Snippet;
  }
  let { report, actions, details }: Props = $props();

  let selected = $state<CheckedStep['id'] | null>(null);
  const selectedStep = $derived(report.steps.find(({ id }) => id === selected));

  const sentences = $derived(
    report.sentences.map((sentence, index) => {
      const number = index + 1;
      return {
        ...sentence,
        number,
        steps: report.steps.filter(({ conclusion }) => conclusion.sentence === number),
        concluded: selectedStep?.conclusion.sentence === number,
        assumed: selectedStep?.premises.some((premise) => premise.sentence === number) ?? false,
      };
    }),
  );
  const paragraphs = $derived(
    Array.from({ length: (report.sentences.at(-1)?.paragraph ?? -1) + 1 }, (_, index) => ({
      sentences: sentences.filter(({ paragraph }) => paragraph === index),
      steps: report.steps.filter((step) => paragraphOf(step) === index),
    })),
  );

  const pending = $derived(report.steps.filter((step) => step.pending).length);
  const contradictions = $derived(report.steps.filter(({ outcome }) => outcome?.verdict === 'contradictory premises').length);
  const main = $derived(report.steps.find(({ id }) => id === report.mainConclusion?.stepId));
  const counts = $derived(Object.entries(Object.groupBy(report.steps, labelOf)).map(([label, steps]) => ({ label, steps: steps ?? [] })));

  /** The paragraph of the conclusion, or of a premise when the conclusion is not said anywhere. */
  function paragraphOf({ conclusion, premises }: CheckedStep): number {
    const number = [conclusion, ...premises].find(({ sentence }) => sentence !== null && report.sentences[sentence - 1])?.sentence;
    return number ? report.sentences[number - 1]!.paragraph : 0;
  }

  function select(id: string) {
    selected = selected === id ? null : id;
  }

  function showNote(id: string) {
    selected = id;
    document.getElementById(`note-${id}`)?.scrollIntoView({ block: 'nearest' });
  }
</script>

<div class="row top">
  <div class="actions">{@render actions()}</div>

  <section class="summary" aria-labelledby="summary-title" aria-busy={pending > 0}>
    <h2 id="summary-title" class="visually-hidden">Summary</h2>
    {#if contradictions > 0}
      <p class="finding contradiction"><strong>This text contradicts itself.</strong> The premises of {contradictions === 1 ? 'one step' : `${contradictions} steps`} cannot all be true together.</p>
    {/if}
    {#if pending > 0}
      <p class="score" role="status">Checking {pending} of {report.steps.length} {report.steps.length === 1 ? 'step' : 'steps'}…</p>
    {:else if report.score}
      <p class="score">
        <strong>{Math.round(report.score.value * 100)}%</strong>
        <span><b>{report.score.valid} of {report.score.decided}</b> {report.score.decided === 1 ? 'judged step is' : 'judged steps are'} valid</span>
      </p>
    {:else}
      <p class="score"><span><b>No validity score.</b> {report.steps.length === 0 ? 'No argument was found in this text.' : 'No step in this text could be judged as valid or invalid.'}</span></p>
    {/if}
    {#if main && report.mainConclusion}
      <p>
        <strong>Main conclusion:</strong> “{main.conclusion.text}”
        {#if report.mainConclusion.supported}It follows, all the way down.
        {:else if !main.outcome}It rests on {labelOf(main).toLowerCase()}, which cannot be judged as valid or invalid.
        {:else if main.outcome.verdict === 'valid'}The last step is valid, but it rests on a step that failed.
        {:else}The text does not show that it follows.{/if}
      </p>
    {/if}
    {#if counts.length > 0}
      <ul class="counts">
        {#each counts as { label, steps } (label)}
          <li class={toneOf(steps[0]!)}>{steps.length} {label.toLowerCase()}</li>
        {/each}
      </ul>
    {/if}
    <p class="small">Valid means that the conclusion follows from what the text assumes. It says nothing about whether those assumptions are true.</p>
    <div class="small">{@render details()}</div>
  </section>
</div>

{#each paragraphs as paragraph, index (index)}
  <div class="row paragraph">
    <p class="source">
      {#each paragraph.sentences as { number, text, steps, concluded, assumed } (number)}
        <span class={['sentence', steps[0] && toneOf(steps[0]), { concludes: steps.length > 0, concluded, assumed }]}>{text}</span>{#each steps as step (step.id)}<button
            class={['tag', toneOf(step)]}
            onclick={() => showNote(step.id)}
            aria-label="Show the note about step {step.id}: {labelOf(step)}">{step.id}</button>{/each}{' '}
      {/each}
    </p>
    <div class="notes">
      {#each paragraph.steps as step (step.id)}
        <StepNote {step} selected={selected === step.id} onselect={() => select(step.id)} />
      {/each}
    </div>
  </div>
{/each}

<style>
  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: clamp(1.5rem, 4vw, 3.5rem);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-self: start;
  }

  .summary {
    display: grid;
    gap: 0.75rem;
    padding: 1.25rem 1.5rem;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--surface);
  }

  .score {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.25rem 0.9rem;
    font-size: 1.25rem;
  }

  .score strong {
    font: 600 2.75rem/1 var(--serif);
    font-variant-numeric: tabular-nums;
  }

  .finding {
    padding-left: 0.75rem;
    border-left: 3px solid var(--tone);
  }

  .finding strong {
    color: var(--tone);
  }

  .counts {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 1.25rem;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 0.9rem;
  }

  .counts li::before {
    content: '';
    display: inline-block;
    width: 0.65rem;
    height: 0.65rem;
    margin-right: 0.4rem;
    border-radius: 2px;
    background: var(--tone);
  }

  .small {
    color: var(--muted);
    font-size: 0.85rem;
  }

  .paragraph {
    margin-top: 2rem;
  }

  /* Stays in view beside notes that are longer than the paragraph. */
  .source {
    position: sticky;
    top: 1rem;
    align-self: start;
    max-width: 36rem;
    font: 1.15rem/1.75 var(--serif);
  }

  .sentence {
    padding: 0.12em 0;
    border-radius: 2px;
    box-decoration-break: clone;
  }

  .concludes {
    text-decoration: underline 2px var(--tone);
    text-underline-offset: 0.3em;
  }

  .assumed {
    background: color-mix(in srgb, var(--accent) 12%, transparent);
  }

  .concluded {
    background: color-mix(in srgb, var(--tone) 24%, transparent);
  }

  .tag {
    margin-left: 0.3em;
    padding: 0 0.4em;
    border: 1px solid var(--tone);
    border-radius: 4px;
    background: none;
    color: var(--tone);
    font: 600 0.72rem/1.5 var(--sans);
    vertical-align: 0.2em;
  }

  .tag:hover {
    background: color-mix(in srgb, var(--tone) 15%, transparent);
  }

  .notes {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: 1rem;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  @media (max-width: 50rem) {
    .row {
      grid-template-columns: minmax(0, 1fr);
      gap: 1rem;
    }

    .source {
      position: static;
    }
  }
</style>
