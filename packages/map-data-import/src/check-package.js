import fs from 'node:fs';
import {cityIdentity} from './city-identity.js';
const required=["src/city-identity.js", "src/production-cards.js", "src/stage-injections.js", "src/city-plan.js", "scripts/city_design.py"];
for(const filename of required){
  const bytes=fs.readFileSync(new URL('../'+filename,import.meta.url));
  if(!bytes.length)throw Error('Empty release file '+filename);
  if(filename.endsWith('.js'))await import('./'+filename.slice(4));
}
if(typeof cityIdentity!=='function')throw Error('Missing city identity export');
