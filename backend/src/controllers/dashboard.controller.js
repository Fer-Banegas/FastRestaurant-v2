/* Este archivo reúne la información del panel principal según los permisos del usuario. */
import { dashboard } from '../repositories/dashboard.repository.js';
const statuses=new Set(['todos','activos','historial','borrador','confirmado','en_preparacion','listo','servido','pendiente_cobro','finalizado','cancelado']);
const types=new Set(['todos','local','delivery','pickup']);
export async function summary(req,res){
  const {search='',status='todos',type='todos',page='1'}=req.query;
  if(typeof search!=='string'||search.length>100||!statuses.has(status)||!types.has(type)||typeof page!=='string'||!/^\d{1,6}$/.test(page)||Number(page)<1){
    return res.status(400).json({message:'Los filtros de pedidos no son válidos.'});
  }
  res.set('Cache-Control','no-store').json(await dashboard(req.session,{search,status,type,page:Number(page)}));
}
