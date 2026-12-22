import {findPaletteEntry, findPaletteTones, hasPaletteCache, loadPalette, paletteNames, searchPalette} from './palette-feed.js';

const stepNames = {L: '亮 L', M: '中 M', D: '暗 D', single: '独色'};
const cssURL = new URL('./palette-panel.css', import.meta.url).href;

/** read('') lists the current roles. read(role) returns {entry, materials, toneCapable, message?}.
 *  Each material is a live {name, hex, linear} readback in the host's current scope.
 *  refresh() re-reads the host selection without fetching another palette.
 */
export function createPalettePanel(container, {apply, clear, read}) {
  if (!Array.from(document.styleSheets).some(sheet => sheet.href === cssURL)) {
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = cssURL;
    document.head.append(link);
  }
  const panel = document.createElement('section');
  panel.className = 'palette-editor';
  panel.setAttribute('aria-label', '网站色板');
  panel.innerHTML = `
    <div class="pe-head"><h3>网站色板</h3><button type="button" data-ui="reload">重读来源</button></div>
    <label>数据集<select data-ui="dataset"></select></label>
    <div class="pe-status" role="status" data-ui="status"></div>
    <button type="button" data-ui="cache" hidden>使用已核验缓存</button>
    <label>搜索<input type="search" data-ui="search" placeholder="编号、名称、色系或 HEX"></label>
    <label>色卡编号<select data-ui="number"></select></label>
    <div class="pe-chips" role="group" aria-label="色阶" data-ui="chips"></div>
    <label>目标材料角色<select data-ui="role"></select></label>
    <div class="pe-actions"><button type="button" data-ui="apply">应用所选色</button>
    <button type="button" data-ui="tones">应用三阶明暗</button>
    <button type="button" data-ui="clear">清除角色覆盖</button></div>
    <small class="pe-status" data-ui="tonesHint" hidden>当前选区的材质仅支持单色覆盖。</small>
    <div class="pe-read" aria-live="polite" data-ui="readout"></div>
    <div class="pe-status" role="status" data-ui="actionStatus"></div>
    <details data-ui="origin" hidden><summary>查看来源与指纹</summary><pre data-ui="provenance"></pre></details>`;
  container.replaceChildren(panel);
  const ui = Object.fromEntries(Array.from(panel.querySelectorAll('[data-ui]'), el => [el.dataset.ui, el]));
  for (const [id, label] of Object.entries(paletteNames)) ui.dataset.add(new Option(label, id));
  let palette = null, step = null, serial = 0, busy = false;

  function selected() {
    return palette ? findPaletteEntry(palette, ui.number.value, step) : null;
  }

  function chooseStep(value) {
    step = value;
    for (const chip of ui.chips.children) chip.setAttribute('aria-pressed', String(chip.dataset.step === step));
    const entry = selected();
    ui.origin.hidden = !entry;
    if (entry) {
      ui.provenance.textContent = [entry.version, 'SHA-256 ' + entry.sha256,
        [entry.sampleSource, entry.region].filter(Boolean).join(' · '),
        entry.samplePoint ? '原图取样点 ' + entry.samplePoint.join(', ') : '',
        entry.sourceImageSha256 ? '取样源 SHA-256 ' + entry.sourceImageSha256 : ''
      ].filter(Boolean).join('\n');
    }
    refresh();
  }

  function showSteps() {
    const row = palette?.rows.find(row => row.id === ui.number.value);
    ui.chips.replaceChildren();
    for (const entry of row?.entries ?? []) {
      const chip = document.createElement('button'), sample = document.createElement('i');
      chip.type = 'button'; chip.dataset.step = entry.step;
      sample.style.backgroundColor = entry.hex;
      const hex = document.createElement('small');
      hex.textContent = entry.hex;
      chip.append(sample, document.createTextNode(stepNames[entry.step]), hex);
      chip.onclick = () => chooseStep(entry.step);
      ui.chips.append(chip);
    }
    chooseStep(row?.entries.find(entry => entry.step === step)?.step ?? row?.entries[0]?.step);
  }

  function filterRows() {
    const previous = ui.number.value;
    const rows = palette ? searchPalette(palette, ui.search.value) : [];
    ui.number.replaceChildren(...rows.map(row => new Option(row.id + '　' + row.name, row.id)));
    if (rows.some(row => row.id === previous)) ui.number.value = previous;
    if (!rows.length) ui.number.add(new Option(palette ? '没有匹配色卡' : '等待来源', ''));
    ui.number.disabled = !rows.length; ui.search.disabled = !palette;
    showSteps();
  }

  async function openSource(cached = false) {
    const request = ++serial;
    const source = ui.dataset.value;
    palette = null; ui.cache.hidden = true; ui.actionStatus.textContent = '';
    ui.status.textContent = cached ? '正在校验缓存…' : '正在读取色板站…';
    filterRows();
    try {
      const result = await loadPalette(source, {cached});
      if (request !== serial) return;
      palette = result;
      ui.status.textContent = (cached ? '已核验缓存' : result.origin === 'local-site' ? '本机站点文件已核验' : '本机站点在线') + ' · ' +
        result.rows.length + (source === 'hkia' ? ' 组' : ' 色') + ' · ' + result.version;
    } catch (error) {
      if (request !== serial) return;
      ui.status.textContent = error.message;
      ui.cache.hidden = cached || !hasPaletteCache(source);
    }
    filterRows();
  }

  function refresh() {
    const roles = (read('')?.roles ?? []).map(role => typeof role === 'string' ? {id: role, label: role} : role);
    const current = ui.role.value;
    const options = roles.map(role => [role.id, role.label ?? role.id]);
    if (!options.length) options.push(['', '当前选区没有可用角色']);
    if (options.length !== ui.role.length || options.some(([id, label], i) =>
      ui.role.options[i]?.value !== id || ui.role.options[i]?.text !== label)) {
      ui.role.replaceChildren(...options.map(([id, label]) => new Option(label, id)));
      if (roles.some(role => role.id === current)) ui.role.value = current;
    }
    const role = ui.role.value;
    const state = role ? read(role) ?? {} : {};
    const materials = state.materials ?? [];
    const binding = state.entry;
    const lines = [];
    if (binding) lines.push('覆盖 ' + [binding.source, binding.id, binding.step, binding.hex].join(' / '));
    const groups = new Map();
    const vector = value => Array.isArray(value) ? value.map(v => Number(v).toFixed(4)).join(', ') : '';
    for (const material of materials) {
      const linear = vector(material.linear), sourceLinear = vector(material.sourceLinear);
      const values = [(material.name || material.slot || '材质') + '　' + (material.hex ?? '') +
        (linear ? ' · 线性 ' + linear : '')];
      if (binding && sourceLinear && sourceLinear !== linear) values.push('来源线性 ' + sourceLinear);
      if (material.tones) {
        for (const [mark, hex] of Object.entries(material.tones)) {
          const tone = vector(material.toneLinear?.[mark]);
          values.push(mark + ' ' + hex + (tone ? ' · 线性 ' + tone : ''));
        }
      }
      const group = values.join('\n');
      groups.set(group, (groups.get(group) ?? 0) + 1);
    }
    for (const [group, count] of groups) lines.push(count === 1 ? group : count + ' 槽 · ' + group);
    if (state.message) lines.push(state.message);
    ui.readout.textContent = lines.length ? '材质回读\n' + lines.join('\n') :
      role ? '当前角色没有可读材质。' : '请先选择模型或材料。';
    ui.role.disabled = !role;
    ui.apply.disabled = busy || !role || !materials.length || !selected();
    ui.tones.hidden = ui.dataset.value !== 'hkia';
    ui.tones.disabled = ui.apply.disabled || state.toneCapable !== true;
    ui.tonesHint.hidden = ui.tones.hidden || !role || !materials.length || state.toneCapable === true;
    ui.clear.disabled = busy || !role || !binding;
  }

  async function changeBinding(mode) {
    if (busy) return;
    const role = ui.role.value;
    const entry = mode === 'tones' ? findPaletteTones(palette, ui.number.value) : selected();
    if (!role || (mode !== 'clear' && !entry)) return;
    if (mode === 'tones' && read(role)?.toneCapable !== true) return;
    busy = true; ui.actionStatus.textContent = ''; refresh();
    try {
      if (mode === 'clear') await clear(role);
      else await apply(role, structuredClone(entry));
    } catch (error) {
      ui.actionStatus.textContent = error.message;
    } finally {
      busy = false; refresh();
    }
  }

  ui.dataset.onchange = () => { ui.search.value = ''; step = null; openSource(); };
  ui.reload.onclick = () => openSource();
  ui.cache.onclick = () => openSource(true);
  ui.search.oninput = filterRows; ui.number.onchange = showSteps; ui.role.onchange = refresh;
  ui.apply.onclick = () => changeBinding('single'); ui.tones.onclick = () => changeBinding('tones');
  ui.clear.onclick = () => changeBinding('clear');
  openSource();
  return {refresh};
}
