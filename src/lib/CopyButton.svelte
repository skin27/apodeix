<script lang="ts">
  interface Props {
    /** What is copied, for example "finding S1". */
    name: string;
    /** Only called when the button is pressed. */
    text: () => string;
  }
  let { name, text }: Props = $props();

  let result = $state<'copied' | 'failed' | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text());
      result = 'copied';
    } catch {
      result = 'failed';
    }
    setTimeout(() => (result = null), 2000);
  }
</script>

<span class="copy">
  <span role="status">{result === 'copied' ? 'Copied' : result === 'failed' ? 'Could not copy' : ''}</span>
  <button class="icon" onclick={copy} aria-label="Copy {name}" title="Copy {name}">
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {#if result === 'copied'}
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      {:else}
        <rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15H4V6a2 2 0 0 1 2-2h9v1" />
      {/if}
    </svg>
  </button>
</span>

<style>
  .copy {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }

  .copy span {
    color: var(--muted);
    font-size: 0.8rem;
  }
</style>
