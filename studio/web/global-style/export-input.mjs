// A selected export directory may be moved to another machine. Resolve pinned
// files by digest when their original paths no longer match the relative paths.
const digest = async file => {
  const bytes = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
};
const basename = path => path.replaceAll('\\', '/').split('/').pop();
const json = async file => JSON.parse((await file.text()).replace(/^\uFEFF/, ''));

export async function openExport(manifestFile, files, variant = 'b') {
  const manifest = await json(manifestFile);
  const sourceManifestSha256 = await digest(manifestFile);
  const hashes = new Map();
  const byName = new Map();
  for (const file of files) {
    const list = byName.get(file.name) || [];
    list.push(file);
    byName.set(file.name, list);
  }
  async function pinned(pin) {
    if (typeof pin?.path !== 'string' || !/^[a-f\d]{64}$/i.test(pin.sha256))
      throw Error('文件引用缺少路径或有效的 SHA-256');
    for (const file of byName.get(basename(pin.path)) || []) {
      if (!hashes.has(file)) hashes.set(file, digest(file));
      if (await hashes.get(file) === pin.sha256.toLowerCase()) return file;
    }
    throw Error('缺少与交付版本匹配的文件 · ' + basename(pin.path));
  }
  if (manifest.schema === 'qianyu.map-delivery/1') {
    if (!manifest.mapId || !Array.isArray(manifest.exports)) throw Error('地图身份或导出清单缺失');
    const [scene, coordinates, naming] = await Promise.all(
      [manifest.scene, manifest.coordinates, manifest.naming].map(async pin => json(await pinned(pin)))
    );
    const outputs = await Promise.all(manifest.exports.map(async item => ({ ...item, file: await pinned(item.file) })));
    const overview = outputs.find(item => item.role === 'overview');
    if (!overview) throw Error('导出清单中没有总览图');
    return { mapId:manifest.mapId, sourceManifestSha256, overview:overview.file, scene, coordinates, naming, outputs, manifest };
  }
  // Landscape composite deliveries carry separately hashed A/B overview images.
  const image = manifest.maps?.[variant];
  if (!image?.file || !image.sha256 || !Array.isArray(manifest.size))
    throw Error('请选择地图交付清单或带总览图校验值的 A/B 清单');
  const overview = await pinned({path:image.file, sha256:image.sha256});
  return {mapId:manifest.mapId||null, variant, sourceManifestSha256, overview, manifest, outputs:[]};
}
