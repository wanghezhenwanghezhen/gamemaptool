// Assemble stage-specific evidence for each building. Material intent is actionable only with an explicit surface binding.
const stages = ['parcel','white','detail','style','landscape','assembly','post'];
const fieldStages = {
  footprint:['parcel','white','landscape','assembly'], orientation:['white','detail','assembly'], openingSize:['detail','assembly'], doorWidth:['detail','landscape','assembly'],
  windowFrameMaterial:['detail','style','post'], windowGlass:['detail','style','post'], thresholdLevel:['detail','landscape','assembly'],
  program:['parcel','detail'], housingType:['parcel','white'], access:['white','landscape','assembly'], spacing:['white','detail','landscape','assembly'],
  prototypeForm:['white','detail'], prototypeParts:['detail','style'], moduleType:['white','detail'], moduleDimensions:['white','detail'],
  repeatPattern:['white','detail','assembly'], repeatParameters:['white','detail'], zones:['parcel','landscape','assembly'],
  paths:['white','landscape','assembly'], elements:['landscape','assembly'], use:['parcel','detail'], entrance:['white','detail','landscape','assembly'], frontage:['white','detail','assembly'],
  adjacent:['white','detail','landscape','assembly'], position:['white','landscape','assembly'], base:['white','landscape','assembly'], height:['white','detail'], width:['white','detail'], depth:['white','detail'], roofForm:['white','detail'],
  setback:['white','landscape','assembly'], facadeBays:['detail'], facadeDetail:['detail','style'],
  materials:['detail','style','post'], materialIntent:['detail','style','post'], palette:['style','post'],
  groundLevel:['white','landscape','assembly'], waterLevel:['landscape','assembly'], visibility:['assembly','post']
};
function classify(fact) {
  if (fact.kind==='design') return 'design';
  if (fact.kind==='constraint') return 'constraint';
  if (fact.status==='confirmed'||fact.status==='observed') return 'fact';
  if (fact.kind==='constraint'||fact.strength==='required') return 'constraint';
  if (fact.status==='design'||fact.kind==='design') return 'design';
  return 'proposal';
}
export function stageInjections(entity, facts, binding, revision, context={}) {
  const out=Object.fromEntries(stages.map(s=>[s,{fact:[],constraint:[],design:[],proposal:[]}]));
  const seen=new Set();
  const all=[...facts,...(entity.plotFacts??[]).map(f=>({...f,scope:'shared-context'})),...(binding.designValues??[]).map(f=>({...f,kind:'design'}))];
  for(const [field,value] of Object.entries(entity.requirements??context.requirements??{}))
    all.push({field:({heightM:'height',setbackM:'setback'})[field]??field,value,unit:field.endsWith('M')?'m':null,scope:'work-order',source:'work-order',kind:'constraint'});
  const libraryFields={
    'shop-profile':{program:'program'}, prototype:{form:'prototypeForm',parts:'prototypeParts'},
    module:{moduleType:'moduleType',dimensions:'moduleDimensions'}, arrangement:{pattern:'repeatPattern',parameters:'repeatParameters'},
    'residential-profile':{housingType:'housingType',access:'access',spacing:'spacing'},
    'landscape-program':{zones:'zones',paths:'paths'},'landscape-preset':{elements:'elements',spacing:'spacing'}
  };
  for(const resource of context.designSources??[]){
    if(!resource.sha256 || !resource.data) continue;
    for(const [key,field] of Object.entries(libraryFields[resource.kind]??{})){
      const value=resource.data[key];
      if(value==null) continue;
      all.push({field,value,scope:entity.id,unit:resource.data.units?.[key]??null,kind:'design',
        source:resource.kind+'/'+resource.id+'@'+resource.version+'#'+resource.sha256});
    }
  }
  const parcelId=entity.parcelId??entity.id;
  for(const [side,neighbors] of Object.entries(context.neighbors??{})) {
    if(neighbors?.length) all.push({field:'adjacent',value:{side,neighbors},scope:'shared-context',source:'map-context/'+parcelId,status:'observed'});
  }
  for(const m of entity.members??[]) {
    if(!m.rect) continue;
    const [x,z,width,depth]=m.rect;
    for(const [field,value] of Object.entries({width,depth,position:[x,z],base:m.base,height:m.height})){
      if(value!=null)all.push({field,value,scope:m.id,unit:(['base','height'].includes(field)?context.verticalUnit:context.horizontalUnit)??(['base','height'].includes(field)?'axis-vertical':'axis-horizontal'),status:'design',source:m.basis??'design geometry'});
    }
  }
  for (const fact of all) {
    if (!fact || typeof fact.field!=='string' || fact.value==null) continue;
    const row={field:fact.field,value:fact.value,unit:fact.unit??null,scope:fact.scope??entity.id,
      source:fact.url??fact.source??entity.sourceRef??null,revision};
    const kind=classify(fact),key=JSON.stringify([kind,row]);
    if(seen.has(key)) continue;
    seen.add(key);
    for (const stage of fieldStages[row.field]??['parcel'])out[stage][kind].push(row);
  }
  const surfaces=(binding.surfaces??[]).map(item=>{
    if(!item.partId||!item.surfaceId||!item.role||!item.target||!item.materialIntent||!item.source)throw Error('Surface requires explicit identity, geometry selector, intent and provenance');
    return {...item,entityId:entity.id};
  });
  const alignment=[];
  const keyScope=x=>['whole-building','work-order',entity.id].includes(x)?entity.id:x;
  const numeric=(row)=>{
    const scale={m:1,cm:.01,mm:.001,'axis-vertical':context.verticalUnit==='m'?1:null,'axis-horizontal':context.horizontalUnit==='m'?1:null}[row.unit];
    return scale!=null && Number.isFinite(Number(row.value)) ? Number(row.value)*scale : null;
  };
  for (const [stage,sets] of Object.entries(out)){
    for(const design of sets.design)for(const evidence of [...sets.fact,...sets.constraint]){
      if(design.field!==evidence.field || keyScope(design.scope)!==keyScope(evidence.scope))continue;
      const x=numeric(design),y=numeric(evidence);
      const equal=x!=null && y!=null ? Math.abs(x-y)<1e-5 : JSON.stringify([design.value,design.unit])===JSON.stringify([evidence.value,evidence.unit]);
      if(equal)continue;
      const decision=(binding.alignmentDecisions??[]).find(d=>d.field===design.field && d.scope===keyScope(design.scope) && d.revision===revision && ['design','fact'].includes(d.selected) && d.actor && d.reason &&
        JSON.stringify(d.fact)===JSON.stringify(evidence.value) && JSON.stringify(d.design)===JSON.stringify(design.value));
      alignment.push({stage,field:design.field,scope:keyScope(design.scope),fact:evidence,design,status:!decision?'needs-review':decision.selected==='design'?'resolved':'needs-regeneration',effective:decision?.selected==='design'?design:decision?.selected==='fact'?evidence:null,decision:decision??null});
    }
  }
  const sourceSha256=binding.sourceSha256;
  if(sourceSha256!=null && (typeof sourceSha256!=='string'||!/^[a-f0-9]{64}$/.test(sourceSha256)))throw Error('Invalid native source fingerprint');
  return {schema:'building-injection/1',...(sourceSha256?{sourceSha256}:{}),entityId:entity.id,revision,stages:out,surfaces,alignment};
}
