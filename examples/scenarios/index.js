// Scenario registry. Each build(seed, scale) returns a dataset; scale multiplies background volume.
import { build as intrusion } from './intrusion.js';
import { build as supplychain } from './supplychain.js';
import { build as runway } from './runway.js';
import { build as gaps } from './gaps.js';

export const scenarios = [
  { id: 'intrusion', name: 'Enterprise intrusion: Halcyon Freight', build: intrusion },
  { id: 'supplychain', name: 'Supply chain: libquill 4.2.0', build: supplychain },
  { id: 'runway', name: 'Aviation: Port Ansel runway incursion', build: runway },
  { id: 'gaps', name: 'Evidence gaps: Orrery Labs cloud breach', build: gaps },
];
