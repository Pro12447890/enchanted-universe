/* A snapshot of the currently displayed catalog for the statistics destination. */
(function(root){'use strict';
  const KEY='eu_live_statistics_v1';
  function save(catalog,metadata){
    if(!catalog||!Array.isArray(catalog.systems))throw new TypeError('No current catalog');
    const id=root.crypto.randomUUID();
    root.sessionStorage.setItem(KEY,JSON.stringify({schema:'eu.live-statistics.v1',id,catalog,metadata},(_,v)=>typeof v==='bigint'?v.toString():v));
    return id;
  }
  function load(id){
    let record;
    try{record=JSON.parse(root.sessionStorage.getItem(KEY)||'null');}catch(_){}
    if(!id||record?.schema!=='eu.live-statistics.v1'||record.id!==id||!record.catalog||!Array.isArray(record.catalog.systems))throw new Error('live-statistics-unavailable');
    return record;
  }
  root.EUStatsHandoff={save,load};
})(window);
