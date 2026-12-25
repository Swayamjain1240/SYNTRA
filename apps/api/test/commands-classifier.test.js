import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyObjective,
  normalizeDivisions,
  buildAegisObjective,
} from '../src/commands/classifier.js';

test('classifier maps objectives to divisions with matched signals only', () => {
  const genesis = classifyObjective('Build a local-first web API with tests.');
  assert.deepEqual(genesis.divisions, ['genesis']);
  assert.equal(genesis.source, 'classifier');
  assert.ok(genesis.signals.includes('build'));
  assert.ok(genesis.signals.includes('api'));

  const aegis = classifyObjective('Analyze incident logs and assess malware evidence.');
  assert.deepEqual(aegis.divisions, ['aegis']);
  assert.ok(aegis.signals.includes('incident'));
  assert.ok(aegis.signals.includes('malware'));

  const both = classifyObjective('Build an application for the team and perform a security assessment.');
  assert.deepEqual(both.divisions, ['genesis', 'aegis']);
  assert.ok(both.signals.includes('security'));
  assert.equal(JSON.stringify(both).includes('team'), false, 'signals store words, not the objective');

  const none = classifyObjective('Help me with this idea.');
  assert.deepEqual(none.divisions, ['genesis']);
  assert.deepEqual(none.signals, []);
});

test('normalizeDivisions accepts unique known divisions in fixed order only', () => {
  assert.deepEqual(normalizeDivisions(['aegis', 'genesis']), ['genesis', 'aegis']);
  assert.deepEqual(normalizeDivisions(['aegis']), ['aegis']);
  for (const bad of [[], ['core'], ['genesis', 'genesis'], ['genesis', 'aegis', 'core'], null, 'genesis']) {
    assert.equal(normalizeDivisions(bad), null, JSON.stringify(bad));
  }
});

test('AEGIS objective contains only approved handoff fields', () => {
  const objective = buildAegisObjective({
    target: 'https://app.example.test',
    scope: 'Authorized staging assessment only.',
    artifactRefs: ['artifact://genesis/build-report', 'artifact://genesis/test-report'],
  });
  assert.ok(objective.includes('https://app.example.test'));
  assert.ok(objective.includes('Authorized staging assessment only.'));
  assert.ok(objective.includes('artifact://genesis/build-report'));
  assert.ok(objective.startsWith('Authorized target:'));
  const noRefs = buildAegisObjective({ target: 'host', scope: 'scope', artifactRefs: [] });
  assert.ok(noRefs.includes('Approved artifacts: none.'));
  const long = buildAegisObjective({ target: 't', scope: 's'.repeat(4200), artifactRefs: [] });
  assert.equal(long.length, 4000);
});
