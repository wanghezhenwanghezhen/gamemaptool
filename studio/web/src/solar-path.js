// Map axes in metres: east +X, up +Y, south +Z. The clock is local solar time.
// A full-moon art cycle uses an opposite hour angle and declination. No ephemeris.
export function solarPath(hour,season=0){
  const latitude=39.9*Math.PI/180,declination=.4091*Math.sin(2*Math.PI*season);
  const angle=(hour-12)*Math.PI/12,cp=Math.cos(latitude),sp=Math.sin(latitude);
  const x=-Math.cos(declination)*Math.sin(angle),meridian=Math.cos(declination)*Math.cos(angle);
  const y=cp*meridian+sp*Math.sin(declination),z=sp*meridian-cp*Math.sin(declination);
  const sun=[x,y,z],moon=sun.map(n=>-n),daylight=y>=-1e-7;
  const active=daylight?sun:moon;
  return {hour,season,sun,moon,daylight,active,body:daylight?'sun':'moon',
    altitude:Math.asin(Math.min(1,Math.abs(y)))*180/Math.PI,
    azimuth:(Math.atan2(active[0],-active[2])*180/Math.PI+360)%360,
    shadowXZ:[-active[0],-active[2]]};
}
