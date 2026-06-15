import * as core from '@actions/core';
import { chromium } from 'playwright';
import { injectAxe, checkA11y } from 'axe-playwright';

async function run() {
  const url = core.getInput('url', { required: true });
  const level = core.getInput('level') || 'AA';
  const failOnError = core.getBooleanInput('fail-on-error');

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  try {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    await injectAxe(page);
    const results = await checkA11y(page, undefined, { detailedReport: true });

    const severityMap: Record<string, string[]> = {
      A: ['critical'],
      AA: ['critical', 'serious'],
      AAA: ['critical', 'serious', 'moderate'],
    };
    const allowed = severityMap[level] || severityMap.AA;
    const violations = results.violations.filter((v: any) =>
      allowed.includes(v.impact)
    );

    for (const v of violations) {
      core.warning(`${v.help} (${v.impact})`);
      for (const node of v.nodes || []) {
        core.error(`::${v.id}::${v.help} — ${(node.target || []).join(', ')}`);
      }
    }

    core.setOutput('violations', violations.length);
    core.setOutput('passes', results.passes.length);
    core.summary.addHeading('ADA Scan Results').addTable([
      [{ data: 'Metric', header: true }, { data: 'Value', header: true }],
      ['Violations', String(violations.length)],
      ['Passes', String(results.passes.length)],
      ['Level', level],
      ['URL', url],
    ]).write();

    if (failOnError && violations.length > 0) {
      core.setFailed(`ADA check failed: ${violations.length} ${level} violations found`);
    }
  } finally {
    await browser.close();
  }
}

run().catch((e) => {
  core.setFailed(e.message);
  process.exit(1);
});
