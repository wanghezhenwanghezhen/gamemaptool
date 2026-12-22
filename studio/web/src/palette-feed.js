import {project} from './project.js';
// Dataset IDs and steps are part of saved bindings. The hashes cover the
// complete upstream files, including whitespace, not just the selected HEX.
export const paletteNames = {hkia: 'HKIA · 同材质三阶', trend: '潮流色 · 独立色卡'};
const cacheKey = source => 'env-art.palette.v1.' + source;
async function sourcePin(source) {
  if (!Object.hasOwn(paletteNames, source)) throw Error('未知色板数据集');
  const response = await fetch(new URL('./palette-sources.json', import.meta.url), {cache: 'no-store'});
  if (!response.ok) throw Error('无法读取随工具提供的色板版本清单');
  const pin = (await response.json())[source];
  if (!pin?.version || !/^[a-f0-9]{64}$/.test(pin.sha256)) throw Error('色板版本清单无效');
  return pin;
}

export function hasPaletteCache(source) {
  try { return localStorage.getItem(cacheKey(source)) !== null; }
  catch { return false; }
}

function convert(source, raw, pin) {
  if (raw.version !== pin.version) throw Error('色板版本与工具清单不同');
  const groups = source === 'hkia' ? raw.groups : raw.colors;
  const rows = groups.map(group => {
    const samples = source === 'hkia' ? group.samples : [group];
    const entries = samples.map(sample => ({
      source, id: group.id, name: group.name, version: pin.version, sha256: pin.sha256,
      step: sample.marker ?? 'single', hex: sample.hex, rgb: sample.rgb,
      sourceRole: sample.role ?? '独色', category: group.cat ?? group.family,
      ...(group.source_sha256 ? {sampleSource: group.source, sourceImageSha256: group.source_sha256,
        samplePoint: sample.xy_original, region: group.region} : {})
    }));
    return {id: group.id, name: group.name, entries, searchText:
      [group.id, group.name, group.cat, group.family, group.region, group.pantone,
       ...samples.map(sample => sample.hex)].filter(Boolean).join(' ').toLowerCase()};
  });
  return {source, version: pin.version, sha256: pin.sha256, rows};
}

const messages = {
  offline: '本机色板站 8322 离线',
  changed: '上游内容指纹已变更，需重新核对版本',
  'upstream-error': '本机色板站未提供此数据集',
  'invalid-feed': '色板站返回的内容类型异常',
  'oversize-feed': '色板数据超过读取上限'
};

/** Fetch a reviewed source, or explicitly open this browser's verified copy. */
export async function loadPalette(source, {cached = false} = {}) {
  let pin = await sourcePin(source);
  let bytes, headerDigest, headerVersion, origin = cached ? 'browser-cache' : 'loopback-8322';
  if (cached) {
    let text;
    try { text = localStorage.getItem(cacheKey(source)); } catch { /* storage disabled */ }
    if (text) bytes = new TextEncoder().encode(text);
    if (!bytes) throw Error('此浏览器没有该数据集的缓存');
  } else {
    if(!project.palettes.includes(source))throw Error('此环境未安装对应色板，可选择本机版本或已有缓存');
    const url = new URL('../api/palettes/' + source + '.json', import.meta.url);
    const response = await fetch(url, {cache: 'no-store'});
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
      const detail = await response.json().catch(() => ({}));
      const suffix = detail.observedSha256 ? ' · ' + detail.observedSha256 :
        detail.httpStatus ? ' · HTTP ' + detail.httpStatus : '';
      throw Error((messages[detail.status] ?? '此环境未安装匹配版本的色板，可使用已有缓存或本机工作台') + suffix);
    }
    origin = response.headers.get('X-Palette-Origin') ?? origin;
    headerDigest = response.headers.get('X-Palette-SHA256');
    headerVersion = response.headers.get('X-Palette-Version');
    bytes = await response.arrayBuffer();
  }
  if (!globalThis.crypto?.subtle) throw Error('浏览器需要本机回环地址或 HTTPS 才能校验色板指纹');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const sha = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
  // A release can change between the two reads. Re-read the trusted manifest once.
  if (!cached && sha !== pin.sha256) pin = await sourcePin(source);
  if (sha !== pin.sha256 || (headerDigest && headerDigest !== sha) || (headerVersion && headerVersion !== pin.version))
    throw Error((cached ? '缓存' : '接收内容')+'校验失败 · '+source+' '+pin.version+' · 清单 '+pin.sha256.slice(0,12)+' · 实收 '+sha.slice(0,12));
  // Preserve a UTF-8 BOM in the verified cache. Strip it only for JSON parsing.
  const body = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true}).decode(bytes);
  const result = convert(source, JSON.parse(body.replace(/^\uFEFF/, '')), pin);
  if (!cached) {
    try { localStorage.setItem(cacheKey(source), body); } catch { /* optional cache */ }
  }
  return {...result, cached, origin};
}

export function searchPalette(palette, query = '') {
  const term = query.trim().toLowerCase();
  return palette.rows.filter(row => row.searchText.includes(term));
}

/** Look up exactly one source ID, number and light/middle/dark or single step. */
export function findPaletteEntry(palette, id, step) {
  return palette.rows.find(row => row.id === id)?.entries.find(entry => entry.step === step) ?? null;
}

/** Preserve the independently sampled anchors and their original image coordinates. */
export function findPaletteTones(palette, id) {
  if (palette?.source !== 'hkia') return null;
  const row = palette.rows.find(row => row.id === id);
  if (!row) return null;
  const steps = ['L', 'M', 'D'].map(step => row.entries.find(entry => entry.step === step));
  if (steps.some(entry => !entry)) return null;
  return {...steps[1], step: 'L/M/D',
    tones: Object.fromEntries(steps.map(entry => [entry.step, entry.hex])), steps};
}
