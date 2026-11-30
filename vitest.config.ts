import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

// Unit tests sit beside the code they test (src/**/*.test.ts) and run in Node:
// the pure parts of the project (sun and clock, map projection, camera, the
// aircraft feed's parsing and pacing) need no browser.
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts'],
      testTimeout: 30_000,
    },
  }),
);
