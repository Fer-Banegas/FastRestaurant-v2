export function assertDatabaseDurability(settings){
 for(const name of ['fsync','full_page_writes','synchronous_commit']){
  if(settings[name]!=='on')throw new Error(`PostgreSQL requiere ${name}=on antes de aceptar operaciones.`);
 }
}
