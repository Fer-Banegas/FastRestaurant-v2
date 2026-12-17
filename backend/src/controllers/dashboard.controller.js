/* Este archivo reúne la información del panel principal según los permisos del usuario. */
import { dashboard } from '../repositories/dashboard.repository.js';
const statuses=new Set(['todos','activos','historial','borrador','confirmado','en_preparacion','listo','servido','pendiente_cobro','finalizado','cancelado']);
const types=new Set(['todos','local','delivery','pickup']);
export async function summary(req,res){
  const {search='',status='todos',type='todos',page='1',fecha}=req.query;
  if(typeof search!=='string'||search.length>100||!statuses.has(status)||!types.has(type)||typeof page!=='string'||!/^\d{1,6}$/.test(page)||Number(page)<1){
    return res.status(400).json({message:'Los filtros de pedidos no son válidos.'});
  }
  if(fecha!==undefined){
    const date=typeof fecha==='string'&&/^[1-9]\d{3}-\d{2}-\d{2}$/.test(fecha) ? new Date(fecha+'T00:00:00Z') : null;
    if(!date||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==fecha){
      return res.status(400).json({message:'La fecha de pedidos no es válida.'});
    }
  }
  res.set('Cache-Control','no-store').json(await dashboard(req.session,{search,status,type,page:Number(page),fecha}));
}
