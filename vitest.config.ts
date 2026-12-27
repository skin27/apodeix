import { defineConfig } from 'vitest/config';

// Every concurrent test starts its own Lean processes, which take about 450 MB each.
export default defineConfig({ test: { maxConcurrency: 3, maxWorkers: 2 } });
