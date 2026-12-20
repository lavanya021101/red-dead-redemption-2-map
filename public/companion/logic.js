'use strict';
// Pure journal rules shared by the browser and tests.
const JournalLogic = (() => {
  const distance=(a,b)=>Math.hypot(a.lng-b.lng,a.lat-b.lat);
  function visible(marker,profile) {
    return !profile.spoilers || marker.status!=='unvisited' ||
      (marker.chapter!==null && marker.chapter<=profile.chapter);
  }
  function matches(marker,filters,profile) {
    const q=filters.query.trim().toLocaleLowerCase();
    return visible(marker,profile) &&
      (!filters.category||marker.category===filters.category) &&
      (!filters.status||marker.status===filters.status) &&
      (!filters.planned||marker.planned) &&
      (!q||[marker.name,marker.category,marker.description,marker.notes,marker.uses]
        .some(v=>String(v??'').toLocaleLowerCase().includes(q)));
  }
  function nearestJourney(markers,profile) {
    const remaining=markers.filter(m=>m.planned&&visible(m,profile)&&m.status!=='collected');
    let point=profile.start||null;const ordered=[];
    if(!point&&remaining.length){remaining.sort((a,b)=>a.name.localeCompare(b.name));point=remaining.shift();ordered.push(point);}
    while(remaining.length){
      let nearest=0;
      for(let i=1;i<remaining.length;i++)if(distance(point,remaining[i])<distance(point,remaining[nearest]))nearest=i;
      point=remaining.splice(nearest,1)[0];ordered.push(point);
    }
    return ordered;
  }
  return {distance,visible,matches,nearestJourney};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=JournalLogic;
