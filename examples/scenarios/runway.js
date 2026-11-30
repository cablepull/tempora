// FICTIONAL SCENARIO. "Port Ansel International", both operators, both flights and every person here
// are invented. Any resemblance to a real occurrence is unintended.
//
// A runway incursion in fog: a taxiing freighter crosses an active runway as an airliner is about to
// land. Four days of context (notices, a broken stop bar, rostering) lead into ninety seconds where
// the order of events matters to a tenth of a second. Built to exercise: zoom from days to
// milliseconds, recorders with no shared clock (a cockpit voice recorder aligned only by matching
// radio transmissions), sampled telemetry at 1 to 8 Hz, human evidence with minutes of uncertainty,
// and three hypotheses that are ALL partly right, because real investigations rarely find one cause.
import { Builder } from './kit.js';

const S = 1e6, M = 6e7;

export function build(seed = 23, scale = 1) {
  const b = new Builder({ id: 'runway', year: 2026, title: 'Port Ansel runway incursion: 12 metres',
    blurb: 'Fictional aviation occurrence. 17 recorders and records with no common clock, from 8 Hz flight data to witness memory, and three hypotheses that are all partly right.' }, seed);

  b.src('atc', 'ATC voice recorder', 'recorder', { u: 0.05 * S, artifact: 'tower recorder, channels 3 and 7', learned: '01-18 09:00', note: 'GPS-disciplined clock.' })
    .src('smr', 'Surface movement radar', 'surveillance', { off: 0.8 * S, g: S, artifact: 'surface radar track export', learned: '01-18 10:00', note: 'Track output lags by a known 0.8 s processing delay.' })
    .src('adsb', 'ADS-B positions', 'surveillance', { u: 0.2 * S, artifact: 'ADS-B receiver network export', learned: '01-18 10:00' })
    .src('fdr.crv', 'CRV318 flight data recorder', 'recorder', { g: 0.125 * S, artifact: 'CRV318 FDR download', learned: '01-19 14:00', note: '8 Hz, GPS time recorded as a parameter.' })
    .src('cvr.crv', 'CRV318 cockpit voice recorder', 'recorder', { off: -2.1 * S, u: 0.3 * S, artifact: 'CRV318 CVR transcript', learned: '01-20 11:00', note: 'No UTC reference. Aligned by matching five radio transmissions to the ATC recorder; residual 0.3 s.' })
    .src('fdr.lmc', 'LMC72 flight data recorder', 'recorder', { off: 1.9 * S, g: 0.25 * S, u: 0.1 * S, artifact: 'LMC72 FDR download', learned: '01-19 16:00', note: '4 Hz. Time base follows the captain\'s clock, 1.9 s fast.' })
    .src('cvr.lmc', 'LMC72 cockpit voice recorder', 'recorder', { off: -6.4 * S, u: 0.3 * S, artifact: 'LMC72 CVR transcript', learned: '01-20 15:00', note: 'No UTC reference. Aligned by matching seven radio transmissions to the ATC recorder; residual 0.3 s.' })
    .src('asmgcs', 'Surface safety-net log', 'airfield', { artifact: 'surface guidance system event log', learned: '01-18 12:00' })
    .src('lights', 'Airfield lighting control log', 'airfield', { off: 41 * S, u: 1 * S, artifact: 'lighting controller event log', learned: '01-18 15:00', note: 'Controller clock unsynchronised, 41 s fast against the surface radar.' })
    .src('phone', 'Tower telephone log', 'airfield', { off: 3 * S, g: S, artifact: 'voice switch call records', learned: '01-18 12:00', note: 'Voice switch clock 3 s fast against the ATC recorder.' })
    .src('towerlog', 'Tower watch log', 'human', { g: 60 * S, u: 2 * M, artifact: 'handwritten watch log (scanned)', learned: '01-18 08:00' })
    .src('wx', 'Weather reports', 'record', { g: 60 * S, artifact: 'aerodrome weather archive', learned: '01-18 08:00' })
    .src('notice', 'Notices to crews', 'record', { g: 60 * S, artifact: 'notice office archive', learned: '01-18 08:00' })
    .src('maint', 'Maintenance work orders', 'record', { g: 60 * S, u: 5 * M, artifact: 'airfield maintenance system', learned: '01-19 10:00' })
    .src('roster', 'Controller roster', 'record', { g: 60 * S, artifact: 'rostering system export', learned: '01-19 10:00' })
    .src('witness', 'Witness statements', 'human', { u: 5 * M, artifact: 'interview notes', learned: '01-19 13:00' })
    .src('analyst', 'Analyst reasoning', 'inference', { artifact: 'none (inferred)' });

  for (const id of ['CRV318 (landing airliner)', 'LMC72 (taxiing freighter)']) b.ent(id, 'aircraft', '1 aircraft involved');
  for (const id of ['CRV318 crew', 'LMC72 captain', 'LMC72 first officer', 'Tower/ground controller', 'Approach controller', 'Tower supervisor', 'Follow-me driver']) b.ent(id, 'person', '2 people');
  for (const id of ['Runway 27L', 'Taxiway D / holding point D2', 'Stop bar D2', 'Surface safety net', 'Tower positions']) b.ent(id, 'airfield', '3 airfield and tower');
  for (const id of ['Weather', 'Notice office', 'Airfield maintenance']) b.ent(id, 'organisation', '4 organisation and environment');
  const others = ['HLX204', 'NRD88', 'CRV455', 'TQA19', 'LMC40', 'VEX731'];
  for (const id of others) b.ent(id, 'aircraft', '5 other traffic');

  b.gap('adsb', 'LMC72 (taxiing freighter)', '01-17 21:39:20', '01-17 21:41:05', 'Transponder in standby while taxiing (crew omission); no ADS-B from LMC72 in this window.', 'offline');

  // ---- telemetry and background ----
  const k = scale, T0 = '01-17 20:45', T1 = '01-17 22:15';
  for (const id of others) {
    b.series(id, 'adsb', 'position', T0, T1, S / k, (t, n) => `position report ${n}`, { jitter: 0.1 * S });
  }
  b.series('CRV318 (landing airliner)', 'adsb', 'position', '01-17 21:20', '01-17 22:05', S / k, (t, n) => `position report ${n}`, { jitter: 0.1 * S })
    .series('LMC72 (taxiing freighter)', 'adsb', 'position', '01-17 21:36', '01-17 22:05', S / k, (t, n) => `position report ${n}`, { jitter: 0.1 * S })
    .series('CRV318 (landing airliner)', 'fdr.crv', 'fdr.sample', '01-17 21:36', '01-17 21:47', 0.125 * S / k, () => 'frame: radio altitude, thrust lever angle, pitch')
    .series('LMC72 (taxiing freighter)', 'fdr.lmc', 'fdr.sample', '01-17 21:32', '01-17 21:50', 0.25 * S / k, () => 'frame: ground speed, heading, brake pressure')
    .series('Taxiway D / holding point D2', 'smr', 'track', '01-17 21:40', '01-17 21:46', S / k, () => 'surface track update near D')
    .series('Runway 27L', 'smr', 'track', T0, T1, 2 * S / k, () => 'runway occupancy scan')
    .series('Weather', 'wx', 'report', '01-14 00:20', '01-18 12:00', 30 * M, (t) => (t > b.t('01-17 19:50') && t < b.t('01-18 03:00') ? 'visibility 500 to 700 m, fog' : 'visibility 6 km or more'))
    .noise('Tower/ground controller', 'atc', [['radio.tx', 'Transmission to {x}', others]], '01-17 19:00', '01-17 23:00', { perHour: 85 * k, diurnal: 1 })
    .noise('Approach controller', 'atc', [['radio.tx', 'Transmission to {x}', others]], '01-17 19:00', '01-17 23:00', { perHour: 60 * k, diurnal: 1 })
    .noise('Tower positions', 'phone', [['call', 'Landline call: {x}', ['approach', 'apron control', 'fire station', 'airfield ops']]], '01-17 12:00', '01-18 02:00', { perHour: 9 * k, diurnal: 1 })
    .noise('Surface safety net', 'asmgcs', [['alert', 'Stage 1 alert: vehicle {x} near runway strip', ['OPS4', 'MX2', 'MX7', 'SWEEP1']]], '01-17 14:00', '01-17 20:14', { perHour: 7 * k, diurnal: 1 })
    .noise('Stop bar D2', 'lights', [['lamp.status', 'Circuit D2 poll: {x}', ['no load current', 'no load current', 'insulation low']]], '01-16 11:05', '01-18 10:00', { perHour: 12 * k, diurnal: 1 })
    .noise('Notice office', 'notice', [['notice', 'Notice issued: {x}', ['crane near threshold 09R', 'apron stand 14 closed', 'bird activity', 'taxiway C centreline lights']]], '01-13 00:00', '01-18 12:00', { perHour: 0.25 * k, diurnal: 0.3 })
    .noise('Airfield maintenance', 'maint', [['workorder', 'Work order: {x}', ['replace edge light', 'sign illumination', 'pavement inspection', 'drain clearance']]], '01-13 00:00', '01-18 12:00', { perHour: 0.4 * k, diurnal: 0.2 });

  // ---- four days of context ----
  b.key('n1', '01-14 09:00', 'Notice office', 'notice', 'notice', 'Notice: taxiway C closed between C3 and C5; freighters to route via D', { sev: 2, key: true })
    .key('w1', '01-16 11:05', 'Stop bar D2', 'maint', 'workorder', 'Work order: stop bar D2 lamp circuit fault, no light output', { sev: 4 })
    .key('w2', '01-16 11:40', 'Airfield maintenance', 'maint', 'workorder', 'Repair scheduled for 18 January (cable part on order)', { sev: 3 })
    .key('n2', '01-16 16:20', 'Notice office', 'notice', 'notice', 'Notice: stop bar D2 unserviceable', { sev: 3 })
    .key('r1', '01-17 13:00', 'Tower/ground controller', 'roster', 'roster', 'Controller begins a sixth consecutive shift (overtime, covering sickness)', { sev: 3 })
    .key('k1', '01-17 20:15', 'Surface safety net', 'towerlog', 'config', 'Watch log: safety-net audio alert muted "due to nuisance alerts from maintenance vehicles"', { sev: 5 })
    .key('k2', '01-17 21:02', 'Tower positions', 'towerlog', 'config', 'Watch log: tower and ground positions combined, one controller (staffing)', { sev: 4 })
    .key('x1', '01-17 21:20', 'Weather', 'wx', 'report', 'Visibility 600 m in fog', { sev: 3 })
    .key('k3', '01-17 21:25', 'Tower positions', 'towerlog', 'config', 'Watch log: low-visibility procedures in force', { sev: 3 })
    .key('l1', '01-17 21:25:10', 'Stop bar D2', 'lights', 'lamp.command', 'Stop bar D2 commanded ON; controller panel shows it lit', { sev: 3 })
    .key('l2', '01-17 21:25:11', 'Stop bar D2', 'lights', 'lamp.status', 'Stop bar D2 feedback: lamp circuit fault, no light output (feedback is not shown on the panel)', { sev: 5 })
  // ---- the sequence ----
    .key('t1', '01-17 21:38:10.200', 'LMC72 captain', 'atc', 'radio.tx', 'LMC72: "request taxi"', { sev: 1, key: true })
    .key('t2', '01-17 21:38:24.600', 'Tower/ground controller', 'atc', 'radio.tx', 'Controller: "LMC72 taxi via B, D, hold short runway 27L at D2"', { sev: 3 })
    .key('t3', '01-17 21:38:31.900', 'LMC72 first officer', 'atc', 'radio.tx', 'LMC72 readback: "via B, D, runway 27L, LMC72" (omits "hold short")', { sev: 4 })
    .key('t4', '01-17 21:38:36', 'Tower/ground controller', 'analyst', 'omission', 'Incomplete readback not challenged', { sev: 4, inferred: true, conf: 0.9, u: 3 * S, basis: 'Absence on the ATC recording: the next transmission on the frequency, 5 s later, is to another aircraft.' })
    .key('a1', '01-17 21:41:15.300', 'Tower/ground controller', 'atc', 'radio.tx', 'Controller: "CRV318 cleared to land 27L, wind calm"', { sev: 3 })
    .key('c1', '01-17 21:42:40.100', 'LMC72 first officer', 'cvr.lmc', 'cockpit', 'FO: "Is that D2? I don\'t see a stop bar."', { sev: 4 })
    .key('c2', '01-17 21:42:43.500', 'LMC72 captain', 'cvr.lmc', 'cockpit', 'Captain: "It\'s out of service, there was a notice. Continue."', { sev: 5 })
    .key('p0', '01-17 21:42:38', 'Taxiway D / holding point D2', 'smr', 'track', 'LMC72 track 60 m before holding point D2, 9 kt', { sev: 2, key: true })
    .key('ph', '01-17 21:42:48', 'Tower/ground controller', 'phone', 'call', 'Controller on landline with approach (release coordination)', { sev: 4, until: '01-17 21:43:09' })
    .key('p1', '01-17 21:42:58', 'Taxiway D / holding point D2', 'smr', 'track', 'LMC72 crosses holding point D2', { sev: 5 })
    .key('s1', '01-17 21:43:01.250', 'Surface safety net', 'asmgcs', 'alert', 'Runway incursion alert displayed (visual only; audio muted)', { sev: 5 })
    .key('p2', '01-17 21:43:05', 'Runway 27L', 'smr', 'track', 'LMC72 enters runway 27L', { sev: 5 })
    .key('f1', '01-17 21:43:06.500', 'CRV318 (landing airliner)', 'fdr.crv', 'fdr.sample', 'CRV318 radio altitude 110 ft, 0.6 nm from D', { sev: 3 })
    .key('v1', '01-17 21:43:08.900', 'CRV318 crew', 'cvr.crv', 'cockpit', 'CRV318 FO: "Traffic on the runway!"', { sev: 5 })
    .key('f2', '01-17 21:43:09.625', 'CRV318 (landing airliner)', 'fdr.crv', 'fdr.sample', 'CRV318 thrust levers to go-around, radio altitude 72 ft', { sev: 5 })
    .key('a2', '01-17 21:43:10.100', 'Tower/ground controller', 'atc', 'radio.tx', 'Controller: "CRV318 go around, I say again go around"', { sev: 5 })
    .key('f3', '01-17 21:43:11.375', 'CRV318 (landing airliner)', 'fdr.crv', 'fdr.sample', 'CRV318 minimum radio altitude 58 ft', { sev: 5 })
    .key('f4', '01-17 21:43:13.000', 'CRV318 (landing airliner)', 'fdr.crv', 'fdr.sample', 'CRV318 passes over taxiway D at 95 ft; freighter tail height 55 ft: about 12 m clear', { sev: 5 })
    .key('g1', '01-17 21:43:07.500', 'LMC72 (taxiing freighter)', 'fdr.lmc', 'fdr.sample', 'LMC72 ground speed 11 kt on the runway, no braking', { sev: 3 })
    .key('p3', '01-17 21:43:27', 'Runway 27L', 'smr', 'track', 'LMC72 clear of runway 27L on the far side', { sev: 3 })
    .key('a3', '01-17 21:43:41.800', 'Tower/ground controller', 'atc', 'radio.tx', 'Controller: "LMC72 hold position"', { sev: 2, key: true })
    .key('k4', '01-17 21:47', 'Tower supervisor', 'towerlog', 'report', 'Watch log: supervisor informed; occurrence report started', { sev: 2, key: true })
    .key('q1', '01-17 21:44', 'Follow-me driver', 'witness', 'statement', 'Driver: "about quarter to ten the cargo jet rolled past where the red lights should be without slowing"', { sev: 2, key: true })
    .key('q2', '01-17 21:43', 'Tower/ground controller', 'witness', 'statement', 'Controller: "my panel showed D2 lit. I had no reason to look at D."', { sev: 3 })
    .key('q3', '01-17 21:43', 'LMC72 captain', 'witness', 'statement', 'Captain: "I understood we were cleared to the runway. No lights, no marshaller, nothing said stop."', { sev: 3 });

  b.cause('n1', 't2', 'routing via D').cause('w1', 'n2').cause('w1', 'w2').cause('w1', 'l2', 'same fault').cause('k3', 'l1', 'procedure commands stop bars on')
    .corr('l1', 'l2', 'command and feedback disagree').cause('l1', 'q2', 'panel shows commanded state').cause('t1', 't2').cause('t2', 't3').before('t3', 't4', 'the readback precedes the missed challenge')
    .cause('t3', 'c2', 'crew belief: cleared onto the runway').cause('n2', 'c2', 'notice explains the dark stop bar').cause('p0', 'c1', 'approaching D2').cause('c1', 'c2').cause('c2', 'p1')
    .cause('l2', 'c1', 'no lights to see').cause('p1', 's1', 'safety net trigger').cause('k1', 's1', 'audio muted').cause('p1', 'p2').cause('p2', 'v1', 'crew sees the freighter').cause('v1', 'f2', 'crew decision')
    .before('f2', 'a2', 'the crew had already acted when the instruction came').cause('s1', 'a2', 'controller sees the visual alert after the call').cause('ph', 'a2', 'attention on the landline until 21:43:09')
    .cause('f2', 'f3').cause('f3', 'f4').cause('p2', 'p3').corr('g1', 'p2', 'same moment').cause('a2', 'a3').cause('a3', 'k4').cause('k2', 'ph', 'one controller doing two jobs').cause('r1', 't4', 'fatigue (contributing)');

  b.rests('t4', ['t3'])
    .raise('t4', 'Controller\'s own account of the readback', 'follow-up interview', 'requested')
    .raise('q2', 'Screen recording of the lighting panel at 21:25', 'tower display recorder, if fitted', 'open')
    .raise('c2', 'Whether the crew had read the stop-bar notice before taxi', 'briefing package and crew interview', 'open')
    .cluster('r1', 'Clearance and readback', ['t1', 't2', 't3', 't4'], 'four minutes before')
    .cluster('r2', 'Final thirty seconds', ['c1', 'c2', 'p1', 's1', 'p2', 'g1', 'f1', 'v1', 'f2', 'a2', 'f3', 'f4', 'p3'], 'crossing to go-around')
    .cluster('r3', 'Latent conditions', ['n1', 'w1', 'w2', 'n2', 'r1', 'k1', 'k2', 'l1', 'l2'], 'days and hours before');

  b.hyp('H1', 'Flight crew error', 'The freighter crew crossed a holding point without a clearance.', [
    ['t3', '+', 3, 'readback dropped the limit of the clearance'], ['c2', '+', 3, 'captain rationalised the missing stop bar'], ['p1', '+', 2], ['g1', '+', 1, 'no braking'],
    ['t4', '-', 2, 'the error was never caught'], ['l2', '-', 2, 'the stop bar gave no warning'], ['c1', '-', 1, 'the FO did query it']])
    .hyp('H2', 'Controller error', 'The controller failed to correct the readback and was not monitoring the runway.', [
      ['t4', '+', 3], ['ph', '+', 3, 'on the landline as the freighter crossed'], ['a2', '+', 2, 'go-around instruction came after the crew had acted'], ['a1', '+', 1],
      ['k2', '-', 2, 'one person was doing two jobs'], ['q2', '-', 2, 'the panel showed the stop bar lit'], ['k1', '-', 2, 'the audio alert was muted before the shift'], ['r1', '-', 1]])
    .hyp('H3', 'Systemic and airfield factors', 'A failed barrier, a panel that hid the failure, a muted alert and thin staffing removed every defence at once.', [
      ['w1', '+', 3, 'stop bar dark for 34 hours'], ['w2', '+', 1], ['l2', '+', 3, 'fault feedback not shown to the controller'], ['k1', '+', 3], ['k2', '+', 2], ['r1', '+', 2], ['n1', '+', 1, 'rerouting put freighters on D'], ['n2', '+', 1],
      ['t3', '-', 2, 'a complete readback would still have prevented it'], ['c2', '-', 2]]);

  b.claim('H3', 'q2', '+', 2, 'the panel told the controller the stop bar was lit')
    .claim('H3', 'q3', '+', 1, 'nothing on the taxiway told the crew to stop')
    .claim('H3', 's1', '+', 2, 'the alert was raised and nobody heard it')
    .claim('H3', 'l1', '+', 1, 'command state shown instead of lamp state')
    .claim('H1', 'q3', '+', 1, 'the captain believed the runway was cleared')
    .claim('H1', 'q1', '+', 1, 'no slowing at the holding point')
    .claim('H2', 's1', '+', 1, 'the visual alert was on screen for nine seconds before the call');

  b.step('1. Twelve metres', 'An airliner on short final goes around over a freighter that is crossing the runway. Start with the last ninety seconds as the surface radar saw them: this is all investigators had the next morning.',
    ['01-17 21:42:20', '01-17 21:43:50'], ['p1', 'p2', 'p3'], { asOf: '01-18 10:30', hyp: null })
    .step('2. Who acted first', 'Flight data arrived two days later: the airliner descended to 58 feet. The crew called the traffic at 21:43:08.9 and the thrust levers moved at 21:43:09.6. The controller\'s go-around instruction begins at 21:43:10.1. Half a second separates them, which is more than the combined clock uncertainty of the two recorders. The crew saved it.',
      ['01-17 21:43:04', '01-17 21:43:15'], ['p2', 'v1', 'f2', 'a2', 'f3', 'f4'], { hyp: 'H2' })
    .step('3. A recorder with no clock', 'Cockpit voice recorders carry no time of day. Each was aligned by matching radio transmissions against the tower recording. Turn off "Correct clocks" and the freighter\'s first officer asks about the stop bar before the radar puts the aircraft anywhere near it.',
      ['01-17 21:42:25', '01-17 21:43:02'], ['p0', 'c1', 'c2', 'p1'], { hyp: 'H1', challenge: true })
    .step('4. Three words missing', 'Four minutes earlier the clearance was "hold short". The readback left that out. The hollow marker is an absence: nothing on the recording shows the readback being challenged.',
      ['01-17 21:38:00', '01-17 21:38:50'], ['t1', 't2', 't3', 't4'], { hyp: 'H1', challenge: true })
    .step('5. Where the controller was looking', 'From 21:42:48 to 21:43:09 the controller is on the landline with approach. The safety net raised a visual alert at 21:43:01, but its audio had been muted at 20:15, and tower and ground had been combined at one position since 21:02.',
      ['01-17 20:00', '01-17 21:44'], ['k1', 'k2', 'ph', 's1', 'a2'], { hyp: 'H2', challenge: true })
    .step('6. A light that was on and dark', 'When low-visibility procedures began, stop bar D2 was commanded on and the controller\'s panel showed it lit. One second later the lighting controller logged that the circuit carried no current. That feedback goes to maintenance, not to the tower.',
      ['01-17 21:24:30', '01-17 21:26:00'], ['k3', 'l1', 'l2'], { hyp: 'H3' })
    .step('7. Thirty-four hours', 'Zoom out four days. The stop bar failed on the 16th, a repair was scheduled for the 18th, a notice told crews it was unserviceable, and another notice routed freighters onto taxiway D. The controller was on a sixth consecutive shift.',
      ['01-14 00:00', '01-18 06:00'], ['n1', 'w1', 'w2', 'n2', 'r1', 'k1', 'k2'], { hyp: 'H3', view: '3d' })
    .step('8. What people remember', 'Witness statements are wide bars: minutes of uncertainty against recorders that resolve an eighth of a second. They are still evidence. The captain and the controller each describe a system that told them everything was normal.',
      ['01-17 21:36', '01-17 21:50'], ['q1', 'q2', 'q3'], { hyp: 'H3' })
    .step('9. No single cause', 'Select each hypothesis in turn. All three have strong support and all three are contradicted. A crew error, an uncorrected readback and four missing defences each had to be present. Explore from here.',
      ['01-17 21:20', '01-17 21:46'], ['t3', 't4', 'l2', 'c2', 'p1', 'f2', 'f4'], { hyp: 'H3', view: '3d', challenge: true });

  return b.build();
}
