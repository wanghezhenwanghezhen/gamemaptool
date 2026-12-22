const link = document.getElementById("component-materials");
const sample = document.getElementById("component-sample");
function stage() {
  const id = new URLSearchParams(location.search).get("tool");
  return ["geometry","shader","post"].includes(id) ? id : "shader";
}
function update() {
  link.href = "component-materials.html#" + stage();
  sample.hidden = stage() !== "geometry";
}
update();
link.addEventListener("focus",update);
link.addEventListener("click",update);
window.addEventListener("popstate",update);
sample.addEventListener("click",async () => {
  sample.disabled = true;
  try {
    const input = document.getElementById("modelFile");
    const deadline = performance.now() + 45000;
    while (typeof input.onchange !== "function" || document.getElementById("load")?.hidden === false) {
      if (performance.now() >= deadline) throw new Error("几何工具未完成初始化，可下载样件手动导入");
      await new Promise(resolve => setTimeout(resolve, 120));
    }
    const response = await fetch("r04-gallery/P03.glb");
    if (!response.ok) throw new Error("GLB " + response.status);
    const transfer = new DataTransfer();
    transfer.items.add(new File([await response.blob()], "P03.glb", {type:"model/gltf-binary"}));
    input.files = transfer.files;
    input.dispatchEvent(new Event("change",{bubbles:true}));
  } catch(error) {
    sample.title = String(error);
    location.href = "component-materials.html#geometry";
  } finally { sample.disabled = false; }
});
