/* Este archivo reúne las consultas y los cambios de las políticas de existencias. */
import {ReceiptError} from '../services/inventory-receipt.validation.js';

// Los identificadores de parámetro los proporciona exclusivamente el repositorio.
/* Prepara los datos de insumo, existencias que usa esta operación. */
export const supplyStockStateSql=(product='$3')=>`SELECT count(*)::int AS ubicaciones,
 coalesce((SELECT minimo::text FROM minimos_catalogo_insumos WHERE empresa_id=$1 AND sucursal_id=$2 AND insumo_id=${product}),CASE WHEN count(p.id) FILTER (WHERE p.activa)=count(*) AND count(DISTINCT p.stock_minimo) FILTER (WHERE p.activa)=1
 THEN min(p.stock_minimo) FILTER (WHERE p.activa)::text END) AS stock_minimo,
 md5(coalesce(jsonb_agg(jsonb_build_array(u.id,p.id,p.stock_minimo,p.activa,p.actualizado_en) ORDER BY u.id)::text,'[]') || coalesce((SELECT jsonb_build_array(minimo,actualizado_en)::text FROM minimos_catalogo_insumos WHERE empresa_id=$1 AND sucursal_id=$2 AND insumo_id=${product}),'')) AS stock_version
 FROM ubicaciones_inventario u LEFT JOIN politicas_stock p
 ON p.empresa_id=u.empresa_id AND p.sucursal_id=u.sucursal_id AND p.ubicacion_id=u.id AND p.insumo_id=${product}
 WHERE u.empresa_id=$1 AND u.sucursal_id=$2 AND u.activa AND u.es_hoja AND u.tipo<>'transito'`;

/* Valida los datos que corresponden a insumo. */
export function validateSupplyMinimum(value){
 if(value===undefined||value===null||value==='')return null;
 if(typeof value!=='string'||!/^\d{1,14}(?:\.\d{1,6})?$/.test(value))
  throw new ReceiptError(400,'El stock mínimo debe ser una cantidad positiva o cero, con hasta seis decimales.');
 return value;
}

/* Guarda los datos que corresponden a insumo. */
export async function saveSupplyMinimum(client,session,product,minimum,expectedVersion){
 if(minimum===null)return false;
 const scope=[session.empresa_id,session.sucursal_id,product];
 const {rows:[state]}=await client.query(supplyStockStateSql(),scope);
 if(expectedVersion!==undefined&&state.stock_version!==expectedVersion)
  throw new ReceiptError(409,'Los mínimos o las ubicaciones cambiaron. Cierra el formulario y vuelve a abrirlo.');
 const defaultMinimum=await client.query('insert into minimos_catalogo_insumos(empresa_id,sucursal_id,insumo_id,minimo) values($1,$2,$3,$4) on conflict(empresa_id,sucursal_id,insumo_id) do update set minimo=excluded.minimo,actualizado_en=clock_timestamp() where minimos_catalogo_insumos.minimo is distinct from excluded.minimo',[...scope,minimum]);
 if(!state.ubicaciones)return defaultMinimum.rowCount>0;
 const result=await client.query(`UPDATE politicas_stock p
 SET stock_minimo=$4::numeric,stock_objetivo=greatest(p.stock_objetivo,$4::numeric),modificado_por=$5
 WHERE p.empresa_id=$1 AND p.sucursal_id=$2 AND p.insumo_id=$3 AND p.activa
 AND EXISTS(SELECT 1 FROM existencias e WHERE (e.empresa_id,e.sucursal_id,e.insumo_id,e.ubicacion_id)=(p.empresa_id,p.sucursal_id,p.insumo_id,p.ubicacion_id))
 AND p.stock_minimo IS DISTINCT FROM $4::numeric`,[...scope,minimum,session.usuario_id]);
 return result.rowCount>0||defaultMinimum.rowCount>0;
}
