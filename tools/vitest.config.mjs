import { defineProject } from 'vitest/config';

// Tests for the repo's own tooling (the guard's path match).
export default defineProject({
  test: { name: 'tools', include: ['*.test.mjs'] },
});
