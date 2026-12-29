// Known vulnerabilities in what we ship (docs/security.md, "Dependencies"):
//
//   node scripts/audit.mjs              every manifest below, from its lockfile
//   node scripts/audit.mjs --self-test  checks the rule itself, without the network
//
// Fails (exit 1) on an advisory of severity high or critical in a runtime dependency
// (`npm audit --omit=dev`) that is not accepted in scripts/audit-accepted.json, or whose acceptance
// ran out. Build-only and lower-severity advisories come as Dependabot alerts instead.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/** Every package manifest in the repo. A new one is added here and in .github/dependabot.yml. */
const MANIFESTS = ['.', 'services/email-hook', '.review-kit/tools/pgq'];
const FAILING = new Set(['high', 'critical']);

/** The failing advisories in one `npm audit --json` report, by advisory id (GHSA-…). */
export function failingAdvisories(report) {
  const found = new Map();
  for (const entry of Object.values(report.vulnerabilities ?? {})) {
    for (const via of entry.via) {
      // A string names another vulnerable package; the advisory itself is the object.
      if (typeof via !== 'object' || !FAILING.has(via.severity)) continue;
      const id = via.url.split('/').pop();
      found.set(id, { id, severity: via.severity, package: via.name, title: via.title });
    }
  }
  return found;
}

/** What needs the owner: advisories nobody accepted, and accepted ones past their date. */
export function unaccepted(found, accepted, today) {
  const byId = new Map(accepted.map((entry) => [entry.id, entry]));
  return [...found.values()]
    .map((advisory) => {
      const entry = byId.get(advisory.id);
      if (!entry) return { ...advisory, why: 'new' };
      if (entry.until < today) return { ...advisory, why: `accepted until ${entry.until}` };
      return null;
    })
    .filter(Boolean);
}

function audit(dir) {
  const args = ['audit', '--package-lock-only', '--omit=dev', '--json'];
  try {
    return JSON.parse(execFileSync('npm', args, { cwd: dir, encoding: 'utf8' }));
  } catch (error) {
    // npm exits 1 when it found something; its report is still on stdout. No report: fail loudly,
    // a check that cannot run must never look like a clean one.
    if (!error.stdout) throw error;
    const report = JSON.parse(error.stdout);
    if (!report.vulnerabilities) throw new Error(`npm audit failed in ${dir}: ${error.stdout}`);
    return report;
  }
}

function selfTest() {
  const report = {
    vulnerabilities: {
      a: {
        via: [
          { severity: 'high', url: 'https://github.com/advisories/GHSA-1', name: 'a', title: 't' },
        ],
      },
      b: {
        via: ['a', { severity: 'moderate', url: 'https://x/GHSA-2', name: 'b', title: 't' }],
      },
      c: { via: [{ severity: 'critical', url: 'https://x/GHSA-3', name: 'c', title: 't' }] },
    },
  };
  const found = failingAdvisories(report);
  const accepted = [
    { id: 'GHSA-1', until: '2027-01-01' },
    { id: 'GHSA-3', until: '2026-01-01' },
  ];
  const ids = (list) => list.map((item) => `${item.id}:${item.why}`).join();
  const assert = (ok, what) => {
    if (!ok) throw new Error(`self-test: ${what}`);
  };
  assert([...found.keys()].join() === 'GHSA-1,GHSA-3', 'only high and critical fail');
  assert(ids(unaccepted(found, [], '2026-12-23')) === 'GHSA-1:new,GHSA-3:new', 'new ones fail');
  assert(
    ids(unaccepted(found, accepted, '2026-12-23')) === 'GHSA-3:accepted until 2026-01-01',
    'an acceptance past its date fails again',
  );
  console.log('audit self-test passed');
}

if (process.argv.includes('--self-test')) {
  selfTest();
} else {
  const accepted = JSON.parse(
    readFileSync(new URL('./audit-accepted.json', import.meta.url), 'utf8'),
  );
  const today = new Date().toISOString().slice(0, 10);
  const found = new Map();
  for (const dir of MANIFESTS)
    for (const [id, advisory] of failingAdvisories(audit(dir)))
      found.set(id, { ...advisory, manifest: dir });

  for (const entry of accepted)
    if (!found.has(entry.id))
      console.log(`No longer reported, remove it from audit-accepted.json: ${entry.id}`);

  const open = unaccepted(found, accepted, today);
  if (open.length === 0) {
    console.log(
      `No unaccepted high or critical advisory in ${MANIFESTS.length} manifests (${found.size} accepted).`,
    );
  } else {
    console.log('Vulnerable runtime dependencies (docs/security.md, "When an alert arrives"):\n');
    for (const a of open)
      console.log(
        `- ${a.severity} ${a.package} (${a.manifest}): ${a.title}\n  https://github.com/advisories/${a.id} [${a.why}]`,
      );
    process.exit(1);
  }
}
