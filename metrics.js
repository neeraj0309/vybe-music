export function recordMetric(db,event,track='') {
  let device;
  try {
    device=localStorage.getItem('vybe-metrics-id');
    if (!device) {
      device=crypto.randomUUID();
      localStorage.setItem('vybe-metrics-id',device);
    }
  } catch { return; }
  if(db) db.rpc('vybe_record_metric_v14',{p_event:event,p_device:device,p_track:track}).then(()=>{},()=>{});
}
