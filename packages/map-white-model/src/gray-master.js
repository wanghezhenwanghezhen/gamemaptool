import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

export function grayMaster(options) {
  for (const key of Object.keys(options)) {
    if (!['source','sheet','out','geometryStyle','entity'].includes(key)) throw Error('Unknown gray option '+key);
  }
  for (const key of ['source','sheet','out']) if (!options[key]) throw Error('Missing --'+key);
  const script=fileURLToPath(new URL('../scripts/gray-master.py',import.meta.url));
  const args=['--background','--factory-startup','--disable-autoexec','--python-exit-code','2',
    '--python',script,'--','--source',path.resolve(options.source),'--sheet',path.resolve(options.sheet),'--out',path.resolve(options.out)];
  if(options.geometryStyle)args.push('--geometry-style',path.resolve(options.geometryStyle));
  if(options.entity)args.push('--entity',options.entity);
  const result=spawnSync(process.env.BLENDER_BIN||'blender',args,{stdio:'inherit',windowsHide:true});
  if(result.error)throw result.error;
  if(result.status!==0)throw Error('Blender gray export failed ('+result.status+')');
  return JSON.parse(fs.readFileSync(path.join(options.out,'manifest.json'),'utf8'));
}
