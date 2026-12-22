export const colors={facade:'#e5c394',housing:'#b68062',shop:'#dfbf8c',hall:'#ead3ab',tower:'#bca494',porch:'#c19671',
  roof:'#717d7e',wingRoof:'#849391',shopRoof:'#c56b4f',canopy:'#397a73',fascia:'#f3d9ad',entryTrim:'#926032',
  cap:'#435451',ridge:'#ceb588',window:'#394f51',glass:'#719e9e',steps:'#b9ab91',paving:'#cfc3a9',
  road:'#777d78',marking:'#fff2c8',green:'#7c9960',greenDark:'#5e8054',bark:'#836e4f',site:'#918d78'};
export const identities={facade:'stone',housing:'red',shop:'wood',hall:'white',tower:'stone',porch:'wood',roof:'slate',wingRoof:'green',shopRoof:'red',canopy:'green',fascia:'white',entryTrim:'wood',cap:'charcoal',ridge:'gold',window:'charcoal',glass:'blueglass',steps:'stone',paving:'stone',road:'slate'};

export function materialPreset(role) {
  if(!Object.hasOwn(colors,role))return null;
  return {color:colors[role],identityFamily:identities[role]??null,roughness:role==='glass'?.28:.81,metalness:role==='glass'?.19:.025};
}
