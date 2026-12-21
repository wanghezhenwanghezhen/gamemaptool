// Evidence gates for review. Scores never grant permission to edit a mesh.
export function assessGroup(expected,views){
  if(!Array.isArray(expected)||!expected.length||new Set(expected).size!==expected.length)throw Error('Require unique IDs');
  const good=new Map(),failed=[];
  for(const v of views){
    if(!v.camera||!v.assetHash||!v.frameHash||v.depthVerified!==true||v.matchesRole!==true||
      v.descriptionAgrees!==true||!Array.isArray(v.visibleIds)||!v.visibleIds.length){
      failed.push(v.camera);continue;
    }
    const visible=new Set(v.visibleIds);
    if(v.assetHash!==views[0].assetHash||[...visible].some(i=>!expected.includes(i))){
      failed.push(v.camera);continue;
    }
    if(![...good.values()].some(a=>a.frameHash===v.frameHash))good.set(v.camera,v);
  }
  const reviewable=expected.filter(id=>[...good.values()].filter(v=>v.visibleIds.includes(id)).length>=2);
  return {reviewable,needMoreViews:expected.filter(id=>!reviewable.includes(id)),failed,authorized:false};
}
export function evidenceLevel(record){
  const requirements=[['source','scope','exclusions'],['formula','range','unit','parameters'],
    ['before','after','measuredChange','protected','restored'],['holdout','shape','width','orientation','counterexample','blindReview'],
    ['independentReview','artApproval','published','subsequentUse']];
  let level=-1;
  for(const gate of requirements){
    const missing=gate.filter(k=>typeof record[k]!=='string'||!record[k].trim());
    if(missing.length)return {level:level<0?'unrated':'G'+level,missing};
    level++;
  }
  return {level:'G4',missing:[]};
}
