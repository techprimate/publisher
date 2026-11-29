const assert = require('node:assert/strict');
const { test } = require('node:test');
const waitForHomebrewMerge = require('./wait_for_homebrew_merge.cjs');

const pullUrl = 'https://github.com/techprimate/homebrew-tap/pull/17';
const runUrl = 'https://github.com/techprimate/homebrew-tap/actions/runs/12345';

function fixture(pulls, runs = []) {
  const requests = [];
  let summary = '';
  const github = {
    rest: {
      pulls: {
        async get(parameters) {
          requests.push(['pull', parameters]);
          const pull = pulls.length > 1 ? pulls.shift() : pulls[0];
          if (pull instanceof Error) throw pull;
          return { data: { html_url: pullUrl, head: { sha: 'current-sha' }, ...pull } };
        },
      },
      actions: {
        async listWorkflowRuns(parameters) {
          requests.push(['runs', parameters]);
          if (runs instanceof Error) throw runs;
          return { data: { workflow_runs: runs } };
        },
      },
    },
  };
  const core = {
    info() {},
    summary: {
      addRaw(text) { summary += text; return this; },
      async write() {},
    },
  };
  return {
    requests,
    summary: () => summary,
    wait: (options = {}) => waitForHomebrewMerge({
      github, core, pullNumber: 17, pollIntervalMs: 0, timeoutMs: 1000, ...options,
    }),
  };
}

test('waits beyond successful CI until the PR is merged', async () => {
  // -- Arrange --
  const context = fixture([
    { state: 'open', merged_at: null },
    { state: 'closed', merged_at: '2026-11-29T11:13:46Z' },
  ], [{ status: 'completed', conclusion: 'success', html_url: runUrl }]);
  // -- Act --
  await context.wait();
  // -- Assert --
  assert.equal(context.requests.filter(([kind]) => kind === 'pull').length, 2);
  assert.deepEqual(context.requests.find(([kind]) => kind === 'runs')[1], {
    owner: 'techprimate', repo: 'homebrew-tap', workflow_id: 'tests.yml',
    event: 'pull_request', head_sha: 'current-sha', per_page: 1,
  });
  assert.match(context.summary(), /Homebrew PR: https:\/\/github.com\/techprimate\/homebrew-tap\/pull\/17/);
});

test('already-merged PRs succeed without reading CI runs', async () => {
  // -- Arrange --
  const context = fixture([{ state: 'closed', merged_at: '2026-11-29T11:13:46Z' }]);
  // -- Act --
  await context.wait();
  // -- Assert --
  assert.equal(context.requests.length, 1);
});

for (const status of ['unregistered', 'queued', 'in_progress']) {
  test(`waits while Homebrew CI is ${status}`, async () => {
    // -- Arrange --
    const runs = status === 'unregistered' ? [] : [{ status, conclusion: null, html_url: runUrl }];
    const context = fixture([
      { state: 'open', merged_at: null },
      { state: 'closed', merged_at: '2026-11-29T11:13:46Z' },
    ], runs);
    // -- Act --
    await context.wait();
    // -- Assert --
    assert.equal(context.requests.filter(([kind]) => kind === 'pull').length, 2);
  });
}

for (const conclusion of ['failure', 'cancelled', 'timed_out', 'action_required', 'startup_failure']) {
  test(`fails when Homebrew CI concludes ${conclusion}`, async () => {
    // -- Arrange --
    const context = fixture([{ state: 'open', merged_at: null }], [
      { status: 'completed', conclusion, html_url: runUrl },
    ]);
    // -- Act -- / -- Assert --
    await assert.rejects(context.wait(), (error) => {
      assert.match(error.message, new RegExp(conclusion));
      assert.ok(error.message.includes(runUrl));
      assert.ok(error.message.includes(pullUrl));
      return true;
    });
  });
}

test('closed without merge is a failure', async () => {
  // -- Arrange --
  const context = fixture([{ state: 'closed', merged_at: null }]);
  // -- Act -- / -- Assert --
  await assert.rejects(context.wait(), /closed without merging/);
});

test('times out when successful checks have not resulted in a merge', async () => {
  // -- Arrange --
  const context = fixture([{ state: 'open', merged_at: null }], [
    { status: 'completed', conclusion: 'success', html_url: runUrl },
  ]);
  // -- Act -- / -- Assert --
  await assert.rejects(context.wait({ timeoutMs: 0 }), (error) => {
    assert.match(error.message, /Timed out/);
    assert.ok(error.message.includes(pullUrl));
    return true;
  });
});

test('API errors propagate instead of reporting success', async () => {
  // -- Arrange --
  const context = fixture([{ state: 'open', merged_at: null }], new Error('HTTP 403'));
  // -- Act -- / -- Assert --
  await assert.rejects(context.wait(), /HTTP 403/);
});

test('uses the current PR head after an update', async () => {
  // -- Arrange --
  const context = fixture([
    { state: 'open', merged_at: null, head: { sha: 'first-sha' } },
    { state: 'open', merged_at: null, head: { sha: 'updated-sha' } },
    { state: 'closed', merged_at: '2026-11-29T11:13:46Z' },
  ]);
  // -- Act --
  await context.wait();
  // -- Assert --
  assert.deepEqual(context.requests.filter(([kind]) => kind === 'runs').map(([, parameters]) => parameters.head_sha), [
    'first-sha', 'updated-sha',
  ]);
});
