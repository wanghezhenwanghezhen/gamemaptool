export function reportArtFrame(canvas,style,draw){
  const run=new URLSearchParams(location.search).get('artRun');
  if(!run||window.parent===window)return;
  draw();
    const image=document.createElement('canvas');image.width=480;image.height=Math.max(1,Math.round(480*canvas.height/canvas.width));
    image.getContext('2d').drawImage(canvas,0,0,image.width,image.height);
    window.parent.postMessage({type:'map-art-frame',run,style,frame:image.toDataURL('image/jpeg',.86)},location.origin);

}
