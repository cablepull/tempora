// FICTIONAL SCENARIO. "Halcyon Freight" does not exist; hosts, people, domains and addresses are
// invented (addresses use documentation ranges, domains use .example).
//
// An 18-day enterprise intrusion ending in ransomware, recorded by 21 sources with different clock
// errors and granularities. Built to exercise: clock correction (a firewall stamped 7 h off, a file
// server 4 m 37 s fast), declared and detected log gaps, an event known only by ordering, a
// timestomped file that contradicts an ordering constraint, interval events, as-of replay, and
// three competing hypotheses where the first one investigators believed is wrong.
import { Builder } from './kit.js';

const S = 1e6, M = 6e7, HR = 3.6e9;

export function build(seed = 7, scale = 1) {
  const b = new Builder({ id: 'intrusion', year: 2026, title: 'Halcyon Freight: 18 days to ransomware',
    blurb: 'Fictional enterprise intrusion. 21 evidence sources, two bad clocks, a cleared log, a timestomped file and three competing hypotheses.' }, seed);

  // ---- sources -------------------------------------------------------------------------------
  b.src('edr', 'EDR telemetry', 'endpoint', { artifact: 'EDR cloud export 2026-03-14', learned: '03-14 10:00' })
    .src('sec.dc01', 'DC01 Security.evtx', 'windows', { u: 0.5 * S, artifact: 'DC01 Security.evtx', learned: '03-14 13:00' })
    .src('sec.fs01', 'FS01 Security.evtx', 'windows', { off: 277 * S, u: 2 * S, artifact: 'FS01-C.E01 / Security.evtx', learned: '03-15 09:00',
      note: 'FS01 lost NTP sync in February. Offset +4 m 37 s measured against DC01 Kerberos exchanges.' })
    .src('mft.fs01', 'FS01 $MFT and $UsnJrnl', 'filesystem', { off: 277 * S, u: 2 * S, artifact: 'FS01-C.E01 / $MFT, $Extend/$UsnJrnl:$J', learned: '03-16 12:00',
      note: 'Same host clock as FS01 Security.evtx.' })
    .src('sec.sql02', 'SQL02 Security.evtx', 'windows', { off: -1.2 * S, u: 0.5 * S, artifact: 'SQL02 Security.evtx', learned: '03-15 11:00', note: 'SQL02 clock 1.2 s slow, measured against DC01 Kerberos exchanges.' })
    .src('sec.ws', 'Workstation Security.evtx', 'windows', { off: -38 * S, u: 1 * S, artifact: 'WS-FIN-07 triage package', learned: '03-15 15:00',
      note: 'WS-FIN-07 clock 38 s slow.' })
    .src('backup', 'Backup application log', 'application', { g: 60 * S, artifact: 'BKP01 D:\\Logs\\job.log', learned: '03-14 16:00', note: 'Minute granularity only.' })
    .src('fw', 'Edge firewall syslog', 'network', { off: 7 * HR, g: S, artifact: 'syslog-archive/fw-edge/2026-03.gz', learned: '03-17 10:00',
      note: 'Collector stored local time (UTC+7 regional hub) without a zone. Found on 03-18.' })
    .src('switch', 'Core switch syslog', 'network', { g: S, artifact: 'syslog-archive/core-sw1', learned: '03-17 10:00' })
    .src('proxy', 'Web proxy log', 'network', { g: S, artifact: 'proxy01 access.log', learned: '03-16 09:00' })
    .src('dns', 'DNS query log', 'network', { g: S, artifact: 'dns01 query.log', learned: '03-16 09:00' })
    .src('vpn', 'VPN gateway log', 'network', { g: S, artifact: 'vpn-gw auth.log', learned: '03-15 10:00' })
    .src('mail', 'Mail gateway log', 'cloud', { g: S, artifact: 'mail gateway trace export', learned: '03-16 15:00' })
    .src('okta', 'Okta system log', 'cloud', { artifact: 'Okta syslog API export', learned: '03-16 14:00' })
    .src('m365', 'M365 unified audit log', 'cloud', { u: 90 * S, artifact: 'UAL export', learned: '03-16 16:00', note: 'Service-side batching: timestamps good to about 90 s.' })
    .src('cloudtrail', 'AWS CloudTrail', 'cloud', { g: S, artifact: 'cloudtrail/prod/2026/03', learned: '03-19 09:00' })
    .src('msp', 'MSP remote-support audit', 'third-party', { g: S, artifact: 'Northgate MSP session export', learned: '03-18 11:00' })
    .src('badge', 'Door badge system', 'physical', { off: 12 * S, g: S, artifact: 'badge controller export', learned: '03-15 08:00', note: 'Controller clock 12 s fast against a timed test swipe.' })
    .src('helpdesk', 'Helpdesk and paging', 'human', { g: 60 * S, u: 2 * M, artifact: 'ticket system export', learned: '03-14 09:00' })
    .src('interview', 'Interviews', 'human', { u: 20 * M, artifact: 'interview notes', learned: '03-15 14:00' })
    .src('analyst', 'Analyst reasoning', 'inference', { artifact: 'none (inferred)' });

  // ---- entities ------------------------------------------------------------------------------
  for (const id of ['u.mreyes', 'u.dkovac', 'adm.dkovac', 'svc.sql', 'svc.backup', 'msp.tsato']) b.ent(id, 'account', '1 identity');
  for (const id of ['WS-FIN-07', 'WS-IT-02']) b.ent(id, 'workstation', '2 endpoint');
  for (const id of ['DC01', 'FS01', 'SQL02', 'BKP01', 'JMP01']) b.ent(id, 'server', '3 server');
  for (const id of ['FW-EDGE', 'VPN-GW', 'PROXY01', 'DNS01', 'MAIL-GW', 'CORE-SW1']) b.ent(id, 'network', '4 network');
  for (const id of ['Okta', 'M365', 'AWS prod', 's3://halcyon-archive']) b.ent(id, 'cloud', '5 cloud');
  for (const id of ['HQ doors', 'Helpdesk']) b.ent(id, 'physical', '6 people and places');

  // ---- gaps (declared before noise so background activity respects them) ----------------------
  b.gap('sec.fs01', 'FS01', '03-13 21:58', '03-14 03:12:05', 'Security log cleared (event 1102). Earlier records in this window are unrecoverable.', 'tamper')
    .gap('edr', 'BKP01', '03-13 23:38:51', '03-14 04:02', 'EDR sensor service stopped by adm.dkovac.', 'tamper')
    .gap('edr', 'WS-FIN-07', '03-06 11:10', '03-06 16:25', 'Laptop powered off (travel).', 'offline')
    .silence('proxy', 'PROXY01', '03-11 09:40', '03-11 15:10');   // log rotation failure nobody noticed

  // ---- background activity -------------------------------------------------------------------
  const A = '03-02 00:00', Z = '03-14 03:31', Z2 = '03-20 00:00';
  const proc = [['proc.start', 'Process start: {x}', ['svchost.exe', 'chrome.exe', 'excel.exe', 'outlook.exe', 'teams.exe', 'MsMpEng.exe', 'conhost.exe', 'backgroundTaskHost.exe']],
    ['net.connect', 'Outbound connection: {x}', ['13.107.6.152:443', '52.96.0.12:443', '10.2.0.10:389', '10.2.0.10:88', '10.2.4.30:445']],
    ['file.write', 'File write: {x}', ['~$budget.xlsx', 'cache.db', 'NTUSER.DAT.LOG1', 'edb.chk']]];
  const srv = [['proc.start', 'Process start: {x}', ['svchost.exe', 'wmiprvse.exe', 'taskhostw.exe', 'sqlservr.exe', 'MsMpEng.exe', 'TiWorker.exe']],
    ['net.accept', 'Inbound connection from {x}', ['10.2.8.107', '10.2.8.44', '10.2.4.31', '10.2.0.11']], ['file.write', 'File write: {x}', ['tempdb.mdf', 'job.log', 'edb.log']]];
  const sec = [['logon.network', '4624 type 3: {x}', ['u.mreyes', 'u.dkovac', 'svc.sql', 'svc.backup', 'WS-FIN-07$', 'WS-IT-02$']],
    ['kerberos.tgs', '4769 service ticket: {x}', ['cifs/FS01', 'MSSQLSvc/SQL02', 'host/BKP01', 'ldap/DC01']], ['logoff', '4634 logoff: {x}', ['u.mreyes', 'svc.backup', 'WS-FIN-07$']]];
  const flow = [['net.flow', 'Allow {x}', ['10.2.8.107 > 13.107.6.152:443', '10.2.8.44 > 52.96.0.12:443', '10.2.4.30 > 20.190.151.7:443', '10.2.0.10 > 198.51.100.53:53', '10.2.4.31 > 52.216.0.9:443']],
    ['net.deny', 'Deny {x}', ['192.0.2.14 > 10.2.0.10:445', '192.0.2.201 > 10.2.4.30:3389', '192.0.2.77 > 10.2.4.31:1433']]];
  const k = scale;
  b.noise('WS-FIN-07', 'edr', proc, A, Z, { perHour: 26 * k, diurnal: 0.05 }).noise('WS-IT-02', 'edr', proc, A, Z, { perHour: 22 * k, diurnal: 0.05 })
    .noise('WS-FIN-07', 'sec.ws', sec, A, Z, { perHour: 6 * k, diurnal: 0.1 })
    .noise('DC01', 'edr', srv, A, Z2, { perHour: 30 * k, diurnal: 0.5 }).noise('DC01', 'sec.dc01', sec, A, Z2, { perHour: 70 * k, diurnal: 0.3 })
    .noise('FS01', 'edr', srv, A, Z, { perHour: 28 * k, diurnal: 0.4 }).noise('FS01', 'sec.fs01', sec, A, Z, { perHour: 40 * k, diurnal: 0.25 })
    .noise('SQL02', 'edr', srv, A, Z, { perHour: 34 * k, diurnal: 0.6 }).noise('SQL02', 'sec.sql02', sec, A, Z, { perHour: 30 * k, diurnal: 0.4 })
    .noise('BKP01', 'edr', srv, A, Z2, { perHour: 18 * k, diurnal: 0.9 })
    .noise('BKP01', 'backup', [['backup.job', 'Job {x} completed', ['FS01-incr', 'SQL02-log', 'DC01-state', 'FS01-full']]], A, '03-13 23:50', { perHour: 3 * k, diurnal: 1 })
    .noise('JMP01', 'edr', srv, A, Z2, { perHour: 9 * k, diurnal: 0.2 })
    .noise('FW-EDGE', 'fw', flow, A, Z2, { perHour: 90 * k, diurnal: 0.35 })
    .noise('PROXY01', 'proxy', [['web.request', 'GET {x}', ['outlook.office.com', 'teams.microsoft.com', 'carrier-portal.example', 'news.example', 'cdn.example']]], A, Z2, { perHour: 55 * k, diurnal: 0.05 })
    .noise('DNS01', 'dns', [['dns.query', 'A? {x}', ['outlook.office.com', 'login.microsoftonline.com', 'halcyon.okta.example', 'fs01.halcyon.example', 'wpad.halcyon.example']]], A, Z2, { perHour: 60 * k, diurnal: 0.2 })
    .noise('VPN-GW', 'vpn', [['vpn.connect', 'Session start: {x}', ['u.dkovac', 'u.mreyes', 'msp.tsato', 'u.field-ops']], ['vpn.disconnect', 'Session end: {x}', ['u.dkovac', 'u.mreyes', 'u.field-ops']]], A, Z2, { perHour: 2 * k, diurnal: 0.3 })
    .noise('Okta', 'okta', [['auth.success', 'Sign-in: {x}', ['u.mreyes', 'u.dkovac', 'u.field-ops', 'u.payroll']], ['mfa.push.approve', 'MFA approved: {x}', ['u.mreyes', 'u.dkovac', 'u.payroll']]], A, Z2, { perHour: 5 * k, diurnal: 0.08 })
    .noise('M365', 'm365', [['mail.access', 'MailItemsAccessed: {x}', ['u.mreyes', 'u.dkovac', 'u.payroll']], ['file.access', 'FileAccessed: {x}', ['Q4-close.xlsx', 'carrier-rates.xlsx', 'roster.docx']]], A, Z2, { perHour: 14 * k, diurnal: 0.1 })
    .noise('AWS prod', 'cloudtrail', [['aws.api', '{x}', ['AssumeRole (ci-deploy)', 'DescribeInstances', 'PutMetricData', 'GetSecretValue (app/db)']]], A, Z2, { perHour: 20 * k, diurnal: 0.7 })
    .noise('s3://halcyon-archive', 'cloudtrail', [['aws.s3.put', 'PutObject manifests/{x}', ['2026/03/a.json', '2026/03/b.json', '2026/03/c.json']]], A, Z2, { perHour: 4 * k, diurnal: 0.9 })
    .noise('HQ doors', 'badge', [['badge', 'Badge {x}', ['in: lobby', 'out: lobby', 'in: floor 3', 'in: loading dock']]], A, Z2, { perHour: 9 * k, diurnal: 0.02 })
    .noise('MAIL-GW', 'mail', [['mail.deliver', 'Inbound mail to {x}', ['u.mreyes', 'u.dkovac', 'ap@halcyon.example', 'dispatch@halcyon.example']]], A, Z2, { perHour: 16 * k, diurnal: 0.15 });

  // ---- the intrusion (true times) ------------------------------------------------------------
  // A: phish and session theft
  b.key('a1', '03-03 09:14:07', 'MAIL-GW', 'mail', 'mail.deliver', 'Mail to mreyes from support@northgate-msp.example.net, a lookalike of the MSP domain', { sev: 3 })
    .key('a3', '03-03 09:21:41', 'DNS01', 'dns', 'dns.query', 'A? login-halcyon.example from WS-FIN-07 (domain first seen today)', { sev: 2, key: false })
    .key('a2', '03-03 09:21:44', 'PROXY01', 'proxy', 'web.request', 'WS-FIN-07 > login-halcyon.example: credential form POST', { sev: 4 })
    .key('a7', '03-03 09:25', 'u.mreyes', 'interview', 'statement', 'mreyes: "mid-morning, a login page that looked slightly off"', { sev: 1, u: 40 * M, key: false })
    .key('a4', '03-03 09:22:58.412', 'Okta', 'okta', 'auth.success', 'mreyes sign-in from 203.0.113.77, new device, session cookie issued', { sev: 5 })
    .key('a5', '03-03 09:23:05.120', 'u.mreyes', 'okta', 'mfa.push.approve', 'MFA push approved by mreyes (relayed through the proxy page)', { sev: 3 })
    .key('a6', '03-03 09:41:30', 'M365', 'm365', 'inbox.rule', 'New inbox rule on mreyes: move mail containing "security" or "password" to RSS Feeds', { sev: 4 })
  // B: entry and discovery
    .key('b0', '03-04 02:10:31', 'FW-EDGE', 'fw', 'net.flow', 'Allow 203.0.113.77 > VPN-GW:443', { sev: 3 })
    .key('b1', '03-04 02:10:33', 'VPN-GW', 'vpn', 'vpn.connect', 'VPN session mreyes from 203.0.113.77; no MFA challenge (Okta session reused)', { sev: 5 })
    .key('b2', '03-04 02:14:09', 'WS-FIN-07', 'sec.ws', 'logon.rdp', '4624 type 10: mreyes from VPN pool 10.8.0.44', { sev: 4 })
    .key('b3', '03-04 02:19:52.330', 'WS-FIN-07', 'edr', 'proc.start', 'powershell -enc ... (enumerates accounts with servicePrincipalName)', { sev: 4 })
    .key('b4', '03-06 01:47:15', 'DC01', 'sec.dc01', 'kerberos.tgs', '4769 x 14 in 3 s: RC4 tickets for SPN accounts including svc.sql, requested as mreyes', { sev: 4 })
    .key('b5', null, 'svc.sql', 'analyst', 'cred.crack', 'svc.sql password recovered offline from the RC4 ticket', { sev: 4, inferred: true, conf: 0.8,
      basis: 'No artifact can exist: cracking happens off-network. Bounded by the ticket request before and first use after.' })
  // M: the MSP coincidence
    .key('m1', '03-07 14:05:10', 'JMP01', 'msp', 'remote.session', 'msp.tsato remote-support session opened on JMP01 (ticket NG-4471, scheduled patching)', { sev: 2 })
    .key('c4', '03-07 16:32:00', 'SQL02', 'sec.sql02', 'logon.rdp', '4624 type 10: adm.dkovac patches SQL02, session left disconnected', { sev: 2 })
    .key('m2', '03-07 16:48:39', 'JMP01', 'msp', 'remote.session.end', 'msp.tsato session closed', { sev: 1 })
  // C: service account to SQL02
    .key('c1', '03-08 03:02:40', 'SQL02', 'sec.sql02', 'logon.network', '4624 type 3: svc.sql from WS-FIN-07', { sev: 4 })
    .key('c2', '03-08 03:05:11.870', 'SQL02', 'edr', 'proc.start', 'sqlservr.exe spawns cmd.exe (xp_cmdshell enabled, then used)', { sev: 4 })
    .key('c3', '03-08 03:11:26.004', 'SQL02', 'edr', 'cred.dump', 'rundll32 comsvcs.dll MiniDump of lsass.exe to C:\\Windows\\Temp\\sq.dmp', { sev: 5 })
  // D: domain
    .key('d2', '03-08 18:12:40', 'HQ doors', 'badge', 'badge', 'dkovac badge-out, main lobby', { sev: 1 })
    .key('g1', '03-08 18:20', 'WS-IT-02', 'edr', 'host.idle', 'WS-IT-02 (dkovac\'s workstation): no session and no input', { sev: 2, until: '03-09 08:41' })
    .key('d1', '03-09 01:20:18', 'DC01', 'sec.dc01', 'dcsync', '4662: directory replication rights used by adm.dkovac from SQL02, which is not a domain controller', { sev: 5 })
    .key('d3', '03-09 01:31:02', 'adm.dkovac', 'sec.dc01', 'logon.network', '4624 type 3: adm.dkovac to DC01 from SQL02', { sev: 4 })
    .key('g2', '03-09 08:44:02', 'u.dkovac', 'sec.dc01', 'logon.interactive', '4624 type 2: dkovac console logon at WS-IT-02', { sev: 1, key: false })
  // E: staging and exfiltration
    .key('e0', '03-10 02:03:16.200', 'SQL02', 'edr', 'net.connect', 'SQL02 > FS01:445 as adm.dkovac', { sev: 3 })
    .key('e1', '03-10 02:03:17', 'FS01', 'sec.fs01', 'logon.network', '4624 type 3: adm.dkovac from SQL02 (first attacker access to FS01)', { sev: 4 })
    .key('e2', '03-10 02:09:48', 'FS01', 'mft.fs01', 'file.create', '$UsnJrnl: rclone.exe created in C:\\ProgramData\\Intel\\', { sev: 4 })
    .key('e3', null, 'FS01', 'mft.fs01', 'file.si_created', '$STANDARD_INFORMATION creation time of rclone.exe', { sev: 4, rawTime: '03-05 02:04:37',
      note: 'The $SI attribute is user-writable. It claims the file existed five days before the journal recorded its creation.' })
    .key('e4', '03-10 02:31:05', 'FS01', 'mft.fs01', 'file.create', '$UsnJrnl: fin_2025_q4.7z.001 to .044 written to D:\\Shares\\.tmp\\', { sev: 4, until: '03-10 02:58:40' })
    .key('e6', '03-10 03:02:18', 'DNS01', 'dns', 'dns.query', 'A? storage-eu.syncvault.example from FS01', { sev: 3 })
    .key('e5', '03-10 03:02:20', 'FW-EDGE', 'fw', 'net.flow', 'FS01 > 198.51.100.20:443, 41.7 GB outbound', { sev: 5, until: '03-10 12:14:31' })
    .key('e7', '03-12 04:40:09.515', 'FS01', 'edr', 'file.read', 'cmd: type C:\\Scripts\\archive-sync.ps1 (script embeds an AWS access key)', { sev: 4 })
    .key('e8', '03-12 04:52:31', 'AWS prod', 'cloudtrail', 'aws.sts', 'GetCallerIdentity with the svc-archive key from 203.0.113.77', { sev: 5 })
    .key('e9', '03-12 04:53:10', 's3://halcyon-archive', 'cloudtrail', 'aws.s3.list', 'ListObjectsV2 on halcyon-archive', { sev: 3 })
    .key('e10', '03-12 04:55:02', 's3://halcyon-archive', 'cloudtrail', 'aws.s3.get', 'GetObject x 18,204: customer manifests 2019 to 2025', { sev: 5, until: '03-12 06:20:47' })
  // F: destruction
    .key('f1', '03-13 23:38:50.660', 'BKP01', 'edr', 'sensor.tamper', 'EDR sensor service stopped by adm.dkovac (sc stop)', { sev: 5 })
    .key('f2', '03-13 23:52', 'BKP01', 'backup', 'backup.delete', 'Retention policy edited: every restore point for FS01 and SQL02 expired and purged', { sev: 5 })
    .key('f3', '03-14 00:10:44', 'svc.backup', 'sec.dc01', 'account.reset', '4724: svc.backup password reset by adm.dkovac', { sev: 3 })
    .key('f10', '03-14 02:41', 'u.dkovac', 'helpdesk', 'page', 'On-call page to dkovac: BKP01 heartbeat lost', { sev: 2 })
    .key('f11', '03-14 02:55:31', 'HQ doors', 'badge', 'badge', 'dkovac badge-in, server room', { sev: 3 })
    .key('f4', '03-14 03:12:05', 'FS01', 'sec.fs01', 'log.clear', '1102: Security log cleared by adm.dkovac', { sev: 5 })
    .key('f5', '03-14 03:26:40', 'DC01', 'sec.dc01', 'gpo.modify', '5136: GPO "Workstation Baseline" modified, scheduled task runs \\\\DC01\\SYSVOL\\...\\upd.exe', { sev: 5 })
    .key('f6', '03-14 03:31:12.090', 'FS01', 'edr', 'ransom.encrypt', 'upd.exe: mass rename to *.hlcn begins (about 41,000 files per minute)', { sev: 5 })
    .key('f7', '03-14 03:31:30.418', 'SQL02', 'edr', 'ransom.encrypt', 'upd.exe: database files encrypted after service stop', { sev: 5 })
    .key('f8', '03-14 03:33:02.700', 'WS-FIN-07', 'edr', 'ransom.encrypt', 'upd.exe: user profile encrypted', { sev: 4 })
    .key('f9', '03-14 03:36:15.250', 'WS-IT-02', 'edr', 'ransom.encrypt', 'upd.exe: user profile encrypted', { sev: 4 })
    .key('f12', '03-14 03:42', 'u.dkovac', 'interview', 'statement', 'dkovac: "I pulled BKP01\'s cable when I saw the console"', { sev: 2, u: 12 * M })
    .key('f13', '03-14 03:44:10', 'CORE-SW1', 'switch', 'net.link', 'Port Gi1/0/14 (BKP01) link down', { sev: 3 })
    .key('f14', '03-14 06:05', 'Helpdesk', 'helpdesk', 'ticket', 'Ticket 88231: "all finance files have a strange extension"', { sev: 3 })
    .key('f15', '03-14 08:00', 'Helpdesk', 'helpdesk', 'ir.engaged', 'Incident response retained; evidence preservation begins', { sev: 2 });

  // ---- relationships -------------------------------------------------------------------------
  b.cause('a1', 'a2', 'link in the mail').corr('a3', 'a2', 'same lookup').cause('a2', 'a4', 'credentials and session relayed').corr('a4', 'a5', 'same sign-in')
    .cause('a4', 'a6', 'stolen session').cause('a4', 'b1', 'stolen session reused 17 h later').cause('b0', 'b1', 'same connection').cause('b1', 'b2', 'VPN pool address')
    .cause('b2', 'b3', 'same logon session').cause('b3', 'b4', 'SPN list feeds the ticket requests')
    .before('b4', 'b5', 'the ticket must exist before it can be cracked').before('b5', 'c1', 'the password must be known before it is used')
    .cause('c1', 'c2', 'same logon').cause('c2', 'c3', 'child process').before('c4', 'c3', 'adm.dkovac credentials were in LSASS because of this session')
    .cause('c3', 'd1', 'dumped credentials').cause('d1', 'd3', 'same source host').cause('d3', 'e0', 'domain admin').cause('e0', 'e1', 'same connection')
    .cause('e1', 'e2', 'same logon session').before('e2', 'e3', 'a file\'s creation timestamp cannot precede its creation', { max: 2 * S })
    .cause('e2', 'e4', 'archives built for upload').cause('e4', 'e5', 'archives uploaded').corr('e6', 'e5', 'resolves the upload host')
    .before('e1', 'e7', 'requires access to FS01').cause('e7', 'e8', 'key read from the script').cause('e8', 'e9').cause('e9', 'e10')
    .cause('d3', 'f1', 'domain admin').cause('f1', 'f2').cause('f1', 'f10', 'heartbeat lost when the sensor stopped').cause('f10', 'f11', 'responding to the page')
    .cause('d3', 'f4', 'domain admin').cause('d3', 'f5', 'domain admin').cause('f5', 'f6', 'scheduled task').cause('f5', 'f7', 'scheduled task').cause('f5', 'f8', 'scheduled task')
    .cause('f5', 'f9', 'scheduled task').cause('f11', 'f13', 'cable pulled by hand').corr('f12', 'f13', 'statement matches link-down').cause('f6', 'f14').cause('f14', 'f15');

  // ---- provenance, confidence, clusters ------------------------------------------------------
  b.rests('b5', ['b4', 'c1'])
    .raise('b5', 'svc.sql password age and policy at the time of the ticket request', 'AD attributes pwdLastSet and the password policy in force', 'open')
    .raise('b5', 'Cracking artefacts on the actor\'s infrastructure', 'seizure or provider disclosure', 'unavailable')
    .raise('a4', 'Device fingerprint for the session from 203.0.113.77', 'Okta system log, debug context', 'requested')
    .raise('e5', 'Receiving-side confirmation of the upload', 'provider of 198.51.100.20, by legal process', 'open')
    .raise('e5', 'Flow records from the upstream router', 'ISP or core router export', 'open')
    .raise('d1', 'Network capture of the replication traffic from SQL02', 'none retained for that night', 'unavailable')
    .cluster('p1', 'Initial access', ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'], 'phish and session theft')
    .cluster('p2', 'Entry and discovery', ['b0', 'b1', 'b2', 'b3', 'b4', 'b5'], 'VPN, enumeration, Kerberoasting')
    .cluster('p3', 'Escalation', ['c4', 'c1', 'c2', 'c3', 'd1', 'd3'], 'service account to domain admin')
    .cluster('p4', 'Exfiltration', ['e0', 'e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'e8', 'e9', 'e10'], 'file server and cloud bucket')
    .cluster('p5', 'Destruction', ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8', 'f9'], 'backups, logs, ransomware');

  // ---- competing hypotheses ------------------------------------------------------------------
  b.hyp('H1', 'External actor via phished session', 'An outside actor stole mreyes\'s session through a proxy login page, then escalated through a service account to domain admin.', [
    ['a2', '+', 3, 'credential POST to a two-day-old domain'], ['a4', '+', 3, 'sign-in from an address never seen before'], ['a6', '+', 2, 'inbox rule hides security mail'],
    ['b1', '+', 3, 'VPN from the same foreign address'], ['b4', '+', 2, 'Kerberoasting from the stolen identity'], ['c3', '+', 2, 'explains how adm.dkovac was obtained'],
    ['e8', '+', 3, 'cloud access from the same foreign address'], ['g1', '+', 2, 'the real dkovac was not at a keyboard'], ['e5', '+', 1], ['d1', '+', 1], ['f11', '+', 1, 'consistent with responding to a page']])
    .hyp('H2', 'Malicious insider (dkovac)', 'The IT administrator used his own domain admin account to steal data and deploy ransomware.', [
      ['d1', '+', 3, 'his admin account performed the DCSync'], ['d3', '+', 2], ['f1', '+', 2, 'his account stopped the sensor'], ['f4', '+', 2, 'his account cleared the log'],
      ['f11', '+', 3, 'in the server room 36 minutes before encryption'], ['c4', '+', 1, 'he was on SQL02 the day before'],
      ['d2', '-', 2, 'badged out seven hours before the DCSync'], ['g1', '-', 3, 'his workstation was idle during the DCSync'], ['b1', '-', 2, 'entry came from a foreign address as another user'],
      ['f10', '-', 2, 'he was paged; that is why he came in'], ['f13', '-', 2, 'he disconnected the backup server'], ['c3', '-', 3, 'his credentials were dumped from memory']])
    .hyp('H3', 'Compromised MSP', 'The managed service provider\'s remote-support access was the way in.', [
      ['a1', '+', 2, 'phish imitates the MSP'], ['m1', '+', 2, 'MSP session 13 h before svc.sql was first used'], ['c4', '+', 1],
      ['m2', '-', 2, 'session closed, ticket-linked, nothing after'], ['b1', '-', 3, 'entry was mreyes over VPN'], ['b4', '-', 2, 'Kerberoasting ran as mreyes, days before the MSP session'], ['a4', '-', 2]]);

  // Further claims, so each hypothesis accounts for the evidence the walkthrough relies on.
  b.claim('H1', 'a1', '+', 2, 'lure sent from a lookalike domain')
    .claim('H1', 'e3', '+', 2, 'a forged file time is anti-forensics by someone hiding an arrival')
    .claim('H1', 'e2', '+', 1, 'exfiltration tool staged within minutes of first access')
    .claim('H1', 'e10', '+', 2, 'bulk download from the same foreign address')
    .claim('H1', 'f1', '+', 2, 'sensor stopped over a remote session')
    .claim('H1', 'f6', '+', 2, 'deployed by group policy from the stolen admin account')
    .claim('H2', 'f5', '+', 2, 'his account modified the group policy')
    .claim('H2', 'e8', '-', 2, 'cloud access came from the foreign address')
    .claim('H2', 'e3', '-', 1, 'an insider has no need to forge a file time on his own server')
    .claim('H3', 'c3', '-', 1, 'credentials were dumped a day after the MSP session ended')
    .claim('H3', 'e8', '-', 1, 'the foreign address is not an MSP address');

  // ---- narrative -----------------------------------------------------------------------------
  b.step('1. The call', 'At 06:05 a finance user reports files with a strange extension. By 08:00 incident response is retained. This view shows only what was known at 09:00 that morning: almost nothing.',
    ['03-14 02:00', '03-14 09:00'], ['f14', 'f15'], { asOf: '03-14 09:05', hyp: null })
    .step('2. Day one: it looks like an insider', 'By the next morning the EDR export, DC01 logs and badge records are in. One account, adm.dkovac, stopped the backup server\'s sensor, purged every restore point and pushed the ransomware by group policy. Its owner badged into the server room 36 minutes before encryption. Hypothesis H2 is ahead.',
      ['03-13 23:00', '03-14 04:15'], ['f1', 'f2', 'f3', 'f5', 'f6', 'f7', 'f11'], { asOf: '03-15 08:30', hyp: 'H2' })
    .step('3. The insider theory hits a wall', 'Five days earlier the same account performed a DCSync from SQL02 at 01:20. Kovac had badged out at 18:12 and his workstation shows no session or input from 18:20 until 08:41. Someone else was using his credentials.',
      ['03-08 17:00', '03-09 09:30'], ['d2', 'g1', 'd1', 'd3', 'g2'], { asOf: '03-15 16:00', hyp: 'H2', challenge: true })
    .step('4. How the credentials were taken', 'Kovac patched SQL02 on the afternoon of the 7th and left the session disconnected. Ten and a half hours later svc.sql logs on from a finance workstation, the SQL service spawns a shell, and LSASS is dumped. His credentials were in that memory.',
      ['03-07 13:30', '03-08 03:30'], ['c4', 'c1', 'c2', 'c3'], { hyp: 'H1' })
    .step('5. An event with no timestamp', 'Fourteen RC4 service tickets were requested as mreyes on the 6th. svc.sql is first misused on the 8th. Between them the password was cracked somewhere we will never see. The hollow marker is inferred: it has no timestamp of its own, only bounds from the events on either side.',
      ['03-05 20:00', '03-08 04:00'], ['b4', 'b5', 'c1'], { hyp: 'H1' })
    .step('6. The MSP coincidence', 'The phish imitated the MSP, and an MSP technician was on the jump host the day before the escalation. That session is ticket-linked, closed at 16:48, and nothing follows from it. The Kerberoasting ran as mreyes a day and a half earlier.',
      ['03-06 00:00', '03-08 04:00'], ['m1', 'm2', 'b4', 'c1'], { hyp: 'H3', challenge: true })
    .step('7. Patient zero', 'Monday 09:14: mail from a lookalike of the MSP domain. 09:21: a credential POST to a domain registered two days earlier. 74 seconds later Okta records a sign-in from a new device at 203.0.113.77, and the MFA push is approved by the real user. Eighteen minutes after that, an inbox rule starts hiding security mail.',
      ['03-03 09:05', '03-03 09:50'], ['a1', 'a3', 'a2', 'a4', 'a5', 'a6', 'a7'], { hyp: 'H1' })
    .step('8. Quiet entry', 'Seventeen hours later the stolen session opens a VPN tunnel with no MFA challenge. Turn off "Correct clocks" here: the firewall record of this connection jumps seven hours into the future and appears to follow the VPN session it caused.',
      ['03-04 02:05', '03-04 02:25'], ['b0', 'b1', 'b2', 'b3'], { hyp: 'H1' })
    .step('9. A file older than its own arrival', 'The update journal records rclone.exe being created on FS01 at 02:09:48 on the 10th. The file\'s own creation attribute says the 5th, five days before the attacker first reached the server. The contradiction is flagged automatically: the attribute was forged.',
      ['03-04 18:00', '03-10 04:00'], ['e1', 'e2', 'e3'], { hyp: 'H1' })
    .step('10. Forty-two gigabytes', 'Archives are staged for 27 minutes, then uploaded for nine hours. The firewall is the only witness to the volume, and it was the last source acquired and the one with the worst clock. FS01\'s own clock is 4 m 37 s fast, so uncorrected, the lookup of the upload host appears to happen before the archives are finished.',
      ['03-10 01:45', '03-10 13:00'], ['e0', 'e1', 'e4', 'e6', 'e5'], { hyp: 'H1' })
    .step('11. The second theft', 'A script on the file server embedded a cloud access key. Twelve minutes after it is read, the same foreign address is listing and downloading the archive bucket. This was not known until day six.',
      ['03-12 04:30', '03-12 06:40'], ['e7', 'e8', 'e9', 'e10'], { hyp: 'H1', view: '3d' })
    .step('12. Blinding the defenders', 'The hatched bands are evidence that does not exist: the stopped sensor on BKP01 and the cleared Security log on FS01. What the attacker did on FS01 between 21:58 and 03:12 can only be reconstructed from other sources.',
      ['03-13 21:00', '03-14 04:15'], ['f1', 'f2', 'f10', 'f11', 'f4', 'f5', 'f6', 'f13'], { hyp: 'H1', view: '3d' })
    .step('13. The whole picture', 'Eleven days from first click to encryption. H1 has no contradicting evidence; H2 is contradicted by six events. One more thing nobody reported: the amber band on PROXY01 on the 11th. No one declared that gap; it is flagged because the proxy is always busy at that hour. Leave the path here and explore.',
      ['03-02 12:00', '03-15 00:00'], ['a4', 'b1', 'c3', 'd1', 'e5', 'e10', 'f6'], { hyp: 'H1', view: '3d' });

  return b.build();
}
