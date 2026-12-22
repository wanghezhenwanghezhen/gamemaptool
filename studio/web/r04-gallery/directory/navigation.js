/* Shared by the full local gallery and the public offline catalog. */
window.mountMaterialDirectory = function ({entries, tree, available, onChange}) {
  const get = id => document.getElementById(id);
  const ids = new Set(available);
  const rows = Object.entries(entries).filter(([id]) => ids.has(id));
  const scopes = {all:'全部', ...Object.fromEntries(Object.entries(tree).map(([id,[title]]) => [id,title]))};
  const aliases = {hardscape:'outdoor/hard'};
  let scope, branch, leaf;
  function parse(hash) {
    const legacyScope=new URLSearchParams(hash).get('scope');
    const [s,b,l] = (aliases[hash] || legacyScope || hash).split('/');
    scope = Object.hasOwn(scopes,s) ? s : 'all';
    branch = Object.hasOwn(tree[scope]?.[1] || {},b) ? b : '';
    try { leaf = branch && l ? decodeURIComponent(l) : ''; } catch { leaf = ''; }
    if (leaf && !rows.some(([,r]) => matches(r))) leaf = '';
  }
  function matches(row) {
    return scope==='all' || row.paths.some(([a,b,c]) => a===scope && (!branch || b===branch) && (!leaf || c===leaf));
  }
  function tally(level) {
    const counts = new Map();
    for (const [,row] of rows) {
      const values = new Set();
      for (const [a,b,c] of row.paths) {
        if (level===0) values.add(a);
        if (level===1 && a===scope) values.add(b);
        if (level===2 && a===scope && b===branch) values.add(c);
      }
      for (const value of values) counts.set(value,(counts.get(value)||0)+1);
    }
    return counts;
  }
  function route(s,b='',l='') {
    const hash=[s,b,l && encodeURIComponent(l)].filter(Boolean).join('/');
    if (location.hash.slice(1)!==hash) location.hash=hash;
    else refresh();
  }
  function draw(id,options,selected,select) {
    const parent=get(id), old=parent.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    parent.hidden=!options.length;
    parent.replaceChildren(...options.map(([key,title,count]) => {
      const button=document.createElement('button');
      button.type='button'; button.dataset.key=key; button.setAttribute('aria-label',title);
      button.setAttribute('aria-pressed',String(key===selected));
      button.append(title);
      const n=document.createElement('span'); n.className='nav-count'; n.setAttribute('aria-hidden','true'); n.textContent=count;
      button.append(n); button.onclick=()=>select(key);
      return button;
    }));
    if (old!=null) Array.from(parent.children).find(el=>el.dataset.key===old)?.focus({preventScroll:true});
  }
  function refresh() {
    parse(location.hash.slice(1));
    const sc=tally(0), groups=tally(1), leaves=tally(2);
    draw('tabs',Object.entries(scopes).map(([k,v])=>[k,v,k==='all'?rows.length:sc.get(k)||0]),scope,k=>route(k));
    const subs=tree[scope]?.[1];
    draw('branches',subs ? [['','全部'+scopes[scope],sc.get(scope)||0],
      ...Object.entries(subs).filter(([k])=>groups.has(k)).map(([k,v])=>[k,v,groups.get(k)||0])] : [], branch,k=>route(scope,k));
    draw('leaves',branch ? [['','全部细分',groups.get(branch)||0],
      ...Array.from(leaves,([k,v])=>[k,k,v]).sort((a,b)=>a[0].localeCompare(b[0],'zh-CN'))] : [], leaf,k=>route(scope,branch,k));
    onChange({scope,branch,leaf,matches:id=>!!entries[id] && matches(entries[id])});
  }
  window.addEventListener('hashchange',refresh);
  refresh();
  return {reset:()=>route('all')};
};
