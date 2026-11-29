const { setTimeout: sleep } = require('node:timers/promises');

module.exports = async function waitForHomebrewMerge({
  github,
  core,
  pullNumber,
  timeoutMs = 30 * 60 * 1000,
  pollIntervalMs = 15000,
}) {
  const repository = { owner: 'techprimate', repo: 'homebrew-tap' };
  const deadline = Date.now() + timeoutMs;
  let pull = (await github.rest.pulls.get({ ...repository, pull_number: pullNumber })).data;
  await core.summary.addRaw(`Homebrew PR: ${pull.html_url}\n`).write();

  for (;;) {
    if (pull.merged_at) {
      core.info(`Homebrew PR merged: ${pull.html_url}`);
      return;
    }
    if (pull.state === 'closed') {
      throw new Error(`Homebrew PR closed without merging: ${pull.html_url}`);
    }

    // The tap's tests.yml workflow supplies both required test-bot checks.
    const { data: { workflow_runs: runs } } = await github.rest.actions.listWorkflowRuns({
      ...repository,
      workflow_id: 'tests.yml',
      event: 'pull_request',
      head_sha: pull.head.sha,
      per_page: 1,
    });
    const run = runs[0];
    if (run?.status === 'completed' && run.conclusion !== 'success') {
      throw new Error(`Homebrew CI concluded ${run.conclusion}: ${run.html_url} (PR: ${pull.html_url})`);
    }
    if (Date.now() >= deadline) {
      throw new Error(`Timed out waiting for Homebrew PR to merge: ${pull.html_url}`);
    }

    core.info(`Waiting for Homebrew PR to merge: ${pull.html_url}`);
    await sleep(Math.min(pollIntervalMs, deadline - Date.now()));
    pull = (await github.rest.pulls.get({ ...repository, pull_number: pullNumber })).data;
  }
};
