// FICTIONAL SCENARIO. "Orrery Labs", its people, hosts, accounts and addresses are invented
// (addresses use documentation ranges).
//
// A cloud breach told mostly by what is missing. Fourteen holes in the record over nine days:
// evidence destroyed by the intruder, evidence lost to ordinary operations (a pipeline outage,
// retention, a laptop left closed over a weekend, a rolled-back node), evidence that was never
// collected, and two silences nobody declared. The work is telling these apart and finding what
// still covers each hole: a second source, a resource attribute, a bill.
// Lanes default to one per evidence source, so every hatched band means exactly one thing.
import { Builder } from './kit.js';

const S = 1e6, M = 6e7, H = 3.6e9;

export function build(seed = 31, scale = 1) {
  const b = new Builder({ id: 'gaps', year: 2026, defaultPivot: 'source', title: 'Orrery Labs: reading the holes',
    blurb: 'Fictional cloud breach where the evidence gaps are the story: 14 holes across 23 sources, four competing explanations, and evidence graded by strength, sources and origin. Red was destroyed, blue-grey was lost or never collected, amber is a silence nobody declared.' }, seed);

  b.src('idp', 'Identity provider log', '1 identity', { artifact: 'IdP system log export' })
    .src('laptop', 'Laptop EDR (LT-NAIR)', '2 endpoint', { artifact: 'EDR export, device LT-NAIR' })
    .src('forge', 'Code forge audit log', '3 code and build', { artifact: 'organisation audit log export' })
    .src('ci', 'CI runner logs', '3 code and build', { off: -11 * S, u: 1 * S, artifact: 'runner job logs', note: 'Runner clock 11 s slow.' })
    .src('auth', 'Bastion auth.log', '4 bastion', { off: 2.4 * S, g: S, artifact: 'bastion-1 disk image, /var/log/auth.log', note: 'Bastion clock 2.4 s fast against flow logs. Shipped to the log pipeline without a local spool.' })
    .src('edr', 'Bastion EDR', '4 bastion', { artifact: 'EDR export, bastion-1' })
    .src('disk', 'Bastion disk image', '4 bastion', { g: S, off: 2.4 * S, artifact: 'bastion-1.E01 filesystem metadata', note: 'File times follow the bastion clock, 2.4 s fast against flow logs.' })
    .src('trail', 'Cloud control-plane trail', '5 cloud', { g: S, artifact: 'audit trail bucket' })
    .src('inventory', 'Cloud resource inventory', '5 cloud', { g: S, artifact: 'describe-* snapshot taken 06-17', note: 'Current-state attributes (creation times, sharing), not a log.' })
    .src('billing', 'Usage and billing report', '5 cloud', { g: H, artifact: 'hourly cost and usage report', note: 'Hour granularity.' })
    .src('flow', 'Network flow logs', '6 network', { g: 60 * S, artifact: 'flow log bucket', note: 'One-minute aggregation windows.' })
    .src('dns', 'Resolver query log', '6 network', { g: S, artifact: 'resolver query log group' })
    .src('pcap', 'Packet capture ring buffer', '6 network', { artifact: 'egress tap, 48 h ring buffer' })
    .src('k8s', 'Cluster audit log', '7 cluster and data', { artifact: 'cluster audit log group', note: 'Seven-day retention. Shipped through the log pipeline.' })
    .src('node', 'Node-b system logs', '7 cluster and data', { artifact: 'node-b journal' })
    .src('db', 'Database audit log', '7 cluster and data', { artifact: 'db-prod audit log' })
    .src('bucket', 'Export bucket access log', '7 cluster and data', { g: S, artifact: 'server access logs, exports bucket' })
    .src('siem', 'SIEM copy of the flow logs', '6 network', { g: 60 * S, artifact: 'SIEM index vpc-flow', feeds: 'flow', origin: 'SIEM, relaying the flow logs', note: 'The same records as the flow log bucket, forwarded. Not a second witness.' })
    .src('mailadmin', 'Mail trace from the client', '8 people', { g: S, artifact: 'message trace emailed by the client mail administrator on 18 June', origin: 'Message trace emailed by client IT', supplied: true })
    .src('provider', 'Cloud provider support response', '5 cloud', { g: S, artifact: 'support case 4417, response of 19 June', origin: 'Cloud provider incident support', supplied: true,
      verified: { by: 'IR', how: 'The snapshot id and creation time in the response match the resource inventory taken on 17 June.' } })
    .src('interview', 'Interview with the engineer', '8 people', { u: 30 * M, artifact: 'interview notes, 16 June', origin: 'The engineer\'s own account', supplied: true })
    .src('chat', 'On-call chat', '8 people', { g: S, artifact: 'chat export', origin: 'Chat export from the platform team', supplied: true,
      verified: { by: 'IR', how: 'Message times match the pager and ticket systems.' } })
    .src('analyst', 'Analyst reasoning', '9 inference', { artifact: 'none (inferred)' });

  for (const id of ['p.nair (engineer)', 'role/ci-deploy', 'role/break-glass']) b.ent(id, 'identity', '1 identity');
  for (const id of ['LT-NAIR', 'bastion-1', 'bastion-2 (standby)', 'ci-runner-3', 'node-b']) b.ent(id, 'host', '2 hosts');
  for (const id of ['Identity provider', 'Code forge', 'Cloud control plane', 'Cluster API', 'db-prod', 'exports bucket', 'snapshot snap-0a71']) b.ent(id, 'service', '3 services and data');
  for (const id of ['VPC egress', '203.0.113.9 (unknown host)']) b.ent(id, 'network', '4 network');
  b.ent('On-call', 'people', '5 people');

  // ---- the fourteen holes ----------------------------------------------------------------------
  const END = '06-17 12:00';
  // lost to ordinary operations
  b.gap('k8s', null, '06-08 00:00', '06-10 12:00', 'Seven-day retention: records before this had expired when evidence was collected on 17 June.', 'retention')
    .gap('pcap', null, '06-08 00:00', '06-15 12:00', 'Ring buffer holds 48 hours. Everything older was overwritten.', 'retention')
    .gap('dns', null, '06-08 00:00', '06-12 14:00', 'Query logging was not enabled on the resolver until a platform ticket on 12 June.', 'not-collected')
    .gap('k8s', null, '06-11 22:10', '06-12 04:35', 'Log pipeline outage (collector out of memory). This source has no local spool; records were dropped.', 'outage')
    .gap('auth', null, '06-11 22:10', '06-12 04:35', 'Log pipeline outage. The pipeline copy is gone; the on-disk file was later truncated.', 'outage')
    .gap('laptop', null, '06-13 01:05', '06-15 07:40', 'Laptop lid closed for the weekend. No telemetry; nothing can have run on it either.', 'offline')
    .gap('flow', null, '06-14 03:10', '06-14 03:50', 'Provider-side delivery error for this log group (provider status entry exists).', 'outage')
    .gap('node', null, '06-14 20:00', '06-15 03:00', 'Node replaced from an older image after a disk alert. Local journal for this window went with it.', 'rollback')
  // destroyed or disabled by the intruder
    .gap('auth', null, '06-13 21:30', '06-14 02:11:20', 'auth.log truncated to zero bytes at 02:11. Lines since the last rotation are gone.', 'tamper')
    .gap('edr', null, '06-14 02:05:10', '06-16 10:00', 'EDR sensor uninstalled by root. Reinstalled by responders on 16 June.', 'tamper')
    .gap('trail', null, '06-14 02:17:40', '06-14 05:52:10', 'Trail logging stopped with StopLogging and restarted 3 h 34 m later. Management events in this window were never recorded.', 'tamper')
    .gap('db', null, '06-14 02:31:02', '06-14 06:40', 'Audit logging disabled by a parameter change; re-enabled by drift remediation.', 'tamper')
  // nobody declared these two
    .silence('ci', null, '06-12 10:00', '06-12 15:30')
    .silence('bucket', null, '06-14 02:40', '06-14 09:10');

  // ---- background ------------------------------------------------------------------------------
  const A = '06-08 00:00', k = scale;
  b.noise('Identity provider', 'idp', [['auth.success', 'Sign-in: {x}', ['p.nair', 'd.osei', 'm.varga', 'svc-ci']], ['mfa', 'MFA verified: {x}', ['p.nair', 'd.osei', 'm.varga']]], A, END, { perHour: 9 * k, diurnal: 0.1 })
    .noise('LT-NAIR', 'laptop', [['proc.start', 'Process start: {x}', ['code', 'node', 'git', 'docker', 'slack', 'chrome']], ['net.connect', 'Connection: {x}', ['forge.example:443', 'registry.example:443', 'idp.example:443']]], A, END, { perHour: 30 * k, diurnal: 0.02 })
    .noise('Code forge', 'forge', [['git.push', 'Push: {x}', ['api', 'web', 'infra-live', 'docs']], ['git.clone', 'Clone: {x}', ['api', 'web', 'infra-live']], ['pr.merge', 'Merge PR in {x}', ['api', 'web']]], A, END, { perHour: 7 * k, diurnal: 0.08 })
    .noise('ci-runner-3', 'ci', [['ci.job', 'Job {x}', ['api build', 'api test', 'web build', 'web e2e', 'infra plan', 'image scan']]], A, END, { perHour: 16 * k, diurnal: 0.12 })
    .noise('bastion-1', 'auth', [['ssh.accept', 'Accepted publickey for {x}', ['d.osei', 'm.varga', 'p.nair', 'svc-ci']], ['ssh.close', 'Session closed for {x}', ['d.osei', 'm.varga', 'svc-ci']], ['sudo', 'sudo: {x}', ['d.osei : journalctl', 'm.varga : systemctl status', 'svc-ci : kubectl']]], A, END, { perHour: 11 * k, diurnal: 0.25 })
    .noise('bastion-1', 'edr', [['proc.start', 'Process start: {x}', ['sshd', 'bash', 'kubectl', 'aws', 'psql', 'journalctl']], ['net.connect', 'Connection: {x}', ['10.0.3.10:443 (cluster API)', '10.0.5.20:5432 (db-prod)', 'sts.cloud.example:443']]], A, END, { perHour: 24 * k, diurnal: 0.3 })
    .noise('Cloud control plane', 'trail', [['api', '{x}', ['AssumeRole (ci-deploy)', 'DescribeInstances', 'GetSecretValue (app/config)', 'PutMetricData', 'DescribeSnapshots', 'ListBuckets']]], A, END, { perHour: 55 * k, diurnal: 0.6 })
    .noise('Cloud control plane', 'billing', [['usage', 'Hourly usage record: {x}', ['compute', 'storage', 'data transfer out (normal)', 'database']]], A, END, { perHour: 4 * k, diurnal: 1 })
    .noise('VPC egress', 'flow', [['flow', 'ACCEPT {x}', ['10.0.2.15 > 10.0.3.10:443', '10.0.4.0/24 > 10.0.5.20:5432', '10.0.4.31 > 198.51.100.80:443', '10.0.2.15 > 10.0.5.20:5432', '198.51.100.7 > 10.0.2.15:22']]], A, END, { perHour: 80 * k, diurnal: 0.5 })
    .noise('VPC egress', 'dns', [['dns.query', 'A? {x}', ['sts.cloud.example', 'registry.example', 'forge.example', 'db-prod.internal', 'metrics.example']]], '06-12 14:00', END, { perHour: 45 * k, diurnal: 0.5 })
    .noise('VPC egress', 'pcap', [['pkt', 'TLS session to {x}', ['198.51.100.80:443', 'registry.example:443', 'sts.cloud.example:443']]], '06-15 12:00', END, { perHour: 70 * k, diurnal: 0.5 })
    .noise('Cluster API', 'k8s', [['k8s.get', 'get {x}', ['pods', 'deployments', 'configmaps', 'nodes']], ['k8s.patch', 'patch {x}', ['deployment/api', 'deployment/web']], ['k8s.watch', 'watch {x}', ['endpoints', 'pods']]], '06-10 12:00', END, { perHour: 60 * k, diurnal: 0.7 })
    .noise('node-b', 'node', [['kubelet', 'kubelet: {x}', ['pod sandbox created', 'image pulled', 'liveness probe ok', 'volume mounted']], ['kernel', 'kernel: {x}', ['veth up', 'oom score adj', 'audit: type=1300']]], A, END, { perHour: 26 * k, diurnal: 0.8 })
    .noise('db-prod', 'db', [['db.connect', 'CONNECT {x}', ['app_rw from 10.0.4.31', 'app_rw from 10.0.4.32', 'app_ro from 10.0.4.40', 'migrator from 10.0.2.15']], ['db.query', 'SELECT on {x}', ['orders', 'sessions', 'customers (by id)', 'invoices']]], A, END, { perHour: 48 * k, diurnal: 0.6 })
    .noise('exports bucket', 'bucket', [['obj.put', 'PUT exports/{x}', ['daily/orders.parquet', 'daily/invoices.parquet', 'hourly/metrics.json']], ['obj.get', 'GET exports/{x}', ['daily/orders.parquet', 'hourly/metrics.json']]], A, END, { perHour: 14 * k, diurnal: 0.95 })
    .noise('On-call', 'chat', [['chat', '{x}', ['handover note', 'deploy announcement', 'alert acknowledged', 'question about a dashboard']]], A, END, { perHour: 1.2 * k, diurnal: 0.15 });

  // ---- what happened (true times) --------------------------------------------------------------
  // 1. session theft
  b.key('a1', '06-09 16:42:08.300', 'LT-NAIR', 'laptop', 'proc.start', 'npm postinstall of a typosquatted package spawns an unsigned binary', { sev: 4 })
    .key('a2', '06-09 16:42:31.900', 'LT-NAIR', 'laptop', 'file.read', 'Unsigned binary reads the browser cookie store and ~/.config/forge/hosts.yml', { sev: 5 })
    .key('a3', '06-09 22:10:44', 'Identity provider', 'idp', 'auth.session', 'p.nair session reused from 198.51.100.44 (new network, no MFA prompt: existing session)', { sev: 5 })
    .key('a4', '06-10 03:05:12', 'Code forge', 'forge', 'token.create', 'Personal access token created for p.nair from 198.51.100.44', { sev: 4 })
    .key('a5', '06-10 03:20:40', 'Code forge', 'forge', 'git.clone', 'infra-live cloned with the new token', { sev: 4 })
    .key('a6', null, 'p.nair (engineer)', 'analyst', 'recon', 'Intruder reads infra-live: bastion address, CI role, break-glass procedure', { sev: 3, inferred: true, conf: 0.8, basis: 'Reading a cloned repository leaves no trace. Bounded by the clone and by the first bastion connection.' })
  // 2. first bastion visit, inside the pipeline outage
    .key('b1', '06-11 23:02', 'VPC egress', 'flow', 'flow', 'ACCEPT 198.51.100.44 > bastion-1:22 (first time this address appears)', { sev: 4 })
    .key('b2', '06-11 23:02:31.450', 'bastion-1', 'edr', 'proc.start', 'sshd spawns bash for uid p.nair', { sev: 4 })
    .key('b3', null, 'bastion-1', 'analyst', 'ssh.accept', 'auth.log line "Accepted publickey for p.nair from 198.51.100.44" (never seen)', { sev: 3, inferred: true, conf: 0.95, basis: 'The record fell in the pipeline outage and the file was later truncated. Its existence follows from the flow record and the shell that sshd spawned.' })
    .key('b4', '06-11 23:20:09.120', 'bastion-1', 'edr', 'proc.start', 'aws sts assume-role --role-arn .../ci-deploy', { sev: 4 })
    .key('b5', '06-11 23:20:14', 'role/ci-deploy', 'trail', 'api', 'AssumeRole ci-deploy from bastion-1, session name "nair-debug"', { sev: 4 })
    .key('b6', '06-11 23:40', 'VPC egress', 'flow', 'flow', 'bastion-1 > cluster API :443, 2.3 MB in 4 minutes', { sev: 3, until: '06-11 23:44' })
    .key('b7', null, 'Cluster API', 'analyst', 'k8s.list', 'kubectl get secrets -A (cluster audit record lost in the outage)', { sev: 4, inferred: true, conf: 0.75, basis: 'Volume and timing of the flow to the API server, and database credentials stored only in a cluster secret being used 91 minutes later.' })
    .key('b8', '06-12 01:15:20.700', 'db-prod', 'db', 'db.connect', 'CONNECT app_admin from bastion-1 (this account has never connected from the bastion)', { sev: 5 })
    .key('b9', '06-12 01:22:05', 'db-prod', 'db', 'db.query', 'SELECT * FROM customers: 4.1 million rows returned', { sev: 5, until: '06-12 02:50:30' })
  // 3. the CI silence
    .key('c1', '06-12 09:52:17', 'Code forge', 'forge', 'git.push', 'Push to infra-live with p.nair token: .ci/pipeline.yml gains an "upload diagnostics" step', { sev: 4 })
    .key('c2', null, 'ci-runner-3', 'analyst', 'ci.job', 'First runs of the modified pipeline (logs missing)', { sev: 3, inferred: true, conf: 0.6, basis: 'Pipelines trigger on push. The runner has no logs for five and a half hours of a working day.' })
    .key('c3', '06-12 15:41:02', 'ci-runner-3', 'ci', 'ci.job', 'Job "infra plan" runs "upload diagnostics": environment dump sent to 203.0.113.9', { sev: 4 })
    .key('c4', '06-12 15:41:04', '203.0.113.9 (unknown host)', 'dns', 'dns.query', 'A? diag-upload.example-cdn.net from ci-runner-3 (resolves to 203.0.113.9)', { sev: 3 })
    .key('c5', '06-12 14:00:00', 'VPC egress', 'chat', 'chat', 'Platform ticket closed: "resolver query logging enabled" (unrelated to the incident)', { sev: 1, key: true })
  // 4. the dark hours
    .key('d1', '06-13 21:55', 'VPC egress', 'flow', 'flow', 'ACCEPT 198.51.100.44 > bastion-1:22', { sev: 4 })
    .key('d2', '06-13 21:55:20.800', 'bastion-1', 'edr', 'proc.start', 'sshd spawns bash for uid p.nair', { sev: 4 })
    .key('d3', '06-13 21:58:03', '203.0.113.9 (unknown host)', 'dns', 'dns.query', 'A? diag-upload.example-cdn.net from bastion-1', { sev: 3 })
    .key('d4', '06-14 02:03:40.250', 'bastion-1', 'edr', 'proc.start', 'sudo -i (p.nair is in the sudoers group)', { sev: 4 })
    .key('d5', '06-14 02:05:09.900', 'bastion-1', 'edr', 'sensor.tamper', 'Package manager removes the EDR sensor. Last event from this sensor.', { sev: 5 })
    .key('d6', '06-14 02:11:20', 'bastion-1', 'disk', 'file.mtime', '/var/log/auth.log: size 0, modified 02:11:20', { sev: 5 })
    .key('d7', '06-14 02:16:55', 'role/break-glass', 'trail', 'api', 'AssumeRole break-glass from bastion-1 (procedure documented in infra-live)', { sev: 5 })
    .key('d8', '06-14 02:17:40', 'Cloud control plane', 'trail', 'api', 'StopLogging on the organisation trail by break-glass. Last record before the hole.', { sev: 5 })
    .key('d9', '06-14 02:31:02', 'db-prod', 'db', 'db.config', 'Parameter audit_enabled=0 applied. Last record before the hole.', { sev: 5 })
    .key('e1', '06-14 02:44', 'VPC egress', 'flow', 'flow', 'db-prod subnet > 203.0.113.9:443, 38 GB outbound', { sev: 5, until: '06-14 05:31' })
    .key('e2', '06-14 02:00', 'Cloud control plane', 'billing', 'usage', 'Data transfer out: 39.2 GB in four hourly records (normal: under 1 GB)', { sev: 4, until: '06-14 06:00' })
    .key('e3', '06-14 03:02:11', 'snapshot snap-0a71', 'inventory', 'attr', 'Snapshot of the db-prod volume: StartTime 03:02:11, shared with an account outside the organisation', { sev: 5 })
    .key('e4', null, 'Cloud control plane', 'analyst', 'api', 'CreateSnapshot and ModifySnapshotAttribute calls (never recorded)', { sev: 5, inferred: true, conf: 0.9, basis: 'The snapshot exists and is shared. The calls that did it fall inside the StopLogging window.' })
    .key('e5', '06-14 05:52:10', 'Cloud control plane', 'trail', 'api', 'StartLogging by break-glass. First record after the hole.', { sev: 5 })
    .key('e6', '06-14 06:40:00', 'db-prod', 'db', 'db.config', 'Parameter audit_enabled=1 applied by drift remediation', { sev: 2, key: true })
    .key('e7', '06-14 09:10:30', 'exports bucket', 'bucket', 'obj.put', 'First access-log record after 6.5 hours of none', { sev: 3, key: true })
  // 5. the cluster and the rolled-back node
    .key('f1', '06-14 20:12:44.100', 'Cluster API', 'k8s', 'k8s.create', 'create pod "debug-shell" (privileged, hostPID) on node-b by ci-deploy', { sev: 5 })
    .key('f2', '06-15 02:48:19.600', 'Cluster API', 'k8s', 'k8s.delete', 'delete pod "debug-shell"', { sev: 4 })
    .key('f3', '06-15 02:51', 'On-call', 'chat', 'chat', 'On-call: "node-b disk alert, replacing it from last week\'s image"', { sev: 2, key: true })
    .key('f4', null, 'node-b', 'analyst', 'host', 'Whatever the privileged pod did on node-b', { sev: 4, inferred: true, conf: 0.4, basis: 'Six and a half hours of privileged access to the node. The node journal for exactly this window was lost in the replacement.' })
  // 6. discovery
    .key('g1', '06-15 07:40:10', 'LT-NAIR', 'laptop', 'proc.start', 'Laptop opens. Unsigned binary restarts from a login item.', { sev: 4 })
    .key('g2', '06-16 08:15:30', 'On-call', 'chat', 'chat', 'On-call: "billing anomaly alert for data transfer on the 14th, looking"', { sev: 3 })
    .key('g3', '06-16 09:30:00', 'bastion-1', 'chat', 'chat', 'bastion-1 isolated from the network', { sev: 3 })
    .key('g4', '06-16 10:00:00', 'bastion-1', 'edr', 'sensor.install', 'EDR sensor reinstalled by responders', { sev: 2, key: true })
    // Evidence that came from other people, a relay, and an asset that was checked and found clean.
    .key('a0', '06-09 11:20:14', 'p.nair (engineer)', 'mailadmin', 'mail.deliver', 'Message to p.nair: "Action required: re-authenticate to the identity provider", link to idp-login.example-sso.net', { sev: 4 })
    .key('e1s', '06-14 02:44', 'VPC egress', 'siem', 'alert', 'SIEM rule "large outbound transfer": db-prod subnet > 203.0.113.9:443 (built from the flow logs)', { sev: 3, until: '06-14 05:31' })
    .key('e8', '06-14 03:02:09', 'snapshot snap-0a71', 'provider', 'api', 'Provider record: CreateSnapshot then ModifySnapshotAttribute by the break-glass session, 03:02:09 and 03:02:11', { sev: 5 })
    .key('i1', '06-13 19:00', 'p.nair (engineer)', 'interview', 'statement', 'Engineer: "I was at a family dinner from about seven on Saturday and did not open the laptop until Monday"', { sev: 2, key: true, until: '06-15 07:30' })
    .key('z1', '06-16 14:20:00', 'bastion-2 (standby)', 'edr', 'sweep', 'Full sweep of bastion-2 and comparison with its build image: no deviation, no logons since May', { sev: 2, key: true })
    .series('203.0.113.9 (unknown host)', 'pcap', 'beacon', '06-15 12:04', '06-16 09:30', 10 * M, () => 'bastion-1 > 203.0.113.9:443, 412 bytes (regular 10-minute interval)', { jitter: 20 * S });

  b.cause('a1', 'a2').cause('a2', 'a3', 'stolen session cookie').cause('a2', 'a4', 'stolen forge credentials').cause('a4', 'a5')
    .before('a5', 'a6', 'the repository must be cloned before it is read').before('a6', 'b1', 'the bastion address came from the repository')
    .corr('b1', 'b2', 'same connection').before('b1', 'b3', 'connection precedes authentication', { max: 30 * S }).before('b3', 'b2', 'authentication precedes the shell', { max: 30 * S })
    .cause('b2', 'b4').cause('b4', 'b5', 'same call').cause('b5', 'b7', 'ci-deploy can read secrets').corr('b6', 'b7', 'same traffic')
    .before('b7', 'b8', 'the credentials had to be read before use').cause('b8', 'b9')
    .cause('a4', 'c1', 'same token').before('c1', 'c2', 'pipelines trigger on push').before('c2', 'c3', 'earlier runs precede the first logged one').corr('c3', 'c4', 'same upload')
    .corr('d1', 'd2', 'same connection').cause('d2', 'd3').cause('d2', 'd4').cause('d4', 'd5').cause('d4', 'd6', 'root').cause('d4', 'd7').cause('d7', 'd8')
    .cause('b8', 'd9', 'app_admin can change parameters').cause('d9', 'e1', 'unaudited bulk read').corr('e1', 'e2', 'same bytes')
    .before('d8', 'e4', 'inside the StopLogging window').before('e4', 'e5', 'inside the StopLogging window').before('e4', 'e3', 'the call precedes the attribute it sets', { max: 5 * S })
    .cause('d8', 'e5', 'same session').cause('b5', 'f1', 'ci-deploy credentials').cause('f1', 'f2').before('f1', 'f4').before('f4', 'f2')
    .corr('a3', 'a4', 'same new network, two services').corr('e1', 'e1s', 'the alert is built from these records').corr('e3', 'e8', 'the same snapshot').corr('d5', 'd6', 'same root session').corr('g1', 'i1', 'her account and the laptop agree')
    .corr('f2', 'f3', 'three minutes apart').cause('e2', 'g2', 'billing alert').cause('g2', 'g3').cause('g3', 'g4');

  // What each hollow event rests on, what would firm it up, and the phases of the case.
  b.rests('a6', ['a5', 'b1']).rests('b3', ['b1', 'b2']).rests('b7', ['b5', 'b6', 'b8']).rests('c2', ['c1', 'c3']).rests('e4', ['d8', 'e3', 'e5']).rests('f4', ['f1', 'f2'])
    .raise('b3', 'The auth.log line itself', 'log pipeline dead-letter queue; on-disk file was truncated', 'unavailable')
    .raise('b7', 'Cluster audit records for 23:40 to 23:44', 'log pipeline dead-letter queue', 'unavailable')
    .raise('b7', 'API server access log on the control plane', 'managed control plane, support request', 'requested')
    .raise('c2', 'Runner job logs for 10:00 to 15:30', 'runner local disk, before it is recycled', 'open')
    .raise('e4', 'Provider-side record of the snapshot calls', 'cloud provider, incident support request', 'requested')
    .raise('e1', 'Receiving-side logs for 203.0.113.9', 'hosting provider, by legal process', 'open')
    .raise('e7', 'Who changed the bucket logging setting', 'no source: the trail was stopped at the time', 'unavailable')
    .raise('f4', 'Node-b disk as it was before replacement', 'volume snapshot, if one was taken', 'open')
    .cluster('g1', 'Session theft', ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'], 'laptop to identity provider to code forge')
    .cluster('g2', 'First bastion visit', ['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8', 'b9'], 'inside the pipeline outage')
    .cluster('g3', 'Pipeline tampering', ['c1', 'c2', 'c3', 'c4'], 'around the CI silence')
    .cluster('g4', 'The dark hours', ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8', 'd9', 'e1', 'e2', 'e3', 'e4', 'e5'], 'four sources switched off')
    .cluster('g5', 'Cluster and node', ['f1', 'f2', 'f3', 'f4'], 'privileged pod, lost journal');

  b.hyp('H1', 'Outside intruder with a stolen session', 'An infostealer on an engineer\'s laptop gave an outside party her sessions; everything after was done remotely.', [
    ['a2', '+', 3], ['a3', '+', 3, 'session reused from a new network'], ['b1', '+', 2], ['d5', '+', 2], ['d8', '+', 2], ['e1', '+', 3], ['e3', '+', 3, 'shared outside the organisation'], ['c3', '+', 1]])
    .hyp('H2', 'The engineer did it', 'p.nair used her own access and covered her tracks.', [
      ['b2', '+', 2, 'her uid on the bastion'], ['c1', '+', 2, 'her token pushed the change'], ['d4', '+', 2, 'her sudo'], ['a4', '+', 1],
      ['a2', '-', 3, 'her credentials were stolen first'], ['a3', '-', 2, 'network she has never used'], ['g1', '-', 3, 'her laptop was closed from Saturday 01:05 to Monday 07:40'], ['b1', '-', 2]])
    .hyp('H3', 'The gaps are ordinary noise', 'Logs go missing all the time. Nothing was taken during the dark hours.', [
      ['c5', '+', 1, 'some logging changes were routine'], ['e6', '+', 1, 'audit came back by itself'], ['f3', '+', 2, 'the node replacement has an ordinary explanation'],
      ['d5', '-', 3, 'sensor removed by hand'], ['d6', '-', 3], ['d8', '-', 3, 'StopLogging is a deliberate call'], ['e1', '-', 3, '38 GB left while three logs were off'], ['e2', '-', 2, 'the bill agrees with the flow logs'], ['e3', '-', 3]]);

  b.claim('H1', 'a4', '+', 2, 'token created from the same new network')
    .claim('H1', 'c1', '+', 2, 'pipeline changed with the stolen token')
    .claim('H1', 'b8', '+', 2, 'database account used from a host it never uses')
    .claim('H1', 'd6', '+', 2, 'auth.log emptied by hand')
    .claim('H1', 'f1', '+', 2, 'privileged pod created with the stolen role')
    .claim('H1', 'e4', '+', 1, 'snapshot calls hidden inside the logging gap')
    .claim('H2', 'f1', '+', 1, 'created under a role she can assume')
    .claim('H3', 'f1', '-', 2, 'a privileged host-level pod is not routine')
    .claim('H3', 'c3', '-', 2, 'an environment dump uploaded to an unknown host');

  // ---- narrative -------------------------------------------------------------------------------
  // A fourth explanation that differs from H1 only in how the session was taken. It reads every
  // other piece of evidence the same way, so most of the case does not tell the two apart, and
  // the choice between them rests on one event.
  const h1 = b.hypotheses.find((h) => h.id === 'H1');
  b.hyp('H4', 'Outside intruder, session phished', 'The same intruder and the same actions as H1, but the session was taken by a phishing page, not by malware on the laptop.',
    h1.claims.filter((c) => c.event !== 'a2').map((c) => [c.event, '+', c.weight, 'reads this as H1 does: it does not depend on how the session was taken']));
  b.claim('H4', 'a0', '+', 2, 'a re-authentication lure five hours before the session was reused')
    .claim('H4', 'a2', '-', 2, 'the binary read the cookie store, which needs no phishing page')
    .claim('H1', 'e8', '+', 3, 'the provider recorded the break-glass session sharing the snapshot')
    .claim('H4', 'e8', '+', 3, 'reads this as H1 does')
    .claim('H3', 'e8', '-', 3, 'a snapshot shared outside the organisation is not noise')
    .claim('H2', 'i1', '-', 1, 'her own account of the weekend; nobody has checked it')
    .claim('H3', 'g2', '+', undefined, 'billing alerts do happen for ordinary reasons');

  // Is each asset compromised? (ADR 0002: decided, read by the library from 0.5.)
  b.meta.incidentWindow = [b.t('06-09 16:42'), b.t('06-16 09:30')];
  b.scope('Engineer', ['p.nair (engineer)', 'LT-NAIR', 'Identity provider'])
    .scope('Access path', ['bastion-1', 'bastion-2 (standby)', 'role/ci-deploy', 'role/break-glass'])
    .scope('Code and build', ['Code forge', 'ci-runner-3'])
    .scope('Cluster', ['Cluster API', 'node-b'])
    .scope('Data', ['db-prod', 'exports bucket', 'snapshot snap-0a71']);
  b.asset('LT-NAIR', 'a1', '+', 3, 'an unsigned binary ran from a package install').asset('LT-NAIR', 'a2', '+', 3, 'it read the cookie store and forge credentials').asset('LT-NAIR', 'g1', '+', 2, 'it restarts from a login item')
    .asset('p.nair (engineer)', 'a3', '+', 3, 'her session used from a network she has never used').asset('p.nair (engineer)', 'a4', '+', 2, 'a token created in her name from that network')
    .asset('Code forge', 'a4', '+', 2, 'token created with stolen credentials').asset('Code forge', 'c1', '+', 3, 'pipeline definition changed with that token')
    .asset('bastion-1', 'b2', '+', 2, 'a shell for her uid from the new address').asset('bastion-1', 'd5', '+', 3, 'sensor removed by root').asset('bastion-1', 'd6', '+', 3, 'auth.log emptied')
    .asset('role/ci-deploy', 'b5', '+', 3, 'assumed from the bastion under an invented session name').asset('role/ci-deploy', 'f1', '+', 2, 'used to create a privileged pod')
    .asset('role/break-glass', 'd7', '+', 3, 'assumed from the bastion at 02:16').asset('role/break-glass', 'd8', '+', 3, 'used to stop the trail')
    .asset('ci-runner-3', 'c3', '+', 3, 'ran the added step and uploaded its environment').asset('ci-runner-3', 'c2', '+', 1, 'earlier runs are assumed, not seen')
    .asset('db-prod', 'b8', '+', 3, 'admin account used from the bastion').asset('db-prod', 'b9', '+', 3, '4.1 million customer rows read').asset('db-prod', 'd9', '+', 3, 'auditing switched off')
    .asset('snapshot snap-0a71', 'e3', '+', 3, 'shared outside the organisation').asset('snapshot snap-0a71', 'e8', '+', 3, 'the provider recorded who shared it')
    .asset('Cluster API', 'f1', '+', 2, 'a privileged pod was created through it').asset('Cluster API', 'b7', '+', 2, 'secrets were probably listed; the record is lost')
    .asset('node-b', 'f4', '+', 2, 'six and a half hours of privileged access; what was done is unknown').asset('node-b', 'f3', '-', 1, 'the replacement had an ordinary reason')
    .asset('exports bucket', 'e7', '+', 1, 'its access log went silent for the dark hours')
    .asset('bastion-2 (standby)', 'z1', '-', 3, 'swept and compared with its build image');

  const P = { pivot: 'source' };
  b.step('1. Nine days, fourteen holes', 'One lane per evidence source. Every hatched band is a stretch where that source has nothing. Red was destroyed or switched off, blue-grey was lost to ordinary operations or never collected, amber is a silence nobody declared. The list on the right is clickable.',
    ['06-08 00:00', '06-17 12:00'], ['a3', 'b8', 'd8', 'e1', 'f1', 'g2'], { ...P, hyp: null })
    .step('2. Holes that were always there', 'Three sources simply do not reach back. The cluster audit log keeps seven days, the packet capture keeps 48 hours, and resolver logging was only switched on on the 12th. None of this is suspicious, and all of it shapes what can be proven about the first days.',
      ['06-08 00:00', '06-13 00:00'], ['a3', 'a4', 'a5', 'c5'], { ...P, hyp: 'H3', challenge: true })
    .step('3. A visit inside an outage', 'The intruder\'s first bastion session fell inside a five-hour pipeline outage: no auth.log, no cluster audit. Two other sources bridge the hole. The flow log has the connection and the EDR has the shell. The hollow markers are records that must have existed.',
      ['06-11 21:30', '06-12 05:00'], ['b1', 'b3', 'b2', 'b4', 'b5', 'b6', 'b7', 'b8'], { ...P, hyp: 'H1' })
    .step('4. The same hour, by host', 'Switch the lanes to entities and the bastion shows the point directly: its lane carries a hatched band and events at the same time. A gap belongs to a source, not to a machine.',
      ['06-11 22:30', '06-12 03:10'], ['b1', 'b2', 'b3', 'b4', 'b7', 'b8', 'b9'], { pivot: 'entity', hyp: 'H1' })
    .step('5. A silence nobody reported', 'The amber band on the CI runner was not in anyone\'s notes. It is flagged because the runner is busy at that hour on every other working day. It begins eight minutes after a push that altered the pipeline, and the first job logged afterwards uploads an environment dump to an unknown host.',
      ['06-12 08:00', '06-12 17:30'], ['c1', 'c2', 'c3', 'c4'], { ...P, hyp: 'H1' })
    .step('6. Lights out, one switch at a time', 'Saturday night. The sensor is removed at 02:05, auth.log is emptied at 02:11, the trail is stopped at 02:17 and database auditing is turned off at 02:31. Each source records its own switching-off as its last event.',
      ['06-14 01:50', '06-14 02:40'], ['d4', 'd5', 'd6', 'd7', 'd8', 'd9'], { ...P, hyp: 'H1' })
    .step('7. What still saw the dark hours', 'For three and a half hours four sources are blind. Three things that cannot be switched off from inside still cover it: flow logs show 38 GB leaving, the bill shows the same bytes by the hour, and the snapshot carries its own creation time and an outside account. Even the flow logs have a 40-minute provider outage in the middle.',
      ['06-14 01:30', '06-14 07:00'], ['d8', 'e1', 'e2', 'e3', 'e4', 'e5', 'e6'], { ...P, hyp: 'H3', challenge: true, view: '3d' })
    .step('8. A second unexplained silence', 'The export bucket\'s access log stops at 02:40 and resumes at 09:10. Nobody declared it and, with the trail off, nothing records who changed the setting. It stays amber: known to be missing, cause unproven.',
      ['06-13 22:00', '06-14 11:00'], ['d8', 'e5', 'e7'], { ...P, hyp: 'H1' })
    .step('9. The gap that clears someone', 'An absence can be evidence. The engineer\'s laptop was closed from Saturday 01:05 to Monday 07:40, so the commands run under her identity on Saturday night did not come from it.',
      ['06-12 18:00', '06-15 10:00'], ['d2', 'd4', 'd8', 'g1'], { ...P, hyp: 'H2', challenge: true })
    .step('10. Lost by accident, at the worst time', 'A privileged pod ran on node-b for six and a half hours. Three minutes after it was deleted, on-call replaced the node for a disk alert, and the node\'s own journal for exactly that window went with it. The cluster audit log has the pod; nothing has what it did.',
      ['06-14 18:00', '06-15 05:00'], ['f1', 'f4', 'f2', 'f3'], { ...P, hyp: 'H1' })
    .step('11. What can and cannot be said', 'Proven: session theft, database read, 38 GB out, a snapshot shared outside. Bounded but unseen: six hollow events. Unknown: the pod\'s actions on node-b and who silenced the bucket log. Switch hypotheses, change the lanes, or click a gap in the list.',
      ['06-08 00:00', '06-17 12:00'], ['a2', 'b9', 'c2', 'e1', 'e3', 'e4', 'f4'], { ...P, hyp: 'H1' });

  b.step('12. Malware or a phishing page?', 'Two explanations agree on everything the intruder did and differ only on how the session was taken. Read through H4, the view keeps what bears on it: most of that evidence does not tell H4 from H1. The lure in the mail trace came from the client and nobody has verified it. The binary reading the cookie store is the one record that separates them, and the lead depends on it.',
    ['06-09 09:00', '06-10 05:00'], ['a0', 'a1', 'a2', 'a3', 'a4'], { ...P, hyp: 'H4', challenge: true, quiet: 'remove' });

  return b.build();
}
