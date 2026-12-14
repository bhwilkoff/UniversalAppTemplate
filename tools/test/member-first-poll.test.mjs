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

test('joining by link goes to the open poll when there is one, and to the cohort otherwise', () => {
  const hub = readFileSync(new URL('../../assets/hub.js', import.meta.url), 'utf8');
  assert.match(hub, /x\.kind === 'poll' && x\.slug === j\.data\.slug/);
  assert.match(hub, /poll \? '\/times\/#' \+ poll\.token : '\/cohort\/\?c='/);
});
