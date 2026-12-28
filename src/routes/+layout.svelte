<script lang="ts">
  import type { Snippet } from 'svelte';
  import '../app.css';

  let { children }: { children: Snippet } = $props();
</script>

<header>
  <a href="/">apodeix</a>
  <span>Does the conclusion follow?</span>
</header>
<main>{@render children()}</main>

<style>
  header {
    display: flex;
    align-items: baseline;
    gap: 0.75rem;
    padding: 1rem clamp(1rem, 4vw, 3rem);
    border-bottom: 1px solid var(--line);
    background: var(--surface);
  }

  a {
    font: 600 1.35rem/1 var(--serif);
    text-decoration: none;
  }

  span {
    color: var(--muted);
    font-size: 0.9rem;
  }

  main {
    max-width: 84rem;
    margin: 0 auto;
    padding: 1.75rem clamp(1rem, 4vw, 3rem) 4rem;
  }
</style>
