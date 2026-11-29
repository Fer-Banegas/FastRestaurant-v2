// Estado persistente que un vencimiento de borrador nunca debe modificar.
/* Este archivo reúne las pruebas de business fingerprint. */
export async function businessFingerprint(c){
 const result={};
 for(const table of ['insumos','categorias_insumos','proveedores','ubicaciones_inventario','recepciones','recepciones_detalle','lotes_insumos','existencias','movimientos_inventario','productos_menu','productos_sucursales','recetas','recetas_ingredientes','pedidos','pedidos_detalle']){
  result[table]=(await c.query(`select md5(coalesce(string_agg(row_to_json(t)::text,E'\n' order by row_to_json(t)::text),'')) hash from ${table} t`)).rows[0].hash;
 }
 return result;
}
