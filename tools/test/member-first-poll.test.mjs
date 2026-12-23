import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const CL = createRequire(import.meta.url)('../../assets/cohort-lib.js');

test('your own course shows no required checklist to a new member, the Human Shaped course still does', () => {
  const mine = { app_url: null, app_repo: null };
  const custom = { schedule: 'custom', github_team: null };
  const course = { schedule: 'weekly', github_team: null };
  const stepsCustom = CL.setupSteps(mine, null, custom, { addon: null, github: null });
  assert.ok(CL.isReady(stepsCustom), 'nothing a member must do before choosing a time');
  const stepsCourse = CL.setupSteps(mine, null, course, { addon: null, github: null });
  assert.ok(!CL.isReady(stepsCourse), 'negative control: the course keeps its getting-ready steps');
});

