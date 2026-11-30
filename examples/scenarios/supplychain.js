// FICTIONAL SCENARIO. "libquill", "Meridian Pay" and every person, account and domain here are invented.
//
// A five-month software supply-chain compromise: a patient contributor persona earns commit rights
// under social pressure, poisons a CI cache, and ships a release tarball that differs from the git
// tag. A downstream company builds it, loses a signing credential, and only notices because of a
// latency regression. Built to exercise: months-to-milliseconds zoom, a forged commit date that
// contradicts its parent, day-granularity evidence (passive DNS), a drifting build-server clock,
// retention gaps, and hypotheses where two wrong explanations each have real supporting evidence.
import { Builder } from './kit.js';

const S = 1e6, M = 6e7, D = 8.64e10;

export function build(seed = 11, scale = 1) {
  const b = new Builder({ id: 'supplychain', year: 2026, title: 'libquill 4.2.0: a five-month supply-chain compromise',
    blurb: 'Fictional open-source supply-chain attack and its downstream impact. 15 sources, a forged commit date, a poisoned CI cache and a release that does not match its tag.' }, seed);

  b.src('git', 'Git commit metadata', 'vcs', { g: S, artifact: 'libquill.git (mirror clone)', learned: '02-25 12:00', note: 'Author and committer dates are set by the client and can be forged.' })
    .src('forge', 'Code forge audit log', 'vcs', { artifact: 'forge audit export (server-side)', learned: '02-27 10:00' })
    .src('issues', 'Issues and mailing list', 'human', { g: S, artifact: 'tracker and list archive', learned: '02-25 12:00' })
    .src('chat', 'Maintainer chat export', 'human', { g: S, artifact: 'chat export provided by okafor', learned: '02-28 09:00' })
    .src('ci', 'CI pipeline logs', 'ci', { artifact: 'CI provider job logs', learned: '02-26 15:00', note: 'Job logs are retained for 90 days.' })
    .src('ci.cache', 'CI cache service log', 'ci', { off: -3.2 * S, u: 0.5 * S, artifact: 'CI provider cache audit (support request)', learned: '03-02 11:00', note: 'Cache service clock 3.2 s slow against job logs for the same requests.' })
    .src('registry', 'Package registry log', 'registry', { g: S, artifact: 'registry publish and download log', learned: '02-26 09:00' })
    .src('repro', 'Reproducible-build comparison', 'analysis', { artifact: 'diffoscope report, tag v4.2.0 vs registry tarball', learned: '02-26 13:00' })
    .src('pdns', 'Passive DNS', 'network', { g: D, artifact: 'passive DNS provider export', learned: '02-27 16:00', note: 'Day granularity: first-seen and last-seen dates only.' })
    .src('m.build', 'Meridian build server log', 'downstream', { off: 95 * S, u: 3 * S, artifact: 'build-07 /var/log/ci-agent', learned: '02-27 09:00', note: 'build-07 clock drifted +95 s (chrony misconfigured).' })
    .src('m.edr', 'Meridian EDR', 'downstream', { artifact: 'Meridian EDR export', learned: '02-27 09:00' })
    .src('m.proxy', 'Meridian egress proxy', 'downstream', { g: S, artifact: 'egress proxy access log', learned: '02-27 14:00' })
    .src('m.sign', 'Meridian signing service', 'downstream', { artifact: 'signing service audit log', learned: '02-28 10:00' })
    .src('m.apm', 'Meridian APM metrics', 'downstream', { g: 60 * S, artifact: 'APM export, payments-api', learned: '02-25 09:00' })
    .src('analyst', 'Analyst reasoning', 'inference', { artifact: 'none (inferred)' });

  for (const id of ['okafor (lead maintainer)', 'lindqvist (co-maintainer)', 'jtan-dev (contributor)', 'rkell (issue reporter)', 'mvoss (list poster)']) b.ent(id, 'person', '1 people');
  for (const id of ['libquill repo', 'release workflow', 'CI runners', 'CI cache', 'CI provider']) b.ent(id, 'project', '2 project infrastructure');
  for (const id of ['registry: libquill', 'quillstats.example (domain)']) b.ent(id, 'external', '3 distribution');
  for (const id of ['Meridian build-07', 'Meridian signing service', 'Meridian payments-api', 'haddad (Meridian engineer)']) b.ent(id, 'downstream', '4 downstream: Meridian Pay');

  b.gap('ci', null, '2025-10-01 00:00', '2025-11-28 15:00', 'CI job logs older than 90 days were purged before the investigation began.', 'retention')
    .gap('m.proxy', 'Meridian build-07', '02-16 00:10', '02-17 06:20', 'Proxy log volume full; rotation dropped this window.', 'outage');

  const A = '2025-10-01 00:00', Z = '03-08 00:00', k = scale;
  b.noise('okafor (lead maintainer)', 'forge', [['push', 'Push to {x}', ['main', 'release-4.x', 'docs']], ['review', 'Review on PR #{x}', ['811', '824', '830', '845', '852']]], A, Z, { perHour: 0.35 * k, diurnal: 0.15, tzH: 1 })
    .noise('lindqvist (co-maintainer)', 'forge', [['review', 'Review on PR #{x}', ['809', '833', '840']], ['push', 'Push to {x}', ['main', 'ci']]], A, Z, { perHour: 0.12 * k, diurnal: 0.1, tzH: 1 })
    // The persona claims to live in US Eastern time. Its activity follows office hours at UTC+8.
    .noise('jtan-dev (contributor)', 'forge', [['push', 'Push to fork branch {x}', ['fix-typos', 'fuzz-harness', 'bench', 'ci-speedup']], ['comment', 'Comment on PR #{x}', ['811', '824', '845', '852', '860']]], '2025-10-06 00:00', '02-26 12:00', { perHour: 0.9 * k, diurnal: 0.03, tzH: 8 })
    .noise('libquill repo', 'git', [['commit', 'Commit: {x}', ['fix off-by-one in window reset', 'docs: clarify stream API', 'bench: add corpus', 'ci: bump runner image', 'tests: more fuzz seeds']]], A, Z, { perHour: 0.5 * k, diurnal: 0.2 })
    .noise('libquill repo', 'issues', [['issue', 'Issue: {x}', ['build fails on musl', 'question about dictionary mode', 'feature request: async API', 'CVE scanner false positive']]], A, Z, { perHour: 0.3 * k, diurnal: 0.4 })
    .noise('CI runners', 'ci', [['ci.job', 'Job {x}', ['test (linux-x64) passed', 'test (linux-arm64) passed', 'fuzz (30 min) passed', 'lint passed', 'test (macos) failed: flaky']]], '2025-11-28 15:00', Z, { perHour: 3.2 * k, diurnal: 0.3 })
    .noise('CI cache', 'ci.cache', [['cache.restore', 'Restore {x}', ['toolchain-x86_64', 'toolchain-aarch64', 'corpus-v3', 'ccache-main']], ['cache.save', 'Save {x}', ['ccache-main', 'corpus-v3']]], '2025-11-28 15:00', Z, { perHour: 3.5 * k, diurnal: 0.3 })
    .noise('registry: libquill', 'registry', [['download', 'Download {x}', ['4.1.3', '4.1.3', '4.1.2', '4.0.9']]], '01-10 00:00', '02-03 15:02', { perHour: 22 * k, diurnal: 0.6 })
    .noise('registry: libquill', 'registry', [['download', 'Download {x}', ['4.2.0', '4.2.0', '4.2.0', '4.1.3']]], '02-03 15:02', '02-26 18:30', { perHour: 26 * k, diurnal: 0.6 })
    .noise('registry: libquill', 'registry', [['download', 'Download {x}', ['4.1.3', '4.2.1']]], '02-26 18:30', Z, { perHour: 24 * k, diurnal: 0.6 })
    .noise('Meridian build-07', 'm.build', [['build.step', 'Step {x}', ['checkout', 'restore deps', 'configure', 'compile', 'unit tests', 'package', 'upload artifact']]], '01-25 00:00', Z, { perHour: 14 * k, diurnal: 0.5 })
    .noise('Meridian build-07', 'm.edr', [['proc.start', 'Process start: {x}', ['cc1plus', 'ld', 'python3', 'git', 'tar', 'node']]], '01-25 00:00', Z, { perHour: 34 * k, diurnal: 0.5 })
    .noise('Meridian build-07', 'm.proxy', [['web.request', 'CONNECT {x}', ['registry.pkg.example:443', 'forge.example:443', 'artifacts.meridian.example:443']]], '01-25 00:00', Z, { perHour: 18 * k, diurnal: 0.5 })
    .noise('Meridian signing service', 'm.sign', [['sign', 'Sign request: {x}', ['payments-api', 'ledger-svc', 'gateway']]], '01-25 00:00', Z, { perHour: 0.5 * k, diurnal: 0.02 })
    .series('Meridian payments-api', 'm.apm', 'metric', '02-05 00:00', Z, 5 * M, (t) => `p99 decompress ${t > b.t('02-12 10:14') && t < b.t('02-26 20:00') ? 470 + Math.floor(b.r() * 60) : 9 + Math.floor(b.r() * 6)} ms`)
    // Regular six-hourly beacon from the build server once the payload has run.
    .series('Meridian build-07', 'm.proxy', 'beacon', '02-11 09:11', '02-26 20:00', 6 * 60 * M, () => 'CONNECT cdn-telemetry.quillstats.example:443 (312 bytes out)', { jitter: 4 * M });

  // ---- the long con ----
  b.key('s1', '2025-10-06 03:12:40', 'jtan-dev (contributor)', 'forge', 'pr.open', 'First pull request from jtan-dev: typo fixes in docs', { sev: 1, key: true })
    .key('s2', '2025-11-18 13:40:11', 'rkell (issue reporter)', 'issues', 'issue', 'Issue from rkell: "Is this project dead? 40 open PRs and no releases"', { sev: 3 })
    .key('s3', '2025-12-02 08:05:52', 'mvoss (list poster)', 'issues', 'list.post', 'List post from mvoss: the maintainer "should add co-maintainers or step aside"', { sev: 3 })
    .key('s2b', '2025-12-02 11:30', 'rkell (issue reporter)', 'analyst', 'attribution', 'rkell and mvoss accounts: both created 2025-11-10, no other activity, same mail provider', { sev: 3, inferred: true, conf: 0.7, u: 6 * 60 * M, basis: 'Account metadata from the forge and list archive. Suggestive, not proof of common control.' })
    .key('s4', '2025-12-09 21:14:03', 'okafor (lead maintainer)', 'chat', 'chat', 'okafor: "I can\'t keep up with this. Maybe jtan could take triage."', { sev: 2 })
    .key('s5', '2025-12-15 10:02:30', 'libquill repo', 'forge', 'perm.grant', 'jtan-dev granted triage role by okafor', { sev: 3 })
    .key('s6', '01-12 09:48:17', 'libquill repo', 'forge', 'perm.grant', 'jtan-dev granted write (commit) access by okafor', { sev: 4 })
    .key('p1', '01-15 16:20:05', 'libquill repo', 'git', 'commit', 'Commit 9c1e (okafor): "stream: reset window on flush"', { sev: 1, key: true })
    .key('s7', null, 'libquill repo', 'git', 'commit', 'Commit 4fa2 (jtan-dev), child of 9c1e: adds tests/fixtures/corrupt_v3.bin (88 KB binary)', { sev: 4, rawTime: '01-06 14:12:09',
      note: 'The author date claims 6 January, nine days before its own parent commit was written.' })
    .key('s7p', '01-20 02:41:33.120', 'jtan-dev (contributor)', 'forge', 'push', 'Push of 4fa2 to main, signed with jtan-dev\'s SSH key', { sev: 4 })
    .key('s13', '01-29 07:55:40', 'okafor (lead maintainer)', 'forge', 'auth', 'okafor sign-in from a new network (hotel ASN, Lisbon)', { sev: 3 })
    .key('s13b', '01-28 19:02:10', 'okafor (lead maintainer)', 'chat', 'chat', 'okafor: "landed in Lisbon, talk is Thursday"', { sev: 1, key: true })
    .key('s14', '01-29 08:10:02', 'okafor (lead maintainer)', 'forge', 'token.create', 'okafor creates a personal access token (scope: read-only, "ci-migration")', { sev: 3 })
    .key('d0', '01-30 00:00', 'quillstats.example (domain)', 'pdns', 'dns.firstseen', 'cdn-telemetry.quillstats.example first observed resolving', { sev: 3 })
    .key('s15', '02-01 03:10', 'CI provider', 'ci', 'status', 'CI provider status page: "cache service degraded"', { sev: 2, until: '02-01 05:45' })
    .key('s9a', '02-01 04:02:11', 'CI runners', 'ci', 'ci.job', 'Workflow run on PR #861 from jtan-dev\'s fork ("ci-speedup") with cache write permission', { sev: 4 })
    .key('s9', '02-01 04:06:48.300', 'CI cache', 'ci.cache', 'cache.save', 'Cache key toolchain-x86_64 overwritten by the run on PR #861', { sev: 5 })
    .key('s11b', '02-03 14:58:20', 'okafor (lead maintainer)', 'forge', 'release.approve', 'okafor approves release 4.2.0 (workflow dispatched by jtan-dev)', { sev: 3 })
    .key('s10', '02-03 14:59:31.900', 'release workflow', 'ci', 'cache.restore', 'Release job restores toolchain-x86_64 from cache (the overwritten entry)', { sev: 5 })
    .key('s8', '02-03 15:00:44', 'release workflow', 'ci', 'ci.step', 'Packaging step: "make dist" regenerates build/gen_tables.py using the cached toolchain', { sev: 4 })
    .key('s11', '02-03 15:02:07', 'registry: libquill', 'registry', 'publish', 'libquill 4.2.0 published', { sev: 5 })
    .key('s12', '02-03 15:02:07', 'registry: libquill', 'repro', 'mismatch', 'Tarball 4.2.0 differs from tag v4.2.0: build/gen_tables.py reads the "corrupt" fixture and executes part of it', { sev: 5, learned: '02-26 13:00' })
    .key('s16', '02-20 16:00', 'CI provider', 'issues', 'postmortem', 'CI provider postmortem for 1 February: capacity fault, no cross-tenant access', { sev: 2 })
  // ---- downstream ----
    .key('d1', '02-10 09:30:15', 'Meridian build-07', 'm.build', 'dep.bump', 'Automated dependency PR merged: libquill 4.1.3 to 4.2.0', { sev: 3 })
    .key('dB', '02-11 03:10:05', 'Meridian build-07', 'm.build', 'build.step', 'Nightly build: configure step for vendored libquill starts', { sev: 2, key: true })
    .key('d2', '02-11 03:10:22.480', 'Meridian build-07', 'm.edr', 'proc.start', 'python3 build/gen_tables.py spawns sh, which spawns curl', { sev: 5 })
    .key('d3', '02-11 03:10:23', 'quillstats.example (domain)', 'm.proxy', 'web.request', 'build-07 CONNECT cdn-telemetry.quillstats.example:443, 1.9 MB in', { sev: 5 })
    .key('d4', '02-11 03:11:02.115', 'Meridian build-07', 'm.edr', 'file.read', 'Unknown process reads ~/.config/signing/token', { sev: 5 })
    .key('d6', '02-14 02:20:41', 'Meridian signing service', 'm.sign', 'sign', 'payments-api 7.4.1-hotfix signed with build-07\'s token while build-07 had no running job', { sev: 5 })
    .key('d6b', '02-14 02:20', 'Meridian build-07', 'm.build', 'idle', 'build-07: no job scheduled or running', { sev: 2, key: true, until: '02-14 03:00' })
    .key('d8', '02-12 10:14', 'Meridian payments-api', 'm.apm', 'regression', 'p99 decompress latency rises from about 12 ms to about 490 ms after the deploy that includes 4.2.0', { sev: 4 })
    .key('d9', '02-24 15:42', 'haddad (Meridian engineer)', 'issues', 'issue', 'haddad opens issue: "decompress takes 500 ms at cold start since 4.2.0?"', { sev: 3 })
    .key('d10', '02-25 22:05:10', 'haddad (Meridian engineer)', 'chat', 'chat', 'haddad to okafor: "bisected. it is not in git. the tarball has an extra code path"', { sev: 4 })
    .key('d11', '02-26 14:05:00', 'libquill repo', 'issues', 'disclosure', 'Public disclosure on the mailing list', { sev: 4 })
    .key('d12', '02-26 18:30:12', 'registry: libquill', 'registry', 'yank', 'libquill 4.2.0 yanked', { sev: 4 })
    .key('d13', '02-27 01:16:50', 'jtan-dev (contributor)', 'forge', 'account.delete', 'jtan-dev account deleted by its owner', { sev: 4 })
    .key('d14', '03-02 12:00:00', 'registry: libquill', 'registry', 'publish', 'libquill 4.2.1 published; tarball matches tag', { sev: 2, key: true })
    .key('x1', null, 'jtan-dev (contributor)', 'analyst', 'staging', 'Payload host provisioned and domain registered', { sev: 3, inferred: true, conf: 0.75, basis: 'Must precede the first passive DNS observation and follow the grant of commit access that made a release feasible.' });

  b.cause('s2', 's4', 'public pressure').cause('s3', 's4', 'public pressure').corr('s2', 's2b', 'same accounts').corr('s3', 's2b', 'same accounts')
    .cause('s4', 's5').cause('s5', 's6').cause('s6', 's7p', 'write access').before('p1', 's7', 'a commit cannot be authored before its parent')
    .before('s7', 's7p', 'a commit must exist before it is pushed').before('s6', 'x1', 'release access made the operation feasible').before('x1', 'd0', 'the domain must exist before it resolves')
    .cause('s9a', 's9', 'the run had cache write permission').corr('s15', 's9', 'same night').cause('s9', 's10', 'same cache key').cause('s11b', 's10', 'approval starts the job')
    .cause('s10', 's8').cause('s7p', 's8', 'fixture carries the payload').cause('s8', 's11').corr('s11', 's12', 'same tarball').cause('s11', 'd1', 'new version available')
    .cause('d1', 'dB').cause('dB', 'd2', 'configure runs gen_tables.py').cause('d2', 'd3', 'curl').cause('d3', 'd4', 'second stage').cause('d4', 'd6', 'stolen signing token')
    .corr('d6', 'd6b', 'no legitimate requester').cause('d1', 'd8', 'runtime hook in decompress').cause('d8', 'd9').cause('d9', 'd10').cause('d10', 'd11').cause('d11', 'd12').cause('d11', 'd13');

  b.rests('x1', ['s6', 'd0']).rests('s2b', ['s2', 's3'])
    .raise('x1', 'Registrar record for quillstats.example', 'registrar, by legal process', 'requested')
    .raise('s2b', 'Sign-up addresses and timing for the rkell and mvoss accounts', 'forge and list operator', 'open')
    .raise('s9', 'Contents of the overwritten cache entry', 'CI provider cache backups', 'requested')
    .raise('d4', 'Process lineage of the reader of the signing token', 'Meridian EDR extended retention', 'obtained')
    .cluster('k1', 'Earning trust', ['s1', 's2', 's3', 's2b', 's4', 's5', 's6'], 'five months of social engineering')
    .cluster('k2', 'Poisoning the release', ['p1', 's7', 's7p', 's9a', 's9', 's11b', 's10', 's8', 's11', 's12'], 'fixture, cache and tarball')
    .cluster('k3', 'Downstream impact', ['d1', 'dB', 'd2', 'd3', 'd4', 'd6', 'd6b', 'd8'], 'Meridian Pay');

  b.hyp('H1', 'Long-con contributor persona', 'A patient outside actor built trust as jtan-dev, used sock-puppet pressure to gain commit access, then poisoned the release.', [
    ['s2b', '+', 2, 'pressure accounts look coordinated'], ['s6', '+', 2], ['s7', '+', 3, 'forged author date hides the fixture in older history'], ['s7p', '+', 3, 'pushed with the persona\'s own key'],
    ['s9a', '+', 3, 'cache overwritten from the persona\'s fork'], ['s12', '+', 3], ['d0', '+', 2, 'infrastructure staged before the release'], ['d13', '+', 2, 'account deleted 11 hours after disclosure'], ['x1', '+', 1]])
    .hyp('H2', 'Maintainer account takeover', 'okafor\'s account was hijacked and used to approve and ship the release.', [
      ['s13', '+', 3, 'sign-in from a new network'], ['s14', '+', 2, 'token created minutes later'], ['s11b', '+', 3, 'his account approved the release'],
      ['s13b', '-', 3, 'he was in Lisbon; the sign-in is him'], ['s7p', '-', 3, 'the payload commit was pushed with another key'], ['s9a', '-', 2, 'cache write came from a fork he does not control'], ['d13', '-', 1]])
    .hyp('H3', 'CI provider compromise', 'The CI provider itself was breached and the release was altered in its infrastructure.', [
      ['s15', '+', 2, 'provider incident the same night'], ['s9', '+', 2, 'a cache entry was overwritten'], ['s10', '+', 1],
      ['s9a', '-', 3, 'the overwrite is attributable to one tenant\'s workflow run'], ['s16', '-', 2, 'postmortem: no cross-tenant access'], ['s7p', '-', 2, 'the fixture arrived by ordinary push']]);

  b.claim('H1', 's2', '+', 1, 'pressure account').claim('H1', 's3', '+', 1, 'pressure account')
    .claim('H1', 's9', '+', 2, 'the cache entry the release later restored')
    .claim('H1', 's10', '+', 2, 'release job restored the overwritten entry')
    .claim('H1', 's8', '+', 2, 'the generated script is where the payload lives')
    .claim('H1', 'd2', '+', 3, 'the payload ran from that script on a downstream build')
    .claim('H1', 'd3', '+', 2, 'second stage fetched from the staged domain')
    .claim('H1', 'd4', '+', 2, 'signing credential read').claim('H1', 'd6', '+', 2, 'credential used while its owner was idle')
    .claim('H3', 'd2', '-', 1, 'the payload was in the tarball, not injected at the provider');

  b.step('1. Half a second', 'It starts with a performance complaint. Meridian\'s payment API became slower on 12 February, and twelve days later an engineer asks upstream why. This is everything Meridian knew on the 25th.',
    ['02-08 00:00', '02-25 12:00'], ['d8', 'd9'], { asOf: '02-25 12:00', hyp: null })
    .step('2. It is not in git', 'Haddad bisects and finds nothing in the repository. The slow path exists only in the published tarball: a generated script reads a "corrupt" test fixture and executes part of it.',
      ['02-03 12:00', '02-27 06:00'], ['s11', 's12', 'd10', 'd11', 'd12', 'd13'], { hyp: 'H1' })
    .step('3. Release day, second by second', 'The release job restores a toolchain from cache, regenerates the script with it, and publishes two and a half minutes later. Okafor approved the release; he did not write what shipped.',
      ['02-03 14:55', '02-03 15:05'], ['s11b', 's10', 's8', 's11'], { hyp: 'H1' })
    .step('4. Who poisoned the cache', 'Two nights earlier a workflow run on a pull request from jtan-dev\'s fork overwrote that cache key. It happened during a provider incident, which is why H3 looked plausible. The overwrite is attributable to one run.',
      ['02-01 02:30', '02-01 06:15'], ['s15', 's9a', 's9'], { hyp: 'H3', challenge: true })
    .step('5. Was the maintainer hijacked?', 'Okafor signed in from an unfamiliar network and created a token five days before the bad release. His chat the night before says he had landed in Lisbon, the token was read-only, and the payload commit was pushed with someone else\'s key.',
      ['01-28 12:00', '01-29 12:00'], ['s13b', 's13', 's14'], { hyp: 'H2', challenge: true })
    .step('6. A commit older than its parent', 'The fixture arrived in commit 4fa2. Its author date says 6 January, but its parent was written on the 15th and the server saw the push on the 20th. Git dates are whatever the client says; the forge log is not.',
      ['01-04 00:00', '01-21 00:00'], ['p1', 's7', 's7p'], { hyp: 'H1' })
    .step('7. How commit access was earned', 'Zoom out to five months. A first pull request in October, two accounts applying public pressure in November and December, a tired maintainer, triage rights, then write access. The contributor\'s pushes follow office hours eight time zones from where the profile claims.',
      ['2025-10-01 00:00', '01-25 00:00'], ['s1', 's2', 's3', 's2b', 's4', 's5', 's6'], { hyp: 'H1', view: '3d' })
    .step('8. Infrastructure, bounded but unseen', 'Nobody observed the payload host being set up. It must have happened after write access made a release feasible and before passive DNS first saw the name. Passive DNS only records days, so its interval is a full day wide.',
      ['01-10 00:00', '02-02 00:00'], ['s6', 'x1', 'd0'], { hyp: 'H1' })
    .step('9. Forty seconds on a build server', 'Meridian\'s nightly build runs the script. It spawns a shell, fetches a second stage and reads the signing token. Turn off "Correct clocks": the build log, 95 seconds fast, then claims the configure step started after the process it launched.',
      ['02-11 03:09:30', '02-11 03:11:30'], ['dB', 'd2', 'd3', 'd4'], { hyp: 'H1' })
    .step('10. A signature nobody requested', 'Three days later the stolen token signs a hotfix build at 02:20 while build-07 is idle. The six-hourly beacons are visible as a regular comb, and the hatched band is 30 hours of proxy log that no longer exists.',
      ['02-11 00:00', '02-18 00:00'], ['d4', 'd6', 'd6b'], { hyp: 'H1', view: '3d' })
    .step('11. Five months, one picture', 'From first pull request to yanked release: 143 days. H1 has no contradicting evidence; H2 and H3 each rest on a real coincidence. Explore from here.',
      ['2025-10-01 00:00', '03-05 00:00'], ['s1', 's6', 's7p', 's9', 's11', 'd2', 'd6', 'd12'], { hyp: 'H1', view: '3d' });

  return b.build();
}
