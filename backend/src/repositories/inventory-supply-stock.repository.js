import {ReceiptError} from '../services/inventory-receipt.validation.js';

// Los identificadores de parámetro los proporciona exclusivamente el repositorio.
export const supplyStockStateSql=(product='$3')=>`SELECT count(*)::int AS ubicaciones,
 CASE WHEN count(p.id) FILTER (WHERE p.activa)=count(*) AND count(DISTINCT p.stock_minimo) FILTER (WHERE p.activa)=1
 THEN min(p.stock_minimo) FILTER (WHERE p.activa)::text END AS stock_minimo,
 md5(coalesce(jsonb_agg(jsonb_build_array(u.id,p.id,p.stock_minimo,p.activa,p.actualizado_en) ORDER BY u.id)::text,'[]')) AS stock_version
 FROM ubicaciones_inventario u LEFT JOIN politicas_stock p
 ON p.empresa_id=u.empresa_id AND p.sucursal_id=u.sucursal_id AND p.ubicacion_id=u.id AND p.insumo_id=${product}
 WHERE u.empresa_id=$1 AND u.sucursal_id=$2 AND u.activa AND u.es_hoja AND u.tipo<>'transito'`;

export function validateSupplyMinimum(value){
 if(value===undefined||value===null||value==='')return null;
 if(typeof value!=='string'||!/^\d{1,14}(?:\.\d{1,6})?$/.test(value))
  throw new ReceiptError(400,'El stock mínimo debe ser una cantidad positiva o cero, con hasta seis decimales.');
 return value;
}

export async function saveSupplyMinimum(client,session,product,minimum,expectedVersion){
 if(minimum===null)return false;
 const scope=[session.empresa_id,session.sucursal_id,product];
 const {rows:[state]}=await client.query(supplyStockStateSql(),scope);
 if(expectedVersion!==undefined&&state.stock_version!==expectedVersion)
  throw new ReceiptError(409,'Los mínimos o las ubicaciones cambiaron. Cierra el formulario y vuelve a abrirlo.');
 if(!state.ubicaciones)throw new ReceiptError(409,'Crea una ubicación activa antes de definir el stock mínimo.');
 const result=await client.query(`INSERT INTO politicas_stock
  (empresa_id,sucursal_id,insumo_id,ubicacion_id,stock_minimo,stock_objetivo,creado_por,modificado_por)
  SELECT empresa_id,sucursal_id,$3,id,$4::numeric,$4::numeric,$5,$5 FROM ubicaciones_inventario
  WHERE empresa_id=$1 AND sucursal_id=$2 AND activa AND es_hoja AND tipo<>'transito'
  ON CONFLICT (empresa_id,sucursal_id,insumo_id,ubicacion_id) DO UPDATE
  SET stock_minimo=EXCLUDED.stock_minimo,
   stock_objetivo=greatest(politicas_stock.stock_objetivo,EXCLUDED.stock_minimo),
   activa=true,modificado_por=EXCLUDED.modificado_por
  WHERE politicas_stock.stock_minimo IS DISTINCT FROM EXCLUDED.stock_minimo OR NOT politicas_stock.activa`,
 [...scope,minimum,session.usuario_id]);
 return result.rowCount>0;
}
