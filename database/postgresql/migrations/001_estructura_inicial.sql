-- ============================================================
-- FASTRESTAURANT V2
-- Migración: 001_estructura_inicial.sql
-- Base de datos: PostgreSQL 18
-- Descripción: Estructura inicial completa; ejecutar con migrate.mjs.
-- Prioridad: inventario y auditoría; pedidos/cocina; mesas; seguridad/caja.
-- No contiene datos de negocio ni implementa servicios del backend.
-- ============================================================
SET LOCAL search_path = public, pg_catalog;
DO $guard$
BEGIN
  IF current_database() NOT IN ('fastrestaurant_v2_test','fastrestaurant_v2_dev')
     OR current_user <> 'fastrestaurant_v2_app' THEN
    RAISE EXCEPTION 'Destino o usuario fuera del alcance autorizado';
  END IF;
  IF current_setting('server_version_num')::int / 10000 <> 18 THEN
    RAISE EXCEPTION 'Se requiere PostgreSQL 18';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
             WHERE n.nspname='public' AND c.relname <> 'schema_migrations'
               AND c.relkind IN ('r','p','v','m','S','f')) THEN
    RAISE EXCEPTION 'Objetos existentes inesperados; detener y solicitar autorización';
  END IF;
END $guard$;


CREATE TABLE empresas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre TEXT NOT NULL CHECK (btrim(nombre) <> ''),
  razon_social TEXT,
  identificacion_fiscal TEXT,
  moneda CHAR(3) NOT NULL DEFAULT 'HNL' CHECK (moneda ~ '^[A-Z]{3}$'),
  zona_horaria TEXT NOT NULL DEFAULT 'America/Tegucigalpa',
  direccion TEXT,
  telefono TEXT,
  correo TEXT,
  activa BOOLEAN NOT NULL DEFAULT true,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);


CREATE TABLE sucursales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  codigo TEXT NOT NULL,
  nombre TEXT NOT NULL CHECK (btrim(nombre) <> ''),
  direccion TEXT,
  telefono TEXT,
  zona_horaria TEXT NOT NULL DEFAULT 'America/Tegucigalpa',
  activa BOOLEAN NOT NULL DEFAULT true,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, codigo)
);


CREATE TABLE usuarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  nombre_usuario TEXT NOT NULL CHECK (btrim(nombre_usuario) = nombre_usuario AND nombre_usuario <> ''),
  nombre_completo TEXT NOT NULL CHECK (btrim(nombre_completo) <> ''),
  correo TEXT,
  telefono TEXT,
  hash_contrasena TEXT NOT NULL CHECK (length(hash_contrasena) >= 32),
  activo BOOLEAN NOT NULL DEFAULT true,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id)
);


CREATE TABLE roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  codigo TEXT NOT NULL,
  nombre TEXT NOT NULL,
  descripcion TEXT,
  activo BOOLEAN NOT NULL DEFAULT true,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, codigo)
);


CREATE TABLE permisos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  codigo TEXT NOT NULL CHECK (codigo ~ '^[a-z][a-z0-9_.]+$'),
  descripcion TEXT NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, codigo)
);


CREATE TABLE roles_permisos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  rol_id UUID NOT NULL,
  permiso_id UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, rol_id, permiso_id)
);


CREATE TABLE usuarios_sucursales_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  usuario_id UUID NOT NULL,
  rol_id UUID NOT NULL,
  activo BOOLEAN NOT NULL DEFAULT true,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, sucursal_id, usuario_id, rol_id)
);


CREATE TABLE sesiones_usuario (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  usuario_id UUID NOT NULL,
  hash_token TEXT NOT NULL CHECK (hash_token ~ '^[0-9a-f]{64}$'),
  iniciada_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  expira_en TIMESTAMPTZ NOT NULL,
  revocada_en TIMESTAMPTZ,
  ip INET,
  dispositivo TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK (expira_en > iniciada_en),
  CHECK (revocada_en IS NULL OR revocada_en >= iniciada_en),
  UNIQUE (hash_token)
);


CREATE TABLE configuraciones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID,
  clave TEXT NOT NULL CHECK (btrim(clave) <> ''),
  valor JSONB NOT NULL,
  modificado_por UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE NULLS NOT DISTINCT (empresa_id, sucursal_id, clave)
);


CREATE TABLE unidades_medida (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  codigo TEXT NOT NULL,
  nombre TEXT NOT NULL,
  dimension TEXT NOT NULL CHECK (dimension IN ('masa','volumen','conteo')),
  activa BOOLEAN NOT NULL DEFAULT true,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, codigo)
);


CREATE TABLE categorias_insumos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  nombre TEXT NOT NULL,
  descripcion TEXT,
  activa BOOLEAN NOT NULL DEFAULT true,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, nombre)
);


CREATE TABLE insumos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  categoria_id UUID NOT NULL,
  unidad_base_id UUID NOT NULL,
  codigo TEXT NOT NULL,
  nombre TEXT NOT NULL CHECK (btrim(nombre) <> ''),
  tipo TEXT NOT NULL CHECK (tipo IN ('materia_prima','preparado','reventa')),
  descripcion TEXT,
  perecedero BOOLEAN NOT NULL DEFAULT false,
  activo BOOLEAN NOT NULL DEFAULT true,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, codigo)
);


CREATE TABLE equivalencias_unidad (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  insumo_id UUID NOT NULL,
  unidad_origen_id UUID NOT NULL,
  factor_a_base NUMERIC(24,12) NOT NULL CHECK (factor_a_base > 0),
  vigente_desde TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  vigente_hasta TIMESTAMPTZ,
  creado_por UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  CHECK (vigente_hasta IS NULL OR vigente_hasta > vigente_desde),
  UNIQUE (empresa_id, insumo_id, unidad_origen_id, vigente_desde)
);


CREATE TABLE proveedores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  nombre TEXT NOT NULL,
  identificacion_fiscal TEXT,
  contacto TEXT,
  telefono TEXT,
  correo TEXT,
  direccion TEXT,
  activo BOOLEAN NOT NULL DEFAULT true,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id)
);


CREATE TABLE insumos_proveedores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  insumo_id UUID NOT NULL,
  proveedor_id UUID NOT NULL,
  codigo_proveedor TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, insumo_id, proveedor_id)
);


CREATE TABLE ubicaciones_inventario (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  padre_id UUID,
  codigo TEXT NOT NULL,
  nombre TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('almacen','cocina','freezer','estante','vinera','exhibidora','externa','transito','otra')),
  direccion_fisica TEXT,
  es_hoja BOOLEAN NOT NULL DEFAULT true,
  activa BOOLEAN NOT NULL DEFAULT true,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK (padre_id IS NULL OR padre_id <> id),
  UNIQUE (empresa_id, sucursal_id, codigo)
);


CREATE TABLE lotes_insumos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  insumo_id UUID NOT NULL,
  codigo TEXT NOT NULL,
  proveedor_id UUID,
  fecha_produccion DATE,
  fecha_vencimiento DATE,
  costo_unitario_base NUMERIC(20,6) CHECK (costo_unitario_base >= 0),
  bloqueado BOOLEAN NOT NULL DEFAULT false,
  observaciones TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  CHECK (fecha_produccion IS NULL OR fecha_vencimiento IS NULL OR fecha_vencimiento >= fecha_produccion),
  UNIQUE (empresa_id, insumo_id, codigo),
  UNIQUE (empresa_id, insumo_id, id)
);


CREATE TABLE existencias (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  insumo_id UUID NOT NULL,
  ubicacion_id UUID NOT NULL,
  lote_id UUID,
  cantidad NUMERIC(20,6) NOT NULL DEFAULT 0 CHECK (cantidad >= 0),
  cantidad_reservada NUMERIC(20,6) NOT NULL DEFAULT 0 CHECK (cantidad_reservada >= 0),
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK (cantidad_reservada <= cantidad),
  UNIQUE NULLS NOT DISTINCT (empresa_id, sucursal_id, insumo_id, ubicacion_id, lote_id),
  UNIQUE (empresa_id, sucursal_id, insumo_id, ubicacion_id, id)
);


CREATE TABLE politicas_stock (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  insumo_id UUID NOT NULL,
  ubicacion_id UUID NOT NULL,
  stock_minimo NUMERIC(20,6) NOT NULL CHECK (stock_minimo >= 0),
  stock_objetivo NUMERIC(20,6) NOT NULL CHECK (stock_objetivo >= stock_minimo),
  activa BOOLEAN NOT NULL DEFAULT true,
  creado_por UUID NOT NULL,
  modificado_por UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, sucursal_id, insumo_id, ubicacion_id)
);


CREATE TABLE compras (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  codigo TEXT NOT NULL,
  proveedor_id UUID NOT NULL,
  fecha_compra DATE NOT NULL,
  estado TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','confirmada','cancelada')),
  registrado_por UUID NOT NULL,
  observaciones TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, sucursal_id, codigo)
);


CREATE TABLE compras_detalle (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  compra_id UUID NOT NULL,
  insumo_id UUID NOT NULL,
  unidad_id UUID NOT NULL,
  cantidad NUMERIC(20,6) NOT NULL CHECK (cantidad > 0),
  factor_a_base NUMERIC(24,12) NOT NULL CHECK (factor_a_base > 0),
  costo_unitario NUMERIC(20,6) NOT NULL CHECK (costo_unitario >= 0),
  descuento NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (descuento >= 0),
  impuesto NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (impuesto >= 0),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id)
);


CREATE TABLE recepciones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  codigo TEXT NOT NULL,
  recibido_por UUID NOT NULL,
  recibido_en TIMESTAMPTZ NOT NULL,
  estado TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','confirmada','cancelada')),
  clave_operacion UUID NOT NULL,
  observaciones TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, sucursal_id, codigo),
  UNIQUE (empresa_id, clave_operacion)
);


CREATE TABLE recepciones_detalle (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  recepcion_id UUID NOT NULL,
  compra_detalle_id UUID,
  proveedor_id UUID NOT NULL,
  existencia_id UUID NOT NULL,
  unidad_id UUID NOT NULL,
  cantidad NUMERIC(20,6) NOT NULL CHECK (cantidad > 0),
  factor_a_base NUMERIC(24,12) NOT NULL CHECK (factor_a_base > 0),
  cantidad_base NUMERIC(20,6) GENERATED ALWAYS AS (round(cantidad * factor_a_base, 6)) STORED,
  costo_unitario NUMERIC(20,6) NOT NULL CHECK (costo_unitario >= 0),
  observaciones TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK (round(cantidad * factor_a_base,6) > 0)
);


CREATE TABLE eventos_catering (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  codigo TEXT NOT NULL,
  nombre TEXT NOT NULL,
  inicio_previsto TIMESTAMPTZ,
  fin_previsto TIMESTAMPTZ,
  personas_previstas INTEGER CHECK (personas_previstas > 0),
  lugar TEXT,
  creado_por UUID NOT NULL,
  observaciones TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK (fin_previsto IS NULL OR inicio_previsto IS NULL OR fin_previsto > inicio_previsto),
  UNIQUE (empresa_id, sucursal_id, codigo)
);


CREATE TABLE catering_planificacion (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  evento_id UUID NOT NULL,
  insumo_id UUID NOT NULL,
  unidad_id UUID NOT NULL,
  cantidad_estimada NUMERIC(20,6) NOT NULL CHECK (cantidad_estimada > 0),
  observaciones TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id)
);


CREATE TABLE traslados (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  codigo TEXT NOT NULL,
  solicitado_por UUID NOT NULL,
  autorizado_por UUID,
  entregado_por UUID,
  recibido_por UUID,
  solicitado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  despachado_en TIMESTAMPTZ,
  recibido_en TIMESTAMPTZ,
  estado TEXT NOT NULL DEFAULT 'solicitado' CHECK (estado IN ('solicitado','autorizado','en_transito','parcial','recibido','cancelado')),
  evento_catering_id UUID,
  clave_operacion UUID NOT NULL,
  observaciones TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, codigo),
  UNIQUE (empresa_id, clave_operacion)
);


CREATE TABLE traslados_detalle (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  traslado_id UUID NOT NULL,
  existencia_origen_id UUID NOT NULL,
  existencia_transito_id UUID NOT NULL,
  existencia_destino_id UUID NOT NULL,
  cantidad_solicitada NUMERIC(20,6) NOT NULL CHECK (cantidad_solicitada > 0),
  observaciones TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  CHECK (existencia_origen_id <> existencia_destino_id AND existencia_transito_id <> existencia_origen_id AND existencia_transito_id <> existencia_destino_id)
);


CREATE TABLE traslados_despachos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  traslado_detalle_id UUID NOT NULL,
  cantidad_enviada NUMERIC(20,6) NOT NULL CHECK (cantidad_enviada > 0),
  entregado_por UUID NOT NULL,
  enviado_en TIMESTAMPTZ NOT NULL,
  clave_operacion UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, clave_operacion)
);


CREATE TABLE traslados_recepciones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  despacho_id UUID NOT NULL,
  cantidad_recibida NUMERIC(20,6) NOT NULL CHECK (cantidad_recibida > 0),
  recibido_por UUID NOT NULL,
  recibido_en TIMESTAMPTZ NOT NULL,
  clave_operacion UUID NOT NULL,
  observaciones TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, clave_operacion)
);


CREATE TABLE conteos_inventario (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  codigo TEXT NOT NULL,
  ubicacion_id UUID NOT NULL,
  responsable_id UUID NOT NULL,
  supervisor_id UUID NOT NULL,
  aprobado_por UUID,
  iniciado_en TIMESTAMPTZ NOT NULL,
  finalizado_en TIMESTAMPTZ,
  aprobado_en TIMESTAMPTZ,
  estado TEXT NOT NULL DEFAULT 'abierto' CHECK (estado IN ('abierto','en_revision','verificacion_requerida','aprobado','rechazado')),
  observaciones TEXT,
  motivo_rechazo TEXT,
  clave_operacion UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK (finalizado_en IS NULL OR finalizado_en >= iniciado_en),
  CHECK (estado <> 'aprobado' OR (aprobado_por IS NOT NULL AND aprobado_en IS NOT NULL AND finalizado_en IS NOT NULL)),
  CHECK (estado <> 'rechazado' OR coalesce(btrim(motivo_rechazo),'') <> ''),
  UNIQUE (empresa_id, sucursal_id, codigo),
  UNIQUE (empresa_id, clave_operacion)
);


CREATE TABLE conteos_detalle (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  conteo_id UUID NOT NULL,
  existencia_id UUID NOT NULL,
  cantidad_referencia NUMERIC(20,6) NOT NULL CHECK (cantidad_referencia >= 0),
  version_referencia BIGINT NOT NULL CHECK (version_referencia > 0),
  referencia_en TIMESTAMPTZ NOT NULL,
  cantidad_fisica NUMERIC(20,6) CHECK (cantidad_fisica >= 0),
  contado_por UUID,
  conteo_efectivo_en TIMESTAMPTZ,
  registrado_en TIMESTAMPTZ,
  version_corte BIGINT,
  cantidad_esperada_corte NUMERIC(20,6),
  diferencia NUMERIC(20,6) GENERATED ALWAYS AS (cantidad_fisica - cantidad_esperada_corte) STORED,
  verificacion TEXT NOT NULL DEFAULT 'pendiente' CHECK (verificacion IN ('pendiente','verificado','requiere_verificacion')),
  observaciones TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK (verificacion <> 'verificado' OR (cantidad_fisica IS NOT NULL AND contado_por IS NOT NULL AND conteo_efectivo_en IS NOT NULL AND registrado_en IS NOT NULL AND version_corte >= version_referencia AND cantidad_esperada_corte IS NOT NULL)),
  CHECK (cantidad_esperada_corte IS NULL OR cantidad_esperada_corte >= 0),
  UNIQUE (empresa_id, conteo_id, existencia_id)
);


CREATE TABLE conteos_eventos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  conteo_id UUID NOT NULL,
  usuario_id UUID NOT NULL,
  accion TEXT NOT NULL,
  ocurrido_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  datos JSONB NOT NULL DEFAULT '{}'::jsonb,
  motivo TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id)
);


CREATE TABLE ajustes_inventario (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  codigo TEXT NOT NULL,
  solicitado_por UUID NOT NULL,
  revisado_por UUID,
  motivo TEXT NOT NULL CHECK (btrim(motivo) <> ''),
  motivo_rechazo TEXT,
  estado TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','solicitado','aprobado','rechazado','aplicado')),
  solicitado_en TIMESTAMPTZ,
  revisado_en TIMESTAMPTZ,
  aplicado_en TIMESTAMPTZ,
  clave_operacion UUID NOT NULL,
  corrige_ajuste_id UUID,
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK (revisado_por IS NULL OR revisado_por <> solicitado_por),
  CHECK (estado = 'borrador' OR solicitado_en IS NOT NULL),
  CHECK ((estado IN ('aprobado','rechazado','aplicado')) = (revisado_por IS NOT NULL AND revisado_en IS NOT NULL)),
  CHECK ((estado = 'aplicado') = (aplicado_en IS NOT NULL)),
  CHECK (estado <> 'rechazado' OR coalesce(btrim(motivo_rechazo),'') <> ''),
  CHECK (revisado_en IS NULL OR revisado_en >= solicitado_en),
  CHECK (aplicado_en IS NULL OR aplicado_en >= revisado_en),
  CHECK (corrige_ajuste_id IS NULL OR corrige_ajuste_id <> id),
  UNIQUE (empresa_id, sucursal_id, codigo),
  UNIQUE (empresa_id, clave_operacion)
);


CREATE TABLE ajustes_inventario_detalle (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  ajuste_id UUID NOT NULL,
  existencia_id UUID NOT NULL,
  conteo_detalle_id UUID,
  cantidad_delta NUMERIC(20,6) NOT NULL CHECK (cantidad_delta <> 0),
  version_esperada BIGINT NOT NULL CHECK (version_esperada > 0),
  observaciones TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, ajuste_id, existencia_id)
);


CREATE TABLE categorias_menu (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  nombre TEXT NOT NULL,
  orden INTEGER NOT NULL DEFAULT 0,
  activa BOOLEAN NOT NULL DEFAULT true,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, nombre)
);


CREATE TABLE productos_menu (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  categoria_id UUID NOT NULL,
  codigo TEXT NOT NULL,
  nombre TEXT NOT NULL,
  descripcion TEXT,
  activo BOOLEAN NOT NULL DEFAULT true,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, codigo)
);


CREATE TABLE recetas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  producto_id UUID,
  insumo_resultado_id UUID,
  nombre TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  rendimiento NUMERIC(20,6) NOT NULL CHECK (rendimiento > 0),
  unidad_rendimiento_id UUID NOT NULL,
  instrucciones TEXT,
  activa BOOLEAN NOT NULL DEFAULT true,
  creado_por UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  CHECK (num_nonnulls(producto_id,insumo_resultado_id) >= 1),
  UNIQUE (empresa_id, nombre, version)
);


CREATE TABLE recetas_ingredientes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  receta_id UUID NOT NULL,
  insumo_id UUID NOT NULL,
  unidad_id UUID NOT NULL,
  cantidad NUMERIC(20,6) NOT NULL CHECK (cantidad > 0),
  factor_a_base NUMERIC(24,12) NOT NULL CHECK (factor_a_base > 0),
  merma_teorica_porcentaje NUMERIC(7,4) NOT NULL DEFAULT 0 CHECK (merma_teorica_porcentaje >= 0 AND merma_teorica_porcentaje < 100),
  observaciones TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id)
);


CREATE TABLE productos_sucursales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  producto_id UUID NOT NULL,
  precio NUMERIC(18,2) NOT NULL CHECK (precio >= 0),
  impuesto_incluido BOOLEAN NOT NULL DEFAULT false,
  configuracion_impuestos JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(configuracion_impuestos) = 'array'),
  modalidad TEXT NOT NULL CHECK (modalidad IN ('directa','preparado','sin_control')),
  receta_id UUID,
  insumo_preparado_id UUID,
  disponible_manual BOOLEAN NOT NULL DEFAULT true,
  activo BOOLEAN NOT NULL DEFAULT true,
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK ((modalidad = 'directa' AND receta_id IS NOT NULL AND insumo_preparado_id IS NULL) OR (modalidad = 'preparado' AND insumo_preparado_id IS NOT NULL AND receta_id IS NULL) OR (modalidad = 'sin_control' AND receta_id IS NULL AND insumo_preparado_id IS NULL)),
  UNIQUE (empresa_id, sucursal_id, producto_id)
);


CREATE TABLE areas_mesas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  nombre TEXT NOT NULL,
  descripcion TEXT,
  activa BOOLEAN NOT NULL DEFAULT true,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, sucursal_id, nombre)
);


CREATE TABLE mesas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  area_id UUID NOT NULL,
  numero TEXT NOT NULL,
  capacidad INTEGER NOT NULL CHECK (capacidad > 0),
  temporal BOOLEAN NOT NULL DEFAULT false,
  activa BOOLEAN NOT NULL DEFAULT true,
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, sucursal_id, numero)
);


CREATE TABLE sesiones_mesa (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  abierta_por UUID NOT NULL,
  abierta_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  cerrada_por UUID,
  cerrada_en TIMESTAMPTZ,
  personas INTEGER NOT NULL CHECK (personas > 0),
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK ((cerrada_por IS NULL) = (cerrada_en IS NULL)),
  CHECK (cerrada_en IS NULL OR cerrada_en >= abierta_en)
);


CREATE TABLE sesiones_mesa_mesas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  sesion_mesa_id UUID NOT NULL,
  mesa_id UUID NOT NULL,
  desde TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  hasta TIMESTAMPTZ,
  usuario_id UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK (hasta IS NULL OR hasta > desde)
);


CREATE TABLE reservas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  nombre_cliente TEXT NOT NULL,
  telefono TEXT,
  inicio TIMESTAMPTZ NOT NULL,
  fin TIMESTAMPTZ NOT NULL,
  personas INTEGER NOT NULL CHECK (personas > 0),
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','confirmada','atendida','cancelada','no_asistio')),
  creado_por UUID NOT NULL,
  observaciones TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK (fin > inicio)
);


CREATE TABLE reservas_mesas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  reserva_id UUID NOT NULL,
  mesa_id UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, reserva_id, mesa_id)
);


CREATE TABLE pedidos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  codigo TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('local','delivery','pickup')),
  sesion_mesa_id UUID,
  creado_por UUID NOT NULL,
  tomado_por UUID NOT NULL,
  modificado_por UUID NOT NULL,
  confirmado_por UUID,
  confirmado_en TIMESTAMPTZ,
  cancelado_por UUID,
  cancelado_en TIMESTAMPTZ,
  motivo_cancelacion TEXT,
  cliente_nombre TEXT,
  estado TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','confirmado','en_preparacion','listo','servido','finalizado','cancelado')),
  observaciones TEXT,
  clave_operacion UUID NOT NULL,
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK ((tipo = 'local') = (sesion_mesa_id IS NOT NULL)),
  CHECK (estado <> 'cancelado' OR (cancelado_por IS NOT NULL AND cancelado_en IS NOT NULL AND coalesce(btrim(motivo_cancelacion),'') <> '')),
  CHECK ((confirmado_por IS NULL) = (confirmado_en IS NULL)),
  UNIQUE (empresa_id, sucursal_id, codigo),
  UNIQUE (empresa_id, clave_operacion)
);


CREATE TABLE pedidos_detalle (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  pedido_id UUID NOT NULL,
  producto_sucursal_id UUID NOT NULL,
  nombre_producto TEXT NOT NULL,
  cantidad NUMERIC(20,6) NOT NULL CHECK (cantidad > 0),
  precio_unitario NUMERIC(18,2) NOT NULL CHECK (precio_unitario >= 0),
  modalidad TEXT NOT NULL CHECK (modalidad IN ('directa','preparado','sin_control')),
  receta_id UUID,
  insumo_preparado_id UUID,
  impuestos_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  importe_impuesto NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (importe_impuesto >= 0),
  importe_original NUMERIC(18,2) NOT NULL CHECK (importe_original >= 0),
  secuencia BIGINT NOT NULL CHECK (secuencia > 0),
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','en_preparacion','listo','servido','cancelado')),
  observaciones TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK ((modalidad = 'directa' AND receta_id IS NOT NULL AND insumo_preparado_id IS NULL) OR (modalidad = 'preparado' AND insumo_preparado_id IS NOT NULL AND receta_id IS NULL) OR (modalidad = 'sin_control' AND receta_id IS NULL AND insumo_preparado_id IS NULL)),
  UNIQUE (empresa_id, pedido_id, secuencia),
  UNIQUE (empresa_id, sucursal_id, pedido_id, id)
);


CREATE TABLE pedidos_eventos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  pedido_id UUID NOT NULL,
  pedido_detalle_id UUID,
  usuario_id UUID,
  actor_tipo TEXT NOT NULL DEFAULT 'usuario' CHECK (actor_tipo IN ('usuario','sistema')),
  accion TEXT NOT NULL,
  estado_anterior TEXT,
  estado_nuevo TEXT,
  motivo TEXT,
  datos JSONB NOT NULL DEFAULT '{}'::jsonb,
  ocurrido_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  clave_evento UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK (actor_tipo <> 'usuario' OR usuario_id IS NOT NULL),
  UNIQUE (empresa_id, clave_evento)
);


CREATE TABLE delivery_info (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  pedido_id UUID NOT NULL,
  empresa_entrega TEXT,
  conductor TEXT,
  telefono_conductor TEXT,
  receptor TEXT NOT NULL,
  telefono_receptor TEXT NOT NULL,
  direccion TEXT NOT NULL,
  referencia TEXT,
  programado_en TIMESTAMPTZ,
  entregado_en TIMESTAMPTZ,
  entregado_por UUID,
  observaciones TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, pedido_id)
);


CREATE TABLE pickup_info (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  pedido_id UUID NOT NULL,
  solicitante TEXT NOT NULL,
  telefono_solicitante TEXT,
  persona_retira TEXT NOT NULL,
  telefono_retira TEXT,
  programado_en TIMESTAMPTZ,
  retirado_en TIMESTAMPTZ,
  entregado_por UUID,
  observaciones TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, pedido_id)
);


CREATE TABLE estaciones_cocina (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  nombre TEXT NOT NULL,
  activa BOOLEAN NOT NULL DEFAULT true,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, sucursal_id, nombre)
);


CREATE TABLE productos_estaciones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  producto_sucursal_id UUID NOT NULL,
  estacion_id UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, producto_sucursal_id, estacion_id)
);


CREATE TABLE comandas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  pedido_id UUID NOT NULL,
  estacion_id UUID NOT NULL,
  enviado_por UUID NOT NULL,
  enviado_en TIMESTAMPTZ NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  clave_operacion UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, pedido_id, estacion_id, revision),
  UNIQUE (empresa_id, clave_operacion)
);


CREATE TABLE comandas_detalle (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  comanda_id UUID NOT NULL,
  pedido_detalle_id UUID NOT NULL,
  cantidad NUMERIC(20,6) NOT NULL CHECK (cantidad > 0),
  cantidad_iniciada NUMERIC(20,6) NOT NULL DEFAULT 0 CHECK (cantidad_iniciada >= 0 AND cantidad_iniciada <= cantidad),
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','en_preparacion','listo','servido','cancelado')),
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, comanda_id, pedido_detalle_id)
);


CREATE TABLE cocina_eventos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  comanda_detalle_id UUID NOT NULL,
  usuario_id UUID,
  actor_tipo TEXT NOT NULL CHECK (actor_tipo IN ('usuario','sistema')),
  estado_anterior TEXT,
  estado_nuevo TEXT NOT NULL,
  ocurrido_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  motivo TEXT,
  clave_evento UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK (actor_tipo <> 'usuario' OR usuario_id IS NOT NULL),
  UNIQUE (empresa_id, clave_evento)
);


CREATE TABLE producciones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  codigo TEXT NOT NULL,
  receta_id UUID NOT NULL,
  modalidad TEXT NOT NULL CHECK (modalidad IN ('directa','anticipada')),
  pedido_detalle_id UUID,
  evento_catering_id UUID,
  cantidad_elaborada NUMERIC(20,6) NOT NULL CHECK (cantidad_elaborada > 0),
  unidad_id UUID NOT NULL,
  receta_snapshot JSONB NOT NULL CHECK (jsonb_typeof(receta_snapshot) = 'object'),
  estado TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','confirmada','cancelada')),
  producido_por UUID NOT NULL,
  iniciado_en TIMESTAMPTZ NOT NULL,
  finalizado_en TIMESTAMPTZ,
  clave_operacion UUID NOT NULL,
  observaciones TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK ((modalidad = 'directa') = (pedido_detalle_id IS NOT NULL)),
  CHECK (finalizado_en IS NULL OR finalizado_en >= iniciado_en),
  UNIQUE (empresa_id, sucursal_id, codigo),
  UNIQUE (empresa_id, clave_operacion)
);


CREATE TABLE producciones_detalle (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  produccion_id UUID NOT NULL,
  existencia_id UUID NOT NULL,
  cantidad_consumida_base NUMERIC(20,6) NOT NULL CHECK (cantidad_consumida_base > 0),
  cantidad_merma_base NUMERIC(20,6) NOT NULL DEFAULT 0 CHECK (cantidad_merma_base >= 0 AND cantidad_merma_base <= cantidad_consumida_base),
  costo_unitario_base NUMERIC(20,6) CHECK (costo_unitario_base >= 0),
  observaciones TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id)
);


CREATE TABLE porciones_preparadas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  produccion_id UUID NOT NULL,
  existencia_id UUID NOT NULL,
  cantidad_producida_base NUMERIC(20,6) NOT NULL CHECK (cantidad_producida_base > 0),
  numero_porciones INTEGER CHECK (numero_porciones > 0),
  peso_neto NUMERIC(20,6) CHECK (peso_neto > 0),
  unidad_peso_id UUID,
  producido_en TIMESTAMPTZ NOT NULL,
  observaciones TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK ((peso_neto IS NULL) = (unidad_peso_id IS NULL)),
  UNIQUE (empresa_id, produccion_id, existencia_id)
);


CREATE TABLE consumos_pedidos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  pedido_detalle_id UUID NOT NULL,
  existencia_id UUID NOT NULL,
  cantidad_base NUMERIC(20,6) NOT NULL CHECK (cantidad_base > 0),
  registrado_por UUID NOT NULL,
  ocurrido_en TIMESTAMPTZ NOT NULL,
  clave_operacion UUID NOT NULL,
  indice_operacion INTEGER NOT NULL CHECK (indice_operacion > 0),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, clave_operacion, indice_operacion)
);


CREATE TABLE movimientos_inventario (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  existencia_id UUID NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('recepcion','traslado_salida','traslado_transito_entrada','traslado_transito_salida','traslado_entrada','consumo_produccion','entrada_produccion','consumo_pedido','ajuste','merma','consumo_manual','apertura','recuperacion')),
  cantidad_delta NUMERIC(20,6) NOT NULL CHECK (cantidad_delta <> 0),
  version_saldo BIGINT NOT NULL CHECK (version_saldo > 1),
  usuario_id UUID NOT NULL,
  ocurrido_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  fecha_efectiva TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  motivo TEXT NOT NULL CHECK (btrim(motivo) <> ''),
  recepcion_detalle_id UUID,
  traslado_despacho_id UUID,
  traslado_recepcion_id UUID,
  produccion_detalle_id UUID,
  porcion_preparada_id UUID,
  consumo_pedido_id UUID,
  ajuste_detalle_id UUID,
  corrige_movimiento_id UUID,
  evento_catering_id UUID,
  clave_operacion UUID NOT NULL,
  indice_operacion INTEGER NOT NULL CHECK (indice_operacion > 0),
  hash_solicitud TEXT NOT NULL CHECK (hash_solicitud ~ '^[0-9a-f]{64}$'),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK (num_nonnulls(recepcion_detalle_id,traslado_despacho_id,traslado_recepcion_id,produccion_detalle_id,porcion_preparada_id,consumo_pedido_id,ajuste_detalle_id) = CASE WHEN tipo IN ('merma','consumo_manual','apertura','recuperacion') THEN 0 ELSE 1 END),
  CHECK ((tipo = 'ajuste') = (ajuste_detalle_id IS NOT NULL)),
  CHECK ((tipo = 'recepcion') = (recepcion_detalle_id IS NOT NULL)),
  CHECK ((tipo IN ('traslado_salida','traslado_transito_entrada')) = (traslado_despacho_id IS NOT NULL)),
  CHECK ((tipo IN ('traslado_transito_salida','traslado_entrada')) = (traslado_recepcion_id IS NOT NULL)),
  CHECK ((tipo = 'consumo_produccion') = (produccion_detalle_id IS NOT NULL)),
  CHECK ((tipo = 'entrada_produccion') = (porcion_preparada_id IS NOT NULL)),
  CHECK ((tipo = 'consumo_pedido') = (consumo_pedido_id IS NOT NULL)),
  CHECK (tipo NOT IN ('recepcion','entrada_produccion','traslado_entrada','traslado_transito_entrada','apertura','recuperacion') OR cantidad_delta > 0),
  CHECK (tipo NOT IN ('consumo_produccion','consumo_pedido','traslado_salida','traslado_transito_salida','merma','consumo_manual') OR cantidad_delta < 0),
  CHECK (corrige_movimiento_id IS NULL OR corrige_movimiento_id <> id),
  UNIQUE (empresa_id, existencia_id, version_saldo),
  UNIQUE (empresa_id, clave_operacion, indice_operacion),
  UNIQUE (empresa_id, sucursal_id, existencia_id, id)
);


CREATE TABLE autorizaciones_operativas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  accion TEXT NOT NULL CHECK (accion IN ('cancelar_enviado','modificar_enviado','retiro_efectivo','cierre_diferencia','corregir_cierre','traspaso_efectivo','recuperar_inventario')),
  solicitado_por UUID NOT NULL,
  revisado_por UUID,
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','aprobada','rechazada')),
  motivo TEXT NOT NULL CHECK (btrim(motivo) <> ''),
  payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  hash_payload TEXT NOT NULL CHECK (hash_payload ~ '^[0-9a-f]{64}$'),
  version_objetivo BIGINT NOT NULL CHECK (version_objetivo > 0),
  revisado_en TIMESTAMPTZ,
  clave_operacion UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK ((estado = 'pendiente') = (revisado_por IS NULL AND revisado_en IS NULL)),
  UNIQUE (empresa_id, clave_operacion)
);


CREATE TABLE pedidos_revisiones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  pedido_detalle_id UUID NOT NULL,
  autorizacion_id UUID,
  usuario_id UUID NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  anterior JSONB NOT NULL,
  nuevo JSONB NOT NULL,
  motivo TEXT NOT NULL CHECK (btrim(motivo) <> ''),
  clave_operacion UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, pedido_detalle_id, version),
  UNIQUE (empresa_id, clave_operacion)
);


CREATE TABLE cuentas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  pedido_id UUID NOT NULL,
  nombre TEXT NOT NULL,
  modalidad_division TEXT NOT NULL DEFAULT 'sin_dividir' CHECK (modalidad_division IN ('sin_dividir','productos','personas','importes')),
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, sucursal_id, pedido_id, id)
);


CREATE TABLE cuentas_asignaciones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  pedido_id UUID NOT NULL,
  cuenta_id UUID NOT NULL,
  pedido_detalle_id UUID NOT NULL,
  cantidad NUMERIC(20,6) CHECK (cantidad > 0),
  importe_original NUMERIC(18,2) NOT NULL CHECK (importe_original >= 0),
  secuencia BIGINT NOT NULL CHECK (secuencia > 0),
  creado_por UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, cuenta_id, secuencia)
);


CREATE TABLE cuentas_eventos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  asignacion_id UUID NOT NULL,
  asignacion_pareja_id UUID,
  autorizacion_id UUID,
  revision_id UUID,
  tipo TEXT NOT NULL CHECK (tipo IN ('redistribucion','descuento','correccion_autorizada')),
  importe_delta NUMERIC(18,2) NOT NULL CHECK (importe_delta <> 0),
  usuario_id UUID NOT NULL,
  motivo TEXT NOT NULL,
  clave_operacion UUID NOT NULL,
  indice_operacion INTEGER NOT NULL CHECK (indice_operacion > 0),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, clave_operacion, indice_operacion)
);


CREATE TABLE metodos_pago (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  codigo TEXT NOT NULL CHECK (codigo <> 'mixto'),
  nombre TEXT NOT NULL,
  es_efectivo BOOLEAN NOT NULL DEFAULT false,
  activo BOOLEAN NOT NULL DEFAULT true,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, codigo)
);


CREATE TABLE cajas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  codigo TEXT NOT NULL,
  nombre TEXT NOT NULL,
  activa BOOLEAN NOT NULL DEFAULT true,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, sucursal_id, codigo)
);


CREATE TABLE cajas_usuarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  caja_id UUID NOT NULL,
  usuario_id UUID NOT NULL,
  activo BOOLEAN NOT NULL DEFAULT true,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, caja_id, usuario_id)
);


CREATE TABLE cajas_metodos_pago (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  caja_id UUID NOT NULL,
  metodo_pago_id UUID NOT NULL,
  activo BOOLEAN NOT NULL DEFAULT true,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, caja_id, metodo_pago_id)
);


CREATE TABLE turnos_caja (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  caja_id UUID NOT NULL,
  cajero_id UUID NOT NULL,
  estado TEXT NOT NULL DEFAULT 'abierto' CHECK (estado IN ('abierto','cerrando','cerrado')),
  abierto_en TIMESTAMPTZ NOT NULL,
  inicio_cierre_en TIMESTAMPTZ,
  cerrado_en TIMESTAMPTZ,
  cerrado_por UUID,
  fondo_inicial NUMERIC(18,2) NOT NULL CHECK (fondo_inicial >= 0),
  efectivo_esperado NUMERIC(18,2),
  efectivo_contado NUMERIC(18,2) CHECK (efectivo_contado >= 0),
  diferencia NUMERIC(18,2) GENERATED ALWAYS AS (efectivo_contado - efectivo_esperado) STORED,
  autorizacion_cierre_id UUID,
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  observaciones TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK (estado <> 'cerrado' OR (cerrado_en IS NOT NULL AND cerrado_por IS NOT NULL AND inicio_cierre_en IS NOT NULL AND efectivo_esperado IS NOT NULL AND efectivo_contado IS NOT NULL)),
  CHECK (estado = 'abierto' OR inicio_cierre_en IS NOT NULL),
  CHECK (cerrado_en IS NULL OR cerrado_en >= abierto_en),
  CHECK (efectivo_contado IS NULL OR efectivo_esperado IS NULL OR efectivo_contado = efectivo_esperado OR autorizacion_cierre_id IS NOT NULL)
);


CREATE TABLE intentos_pago (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  cuenta_id UUID NOT NULL,
  turno_id UUID NOT NULL,
  cajero_id UUID NOT NULL,
  estado TEXT NOT NULL DEFAULT 'admitido' CHECK (estado IN ('admitido','confirmado','rechazado','requiere_revision')),
  efectivo_declarado NUMERIC(18,2) CHECK (efectivo_declarado >= 0),
  clave_operacion UUID NOT NULL,
  hash_solicitud TEXT NOT NULL CHECK (hash_solicitud ~ '^[0-9a-f]{64}$'),
  resuelto_en TIMESTAMPTZ,
  resolucion TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, clave_operacion)
);


CREATE TABLE intentos_pago_eventos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  intento_id UUID NOT NULL,
  usuario_id UUID,
  estado TEXT NOT NULL,
  datos JSONB NOT NULL DEFAULT '{}'::jsonb,
  clave_evento UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, clave_evento)
);


CREATE TABLE pagos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  cuenta_id UUID NOT NULL,
  turno_id UUID NOT NULL,
  intento_id UUID NOT NULL,
  registrado_por UUID NOT NULL,
  pagado_en TIMESTAMPTZ NOT NULL,
  importe_total NUMERIC(18,2) NOT NULL CHECK (importe_total > 0),
  clave_operacion UUID NOT NULL,
  hash_solicitud TEXT NOT NULL CHECK (hash_solicitud ~ '^[0-9a-f]{64}$'),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, intento_id),
  UNIQUE (empresa_id, clave_operacion)
);


CREATE TABLE pagos_partes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  pago_id UUID NOT NULL,
  metodo_id UUID NOT NULL,
  principal NUMERIC(18,2) NOT NULL CHECK (principal >= 0),
  propina NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (propina >= 0),
  recibido NUMERIC(18,2),
  cambio NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (cambio >= 0),
  referencia TEXT,
  tarjeta_ultimos_cuatro CHAR(4) CHECK (tarjeta_ultimos_cuatro ~ '^[0-9]{4}$'),
  referencia_autorizacion TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK (principal + propina > 0),
  CHECK (recibido IS NULL OR recibido >= principal + propina)
);


CREATE TABLE pagos_imputaciones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  pago_parte_id UUID NOT NULL,
  asignacion_id UUID NOT NULL,
  importe NUMERIC(18,2) NOT NULL CHECK (importe > 0),
  cantidad NUMERIC(20,6) CHECK (cantidad > 0),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, pago_parte_id, asignacion_id)
);


CREATE TABLE propinas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  pago_parte_id UUID NOT NULL,
  beneficiario_id UUID NOT NULL,
  importe NUMERIC(18,2) NOT NULL CHECK (importe > 0),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id)
);


CREATE TABLE desembolsos_propinas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  turno_id UUID NOT NULL,
  beneficiario_id UUID NOT NULL,
  entregado_por UUID NOT NULL,
  autorizacion_id UUID NOT NULL,
  importe NUMERIC(18,2) NOT NULL CHECK (importe > 0),
  entregado_en TIMESTAMPTZ NOT NULL,
  clave_operacion UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, clave_operacion)
);


CREATE TABLE desembolsos_propinas_detalle (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  desembolso_id UUID NOT NULL,
  propina_id UUID NOT NULL,
  importe NUMERIC(18,2) NOT NULL CHECK (importe > 0),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, desembolso_id, propina_id)
);


CREATE TABLE ajustes_cierre (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  turno_original_id UUID NOT NULL,
  turno_real_id UUID,
  autorizacion_id UUID NOT NULL,
  importe NUMERIC(18,2) NOT NULL,
  motivo TEXT NOT NULL CHECK (btrim(motivo) <> ''),
  usuario_id UUID NOT NULL,
  clave_operacion UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, clave_operacion)
);


CREATE TABLE traspasos_efectivo (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  turno_origen_id UUID NOT NULL,
  turno_destino_id UUID,
  modo TEXT NOT NULL CHECK (modo IN ('custodia_apertura','movimientos_activos')),
  importe NUMERIC(18,2) NOT NULL CHECK (importe > 0),
  entregado_por UUID NOT NULL,
  recibido_por UUID,
  entregado_en TIMESTAMPTZ NOT NULL,
  recibido_en TIMESTAMPTZ,
  autorizacion_id UUID,
  clave_operacion UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK (turno_destino_id IS NULL OR turno_origen_id <> turno_destino_id),
  CHECK ((recibido_por IS NULL) = (recibido_en IS NULL)),
  UNIQUE (empresa_id, clave_operacion)
);


CREATE TABLE movimientos_caja (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  turno_id UUID NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('cobro','ingreso','retiro','propina_entregada','ajuste_cierre','traspaso_salida','traspaso_entrada')),
  importe_delta NUMERIC(18,2) NOT NULL CHECK (importe_delta <> 0),
  pago_parte_id UUID,
  desembolso_id UUID,
  ajuste_cierre_id UUID,
  traspaso_id UUID,
  autorizacion_id UUID,
  usuario_id UUID NOT NULL,
  motivo TEXT NOT NULL CHECK (btrim(motivo) <> ''),
  ocurrido_en TIMESTAMPTZ NOT NULL,
  clave_operacion UUID NOT NULL,
  indice_operacion INTEGER NOT NULL CHECK (indice_operacion > 0),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK (tipo NOT IN ('retiro','propina_entregada','traspaso_salida') OR importe_delta < 0),
  CHECK (tipo NOT IN ('cobro','ingreso','traspaso_entrada') OR importe_delta > 0),
  CHECK (tipo <> 'retiro' OR autorizacion_id IS NOT NULL),
  CHECK ((tipo = 'cobro') = (pago_parte_id IS NOT NULL)),
  CHECK ((tipo = 'propina_entregada') = (desembolso_id IS NOT NULL)),
  CHECK ((tipo = 'ajuste_cierre') = (ajuste_cierre_id IS NOT NULL)),
  CHECK ((tipo IN ('traspaso_salida','traspaso_entrada')) = (traspaso_id IS NOT NULL)),
  UNIQUE (empresa_id, clave_operacion, indice_operacion)
);


CREATE TABLE descuentos_solicitudes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  pedido_id UUID NOT NULL,
  cuenta_id UUID,
  tipo TEXT NOT NULL CHECK (tipo IN ('porcentaje','importe')),
  valor_solicitado NUMERIC(18,4) NOT NULL CHECK (valor_solicitado > 0),
  valor_aprobado NUMERIC(18,4) CHECK (valor_aprobado > 0),
  solicitado_por UUID NOT NULL,
  revisado_por UUID,
  revisado_en TIMESTAMPTZ,
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','aprobado','rechazado')),
  motivo TEXT NOT NULL CHECK (btrim(motivo) <> ''),
  version_pedido BIGINT NOT NULL CHECK (version_pedido > 0),
  base_elegible NUMERIC(18,2) NOT NULL CHECK (base_elegible > 0),
  excepcion_acumulacion BOOLEAN NOT NULL DEFAULT false,
  calculo JSONB NOT NULL,
  clave_operacion UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK (tipo <> 'porcentaje' OR (valor_solicitado <= 100 AND (valor_aprobado IS NULL OR valor_aprobado <= 100))),
  CHECK (estado <> 'aprobado' OR (valor_aprobado IS NOT NULL AND revisado_por IS NOT NULL AND revisado_en IS NOT NULL)),
  UNIQUE (empresa_id, clave_operacion)
);


CREATE TABLE descuentos_solicitudes_detalle (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  solicitud_id UUID NOT NULL,
  asignacion_id UUID NOT NULL,
  base_elegible NUMERIC(18,2) NOT NULL CHECK (base_elegible > 0),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, solicitud_id, asignacion_id)
);


CREATE TABLE descuentos_aplicados (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  solicitud_id UUID NOT NULL,
  aplicado_por UUID NOT NULL,
  importe NUMERIC(18,2) NOT NULL CHECK (importe > 0),
  calculo_snapshot JSONB NOT NULL,
  clave_operacion UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, solicitud_id),
  UNIQUE (empresa_id, clave_operacion)
);


CREATE TABLE descuentos_asignaciones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  descuento_id UUID NOT NULL,
  asignacion_id UUID NOT NULL,
  evento_cuenta_id UUID NOT NULL,
  importe NUMERIC(18,2) NOT NULL CHECK (importe > 0),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, descuento_id, asignacion_id),
  UNIQUE (empresa_id, evento_cuenta_id)
);


CREATE TABLE documentos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('precuenta','comprobante_pago','diferencia_inventario','recepcion','cierre_caja')),
  codigo TEXT NOT NULL,
  cuenta_id UUID,
  pago_id UUID,
  ajuste_id UUID,
  recepcion_id UUID,
  turno_id UUID,
  emitido_por UUID NOT NULL,
  emitido_en TIMESTAMPTZ NOT NULL,
  snapshot JSONB NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  clave_operacion UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK ((tipo = 'precuenta' AND cuenta_id IS NOT NULL AND num_nonnulls(pago_id,ajuste_id,recepcion_id,turno_id)=0) OR (tipo = 'comprobante_pago' AND pago_id IS NOT NULL AND num_nonnulls(ajuste_id,recepcion_id,turno_id)=0) OR (tipo = 'diferencia_inventario' AND ajuste_id IS NOT NULL AND num_nonnulls(cuenta_id,pago_id,recepcion_id,turno_id)=0) OR (tipo = 'recepcion' AND recepcion_id IS NOT NULL AND num_nonnulls(cuenta_id,pago_id,ajuste_id,turno_id)=0) OR (tipo = 'cierre_caja' AND turno_id IS NOT NULL AND num_nonnulls(cuenta_id,pago_id,ajuste_id,recepcion_id)=0)),
  UNIQUE (empresa_id, sucursal_id, codigo),
  UNIQUE (empresa_id, clave_operacion)
);


CREATE TABLE documentos_detalle (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  documento_id UUID NOT NULL,
  descripcion TEXT NOT NULL,
  cantidad NUMERIC(20,6) NOT NULL CHECK (cantidad > 0),
  precio_unitario NUMERIC(18,2) NOT NULL CHECK (precio_unitario >= 0),
  importe NUMERIC(18,2) NOT NULL CHECK (importe >= 0),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id)
);


CREATE TABLE impresoras (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  nombre TEXT NOT NULL,
  conexion TEXT NOT NULL CHECK (conexion IN ('red','usb','sistema')),
  direccion TEXT,
  puerto INTEGER CHECK (puerto BETWEEN 1 AND 65535),
  ancho_papel_mm INTEGER CHECK (ancho_papel_mm > 0),
  activa BOOLEAN NOT NULL DEFAULT true,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  UNIQUE (empresa_id, sucursal_id, nombre)
);


CREATE TABLE rutas_impresion (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  impresora_id UUID NOT NULL,
  caja_id UUID,
  estacion_id UUID,
  proposito TEXT NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK (num_nonnulls(caja_id, estacion_id) = 1)
);


CREATE TABLE trabajos_impresion (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  impresora_id UUID NOT NULL,
  documento_id UUID,
  comanda_id UUID,
  reimpresion_de_id UUID,
  solicitado_por UUID NOT NULL,
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','enviando','enviado','fallido','incierto')),
  clave_operacion UUID NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK (num_nonnulls(documento_id, comanda_id) = 1),
  CHECK (reimpresion_de_id IS NULL OR reimpresion_de_id <> id),
  UNIQUE (empresa_id, clave_operacion)
);


CREATE TABLE intentos_impresion (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID NOT NULL,
  trabajo_id UUID NOT NULL,
  numero INTEGER NOT NULL CHECK (numero > 0),
  iniciado_en TIMESTAMPTZ NOT NULL,
  finalizado_en TIMESTAMPTZ,
  estado_transporte TEXT NOT NULL CHECK (estado_transporte IN ('pendiente','enviado','fallido','incierto')),
  estado_fisico TEXT NOT NULL DEFAULT 'desconocido' CHECK (estado_fisico IN ('desconocido','verificado')),
  evidencia TEXT,
  error_codigo TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, sucursal_id, id),
  CHECK (finalizado_en IS NULL OR finalizado_en >= iniciado_en),
  CHECK (estado_fisico <> 'verificado' OR coalesce(btrim(evidencia),'') <> ''),
  UNIQUE (empresa_id, trabajo_id, numero)
);


CREATE TABLE auditoria_eventos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  sucursal_id UUID,
  usuario_id UUID,
  sesion_id UUID,
  actor_tipo TEXT NOT NULL CHECK (actor_tipo IN ('usuario','sistema')),
  modulo TEXT NOT NULL,
  entidad TEXT NOT NULL,
  registro_id UUID,
  accion TEXT NOT NULL CHECK (btrim(accion) <> ''),
  datos_anteriores JSONB,
  datos_nuevos JSONB,
  motivo TEXT,
  ocurrido_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  ip INET,
  clave_operacion UUID,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (empresa_id, id),
  CHECK (actor_tipo <> 'usuario' OR usuario_id IS NOT NULL)
);


ALTER TABLE sucursales ADD CONSTRAINT fk_001_sucursales FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE usuarios ADD CONSTRAINT fk_002_usuarios FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE roles ADD CONSTRAINT fk_003_roles FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE permisos ADD CONSTRAINT fk_004_permisos FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE roles_permisos ADD CONSTRAINT fk_005_roles_permisos FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE roles_permisos ADD CONSTRAINT fk_006_roles_permisos FOREIGN KEY (empresa_id, rol_id) REFERENCES roles (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE roles_permisos ADD CONSTRAINT fk_007_roles_permisos FOREIGN KEY (empresa_id, permiso_id) REFERENCES permisos (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE usuarios_sucursales_roles ADD CONSTRAINT fk_008_usuarios_sucursales_roles FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE usuarios_sucursales_roles ADD CONSTRAINT fk_009_usuarios_sucursales_roles FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE usuarios_sucursales_roles ADD CONSTRAINT fk_010_usuarios_sucursales_roles FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE usuarios_sucursales_roles ADD CONSTRAINT fk_011_usuarios_sucursales_roles FOREIGN KEY (empresa_id, rol_id) REFERENCES roles (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE sesiones_usuario ADD CONSTRAINT fk_012_sesiones_usuario FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE sesiones_usuario ADD CONSTRAINT fk_013_sesiones_usuario FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE sesiones_usuario ADD CONSTRAINT fk_014_sesiones_usuario FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE configuraciones ADD CONSTRAINT fk_015_configuraciones FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE configuraciones ADD CONSTRAINT fk_016_configuraciones FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE configuraciones ADD CONSTRAINT fk_017_configuraciones FOREIGN KEY (empresa_id, modificado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE unidades_medida ADD CONSTRAINT fk_018_unidades_medida FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE categorias_insumos ADD CONSTRAINT fk_019_categorias_insumos FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE insumos ADD CONSTRAINT fk_020_insumos FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE insumos ADD CONSTRAINT fk_021_insumos FOREIGN KEY (empresa_id, categoria_id) REFERENCES categorias_insumos (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE insumos ADD CONSTRAINT fk_022_insumos FOREIGN KEY (empresa_id, unidad_base_id) REFERENCES unidades_medida (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE equivalencias_unidad ADD CONSTRAINT fk_023_equivalencias_unidad FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE equivalencias_unidad ADD CONSTRAINT fk_024_equivalencias_unidad FOREIGN KEY (empresa_id, insumo_id) REFERENCES insumos (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE equivalencias_unidad ADD CONSTRAINT fk_025_equivalencias_unidad FOREIGN KEY (empresa_id, unidad_origen_id) REFERENCES unidades_medida (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE equivalencias_unidad ADD CONSTRAINT fk_026_equivalencias_unidad FOREIGN KEY (empresa_id, creado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE proveedores ADD CONSTRAINT fk_027_proveedores FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE insumos_proveedores ADD CONSTRAINT fk_028_insumos_proveedores FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE insumos_proveedores ADD CONSTRAINT fk_029_insumos_proveedores FOREIGN KEY (empresa_id, insumo_id) REFERENCES insumos (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE insumos_proveedores ADD CONSTRAINT fk_030_insumos_proveedores FOREIGN KEY (empresa_id, proveedor_id) REFERENCES proveedores (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE ubicaciones_inventario ADD CONSTRAINT fk_031_ubicaciones_inventario FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE ubicaciones_inventario ADD CONSTRAINT fk_032_ubicaciones_inventario FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE ubicaciones_inventario ADD CONSTRAINT fk_033_ubicaciones_inventario FOREIGN KEY (empresa_id, sucursal_id, padre_id) REFERENCES ubicaciones_inventario (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE lotes_insumos ADD CONSTRAINT fk_034_lotes_insumos FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE lotes_insumos ADD CONSTRAINT fk_035_lotes_insumos FOREIGN KEY (empresa_id, insumo_id) REFERENCES insumos (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE lotes_insumos ADD CONSTRAINT fk_036_lotes_insumos FOREIGN KEY (empresa_id, proveedor_id) REFERENCES proveedores (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE existencias ADD CONSTRAINT fk_037_existencias FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE existencias ADD CONSTRAINT fk_038_existencias FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE existencias ADD CONSTRAINT fk_039_existencias FOREIGN KEY (empresa_id, insumo_id) REFERENCES insumos (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE existencias ADD CONSTRAINT fk_040_existencias FOREIGN KEY (empresa_id, sucursal_id, ubicacion_id) REFERENCES ubicaciones_inventario (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE existencias ADD CONSTRAINT fk_041_existencias FOREIGN KEY (empresa_id, insumo_id, lote_id) REFERENCES lotes_insumos (empresa_id, insumo_id, id) ON DELETE RESTRICT;

ALTER TABLE politicas_stock ADD CONSTRAINT fk_042_politicas_stock FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE politicas_stock ADD CONSTRAINT fk_043_politicas_stock FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE politicas_stock ADD CONSTRAINT fk_044_politicas_stock FOREIGN KEY (empresa_id, insumo_id) REFERENCES insumos (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE politicas_stock ADD CONSTRAINT fk_045_politicas_stock FOREIGN KEY (empresa_id, creado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE politicas_stock ADD CONSTRAINT fk_046_politicas_stock FOREIGN KEY (empresa_id, modificado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE politicas_stock ADD CONSTRAINT fk_047_politicas_stock FOREIGN KEY (empresa_id, sucursal_id, ubicacion_id) REFERENCES ubicaciones_inventario (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE compras ADD CONSTRAINT fk_048_compras FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE compras ADD CONSTRAINT fk_049_compras FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE compras ADD CONSTRAINT fk_050_compras FOREIGN KEY (empresa_id, proveedor_id) REFERENCES proveedores (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE compras ADD CONSTRAINT fk_051_compras FOREIGN KEY (empresa_id, registrado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE compras_detalle ADD CONSTRAINT fk_052_compras_detalle FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE compras_detalle ADD CONSTRAINT fk_053_compras_detalle FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE compras_detalle ADD CONSTRAINT fk_054_compras_detalle FOREIGN KEY (empresa_id, sucursal_id, compra_id) REFERENCES compras (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE compras_detalle ADD CONSTRAINT fk_055_compras_detalle FOREIGN KEY (empresa_id, insumo_id) REFERENCES insumos (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE compras_detalle ADD CONSTRAINT fk_056_compras_detalle FOREIGN KEY (empresa_id, unidad_id) REFERENCES unidades_medida (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE recepciones ADD CONSTRAINT fk_057_recepciones FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE recepciones ADD CONSTRAINT fk_058_recepciones FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE recepciones ADD CONSTRAINT fk_059_recepciones FOREIGN KEY (empresa_id, recibido_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE recepciones_detalle ADD CONSTRAINT fk_060_recepciones_detalle FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE recepciones_detalle ADD CONSTRAINT fk_061_recepciones_detalle FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE recepciones_detalle ADD CONSTRAINT fk_062_recepciones_detalle FOREIGN KEY (empresa_id, sucursal_id, recepcion_id) REFERENCES recepciones (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE recepciones_detalle ADD CONSTRAINT fk_063_recepciones_detalle FOREIGN KEY (empresa_id, sucursal_id, compra_detalle_id) REFERENCES compras_detalle (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE recepciones_detalle ADD CONSTRAINT fk_064_recepciones_detalle FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES existencias (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE recepciones_detalle ADD CONSTRAINT fk_065_recepciones_detalle FOREIGN KEY (empresa_id, proveedor_id) REFERENCES proveedores (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE recepciones_detalle ADD CONSTRAINT fk_066_recepciones_detalle FOREIGN KEY (empresa_id, unidad_id) REFERENCES unidades_medida (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE eventos_catering ADD CONSTRAINT fk_067_eventos_catering FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE eventos_catering ADD CONSTRAINT fk_068_eventos_catering FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE eventos_catering ADD CONSTRAINT fk_069_eventos_catering FOREIGN KEY (empresa_id, creado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE catering_planificacion ADD CONSTRAINT fk_070_catering_planificacion FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE catering_planificacion ADD CONSTRAINT fk_071_catering_planificacion FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE catering_planificacion ADD CONSTRAINT fk_072_catering_planificacion FOREIGN KEY (empresa_id, sucursal_id, evento_id) REFERENCES eventos_catering (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE catering_planificacion ADD CONSTRAINT fk_073_catering_planificacion FOREIGN KEY (empresa_id, insumo_id) REFERENCES insumos (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE catering_planificacion ADD CONSTRAINT fk_074_catering_planificacion FOREIGN KEY (empresa_id, unidad_id) REFERENCES unidades_medida (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE traslados ADD CONSTRAINT fk_075_traslados FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE traslados ADD CONSTRAINT fk_076_traslados FOREIGN KEY (empresa_id, solicitado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE traslados ADD CONSTRAINT fk_077_traslados FOREIGN KEY (empresa_id, autorizado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE traslados ADD CONSTRAINT fk_078_traslados FOREIGN KEY (empresa_id, entregado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE traslados ADD CONSTRAINT fk_079_traslados FOREIGN KEY (empresa_id, recibido_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE traslados ADD CONSTRAINT fk_080_traslados FOREIGN KEY (empresa_id, evento_catering_id) REFERENCES eventos_catering (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE traslados_detalle ADD CONSTRAINT fk_081_traslados_detalle FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE traslados_detalle ADD CONSTRAINT fk_082_traslados_detalle FOREIGN KEY (empresa_id, traslado_id) REFERENCES traslados (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE traslados_detalle ADD CONSTRAINT fk_083_traslados_detalle FOREIGN KEY (empresa_id, existencia_origen_id) REFERENCES existencias (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE traslados_detalle ADD CONSTRAINT fk_084_traslados_detalle FOREIGN KEY (empresa_id, existencia_transito_id) REFERENCES existencias (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE traslados_detalle ADD CONSTRAINT fk_085_traslados_detalle FOREIGN KEY (empresa_id, existencia_destino_id) REFERENCES existencias (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE traslados_despachos ADD CONSTRAINT fk_086_traslados_despachos FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE traslados_despachos ADD CONSTRAINT fk_087_traslados_despachos FOREIGN KEY (empresa_id, traslado_detalle_id) REFERENCES traslados_detalle (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE traslados_despachos ADD CONSTRAINT fk_088_traslados_despachos FOREIGN KEY (empresa_id, entregado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE traslados_recepciones ADD CONSTRAINT fk_089_traslados_recepciones FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE traslados_recepciones ADD CONSTRAINT fk_090_traslados_recepciones FOREIGN KEY (empresa_id, despacho_id) REFERENCES traslados_despachos (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE traslados_recepciones ADD CONSTRAINT fk_091_traslados_recepciones FOREIGN KEY (empresa_id, recibido_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE conteos_inventario ADD CONSTRAINT fk_092_conteos_inventario FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE conteos_inventario ADD CONSTRAINT fk_093_conteos_inventario FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE conteos_inventario ADD CONSTRAINT fk_094_conteos_inventario FOREIGN KEY (empresa_id, sucursal_id, ubicacion_id) REFERENCES ubicaciones_inventario (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE conteos_inventario ADD CONSTRAINT fk_095_conteos_inventario FOREIGN KEY (empresa_id, responsable_id) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE conteos_inventario ADD CONSTRAINT fk_096_conteos_inventario FOREIGN KEY (empresa_id, supervisor_id) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE conteos_inventario ADD CONSTRAINT fk_097_conteos_inventario FOREIGN KEY (empresa_id, aprobado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE conteos_detalle ADD CONSTRAINT fk_098_conteos_detalle FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE conteos_detalle ADD CONSTRAINT fk_099_conteos_detalle FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE conteos_detalle ADD CONSTRAINT fk_100_conteos_detalle FOREIGN KEY (empresa_id, sucursal_id, conteo_id) REFERENCES conteos_inventario (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE conteos_detalle ADD CONSTRAINT fk_101_conteos_detalle FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES existencias (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE conteos_detalle ADD CONSTRAINT fk_102_conteos_detalle FOREIGN KEY (empresa_id, contado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE conteos_eventos ADD CONSTRAINT fk_103_conteos_eventos FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE conteos_eventos ADD CONSTRAINT fk_104_conteos_eventos FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE conteos_eventos ADD CONSTRAINT fk_105_conteos_eventos FOREIGN KEY (empresa_id, sucursal_id, conteo_id) REFERENCES conteos_inventario (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE conteos_eventos ADD CONSTRAINT fk_106_conteos_eventos FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE ajustes_inventario ADD CONSTRAINT fk_107_ajustes_inventario FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE ajustes_inventario ADD CONSTRAINT fk_108_ajustes_inventario FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE ajustes_inventario ADD CONSTRAINT fk_109_ajustes_inventario FOREIGN KEY (empresa_id, solicitado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE ajustes_inventario ADD CONSTRAINT fk_110_ajustes_inventario FOREIGN KEY (empresa_id, revisado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE ajustes_inventario ADD CONSTRAINT fk_111_ajustes_inventario FOREIGN KEY (empresa_id, sucursal_id, corrige_ajuste_id) REFERENCES ajustes_inventario (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE ajustes_inventario_detalle ADD CONSTRAINT fk_112_ajustes_inventario_detalle FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE ajustes_inventario_detalle ADD CONSTRAINT fk_113_ajustes_inventario_detalle FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE ajustes_inventario_detalle ADD CONSTRAINT fk_114_ajustes_inventario_detalle FOREIGN KEY (empresa_id, sucursal_id, ajuste_id) REFERENCES ajustes_inventario (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE ajustes_inventario_detalle ADD CONSTRAINT fk_115_ajustes_inventario_detalle FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES existencias (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE ajustes_inventario_detalle ADD CONSTRAINT fk_116_ajustes_inventario_detalle FOREIGN KEY (empresa_id, sucursal_id, conteo_detalle_id) REFERENCES conteos_detalle (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE categorias_menu ADD CONSTRAINT fk_117_categorias_menu FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE productos_menu ADD CONSTRAINT fk_118_productos_menu FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE productos_menu ADD CONSTRAINT fk_119_productos_menu FOREIGN KEY (empresa_id, categoria_id) REFERENCES categorias_menu (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE recetas ADD CONSTRAINT fk_120_recetas FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE recetas ADD CONSTRAINT fk_121_recetas FOREIGN KEY (empresa_id, producto_id) REFERENCES productos_menu (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE recetas ADD CONSTRAINT fk_122_recetas FOREIGN KEY (empresa_id, insumo_resultado_id) REFERENCES insumos (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE recetas ADD CONSTRAINT fk_123_recetas FOREIGN KEY (empresa_id, unidad_rendimiento_id) REFERENCES unidades_medida (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE recetas ADD CONSTRAINT fk_124_recetas FOREIGN KEY (empresa_id, creado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE recetas_ingredientes ADD CONSTRAINT fk_125_recetas_ingredientes FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE recetas_ingredientes ADD CONSTRAINT fk_126_recetas_ingredientes FOREIGN KEY (empresa_id, receta_id) REFERENCES recetas (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE recetas_ingredientes ADD CONSTRAINT fk_127_recetas_ingredientes FOREIGN KEY (empresa_id, insumo_id) REFERENCES insumos (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE recetas_ingredientes ADD CONSTRAINT fk_128_recetas_ingredientes FOREIGN KEY (empresa_id, unidad_id) REFERENCES unidades_medida (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE productos_sucursales ADD CONSTRAINT fk_129_productos_sucursales FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE productos_sucursales ADD CONSTRAINT fk_130_productos_sucursales FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE productos_sucursales ADD CONSTRAINT fk_131_productos_sucursales FOREIGN KEY (empresa_id, producto_id) REFERENCES productos_menu (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE productos_sucursales ADD CONSTRAINT fk_132_productos_sucursales FOREIGN KEY (empresa_id, receta_id) REFERENCES recetas (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE productos_sucursales ADD CONSTRAINT fk_133_productos_sucursales FOREIGN KEY (empresa_id, insumo_preparado_id) REFERENCES insumos (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE areas_mesas ADD CONSTRAINT fk_134_areas_mesas FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE areas_mesas ADD CONSTRAINT fk_135_areas_mesas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE mesas ADD CONSTRAINT fk_136_mesas FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE mesas ADD CONSTRAINT fk_137_mesas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE mesas ADD CONSTRAINT fk_138_mesas FOREIGN KEY (empresa_id, sucursal_id, area_id) REFERENCES areas_mesas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE sesiones_mesa ADD CONSTRAINT fk_139_sesiones_mesa FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE sesiones_mesa ADD CONSTRAINT fk_140_sesiones_mesa FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE sesiones_mesa ADD CONSTRAINT fk_141_sesiones_mesa FOREIGN KEY (empresa_id, abierta_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE sesiones_mesa ADD CONSTRAINT fk_142_sesiones_mesa FOREIGN KEY (empresa_id, cerrada_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE sesiones_mesa_mesas ADD CONSTRAINT fk_143_sesiones_mesa_mesas FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE sesiones_mesa_mesas ADD CONSTRAINT fk_144_sesiones_mesa_mesas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE sesiones_mesa_mesas ADD CONSTRAINT fk_145_sesiones_mesa_mesas FOREIGN KEY (empresa_id, sucursal_id, sesion_mesa_id) REFERENCES sesiones_mesa (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE sesiones_mesa_mesas ADD CONSTRAINT fk_146_sesiones_mesa_mesas FOREIGN KEY (empresa_id, sucursal_id, mesa_id) REFERENCES mesas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE sesiones_mesa_mesas ADD CONSTRAINT fk_147_sesiones_mesa_mesas FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE reservas ADD CONSTRAINT fk_148_reservas FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE reservas ADD CONSTRAINT fk_149_reservas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE reservas ADD CONSTRAINT fk_150_reservas FOREIGN KEY (empresa_id, creado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE reservas_mesas ADD CONSTRAINT fk_151_reservas_mesas FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE reservas_mesas ADD CONSTRAINT fk_152_reservas_mesas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE reservas_mesas ADD CONSTRAINT fk_153_reservas_mesas FOREIGN KEY (empresa_id, sucursal_id, reserva_id) REFERENCES reservas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE reservas_mesas ADD CONSTRAINT fk_154_reservas_mesas FOREIGN KEY (empresa_id, sucursal_id, mesa_id) REFERENCES mesas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE pedidos ADD CONSTRAINT fk_155_pedidos FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE pedidos ADD CONSTRAINT fk_156_pedidos FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE pedidos ADD CONSTRAINT fk_157_pedidos FOREIGN KEY (empresa_id, sucursal_id, sesion_mesa_id) REFERENCES sesiones_mesa (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE pedidos ADD CONSTRAINT fk_158_pedidos FOREIGN KEY (empresa_id, creado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE pedidos ADD CONSTRAINT fk_159_pedidos FOREIGN KEY (empresa_id, tomado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE pedidos ADD CONSTRAINT fk_160_pedidos FOREIGN KEY (empresa_id, modificado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE pedidos ADD CONSTRAINT fk_161_pedidos FOREIGN KEY (empresa_id, confirmado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE pedidos ADD CONSTRAINT fk_162_pedidos FOREIGN KEY (empresa_id, cancelado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE pedidos_detalle ADD CONSTRAINT fk_163_pedidos_detalle FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE pedidos_detalle ADD CONSTRAINT fk_164_pedidos_detalle FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE pedidos_detalle ADD CONSTRAINT fk_165_pedidos_detalle FOREIGN KEY (empresa_id, sucursal_id, pedido_id) REFERENCES pedidos (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE pedidos_detalle ADD CONSTRAINT fk_166_pedidos_detalle FOREIGN KEY (empresa_id, sucursal_id, producto_sucursal_id) REFERENCES productos_sucursales (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE pedidos_detalle ADD CONSTRAINT fk_167_pedidos_detalle FOREIGN KEY (empresa_id, receta_id) REFERENCES recetas (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE pedidos_detalle ADD CONSTRAINT fk_168_pedidos_detalle FOREIGN KEY (empresa_id, insumo_preparado_id) REFERENCES insumos (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE pedidos_eventos ADD CONSTRAINT fk_169_pedidos_eventos FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE pedidos_eventos ADD CONSTRAINT fk_170_pedidos_eventos FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE pedidos_eventos ADD CONSTRAINT fk_171_pedidos_eventos FOREIGN KEY (empresa_id, sucursal_id, pedido_id) REFERENCES pedidos (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE pedidos_eventos ADD CONSTRAINT fk_172_pedidos_eventos FOREIGN KEY (empresa_id, sucursal_id, pedido_id, pedido_detalle_id) REFERENCES pedidos_detalle (empresa_id, sucursal_id, pedido_id, id) ON DELETE RESTRICT;

ALTER TABLE pedidos_eventos ADD CONSTRAINT fk_173_pedidos_eventos FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE delivery_info ADD CONSTRAINT fk_174_delivery_info FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE delivery_info ADD CONSTRAINT fk_175_delivery_info FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE delivery_info ADD CONSTRAINT fk_176_delivery_info FOREIGN KEY (empresa_id, sucursal_id, pedido_id) REFERENCES pedidos (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE delivery_info ADD CONSTRAINT fk_177_delivery_info FOREIGN KEY (empresa_id, entregado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE pickup_info ADD CONSTRAINT fk_178_pickup_info FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE pickup_info ADD CONSTRAINT fk_179_pickup_info FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE pickup_info ADD CONSTRAINT fk_180_pickup_info FOREIGN KEY (empresa_id, sucursal_id, pedido_id) REFERENCES pedidos (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE pickup_info ADD CONSTRAINT fk_181_pickup_info FOREIGN KEY (empresa_id, entregado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE estaciones_cocina ADD CONSTRAINT fk_182_estaciones_cocina FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE estaciones_cocina ADD CONSTRAINT fk_183_estaciones_cocina FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE productos_estaciones ADD CONSTRAINT fk_184_productos_estaciones FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE productos_estaciones ADD CONSTRAINT fk_185_productos_estaciones FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE productos_estaciones ADD CONSTRAINT fk_186_productos_estaciones FOREIGN KEY (empresa_id, sucursal_id, producto_sucursal_id) REFERENCES productos_sucursales (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE productos_estaciones ADD CONSTRAINT fk_187_productos_estaciones FOREIGN KEY (empresa_id, sucursal_id, estacion_id) REFERENCES estaciones_cocina (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE comandas ADD CONSTRAINT fk_188_comandas FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE comandas ADD CONSTRAINT fk_189_comandas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE comandas ADD CONSTRAINT fk_190_comandas FOREIGN KEY (empresa_id, sucursal_id, pedido_id) REFERENCES pedidos (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE comandas ADD CONSTRAINT fk_191_comandas FOREIGN KEY (empresa_id, sucursal_id, estacion_id) REFERENCES estaciones_cocina (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE comandas ADD CONSTRAINT fk_192_comandas FOREIGN KEY (empresa_id, enviado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE comandas_detalle ADD CONSTRAINT fk_193_comandas_detalle FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE comandas_detalle ADD CONSTRAINT fk_194_comandas_detalle FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE comandas_detalle ADD CONSTRAINT fk_195_comandas_detalle FOREIGN KEY (empresa_id, sucursal_id, comanda_id) REFERENCES comandas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE comandas_detalle ADD CONSTRAINT fk_196_comandas_detalle FOREIGN KEY (empresa_id, sucursal_id, pedido_detalle_id) REFERENCES pedidos_detalle (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE cocina_eventos ADD CONSTRAINT fk_197_cocina_eventos FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE cocina_eventos ADD CONSTRAINT fk_198_cocina_eventos FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE cocina_eventos ADD CONSTRAINT fk_199_cocina_eventos FOREIGN KEY (empresa_id, sucursal_id, comanda_detalle_id) REFERENCES comandas_detalle (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE cocina_eventos ADD CONSTRAINT fk_200_cocina_eventos FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE producciones ADD CONSTRAINT fk_201_producciones FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE producciones ADD CONSTRAINT fk_202_producciones FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE producciones ADD CONSTRAINT fk_203_producciones FOREIGN KEY (empresa_id, receta_id) REFERENCES recetas (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE producciones ADD CONSTRAINT fk_204_producciones FOREIGN KEY (empresa_id, unidad_id) REFERENCES unidades_medida (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE producciones ADD CONSTRAINT fk_205_producciones FOREIGN KEY (empresa_id, producido_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE producciones ADD CONSTRAINT fk_206_producciones FOREIGN KEY (empresa_id, sucursal_id, pedido_detalle_id) REFERENCES pedidos_detalle (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE producciones ADD CONSTRAINT fk_207_producciones FOREIGN KEY (empresa_id, sucursal_id, evento_catering_id) REFERENCES eventos_catering (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE producciones_detalle ADD CONSTRAINT fk_208_producciones_detalle FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE producciones_detalle ADD CONSTRAINT fk_209_producciones_detalle FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE producciones_detalle ADD CONSTRAINT fk_210_producciones_detalle FOREIGN KEY (empresa_id, sucursal_id, produccion_id) REFERENCES producciones (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE producciones_detalle ADD CONSTRAINT fk_211_producciones_detalle FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES existencias (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE porciones_preparadas ADD CONSTRAINT fk_212_porciones_preparadas FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE porciones_preparadas ADD CONSTRAINT fk_213_porciones_preparadas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE porciones_preparadas ADD CONSTRAINT fk_214_porciones_preparadas FOREIGN KEY (empresa_id, sucursal_id, produccion_id) REFERENCES producciones (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE porciones_preparadas ADD CONSTRAINT fk_215_porciones_preparadas FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES existencias (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE porciones_preparadas ADD CONSTRAINT fk_216_porciones_preparadas FOREIGN KEY (empresa_id, unidad_peso_id) REFERENCES unidades_medida (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE consumos_pedidos ADD CONSTRAINT fk_217_consumos_pedidos FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE consumos_pedidos ADD CONSTRAINT fk_218_consumos_pedidos FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE consumos_pedidos ADD CONSTRAINT fk_219_consumos_pedidos FOREIGN KEY (empresa_id, sucursal_id, pedido_detalle_id) REFERENCES pedidos_detalle (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE consumos_pedidos ADD CONSTRAINT fk_220_consumos_pedidos FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES existencias (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE consumos_pedidos ADD CONSTRAINT fk_221_consumos_pedidos FOREIGN KEY (empresa_id, registrado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE movimientos_inventario ADD CONSTRAINT fk_222_movimientos_inventario FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE movimientos_inventario ADD CONSTRAINT fk_223_movimientos_inventario FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE movimientos_inventario ADD CONSTRAINT fk_224_movimientos_inventario FOREIGN KEY (empresa_id, sucursal_id, existencia_id) REFERENCES existencias (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE movimientos_inventario ADD CONSTRAINT fk_225_movimientos_inventario FOREIGN KEY (empresa_id, sucursal_id, recepcion_detalle_id) REFERENCES recepciones_detalle (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE movimientos_inventario ADD CONSTRAINT fk_226_movimientos_inventario FOREIGN KEY (empresa_id, sucursal_id, produccion_detalle_id) REFERENCES producciones_detalle (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE movimientos_inventario ADD CONSTRAINT fk_227_movimientos_inventario FOREIGN KEY (empresa_id, sucursal_id, porcion_preparada_id) REFERENCES porciones_preparadas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE movimientos_inventario ADD CONSTRAINT fk_228_movimientos_inventario FOREIGN KEY (empresa_id, sucursal_id, consumo_pedido_id) REFERENCES consumos_pedidos (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE movimientos_inventario ADD CONSTRAINT fk_229_movimientos_inventario FOREIGN KEY (empresa_id, sucursal_id, ajuste_detalle_id) REFERENCES ajustes_inventario_detalle (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE movimientos_inventario ADD CONSTRAINT fk_230_movimientos_inventario FOREIGN KEY (empresa_id, sucursal_id, evento_catering_id) REFERENCES eventos_catering (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE movimientos_inventario ADD CONSTRAINT fk_231_movimientos_inventario FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE movimientos_inventario ADD CONSTRAINT fk_232_movimientos_inventario FOREIGN KEY (empresa_id, traslado_despacho_id) REFERENCES traslados_despachos (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE movimientos_inventario ADD CONSTRAINT fk_233_movimientos_inventario FOREIGN KEY (empresa_id, traslado_recepcion_id) REFERENCES traslados_recepciones (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE movimientos_inventario ADD CONSTRAINT fk_234_movimientos_inventario FOREIGN KEY (empresa_id, sucursal_id, existencia_id, corrige_movimiento_id) REFERENCES movimientos_inventario (empresa_id, sucursal_id, existencia_id, id) ON DELETE RESTRICT;

ALTER TABLE autorizaciones_operativas ADD CONSTRAINT fk_235_autorizaciones_operativas FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE autorizaciones_operativas ADD CONSTRAINT fk_236_autorizaciones_operativas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE autorizaciones_operativas ADD CONSTRAINT fk_237_autorizaciones_operativas FOREIGN KEY (empresa_id, solicitado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE autorizaciones_operativas ADD CONSTRAINT fk_238_autorizaciones_operativas FOREIGN KEY (empresa_id, revisado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE pedidos_revisiones ADD CONSTRAINT fk_239_pedidos_revisiones FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE pedidos_revisiones ADD CONSTRAINT fk_240_pedidos_revisiones FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE pedidos_revisiones ADD CONSTRAINT fk_241_pedidos_revisiones FOREIGN KEY (empresa_id, sucursal_id, pedido_detalle_id) REFERENCES pedidos_detalle (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE pedidos_revisiones ADD CONSTRAINT fk_242_pedidos_revisiones FOREIGN KEY (empresa_id, sucursal_id, autorizacion_id) REFERENCES autorizaciones_operativas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE pedidos_revisiones ADD CONSTRAINT fk_243_pedidos_revisiones FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE cuentas ADD CONSTRAINT fk_244_cuentas FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE cuentas ADD CONSTRAINT fk_245_cuentas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE cuentas ADD CONSTRAINT fk_246_cuentas FOREIGN KEY (empresa_id, sucursal_id, pedido_id) REFERENCES pedidos (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE cuentas_asignaciones ADD CONSTRAINT fk_247_cuentas_asignaciones FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE cuentas_asignaciones ADD CONSTRAINT fk_248_cuentas_asignaciones FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE cuentas_asignaciones ADD CONSTRAINT fk_249_cuentas_asignaciones FOREIGN KEY (empresa_id, sucursal_id, pedido_id, cuenta_id) REFERENCES cuentas (empresa_id, sucursal_id, pedido_id, id) ON DELETE RESTRICT;

ALTER TABLE cuentas_asignaciones ADD CONSTRAINT fk_250_cuentas_asignaciones FOREIGN KEY (empresa_id, sucursal_id, pedido_id, pedido_detalle_id) REFERENCES pedidos_detalle (empresa_id, sucursal_id, pedido_id, id) ON DELETE RESTRICT;

ALTER TABLE cuentas_asignaciones ADD CONSTRAINT fk_251_cuentas_asignaciones FOREIGN KEY (empresa_id, creado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE cuentas_eventos ADD CONSTRAINT fk_252_cuentas_eventos FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE cuentas_eventos ADD CONSTRAINT fk_253_cuentas_eventos FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE cuentas_eventos ADD CONSTRAINT fk_254_cuentas_eventos FOREIGN KEY (empresa_id, sucursal_id, asignacion_id) REFERENCES cuentas_asignaciones (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE cuentas_eventos ADD CONSTRAINT fk_255_cuentas_eventos FOREIGN KEY (empresa_id, sucursal_id, asignacion_pareja_id) REFERENCES cuentas_asignaciones (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE cuentas_eventos ADD CONSTRAINT fk_256_cuentas_eventos FOREIGN KEY (empresa_id, sucursal_id, autorizacion_id) REFERENCES autorizaciones_operativas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE cuentas_eventos ADD CONSTRAINT fk_257_cuentas_eventos FOREIGN KEY (empresa_id, sucursal_id, revision_id) REFERENCES pedidos_revisiones (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE cuentas_eventos ADD CONSTRAINT fk_258_cuentas_eventos FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE metodos_pago ADD CONSTRAINT fk_259_metodos_pago FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE cajas ADD CONSTRAINT fk_260_cajas FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE cajas ADD CONSTRAINT fk_261_cajas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE cajas_usuarios ADD CONSTRAINT fk_262_cajas_usuarios FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE cajas_usuarios ADD CONSTRAINT fk_263_cajas_usuarios FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE cajas_usuarios ADD CONSTRAINT fk_264_cajas_usuarios FOREIGN KEY (empresa_id, sucursal_id, caja_id) REFERENCES cajas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE cajas_usuarios ADD CONSTRAINT fk_265_cajas_usuarios FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE cajas_metodos_pago ADD CONSTRAINT fk_266_cajas_metodos_pago FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE cajas_metodos_pago ADD CONSTRAINT fk_267_cajas_metodos_pago FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE cajas_metodos_pago ADD CONSTRAINT fk_268_cajas_metodos_pago FOREIGN KEY (empresa_id, sucursal_id, caja_id) REFERENCES cajas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE cajas_metodos_pago ADD CONSTRAINT fk_269_cajas_metodos_pago FOREIGN KEY (empresa_id, metodo_pago_id) REFERENCES metodos_pago (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE turnos_caja ADD CONSTRAINT fk_270_turnos_caja FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE turnos_caja ADD CONSTRAINT fk_271_turnos_caja FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE turnos_caja ADD CONSTRAINT fk_272_turnos_caja FOREIGN KEY (empresa_id, sucursal_id, caja_id) REFERENCES cajas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE turnos_caja ADD CONSTRAINT fk_273_turnos_caja FOREIGN KEY (empresa_id, sucursal_id, autorizacion_cierre_id) REFERENCES autorizaciones_operativas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE turnos_caja ADD CONSTRAINT fk_274_turnos_caja FOREIGN KEY (empresa_id, cajero_id) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE turnos_caja ADD CONSTRAINT fk_275_turnos_caja FOREIGN KEY (empresa_id, cerrado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE intentos_pago ADD CONSTRAINT fk_276_intentos_pago FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE intentos_pago ADD CONSTRAINT fk_277_intentos_pago FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE intentos_pago ADD CONSTRAINT fk_278_intentos_pago FOREIGN KEY (empresa_id, sucursal_id, cuenta_id) REFERENCES cuentas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE intentos_pago ADD CONSTRAINT fk_279_intentos_pago FOREIGN KEY (empresa_id, sucursal_id, turno_id) REFERENCES turnos_caja (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE intentos_pago ADD CONSTRAINT fk_280_intentos_pago FOREIGN KEY (empresa_id, cajero_id) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE intentos_pago_eventos ADD CONSTRAINT fk_281_intentos_pago_eventos FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE intentos_pago_eventos ADD CONSTRAINT fk_282_intentos_pago_eventos FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE intentos_pago_eventos ADD CONSTRAINT fk_283_intentos_pago_eventos FOREIGN KEY (empresa_id, sucursal_id, intento_id) REFERENCES intentos_pago (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE intentos_pago_eventos ADD CONSTRAINT fk_284_intentos_pago_eventos FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE pagos ADD CONSTRAINT fk_285_pagos FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE pagos ADD CONSTRAINT fk_286_pagos FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE pagos ADD CONSTRAINT fk_287_pagos FOREIGN KEY (empresa_id, sucursal_id, cuenta_id) REFERENCES cuentas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE pagos ADD CONSTRAINT fk_288_pagos FOREIGN KEY (empresa_id, sucursal_id, turno_id) REFERENCES turnos_caja (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE pagos ADD CONSTRAINT fk_289_pagos FOREIGN KEY (empresa_id, sucursal_id, intento_id) REFERENCES intentos_pago (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE pagos ADD CONSTRAINT fk_290_pagos FOREIGN KEY (empresa_id, registrado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE pagos_partes ADD CONSTRAINT fk_291_pagos_partes FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE pagos_partes ADD CONSTRAINT fk_292_pagos_partes FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE pagos_partes ADD CONSTRAINT fk_293_pagos_partes FOREIGN KEY (empresa_id, sucursal_id, pago_id) REFERENCES pagos (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE pagos_partes ADD CONSTRAINT fk_294_pagos_partes FOREIGN KEY (empresa_id, metodo_id) REFERENCES metodos_pago (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE pagos_imputaciones ADD CONSTRAINT fk_295_pagos_imputaciones FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE pagos_imputaciones ADD CONSTRAINT fk_296_pagos_imputaciones FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE pagos_imputaciones ADD CONSTRAINT fk_297_pagos_imputaciones FOREIGN KEY (empresa_id, sucursal_id, pago_parte_id) REFERENCES pagos_partes (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE pagos_imputaciones ADD CONSTRAINT fk_298_pagos_imputaciones FOREIGN KEY (empresa_id, sucursal_id, asignacion_id) REFERENCES cuentas_asignaciones (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE propinas ADD CONSTRAINT fk_299_propinas FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE propinas ADD CONSTRAINT fk_300_propinas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE propinas ADD CONSTRAINT fk_301_propinas FOREIGN KEY (empresa_id, sucursal_id, pago_parte_id) REFERENCES pagos_partes (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE propinas ADD CONSTRAINT fk_302_propinas FOREIGN KEY (empresa_id, beneficiario_id) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE desembolsos_propinas ADD CONSTRAINT fk_303_desembolsos_propinas FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE desembolsos_propinas ADD CONSTRAINT fk_304_desembolsos_propinas FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE desembolsos_propinas ADD CONSTRAINT fk_305_desembolsos_propinas FOREIGN KEY (empresa_id, sucursal_id, turno_id) REFERENCES turnos_caja (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE desembolsos_propinas ADD CONSTRAINT fk_306_desembolsos_propinas FOREIGN KEY (empresa_id, sucursal_id, autorizacion_id) REFERENCES autorizaciones_operativas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE desembolsos_propinas ADD CONSTRAINT fk_307_desembolsos_propinas FOREIGN KEY (empresa_id, beneficiario_id) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE desembolsos_propinas ADD CONSTRAINT fk_308_desembolsos_propinas FOREIGN KEY (empresa_id, entregado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE desembolsos_propinas_detalle ADD CONSTRAINT fk_309_desembolsos_propinas_detalle FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE desembolsos_propinas_detalle ADD CONSTRAINT fk_310_desembolsos_propinas_detalle FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE desembolsos_propinas_detalle ADD CONSTRAINT fk_311_desembolsos_propinas_detalle FOREIGN KEY (empresa_id, sucursal_id, desembolso_id) REFERENCES desembolsos_propinas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE desembolsos_propinas_detalle ADD CONSTRAINT fk_312_desembolsos_propinas_detalle FOREIGN KEY (empresa_id, sucursal_id, propina_id) REFERENCES propinas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE ajustes_cierre ADD CONSTRAINT fk_313_ajustes_cierre FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE ajustes_cierre ADD CONSTRAINT fk_314_ajustes_cierre FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE ajustes_cierre ADD CONSTRAINT fk_315_ajustes_cierre FOREIGN KEY (empresa_id, sucursal_id, turno_original_id) REFERENCES turnos_caja (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE ajustes_cierre ADD CONSTRAINT fk_316_ajustes_cierre FOREIGN KEY (empresa_id, sucursal_id, turno_real_id) REFERENCES turnos_caja (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE ajustes_cierre ADD CONSTRAINT fk_317_ajustes_cierre FOREIGN KEY (empresa_id, sucursal_id, autorizacion_id) REFERENCES autorizaciones_operativas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE ajustes_cierre ADD CONSTRAINT fk_318_ajustes_cierre FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE traspasos_efectivo ADD CONSTRAINT fk_319_traspasos_efectivo FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE traspasos_efectivo ADD CONSTRAINT fk_320_traspasos_efectivo FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE traspasos_efectivo ADD CONSTRAINT fk_321_traspasos_efectivo FOREIGN KEY (empresa_id, sucursal_id, turno_origen_id) REFERENCES turnos_caja (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE traspasos_efectivo ADD CONSTRAINT fk_322_traspasos_efectivo FOREIGN KEY (empresa_id, sucursal_id, turno_destino_id) REFERENCES turnos_caja (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE traspasos_efectivo ADD CONSTRAINT fk_323_traspasos_efectivo FOREIGN KEY (empresa_id, sucursal_id, autorizacion_id) REFERENCES autorizaciones_operativas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE traspasos_efectivo ADD CONSTRAINT fk_324_traspasos_efectivo FOREIGN KEY (empresa_id, entregado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE traspasos_efectivo ADD CONSTRAINT fk_325_traspasos_efectivo FOREIGN KEY (empresa_id, recibido_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE movimientos_caja ADD CONSTRAINT fk_326_movimientos_caja FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE movimientos_caja ADD CONSTRAINT fk_327_movimientos_caja FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE movimientos_caja ADD CONSTRAINT fk_328_movimientos_caja FOREIGN KEY (empresa_id, sucursal_id, turno_id) REFERENCES turnos_caja (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE movimientos_caja ADD CONSTRAINT fk_329_movimientos_caja FOREIGN KEY (empresa_id, sucursal_id, pago_parte_id) REFERENCES pagos_partes (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE movimientos_caja ADD CONSTRAINT fk_330_movimientos_caja FOREIGN KEY (empresa_id, sucursal_id, desembolso_id) REFERENCES desembolsos_propinas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE movimientos_caja ADD CONSTRAINT fk_331_movimientos_caja FOREIGN KEY (empresa_id, sucursal_id, ajuste_cierre_id) REFERENCES ajustes_cierre (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE movimientos_caja ADD CONSTRAINT fk_332_movimientos_caja FOREIGN KEY (empresa_id, sucursal_id, traspaso_id) REFERENCES traspasos_efectivo (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE movimientos_caja ADD CONSTRAINT fk_333_movimientos_caja FOREIGN KEY (empresa_id, sucursal_id, autorizacion_id) REFERENCES autorizaciones_operativas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE movimientos_caja ADD CONSTRAINT fk_334_movimientos_caja FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE descuentos_solicitudes ADD CONSTRAINT fk_335_descuentos_solicitudes FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE descuentos_solicitudes ADD CONSTRAINT fk_336_descuentos_solicitudes FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE descuentos_solicitudes ADD CONSTRAINT fk_337_descuentos_solicitudes FOREIGN KEY (empresa_id, sucursal_id, pedido_id) REFERENCES pedidos (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE descuentos_solicitudes ADD CONSTRAINT fk_338_descuentos_solicitudes FOREIGN KEY (empresa_id, sucursal_id, cuenta_id) REFERENCES cuentas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE descuentos_solicitudes ADD CONSTRAINT fk_339_descuentos_solicitudes FOREIGN KEY (empresa_id, solicitado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE descuentos_solicitudes ADD CONSTRAINT fk_340_descuentos_solicitudes FOREIGN KEY (empresa_id, revisado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE descuentos_solicitudes_detalle ADD CONSTRAINT fk_341_descuentos_solicitudes_detalle FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE descuentos_solicitudes_detalle ADD CONSTRAINT fk_342_descuentos_solicitudes_detalle FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE descuentos_solicitudes_detalle ADD CONSTRAINT fk_343_descuentos_solicitudes_detalle FOREIGN KEY (empresa_id, sucursal_id, solicitud_id) REFERENCES descuentos_solicitudes (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE descuentos_solicitudes_detalle ADD CONSTRAINT fk_344_descuentos_solicitudes_detalle FOREIGN KEY (empresa_id, sucursal_id, asignacion_id) REFERENCES cuentas_asignaciones (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE descuentos_aplicados ADD CONSTRAINT fk_345_descuentos_aplicados FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE descuentos_aplicados ADD CONSTRAINT fk_346_descuentos_aplicados FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE descuentos_aplicados ADD CONSTRAINT fk_347_descuentos_aplicados FOREIGN KEY (empresa_id, sucursal_id, solicitud_id) REFERENCES descuentos_solicitudes (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE descuentos_aplicados ADD CONSTRAINT fk_348_descuentos_aplicados FOREIGN KEY (empresa_id, aplicado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE descuentos_asignaciones ADD CONSTRAINT fk_349_descuentos_asignaciones FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE descuentos_asignaciones ADD CONSTRAINT fk_350_descuentos_asignaciones FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE descuentos_asignaciones ADD CONSTRAINT fk_351_descuentos_asignaciones FOREIGN KEY (empresa_id, sucursal_id, descuento_id) REFERENCES descuentos_aplicados (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE descuentos_asignaciones ADD CONSTRAINT fk_352_descuentos_asignaciones FOREIGN KEY (empresa_id, sucursal_id, asignacion_id) REFERENCES cuentas_asignaciones (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE descuentos_asignaciones ADD CONSTRAINT fk_353_descuentos_asignaciones FOREIGN KEY (empresa_id, sucursal_id, evento_cuenta_id) REFERENCES cuentas_eventos (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE documentos ADD CONSTRAINT fk_354_documentos FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE documentos ADD CONSTRAINT fk_355_documentos FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE documentos ADD CONSTRAINT fk_356_documentos FOREIGN KEY (empresa_id, sucursal_id, cuenta_id) REFERENCES cuentas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE documentos ADD CONSTRAINT fk_357_documentos FOREIGN KEY (empresa_id, sucursal_id, pago_id) REFERENCES pagos (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE documentos ADD CONSTRAINT fk_358_documentos FOREIGN KEY (empresa_id, sucursal_id, ajuste_id) REFERENCES ajustes_inventario (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE documentos ADD CONSTRAINT fk_359_documentos FOREIGN KEY (empresa_id, sucursal_id, recepcion_id) REFERENCES recepciones (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE documentos ADD CONSTRAINT fk_360_documentos FOREIGN KEY (empresa_id, sucursal_id, turno_id) REFERENCES turnos_caja (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE documentos ADD CONSTRAINT fk_361_documentos FOREIGN KEY (empresa_id, emitido_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE documentos_detalle ADD CONSTRAINT fk_362_documentos_detalle FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE documentos_detalle ADD CONSTRAINT fk_363_documentos_detalle FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE documentos_detalle ADD CONSTRAINT fk_364_documentos_detalle FOREIGN KEY (empresa_id, sucursal_id, documento_id) REFERENCES documentos (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE impresoras ADD CONSTRAINT fk_365_impresoras FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE impresoras ADD CONSTRAINT fk_366_impresoras FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE rutas_impresion ADD CONSTRAINT fk_367_rutas_impresion FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE rutas_impresion ADD CONSTRAINT fk_368_rutas_impresion FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE rutas_impresion ADD CONSTRAINT fk_369_rutas_impresion FOREIGN KEY (empresa_id, sucursal_id, impresora_id) REFERENCES impresoras (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE rutas_impresion ADD CONSTRAINT fk_370_rutas_impresion FOREIGN KEY (empresa_id, sucursal_id, caja_id) REFERENCES cajas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE rutas_impresion ADD CONSTRAINT fk_371_rutas_impresion FOREIGN KEY (empresa_id, sucursal_id, estacion_id) REFERENCES estaciones_cocina (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE trabajos_impresion ADD CONSTRAINT fk_372_trabajos_impresion FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE trabajos_impresion ADD CONSTRAINT fk_373_trabajos_impresion FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE trabajos_impresion ADD CONSTRAINT fk_374_trabajos_impresion FOREIGN KEY (empresa_id, sucursal_id, impresora_id) REFERENCES impresoras (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE trabajos_impresion ADD CONSTRAINT fk_375_trabajos_impresion FOREIGN KEY (empresa_id, sucursal_id, documento_id) REFERENCES documentos (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE trabajos_impresion ADD CONSTRAINT fk_376_trabajos_impresion FOREIGN KEY (empresa_id, sucursal_id, comanda_id) REFERENCES comandas (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE trabajos_impresion ADD CONSTRAINT fk_377_trabajos_impresion FOREIGN KEY (empresa_id, sucursal_id, reimpresion_de_id) REFERENCES trabajos_impresion (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE trabajos_impresion ADD CONSTRAINT fk_378_trabajos_impresion FOREIGN KEY (empresa_id, solicitado_por) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE intentos_impresion ADD CONSTRAINT fk_379_intentos_impresion FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE intentos_impresion ADD CONSTRAINT fk_380_intentos_impresion FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE intentos_impresion ADD CONSTRAINT fk_381_intentos_impresion FOREIGN KEY (empresa_id, sucursal_id, trabajo_id) REFERENCES trabajos_impresion (empresa_id, sucursal_id, id) ON DELETE RESTRICT;

ALTER TABLE auditoria_eventos ADD CONSTRAINT fk_382_auditoria_eventos FOREIGN KEY (empresa_id) REFERENCES empresas (id) ON DELETE RESTRICT;

ALTER TABLE auditoria_eventos ADD CONSTRAINT fk_383_auditoria_eventos FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE auditoria_eventos ADD CONSTRAINT fk_384_auditoria_eventos FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuarios (empresa_id, id) ON DELETE RESTRICT;

ALTER TABLE auditoria_eventos ADD CONSTRAINT fk_385_auditoria_eventos FOREIGN KEY (empresa_id, sesion_id) REFERENCES sesiones_usuario (empresa_id, id) ON DELETE RESTRICT;

CREATE INDEX ix_fk_001_sucursales ON sucursales (empresa_id);

CREATE INDEX ix_fk_002_usuarios ON usuarios (empresa_id);

CREATE INDEX ix_fk_003_roles ON roles (empresa_id);

CREATE INDEX ix_fk_004_permisos ON permisos (empresa_id);

CREATE INDEX ix_fk_005_roles_permisos ON roles_permisos (empresa_id);

CREATE INDEX ix_fk_006_roles_permisos ON roles_permisos (empresa_id, rol_id);

CREATE INDEX ix_fk_007_roles_permisos ON roles_permisos (empresa_id, permiso_id);

CREATE INDEX ix_fk_008_usuarios_sucursales_roles ON usuarios_sucursales_roles (empresa_id);

CREATE INDEX ix_fk_009_usuarios_sucursales_roles ON usuarios_sucursales_roles (empresa_id, sucursal_id);

CREATE INDEX ix_fk_010_usuarios_sucursales_roles ON usuarios_sucursales_roles (empresa_id, usuario_id);

CREATE INDEX ix_fk_011_usuarios_sucursales_roles ON usuarios_sucursales_roles (empresa_id, rol_id);

CREATE INDEX ix_fk_012_sesiones_usuario ON sesiones_usuario (empresa_id);

CREATE INDEX ix_fk_013_sesiones_usuario ON sesiones_usuario (empresa_id, sucursal_id);

CREATE INDEX ix_fk_014_sesiones_usuario ON sesiones_usuario (empresa_id, usuario_id);

CREATE INDEX ix_fk_015_configuraciones ON configuraciones (empresa_id);

CREATE INDEX ix_fk_016_configuraciones ON configuraciones (empresa_id, sucursal_id);

CREATE INDEX ix_fk_017_configuraciones ON configuraciones (empresa_id, modificado_por);

CREATE INDEX ix_fk_018_unidades_medida ON unidades_medida (empresa_id);

CREATE INDEX ix_fk_019_categorias_insumos ON categorias_insumos (empresa_id);

CREATE INDEX ix_fk_020_insumos ON insumos (empresa_id);

CREATE INDEX ix_fk_021_insumos ON insumos (empresa_id, categoria_id);

CREATE INDEX ix_fk_022_insumos ON insumos (empresa_id, unidad_base_id);

CREATE INDEX ix_fk_023_equivalencias_unidad ON equivalencias_unidad (empresa_id);

CREATE INDEX ix_fk_024_equivalencias_unidad ON equivalencias_unidad (empresa_id, insumo_id);

CREATE INDEX ix_fk_025_equivalencias_unidad ON equivalencias_unidad (empresa_id, unidad_origen_id);

CREATE INDEX ix_fk_026_equivalencias_unidad ON equivalencias_unidad (empresa_id, creado_por);

CREATE INDEX ix_fk_027_proveedores ON proveedores (empresa_id);

CREATE INDEX ix_fk_028_insumos_proveedores ON insumos_proveedores (empresa_id);

CREATE INDEX ix_fk_029_insumos_proveedores ON insumos_proveedores (empresa_id, insumo_id);

CREATE INDEX ix_fk_030_insumos_proveedores ON insumos_proveedores (empresa_id, proveedor_id);

CREATE INDEX ix_fk_031_ubicaciones_inventario ON ubicaciones_inventario (empresa_id);

CREATE INDEX ix_fk_032_ubicaciones_inventario ON ubicaciones_inventario (empresa_id, sucursal_id);

CREATE INDEX ix_fk_033_ubicaciones_inventario ON ubicaciones_inventario (empresa_id, sucursal_id, padre_id);

CREATE INDEX ix_fk_034_lotes_insumos ON lotes_insumos (empresa_id);

CREATE INDEX ix_fk_035_lotes_insumos ON lotes_insumos (empresa_id, insumo_id);

CREATE INDEX ix_fk_036_lotes_insumos ON lotes_insumos (empresa_id, proveedor_id);

CREATE INDEX ix_fk_037_existencias ON existencias (empresa_id);

CREATE INDEX ix_fk_038_existencias ON existencias (empresa_id, sucursal_id);

CREATE INDEX ix_fk_039_existencias ON existencias (empresa_id, insumo_id);

CREATE INDEX ix_fk_040_existencias ON existencias (empresa_id, sucursal_id, ubicacion_id);

CREATE INDEX ix_fk_041_existencias ON existencias (empresa_id, insumo_id, lote_id);

CREATE INDEX ix_fk_042_politicas_stock ON politicas_stock (empresa_id);

CREATE INDEX ix_fk_043_politicas_stock ON politicas_stock (empresa_id, sucursal_id);

CREATE INDEX ix_fk_044_politicas_stock ON politicas_stock (empresa_id, insumo_id);

CREATE INDEX ix_fk_045_politicas_stock ON politicas_stock (empresa_id, creado_por);

CREATE INDEX ix_fk_046_politicas_stock ON politicas_stock (empresa_id, modificado_por);

CREATE INDEX ix_fk_047_politicas_stock ON politicas_stock (empresa_id, sucursal_id, ubicacion_id);

CREATE INDEX ix_fk_048_compras ON compras (empresa_id);

CREATE INDEX ix_fk_049_compras ON compras (empresa_id, sucursal_id);

CREATE INDEX ix_fk_050_compras ON compras (empresa_id, proveedor_id);

CREATE INDEX ix_fk_051_compras ON compras (empresa_id, registrado_por);

CREATE INDEX ix_fk_052_compras_detalle ON compras_detalle (empresa_id);

CREATE INDEX ix_fk_053_compras_detalle ON compras_detalle (empresa_id, sucursal_id);

CREATE INDEX ix_fk_054_compras_detalle ON compras_detalle (empresa_id, sucursal_id, compra_id);

CREATE INDEX ix_fk_055_compras_detalle ON compras_detalle (empresa_id, insumo_id);

CREATE INDEX ix_fk_056_compras_detalle ON compras_detalle (empresa_id, unidad_id);

CREATE INDEX ix_fk_057_recepciones ON recepciones (empresa_id);

CREATE INDEX ix_fk_058_recepciones ON recepciones (empresa_id, sucursal_id);

CREATE INDEX ix_fk_059_recepciones ON recepciones (empresa_id, recibido_por);

CREATE INDEX ix_fk_060_recepciones_detalle ON recepciones_detalle (empresa_id);

CREATE INDEX ix_fk_061_recepciones_detalle ON recepciones_detalle (empresa_id, sucursal_id);

CREATE INDEX ix_fk_062_recepciones_detalle ON recepciones_detalle (empresa_id, sucursal_id, recepcion_id);

CREATE INDEX ix_fk_063_recepciones_detalle ON recepciones_detalle (empresa_id, sucursal_id, compra_detalle_id);

CREATE INDEX ix_fk_064_recepciones_detalle ON recepciones_detalle (empresa_id, sucursal_id, existencia_id);

CREATE INDEX ix_fk_065_recepciones_detalle ON recepciones_detalle (empresa_id, proveedor_id);

CREATE INDEX ix_fk_066_recepciones_detalle ON recepciones_detalle (empresa_id, unidad_id);

CREATE INDEX ix_fk_067_eventos_catering ON eventos_catering (empresa_id);

CREATE INDEX ix_fk_068_eventos_catering ON eventos_catering (empresa_id, sucursal_id);

CREATE INDEX ix_fk_069_eventos_catering ON eventos_catering (empresa_id, creado_por);

CREATE INDEX ix_fk_070_catering_planificacion ON catering_planificacion (empresa_id);

CREATE INDEX ix_fk_071_catering_planificacion ON catering_planificacion (empresa_id, sucursal_id);

CREATE INDEX ix_fk_072_catering_planificacion ON catering_planificacion (empresa_id, sucursal_id, evento_id);

CREATE INDEX ix_fk_073_catering_planificacion ON catering_planificacion (empresa_id, insumo_id);

CREATE INDEX ix_fk_074_catering_planificacion ON catering_planificacion (empresa_id, unidad_id);

CREATE INDEX ix_fk_075_traslados ON traslados (empresa_id);

CREATE INDEX ix_fk_076_traslados ON traslados (empresa_id, solicitado_por);

CREATE INDEX ix_fk_077_traslados ON traslados (empresa_id, autorizado_por);

CREATE INDEX ix_fk_078_traslados ON traslados (empresa_id, entregado_por);

CREATE INDEX ix_fk_079_traslados ON traslados (empresa_id, recibido_por);

CREATE INDEX ix_fk_080_traslados ON traslados (empresa_id, evento_catering_id);

CREATE INDEX ix_fk_081_traslados_detalle ON traslados_detalle (empresa_id);

CREATE INDEX ix_fk_082_traslados_detalle ON traslados_detalle (empresa_id, traslado_id);

CREATE INDEX ix_fk_083_traslados_detalle ON traslados_detalle (empresa_id, existencia_origen_id);

CREATE INDEX ix_fk_084_traslados_detalle ON traslados_detalle (empresa_id, existencia_transito_id);

CREATE INDEX ix_fk_085_traslados_detalle ON traslados_detalle (empresa_id, existencia_destino_id);

CREATE INDEX ix_fk_086_traslados_despachos ON traslados_despachos (empresa_id);

CREATE INDEX ix_fk_087_traslados_despachos ON traslados_despachos (empresa_id, traslado_detalle_id);

CREATE INDEX ix_fk_088_traslados_despachos ON traslados_despachos (empresa_id, entregado_por);

CREATE INDEX ix_fk_089_traslados_recepciones ON traslados_recepciones (empresa_id);

CREATE INDEX ix_fk_090_traslados_recepciones ON traslados_recepciones (empresa_id, despacho_id);

CREATE INDEX ix_fk_091_traslados_recepciones ON traslados_recepciones (empresa_id, recibido_por);

CREATE INDEX ix_fk_092_conteos_inventario ON conteos_inventario (empresa_id);

CREATE INDEX ix_fk_093_conteos_inventario ON conteos_inventario (empresa_id, sucursal_id);

CREATE INDEX ix_fk_094_conteos_inventario ON conteos_inventario (empresa_id, sucursal_id, ubicacion_id);

CREATE INDEX ix_fk_095_conteos_inventario ON conteos_inventario (empresa_id, responsable_id);

CREATE INDEX ix_fk_096_conteos_inventario ON conteos_inventario (empresa_id, supervisor_id);

CREATE INDEX ix_fk_097_conteos_inventario ON conteos_inventario (empresa_id, aprobado_por);

CREATE INDEX ix_fk_098_conteos_detalle ON conteos_detalle (empresa_id);

CREATE INDEX ix_fk_099_conteos_detalle ON conteos_detalle (empresa_id, sucursal_id);

CREATE INDEX ix_fk_100_conteos_detalle ON conteos_detalle (empresa_id, sucursal_id, conteo_id);

CREATE INDEX ix_fk_101_conteos_detalle ON conteos_detalle (empresa_id, sucursal_id, existencia_id);

CREATE INDEX ix_fk_102_conteos_detalle ON conteos_detalle (empresa_id, contado_por);

CREATE INDEX ix_fk_103_conteos_eventos ON conteos_eventos (empresa_id);

CREATE INDEX ix_fk_104_conteos_eventos ON conteos_eventos (empresa_id, sucursal_id);

CREATE INDEX ix_fk_105_conteos_eventos ON conteos_eventos (empresa_id, sucursal_id, conteo_id);

CREATE INDEX ix_fk_106_conteos_eventos ON conteos_eventos (empresa_id, usuario_id);

CREATE INDEX ix_fk_107_ajustes_inventario ON ajustes_inventario (empresa_id);

CREATE INDEX ix_fk_108_ajustes_inventario ON ajustes_inventario (empresa_id, sucursal_id);

CREATE INDEX ix_fk_109_ajustes_inventario ON ajustes_inventario (empresa_id, solicitado_por);

CREATE INDEX ix_fk_110_ajustes_inventario ON ajustes_inventario (empresa_id, revisado_por);

CREATE INDEX ix_fk_111_ajustes_inventario ON ajustes_inventario (empresa_id, sucursal_id, corrige_ajuste_id);

CREATE INDEX ix_fk_112_ajustes_inventario_detalle ON ajustes_inventario_detalle (empresa_id);

CREATE INDEX ix_fk_113_ajustes_inventario_detalle ON ajustes_inventario_detalle (empresa_id, sucursal_id);

CREATE INDEX ix_fk_114_ajustes_inventario_detalle ON ajustes_inventario_detalle (empresa_id, sucursal_id, ajuste_id);

CREATE INDEX ix_fk_115_ajustes_inventario_detalle ON ajustes_inventario_detalle (empresa_id, sucursal_id, existencia_id);

CREATE INDEX ix_fk_116_ajustes_inventario_detalle ON ajustes_inventario_detalle (empresa_id, sucursal_id, conteo_detalle_id);

CREATE INDEX ix_fk_117_categorias_menu ON categorias_menu (empresa_id);

CREATE INDEX ix_fk_118_productos_menu ON productos_menu (empresa_id);

CREATE INDEX ix_fk_119_productos_menu ON productos_menu (empresa_id, categoria_id);

CREATE INDEX ix_fk_120_recetas ON recetas (empresa_id);

CREATE INDEX ix_fk_121_recetas ON recetas (empresa_id, producto_id);

CREATE INDEX ix_fk_122_recetas ON recetas (empresa_id, insumo_resultado_id);

CREATE INDEX ix_fk_123_recetas ON recetas (empresa_id, unidad_rendimiento_id);

CREATE INDEX ix_fk_124_recetas ON recetas (empresa_id, creado_por);

CREATE INDEX ix_fk_125_recetas_ingredientes ON recetas_ingredientes (empresa_id);

CREATE INDEX ix_fk_126_recetas_ingredientes ON recetas_ingredientes (empresa_id, receta_id);

CREATE INDEX ix_fk_127_recetas_ingredientes ON recetas_ingredientes (empresa_id, insumo_id);

CREATE INDEX ix_fk_128_recetas_ingredientes ON recetas_ingredientes (empresa_id, unidad_id);

CREATE INDEX ix_fk_129_productos_sucursales ON productos_sucursales (empresa_id);

CREATE INDEX ix_fk_130_productos_sucursales ON productos_sucursales (empresa_id, sucursal_id);

CREATE INDEX ix_fk_131_productos_sucursales ON productos_sucursales (empresa_id, producto_id);

CREATE INDEX ix_fk_132_productos_sucursales ON productos_sucursales (empresa_id, receta_id);

CREATE INDEX ix_fk_133_productos_sucursales ON productos_sucursales (empresa_id, insumo_preparado_id);

CREATE INDEX ix_fk_134_areas_mesas ON areas_mesas (empresa_id);

CREATE INDEX ix_fk_135_areas_mesas ON areas_mesas (empresa_id, sucursal_id);

CREATE INDEX ix_fk_136_mesas ON mesas (empresa_id);

CREATE INDEX ix_fk_137_mesas ON mesas (empresa_id, sucursal_id);

CREATE INDEX ix_fk_138_mesas ON mesas (empresa_id, sucursal_id, area_id);

CREATE INDEX ix_fk_139_sesiones_mesa ON sesiones_mesa (empresa_id);

CREATE INDEX ix_fk_140_sesiones_mesa ON sesiones_mesa (empresa_id, sucursal_id);

CREATE INDEX ix_fk_141_sesiones_mesa ON sesiones_mesa (empresa_id, abierta_por);

CREATE INDEX ix_fk_142_sesiones_mesa ON sesiones_mesa (empresa_id, cerrada_por);

CREATE INDEX ix_fk_143_sesiones_mesa_mesas ON sesiones_mesa_mesas (empresa_id);

CREATE INDEX ix_fk_144_sesiones_mesa_mesas ON sesiones_mesa_mesas (empresa_id, sucursal_id);

CREATE INDEX ix_fk_145_sesiones_mesa_mesas ON sesiones_mesa_mesas (empresa_id, sucursal_id, sesion_mesa_id);

CREATE INDEX ix_fk_146_sesiones_mesa_mesas ON sesiones_mesa_mesas (empresa_id, sucursal_id, mesa_id);

CREATE INDEX ix_fk_147_sesiones_mesa_mesas ON sesiones_mesa_mesas (empresa_id, usuario_id);

CREATE INDEX ix_fk_148_reservas ON reservas (empresa_id);

CREATE INDEX ix_fk_149_reservas ON reservas (empresa_id, sucursal_id);

CREATE INDEX ix_fk_150_reservas ON reservas (empresa_id, creado_por);

CREATE INDEX ix_fk_151_reservas_mesas ON reservas_mesas (empresa_id);

CREATE INDEX ix_fk_152_reservas_mesas ON reservas_mesas (empresa_id, sucursal_id);

CREATE INDEX ix_fk_153_reservas_mesas ON reservas_mesas (empresa_id, sucursal_id, reserva_id);

CREATE INDEX ix_fk_154_reservas_mesas ON reservas_mesas (empresa_id, sucursal_id, mesa_id);

CREATE INDEX ix_fk_155_pedidos ON pedidos (empresa_id);

CREATE INDEX ix_fk_156_pedidos ON pedidos (empresa_id, sucursal_id);

CREATE INDEX ix_fk_157_pedidos ON pedidos (empresa_id, sucursal_id, sesion_mesa_id);

CREATE INDEX ix_fk_158_pedidos ON pedidos (empresa_id, creado_por);

CREATE INDEX ix_fk_159_pedidos ON pedidos (empresa_id, tomado_por);

CREATE INDEX ix_fk_160_pedidos ON pedidos (empresa_id, modificado_por);

CREATE INDEX ix_fk_161_pedidos ON pedidos (empresa_id, confirmado_por);

CREATE INDEX ix_fk_162_pedidos ON pedidos (empresa_id, cancelado_por);

CREATE INDEX ix_fk_163_pedidos_detalle ON pedidos_detalle (empresa_id);

CREATE INDEX ix_fk_164_pedidos_detalle ON pedidos_detalle (empresa_id, sucursal_id);

CREATE INDEX ix_fk_165_pedidos_detalle ON pedidos_detalle (empresa_id, sucursal_id, pedido_id);

CREATE INDEX ix_fk_166_pedidos_detalle ON pedidos_detalle (empresa_id, sucursal_id, producto_sucursal_id);

CREATE INDEX ix_fk_167_pedidos_detalle ON pedidos_detalle (empresa_id, receta_id);

CREATE INDEX ix_fk_168_pedidos_detalle ON pedidos_detalle (empresa_id, insumo_preparado_id);

CREATE INDEX ix_fk_169_pedidos_eventos ON pedidos_eventos (empresa_id);

CREATE INDEX ix_fk_170_pedidos_eventos ON pedidos_eventos (empresa_id, sucursal_id);

CREATE INDEX ix_fk_171_pedidos_eventos ON pedidos_eventos (empresa_id, sucursal_id, pedido_id);

CREATE INDEX ix_fk_172_pedidos_eventos ON pedidos_eventos (empresa_id, sucursal_id, pedido_id, pedido_detalle_id);

CREATE INDEX ix_fk_173_pedidos_eventos ON pedidos_eventos (empresa_id, usuario_id);

CREATE INDEX ix_fk_174_delivery_info ON delivery_info (empresa_id);

CREATE INDEX ix_fk_175_delivery_info ON delivery_info (empresa_id, sucursal_id);

CREATE INDEX ix_fk_176_delivery_info ON delivery_info (empresa_id, sucursal_id, pedido_id);

CREATE INDEX ix_fk_177_delivery_info ON delivery_info (empresa_id, entregado_por);

CREATE INDEX ix_fk_178_pickup_info ON pickup_info (empresa_id);

CREATE INDEX ix_fk_179_pickup_info ON pickup_info (empresa_id, sucursal_id);

CREATE INDEX ix_fk_180_pickup_info ON pickup_info (empresa_id, sucursal_id, pedido_id);

CREATE INDEX ix_fk_181_pickup_info ON pickup_info (empresa_id, entregado_por);

CREATE INDEX ix_fk_182_estaciones_cocina ON estaciones_cocina (empresa_id);

CREATE INDEX ix_fk_183_estaciones_cocina ON estaciones_cocina (empresa_id, sucursal_id);

CREATE INDEX ix_fk_184_productos_estaciones ON productos_estaciones (empresa_id);

CREATE INDEX ix_fk_185_productos_estaciones ON productos_estaciones (empresa_id, sucursal_id);

CREATE INDEX ix_fk_186_productos_estaciones ON productos_estaciones (empresa_id, sucursal_id, producto_sucursal_id);

CREATE INDEX ix_fk_187_productos_estaciones ON productos_estaciones (empresa_id, sucursal_id, estacion_id);

CREATE INDEX ix_fk_188_comandas ON comandas (empresa_id);

CREATE INDEX ix_fk_189_comandas ON comandas (empresa_id, sucursal_id);

CREATE INDEX ix_fk_190_comandas ON comandas (empresa_id, sucursal_id, pedido_id);

CREATE INDEX ix_fk_191_comandas ON comandas (empresa_id, sucursal_id, estacion_id);

CREATE INDEX ix_fk_192_comandas ON comandas (empresa_id, enviado_por);

CREATE INDEX ix_fk_193_comandas_detalle ON comandas_detalle (empresa_id);

CREATE INDEX ix_fk_194_comandas_detalle ON comandas_detalle (empresa_id, sucursal_id);

CREATE INDEX ix_fk_195_comandas_detalle ON comandas_detalle (empresa_id, sucursal_id, comanda_id);

CREATE INDEX ix_fk_196_comandas_detalle ON comandas_detalle (empresa_id, sucursal_id, pedido_detalle_id);

CREATE INDEX ix_fk_197_cocina_eventos ON cocina_eventos (empresa_id);

CREATE INDEX ix_fk_198_cocina_eventos ON cocina_eventos (empresa_id, sucursal_id);

CREATE INDEX ix_fk_199_cocina_eventos ON cocina_eventos (empresa_id, sucursal_id, comanda_detalle_id);

CREATE INDEX ix_fk_200_cocina_eventos ON cocina_eventos (empresa_id, usuario_id);

CREATE INDEX ix_fk_201_producciones ON producciones (empresa_id);

CREATE INDEX ix_fk_202_producciones ON producciones (empresa_id, sucursal_id);

CREATE INDEX ix_fk_203_producciones ON producciones (empresa_id, receta_id);

CREATE INDEX ix_fk_204_producciones ON producciones (empresa_id, unidad_id);

CREATE INDEX ix_fk_205_producciones ON producciones (empresa_id, producido_por);

CREATE INDEX ix_fk_206_producciones ON producciones (empresa_id, sucursal_id, pedido_detalle_id);

CREATE INDEX ix_fk_207_producciones ON producciones (empresa_id, sucursal_id, evento_catering_id);

CREATE INDEX ix_fk_208_producciones_detalle ON producciones_detalle (empresa_id);

CREATE INDEX ix_fk_209_producciones_detalle ON producciones_detalle (empresa_id, sucursal_id);

CREATE INDEX ix_fk_210_producciones_detalle ON producciones_detalle (empresa_id, sucursal_id, produccion_id);

CREATE INDEX ix_fk_211_producciones_detalle ON producciones_detalle (empresa_id, sucursal_id, existencia_id);

CREATE INDEX ix_fk_212_porciones_preparadas ON porciones_preparadas (empresa_id);

CREATE INDEX ix_fk_213_porciones_preparadas ON porciones_preparadas (empresa_id, sucursal_id);

CREATE INDEX ix_fk_214_porciones_preparadas ON porciones_preparadas (empresa_id, sucursal_id, produccion_id);

CREATE INDEX ix_fk_215_porciones_preparadas ON porciones_preparadas (empresa_id, sucursal_id, existencia_id);

CREATE INDEX ix_fk_216_porciones_preparadas ON porciones_preparadas (empresa_id, unidad_peso_id);

CREATE INDEX ix_fk_217_consumos_pedidos ON consumos_pedidos (empresa_id);

CREATE INDEX ix_fk_218_consumos_pedidos ON consumos_pedidos (empresa_id, sucursal_id);

CREATE INDEX ix_fk_219_consumos_pedidos ON consumos_pedidos (empresa_id, sucursal_id, pedido_detalle_id);

CREATE INDEX ix_fk_220_consumos_pedidos ON consumos_pedidos (empresa_id, sucursal_id, existencia_id);

CREATE INDEX ix_fk_221_consumos_pedidos ON consumos_pedidos (empresa_id, registrado_por);

CREATE INDEX ix_fk_222_movimientos_inventario ON movimientos_inventario (empresa_id);

CREATE INDEX ix_fk_223_movimientos_inventario ON movimientos_inventario (empresa_id, sucursal_id);

CREATE INDEX ix_fk_224_movimientos_inventario ON movimientos_inventario (empresa_id, sucursal_id, existencia_id);

CREATE INDEX ix_fk_225_movimientos_inventario ON movimientos_inventario (empresa_id, sucursal_id, recepcion_detalle_id);

CREATE INDEX ix_fk_226_movimientos_inventario ON movimientos_inventario (empresa_id, sucursal_id, produccion_detalle_id);

CREATE INDEX ix_fk_227_movimientos_inventario ON movimientos_inventario (empresa_id, sucursal_id, porcion_preparada_id);

CREATE INDEX ix_fk_228_movimientos_inventario ON movimientos_inventario (empresa_id, sucursal_id, consumo_pedido_id);

CREATE INDEX ix_fk_229_movimientos_inventario ON movimientos_inventario (empresa_id, sucursal_id, ajuste_detalle_id);

CREATE INDEX ix_fk_230_movimientos_inventario ON movimientos_inventario (empresa_id, sucursal_id, evento_catering_id);

CREATE INDEX ix_fk_231_movimientos_inventario ON movimientos_inventario (empresa_id, usuario_id);

CREATE INDEX ix_fk_232_movimientos_inventario ON movimientos_inventario (empresa_id, traslado_despacho_id);

CREATE INDEX ix_fk_233_movimientos_inventario ON movimientos_inventario (empresa_id, traslado_recepcion_id);

CREATE INDEX ix_fk_234_movimientos_inventario ON movimientos_inventario (empresa_id, sucursal_id, existencia_id, corrige_movimiento_id);

CREATE INDEX ix_fk_235_autorizaciones_operativas ON autorizaciones_operativas (empresa_id);

CREATE INDEX ix_fk_236_autorizaciones_operativas ON autorizaciones_operativas (empresa_id, sucursal_id);

CREATE INDEX ix_fk_237_autorizaciones_operativas ON autorizaciones_operativas (empresa_id, solicitado_por);

CREATE INDEX ix_fk_238_autorizaciones_operativas ON autorizaciones_operativas (empresa_id, revisado_por);

CREATE INDEX ix_fk_239_pedidos_revisiones ON pedidos_revisiones (empresa_id);

CREATE INDEX ix_fk_240_pedidos_revisiones ON pedidos_revisiones (empresa_id, sucursal_id);

CREATE INDEX ix_fk_241_pedidos_revisiones ON pedidos_revisiones (empresa_id, sucursal_id, pedido_detalle_id);

CREATE INDEX ix_fk_242_pedidos_revisiones ON pedidos_revisiones (empresa_id, sucursal_id, autorizacion_id);

CREATE INDEX ix_fk_243_pedidos_revisiones ON pedidos_revisiones (empresa_id, usuario_id);

CREATE INDEX ix_fk_244_cuentas ON cuentas (empresa_id);

CREATE INDEX ix_fk_245_cuentas ON cuentas (empresa_id, sucursal_id);

CREATE INDEX ix_fk_246_cuentas ON cuentas (empresa_id, sucursal_id, pedido_id);

CREATE INDEX ix_fk_247_cuentas_asignaciones ON cuentas_asignaciones (empresa_id);

CREATE INDEX ix_fk_248_cuentas_asignaciones ON cuentas_asignaciones (empresa_id, sucursal_id);

CREATE INDEX ix_fk_249_cuentas_asignaciones ON cuentas_asignaciones (empresa_id, sucursal_id, pedido_id, cuenta_id);

CREATE INDEX ix_fk_250_cuentas_asignaciones ON cuentas_asignaciones (empresa_id, sucursal_id, pedido_id, pedido_detalle_id);

CREATE INDEX ix_fk_251_cuentas_asignaciones ON cuentas_asignaciones (empresa_id, creado_por);

CREATE INDEX ix_fk_252_cuentas_eventos ON cuentas_eventos (empresa_id);

CREATE INDEX ix_fk_253_cuentas_eventos ON cuentas_eventos (empresa_id, sucursal_id);

CREATE INDEX ix_fk_254_cuentas_eventos ON cuentas_eventos (empresa_id, sucursal_id, asignacion_id);

CREATE INDEX ix_fk_255_cuentas_eventos ON cuentas_eventos (empresa_id, sucursal_id, asignacion_pareja_id);

CREATE INDEX ix_fk_256_cuentas_eventos ON cuentas_eventos (empresa_id, sucursal_id, autorizacion_id);

CREATE INDEX ix_fk_257_cuentas_eventos ON cuentas_eventos (empresa_id, sucursal_id, revision_id);

CREATE INDEX ix_fk_258_cuentas_eventos ON cuentas_eventos (empresa_id, usuario_id);

CREATE INDEX ix_fk_259_metodos_pago ON metodos_pago (empresa_id);

CREATE INDEX ix_fk_260_cajas ON cajas (empresa_id);

CREATE INDEX ix_fk_261_cajas ON cajas (empresa_id, sucursal_id);

CREATE INDEX ix_fk_262_cajas_usuarios ON cajas_usuarios (empresa_id);

CREATE INDEX ix_fk_263_cajas_usuarios ON cajas_usuarios (empresa_id, sucursal_id);

CREATE INDEX ix_fk_264_cajas_usuarios ON cajas_usuarios (empresa_id, sucursal_id, caja_id);

CREATE INDEX ix_fk_265_cajas_usuarios ON cajas_usuarios (empresa_id, usuario_id);

CREATE INDEX ix_fk_266_cajas_metodos_pago ON cajas_metodos_pago (empresa_id);

CREATE INDEX ix_fk_267_cajas_metodos_pago ON cajas_metodos_pago (empresa_id, sucursal_id);

CREATE INDEX ix_fk_268_cajas_metodos_pago ON cajas_metodos_pago (empresa_id, sucursal_id, caja_id);

CREATE INDEX ix_fk_269_cajas_metodos_pago ON cajas_metodos_pago (empresa_id, metodo_pago_id);

CREATE INDEX ix_fk_270_turnos_caja ON turnos_caja (empresa_id);

CREATE INDEX ix_fk_271_turnos_caja ON turnos_caja (empresa_id, sucursal_id);

CREATE INDEX ix_fk_272_turnos_caja ON turnos_caja (empresa_id, sucursal_id, caja_id);

CREATE INDEX ix_fk_273_turnos_caja ON turnos_caja (empresa_id, sucursal_id, autorizacion_cierre_id);

CREATE INDEX ix_fk_274_turnos_caja ON turnos_caja (empresa_id, cajero_id);

CREATE INDEX ix_fk_275_turnos_caja ON turnos_caja (empresa_id, cerrado_por);

CREATE INDEX ix_fk_276_intentos_pago ON intentos_pago (empresa_id);

CREATE INDEX ix_fk_277_intentos_pago ON intentos_pago (empresa_id, sucursal_id);

CREATE INDEX ix_fk_278_intentos_pago ON intentos_pago (empresa_id, sucursal_id, cuenta_id);

CREATE INDEX ix_fk_279_intentos_pago ON intentos_pago (empresa_id, sucursal_id, turno_id);

CREATE INDEX ix_fk_280_intentos_pago ON intentos_pago (empresa_id, cajero_id);

CREATE INDEX ix_fk_281_intentos_pago_eventos ON intentos_pago_eventos (empresa_id);

CREATE INDEX ix_fk_282_intentos_pago_eventos ON intentos_pago_eventos (empresa_id, sucursal_id);

CREATE INDEX ix_fk_283_intentos_pago_eventos ON intentos_pago_eventos (empresa_id, sucursal_id, intento_id);

CREATE INDEX ix_fk_284_intentos_pago_eventos ON intentos_pago_eventos (empresa_id, usuario_id);

CREATE INDEX ix_fk_285_pagos ON pagos (empresa_id);

CREATE INDEX ix_fk_286_pagos ON pagos (empresa_id, sucursal_id);

CREATE INDEX ix_fk_287_pagos ON pagos (empresa_id, sucursal_id, cuenta_id);

CREATE INDEX ix_fk_288_pagos ON pagos (empresa_id, sucursal_id, turno_id);

CREATE INDEX ix_fk_289_pagos ON pagos (empresa_id, sucursal_id, intento_id);

CREATE INDEX ix_fk_290_pagos ON pagos (empresa_id, registrado_por);

CREATE INDEX ix_fk_291_pagos_partes ON pagos_partes (empresa_id);

CREATE INDEX ix_fk_292_pagos_partes ON pagos_partes (empresa_id, sucursal_id);

CREATE INDEX ix_fk_293_pagos_partes ON pagos_partes (empresa_id, sucursal_id, pago_id);

CREATE INDEX ix_fk_294_pagos_partes ON pagos_partes (empresa_id, metodo_id);

CREATE INDEX ix_fk_295_pagos_imputaciones ON pagos_imputaciones (empresa_id);

CREATE INDEX ix_fk_296_pagos_imputaciones ON pagos_imputaciones (empresa_id, sucursal_id);

CREATE INDEX ix_fk_297_pagos_imputaciones ON pagos_imputaciones (empresa_id, sucursal_id, pago_parte_id);

CREATE INDEX ix_fk_298_pagos_imputaciones ON pagos_imputaciones (empresa_id, sucursal_id, asignacion_id);

CREATE INDEX ix_fk_299_propinas ON propinas (empresa_id);

CREATE INDEX ix_fk_300_propinas ON propinas (empresa_id, sucursal_id);

CREATE INDEX ix_fk_301_propinas ON propinas (empresa_id, sucursal_id, pago_parte_id);

CREATE INDEX ix_fk_302_propinas ON propinas (empresa_id, beneficiario_id);

CREATE INDEX ix_fk_303_desembolsos_propinas ON desembolsos_propinas (empresa_id);

CREATE INDEX ix_fk_304_desembolsos_propinas ON desembolsos_propinas (empresa_id, sucursal_id);

CREATE INDEX ix_fk_305_desembolsos_propinas ON desembolsos_propinas (empresa_id, sucursal_id, turno_id);

CREATE INDEX ix_fk_306_desembolsos_propinas ON desembolsos_propinas (empresa_id, sucursal_id, autorizacion_id);

CREATE INDEX ix_fk_307_desembolsos_propinas ON desembolsos_propinas (empresa_id, beneficiario_id);

CREATE INDEX ix_fk_308_desembolsos_propinas ON desembolsos_propinas (empresa_id, entregado_por);

CREATE INDEX ix_fk_309_desembolsos_propinas_detalle ON desembolsos_propinas_detalle (empresa_id);

CREATE INDEX ix_fk_310_desembolsos_propinas_detalle ON desembolsos_propinas_detalle (empresa_id, sucursal_id);

CREATE INDEX ix_fk_311_desembolsos_propinas_detalle ON desembolsos_propinas_detalle (empresa_id, sucursal_id, desembolso_id);

CREATE INDEX ix_fk_312_desembolsos_propinas_detalle ON desembolsos_propinas_detalle (empresa_id, sucursal_id, propina_id);

CREATE INDEX ix_fk_313_ajustes_cierre ON ajustes_cierre (empresa_id);

CREATE INDEX ix_fk_314_ajustes_cierre ON ajustes_cierre (empresa_id, sucursal_id);

CREATE INDEX ix_fk_315_ajustes_cierre ON ajustes_cierre (empresa_id, sucursal_id, turno_original_id);

CREATE INDEX ix_fk_316_ajustes_cierre ON ajustes_cierre (empresa_id, sucursal_id, turno_real_id);

CREATE INDEX ix_fk_317_ajustes_cierre ON ajustes_cierre (empresa_id, sucursal_id, autorizacion_id);

CREATE INDEX ix_fk_318_ajustes_cierre ON ajustes_cierre (empresa_id, usuario_id);

CREATE INDEX ix_fk_319_traspasos_efectivo ON traspasos_efectivo (empresa_id);

CREATE INDEX ix_fk_320_traspasos_efectivo ON traspasos_efectivo (empresa_id, sucursal_id);

CREATE INDEX ix_fk_321_traspasos_efectivo ON traspasos_efectivo (empresa_id, sucursal_id, turno_origen_id);

CREATE INDEX ix_fk_322_traspasos_efectivo ON traspasos_efectivo (empresa_id, sucursal_id, turno_destino_id);

CREATE INDEX ix_fk_323_traspasos_efectivo ON traspasos_efectivo (empresa_id, sucursal_id, autorizacion_id);

CREATE INDEX ix_fk_324_traspasos_efectivo ON traspasos_efectivo (empresa_id, entregado_por);

CREATE INDEX ix_fk_325_traspasos_efectivo ON traspasos_efectivo (empresa_id, recibido_por);

CREATE INDEX ix_fk_326_movimientos_caja ON movimientos_caja (empresa_id);

CREATE INDEX ix_fk_327_movimientos_caja ON movimientos_caja (empresa_id, sucursal_id);

CREATE INDEX ix_fk_328_movimientos_caja ON movimientos_caja (empresa_id, sucursal_id, turno_id);

CREATE INDEX ix_fk_329_movimientos_caja ON movimientos_caja (empresa_id, sucursal_id, pago_parte_id);

CREATE INDEX ix_fk_330_movimientos_caja ON movimientos_caja (empresa_id, sucursal_id, desembolso_id);

CREATE INDEX ix_fk_331_movimientos_caja ON movimientos_caja (empresa_id, sucursal_id, ajuste_cierre_id);

CREATE INDEX ix_fk_332_movimientos_caja ON movimientos_caja (empresa_id, sucursal_id, traspaso_id);

CREATE INDEX ix_fk_333_movimientos_caja ON movimientos_caja (empresa_id, sucursal_id, autorizacion_id);

CREATE INDEX ix_fk_334_movimientos_caja ON movimientos_caja (empresa_id, usuario_id);

CREATE INDEX ix_fk_335_descuentos_solicitudes ON descuentos_solicitudes (empresa_id);

CREATE INDEX ix_fk_336_descuentos_solicitudes ON descuentos_solicitudes (empresa_id, sucursal_id);

CREATE INDEX ix_fk_337_descuentos_solicitudes ON descuentos_solicitudes (empresa_id, sucursal_id, pedido_id);

CREATE INDEX ix_fk_338_descuentos_solicitudes ON descuentos_solicitudes (empresa_id, sucursal_id, cuenta_id);

CREATE INDEX ix_fk_339_descuentos_solicitudes ON descuentos_solicitudes (empresa_id, solicitado_por);

CREATE INDEX ix_fk_340_descuentos_solicitudes ON descuentos_solicitudes (empresa_id, revisado_por);

CREATE INDEX ix_fk_341_descuentos_solicitudes_detalle ON descuentos_solicitudes_detalle (empresa_id);

CREATE INDEX ix_fk_342_descuentos_solicitudes_detalle ON descuentos_solicitudes_detalle (empresa_id, sucursal_id);

CREATE INDEX ix_fk_343_descuentos_solicitudes_detalle ON descuentos_solicitudes_detalle (empresa_id, sucursal_id, solicitud_id);

CREATE INDEX ix_fk_344_descuentos_solicitudes_detalle ON descuentos_solicitudes_detalle (empresa_id, sucursal_id, asignacion_id);

CREATE INDEX ix_fk_345_descuentos_aplicados ON descuentos_aplicados (empresa_id);

CREATE INDEX ix_fk_346_descuentos_aplicados ON descuentos_aplicados (empresa_id, sucursal_id);

CREATE INDEX ix_fk_347_descuentos_aplicados ON descuentos_aplicados (empresa_id, sucursal_id, solicitud_id);

CREATE INDEX ix_fk_348_descuentos_aplicados ON descuentos_aplicados (empresa_id, aplicado_por);

CREATE INDEX ix_fk_349_descuentos_asignaciones ON descuentos_asignaciones (empresa_id);

CREATE INDEX ix_fk_350_descuentos_asignaciones ON descuentos_asignaciones (empresa_id, sucursal_id);

CREATE INDEX ix_fk_351_descuentos_asignaciones ON descuentos_asignaciones (empresa_id, sucursal_id, descuento_id);

CREATE INDEX ix_fk_352_descuentos_asignaciones ON descuentos_asignaciones (empresa_id, sucursal_id, asignacion_id);

CREATE INDEX ix_fk_353_descuentos_asignaciones ON descuentos_asignaciones (empresa_id, sucursal_id, evento_cuenta_id);

CREATE INDEX ix_fk_354_documentos ON documentos (empresa_id);

CREATE INDEX ix_fk_355_documentos ON documentos (empresa_id, sucursal_id);

CREATE INDEX ix_fk_356_documentos ON documentos (empresa_id, sucursal_id, cuenta_id);

CREATE INDEX ix_fk_357_documentos ON documentos (empresa_id, sucursal_id, pago_id);

CREATE INDEX ix_fk_358_documentos ON documentos (empresa_id, sucursal_id, ajuste_id);

CREATE INDEX ix_fk_359_documentos ON documentos (empresa_id, sucursal_id, recepcion_id);

CREATE INDEX ix_fk_360_documentos ON documentos (empresa_id, sucursal_id, turno_id);

CREATE INDEX ix_fk_361_documentos ON documentos (empresa_id, emitido_por);

CREATE INDEX ix_fk_362_documentos_detalle ON documentos_detalle (empresa_id);

CREATE INDEX ix_fk_363_documentos_detalle ON documentos_detalle (empresa_id, sucursal_id);

CREATE INDEX ix_fk_364_documentos_detalle ON documentos_detalle (empresa_id, sucursal_id, documento_id);

CREATE INDEX ix_fk_365_impresoras ON impresoras (empresa_id);

CREATE INDEX ix_fk_366_impresoras ON impresoras (empresa_id, sucursal_id);

CREATE INDEX ix_fk_367_rutas_impresion ON rutas_impresion (empresa_id);

CREATE INDEX ix_fk_368_rutas_impresion ON rutas_impresion (empresa_id, sucursal_id);

CREATE INDEX ix_fk_369_rutas_impresion ON rutas_impresion (empresa_id, sucursal_id, impresora_id);

CREATE INDEX ix_fk_370_rutas_impresion ON rutas_impresion (empresa_id, sucursal_id, caja_id);

CREATE INDEX ix_fk_371_rutas_impresion ON rutas_impresion (empresa_id, sucursal_id, estacion_id);

CREATE INDEX ix_fk_372_trabajos_impresion ON trabajos_impresion (empresa_id);

CREATE INDEX ix_fk_373_trabajos_impresion ON trabajos_impresion (empresa_id, sucursal_id);

CREATE INDEX ix_fk_374_trabajos_impresion ON trabajos_impresion (empresa_id, sucursal_id, impresora_id);

CREATE INDEX ix_fk_375_trabajos_impresion ON trabajos_impresion (empresa_id, sucursal_id, documento_id);

CREATE INDEX ix_fk_376_trabajos_impresion ON trabajos_impresion (empresa_id, sucursal_id, comanda_id);

CREATE INDEX ix_fk_377_trabajos_impresion ON trabajos_impresion (empresa_id, sucursal_id, reimpresion_de_id);

CREATE INDEX ix_fk_378_trabajos_impresion ON trabajos_impresion (empresa_id, solicitado_por);

CREATE INDEX ix_fk_379_intentos_impresion ON intentos_impresion (empresa_id);

CREATE INDEX ix_fk_380_intentos_impresion ON intentos_impresion (empresa_id, sucursal_id);

CREATE INDEX ix_fk_381_intentos_impresion ON intentos_impresion (empresa_id, sucursal_id, trabajo_id);

CREATE INDEX ix_fk_382_auditoria_eventos ON auditoria_eventos (empresa_id);

CREATE INDEX ix_fk_383_auditoria_eventos ON auditoria_eventos (empresa_id, sucursal_id);

CREATE INDEX ix_fk_384_auditoria_eventos ON auditoria_eventos (empresa_id, usuario_id);

CREATE INDEX ix_fk_385_auditoria_eventos ON auditoria_eventos (empresa_id, sesion_id);

CREATE UNIQUE INDEX uq_usuarios_nombre ON usuarios (empresa_id, lower(nombre_usuario));

CREATE UNIQUE INDEX uq_un_equivalente_vigente ON equivalencias_unidad (empresa_id, insumo_id, unidad_origen_id) WHERE vigente_hasta IS NULL;

CREATE UNIQUE INDEX uq_mesa_ocupada ON sesiones_mesa_mesas (empresa_id, sucursal_id, mesa_id) WHERE hasta IS NULL;

CREATE UNIQUE INDEX uq_caja_turno_activo ON turnos_caja (empresa_id, sucursal_id, caja_id) WHERE estado IN ('abierto','cerrando');

CREATE UNIQUE INDEX uq_produccion_directa ON producciones (empresa_id, pedido_detalle_id) WHERE pedido_detalle_id IS NOT NULL;

CREATE INDEX ix_movimientos_fecha ON movimientos_inventario (empresa_id,sucursal_id,ocurrido_en DESC);

CREATE INDEX ix_pedidos_estado ON pedidos (empresa_id,sucursal_id,estado,creado_en DESC);

CREATE INDEX ix_lotes_vencimiento ON lotes_insumos (empresa_id,fecha_vencimiento) WHERE fecha_vencimiento IS NOT NULL;

CREATE INDEX ix_auditoria_entidad ON auditoria_eventos (empresa_id,entidad,registro_id,ocurrido_en DESC);

CREATE INDEX ix_auditoria_sucursal_fecha ON auditoria_eventos (empresa_id,sucursal_id,ocurrido_en DESC);

CREATE INDEX ix_ajustes_estado ON ajustes_inventario (empresa_id,sucursal_id,estado,creado_en);

CREATE INDEX ix_reservas_intervalo ON reservas (empresa_id,sucursal_id,inicio,fin);

CREATE UNIQUE INDEX uq_mov_recepcion_detalle_id ON movimientos_inventario (empresa_id,recepcion_detalle_id) WHERE recepcion_detalle_id IS NOT NULL;

CREATE UNIQUE INDEX uq_mov_produccion_detalle_id ON movimientos_inventario (empresa_id,produccion_detalle_id) WHERE produccion_detalle_id IS NOT NULL;

CREATE UNIQUE INDEX uq_mov_porcion_preparada_id ON movimientos_inventario (empresa_id,porcion_preparada_id) WHERE porcion_preparada_id IS NOT NULL;

CREATE UNIQUE INDEX uq_mov_consumo_pedido_id ON movimientos_inventario (empresa_id,consumo_pedido_id) WHERE consumo_pedido_id IS NOT NULL;

CREATE UNIQUE INDEX uq_mov_ajuste_detalle_id ON movimientos_inventario (empresa_id,ajuste_detalle_id) WHERE ajuste_detalle_id IS NOT NULL;

CREATE UNIQUE INDEX uq_mov_despacho_tipo ON movimientos_inventario (empresa_id,traslado_despacho_id,tipo) WHERE traslado_despacho_id IS NOT NULL;

CREATE UNIQUE INDEX uq_mov_recepcion_tipo ON movimientos_inventario (empresa_id,traslado_recepcion_id,tipo) WHERE traslado_recepcion_id IS NOT NULL;

CREATE UNIQUE INDEX uq_caja_parte ON movimientos_caja (empresa_id,pago_parte_id) WHERE pago_parte_id IS NOT NULL;

CREATE UNIQUE INDEX uq_caja_desembolso ON movimientos_caja (empresa_id,desembolso_id) WHERE desembolso_id IS NOT NULL;

CREATE UNIQUE INDEX uq_caja_traspaso_tipo ON movimientos_caja (empresa_id,traspaso_id,tipo) WHERE traspaso_id IS NOT NULL;

CREATE UNIQUE INDEX uq_documento_pago ON documentos (empresa_id,pago_id) WHERE pago_id IS NOT NULL;

-- Funciones de integridad: validan escrituras; no ejecutan operaciones de negocio.
CREATE FUNCTION usuario_tiene_permiso(p_empresa UUID,p_sucursal UUID,p_usuario UUID,p_codigo TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 SELECT EXISTS (
 SELECT 1 FROM public.usuarios u
 JOIN public.usuarios_sucursales_roles ur ON ur.empresa_id=u.empresa_id AND ur.usuario_id=u.id AND ur.activo
 JOIN public.sucursales s ON s.empresa_id=ur.empresa_id AND s.id=ur.sucursal_id AND s.activa
 JOIN public.roles r ON r.empresa_id=ur.empresa_id AND r.id=ur.rol_id AND r.activo
 JOIN public.roles_permisos rp ON rp.empresa_id=r.empresa_id AND rp.rol_id=r.id
 JOIN public.permisos p ON p.empresa_id=rp.empresa_id AND p.id=rp.permiso_id
 WHERE u.empresa_id=p_empresa AND u.id=p_usuario AND u.activo AND ur.sucursal_id=p_sucursal AND p.codigo=p_codigo);
$$;

CREATE FUNCTION proteger_historia() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Registro histórico protegido: % %',TG_TABLE_NAME,TG_OP USING ERRCODE='23514'; END $$;

CREATE FUNCTION proteger_identidad() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.id IS DISTINCT FROM OLD.id OR
    (to_jsonb(NEW)->'empresa_id') IS DISTINCT FROM (to_jsonb(OLD)->'empresa_id') OR
    (to_jsonb(NEW)->'sucursal_id') IS DISTINCT FROM (to_jsonb(OLD)->'sucursal_id') OR
    NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
   RAISE EXCEPTION 'Identidad y ámbito históricos inmutables' USING ERRCODE='23514';
 END IF;
 IF to_jsonb(NEW) ? 'actualizado_en' THEN NEW.actualizado_en=clock_timestamp(); END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION proteger_ubicacion() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE padre public.ubicaciones_inventario; ciclo BOOLEAN;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('ubicaciones:'||NEW.empresa_id::text,0));
 IF TG_OP='UPDATE' AND (NEW.padre_id IS DISTINCT FROM OLD.padre_id OR NEW.es_hoja IS DISTINCT FROM OLD.es_hoja) AND
    (EXISTS(SELECT 1 FROM public.existencias WHERE ubicacion_id=OLD.id) OR EXISTS(SELECT 1 FROM public.ubicaciones_inventario WHERE padre_id=OLD.id)) THEN
   RAISE EXCEPTION 'No reorganizar ubicaciones con existencias o descendientes' USING ERRCODE='23514';
 END IF;
 IF NEW.padre_id IS NOT NULL THEN
   SELECT * INTO padre FROM public.ubicaciones_inventario WHERE id=NEW.padre_id FOR UPDATE;
   IF NOT FOUND OR padre.empresa_id<>NEW.empresa_id OR padre.sucursal_id<>NEW.sucursal_id OR padre.es_hoja THEN
     RAISE EXCEPTION 'Padre debe ser una ubicación contenedora del mismo ámbito' USING ERRCODE='23514';
   END IF;
   WITH RECURSIVE anc AS (
    SELECT id,padre_id FROM public.ubicaciones_inventario WHERE id=NEW.padre_id
    UNION SELECT u.id,u.padre_id FROM public.ubicaciones_inventario u JOIN anc a ON u.id=a.padre_id
   ) SELECT EXISTS(SELECT 1 FROM anc WHERE id=NEW.id) INTO ciclo;
   IF ciclo THEN RAISE EXCEPTION 'Ciclo en ubicaciones' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validar_ubicacion BEFORE INSERT OR UPDATE ON ubicaciones_inventario FOR EACH ROW EXECUTE FUNCTION proteger_ubicacion();

CREATE FUNCTION proteger_existencia() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.ubicaciones_inventario WHERE id=NEW.ubicacion_id AND es_hoja) THEN
   RAISE EXCEPTION 'Existencias solo en ubicaciones hoja' USING ERRCODE='23514';
 END IF;
 IF TG_OP='UPDATE' AND (NEW.insumo_id,NEW.ubicacion_id,NEW.lote_id) IS DISTINCT FROM (OLD.insumo_id,OLD.ubicacion_id,OLD.lote_id) THEN
   RAISE EXCEPTION 'No cambiar el objetivo de una existencia' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validar_existencia BEFORE INSERT OR UPDATE ON existencias FOR EACH ROW EXECUTE FUNCTION proteger_existencia();

CREATE FUNCTION validar_ajuste() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF TG_OP='INSERT' THEN
   IF NEW.estado<>'borrador' THEN RAISE EXCEPTION 'El ajuste debe comenzar en borrador' USING ERRCODE='23514'; END IF;
   RETURN NEW;
 END IF;
 IF OLD.estado IN ('rechazado','aplicado') THEN RAISE EXCEPTION 'Ajuste terminal inmutable' USING ERRCODE='23514'; END IF;
 IF OLD.estado<>'borrador' AND
  (to_jsonb(NEW)-ARRAY['estado','revisado_por','revisado_en','motivo_rechazo','aplicado_en','version','actualizado_en']) IS DISTINCT FROM
  (to_jsonb(OLD)-ARRAY['estado','revisado_por','revisado_en','motivo_rechazo','aplicado_en','version','actualizado_en']) THEN
   RAISE EXCEPTION 'Solicitud presentada: cantidades y motivo quedan sellados' USING ERRCODE='23514';
 END IF;
 IF NOT ((OLD.estado='borrador' AND NEW.estado IN ('borrador','solicitado')) OR
         (OLD.estado='solicitado' AND NEW.estado IN ('aprobado','rechazado')) OR
         (OLD.estado='aprobado' AND NEW.estado='aplicado')) THEN
   RAISE EXCEPTION 'Transición de ajuste inválida' USING ERRCODE='23514';
 END IF;
 IF NEW.estado='solicitado' THEN
   IF NOT EXISTS(SELECT 1 FROM public.ajustes_inventario_detalle WHERE ajuste_id=NEW.id) THEN
     RAISE EXCEPTION 'Ajuste sin detalle' USING ERRCODE='23514';
   END IF;
   NEW.solicitado_en=clock_timestamp();
 END IF;
 IF NEW.estado IN ('aprobado','rechazado','aplicado') THEN
   IF NEW.revisado_por=NEW.solicitado_por OR NOT public.usuario_tiene_permiso(NEW.empresa_id,NEW.sucursal_id,NEW.revisado_por,'inventario.ajustes.aprobar') THEN
     RAISE EXCEPTION 'Se requiere otro supervisor con permiso vigente' USING ERRCODE='23514';
   END IF;
   IF NEW.estado IN ('aprobado','rechazado') THEN NEW.revisado_en=clock_timestamp(); END IF;
   IF NEW.estado='aplicado' AND (NEW.revisado_por,NEW.revisado_en) IS DISTINCT FROM (OLD.revisado_por,OLD.revisado_en) THEN
     RAISE EXCEPTION 'No cambiar la aprobación al aplicar' USING ERRCODE='23514';
   END IF;
 END IF;
 NEW.version=OLD.version+1;
 RETURN NEW;
END $$;
CREATE TRIGGER validar_ajuste BEFORE INSERT OR UPDATE ON ajustes_inventario FOR EACH ROW EXECUTE FUNCTION validar_ajuste();
CREATE TRIGGER no_borrar_ajustes BEFORE DELETE ON ajustes_inventario FOR EACH ROW EXECUTE FUNCTION proteger_historia();

CREATE FUNCTION validar_detalle_ajuste() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE a public.ajustes_inventario; c public.conteos_detalle;
BEGIN
 SELECT * INTO a FROM public.ajustes_inventario WHERE id=coalesce(NEW.ajuste_id,OLD.ajuste_id) FOR UPDATE;
 IF a.estado IS DISTINCT FROM 'borrador' THEN RAISE EXCEPTION 'Detalle de ajuste sellado' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF TG_OP='UPDATE' AND NEW.ajuste_id<>OLD.ajuste_id THEN RAISE EXCEPTION 'No reasignar detalle' USING ERRCODE='23514'; END IF;
 IF NEW.conteo_detalle_id IS NOT NULL THEN
   SELECT * INTO c FROM public.conteos_detalle WHERE id=NEW.conteo_detalle_id;
   IF c.verificacion IS DISTINCT FROM 'verificado' OR c.existencia_id<>NEW.existencia_id OR c.diferencia<>NEW.cantidad_delta THEN
     RAISE EXCEPTION 'Conteo no verificado o diferencia incompatible' USING ERRCODE='23514';
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validar_detalle_ajuste BEFORE INSERT OR UPDATE OR DELETE ON ajustes_inventario_detalle FOR EACH ROW EXECUTE FUNCTION validar_detalle_ajuste();

CREATE FUNCTION validar_conteo_detalle() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE e public.existencias; c public.conteos_inventario; esperado NUMERIC;
BEGIN
 SELECT * INTO c FROM public.conteos_inventario WHERE id=NEW.conteo_id FOR UPDATE;
 SELECT * INTO e FROM public.existencias WHERE id=NEW.existencia_id FOR UPDATE;
 IF c.ubicacion_id IS DISTINCT FROM e.ubicacion_id THEN RAISE EXCEPTION 'Conteo fuera de ubicación' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND (OLD.verificacion='verificado' OR (NEW.conteo_id,NEW.existencia_id,NEW.version_referencia,NEW.cantidad_referencia,NEW.referencia_en) IS DISTINCT FROM (OLD.conteo_id,OLD.existencia_id,OLD.version_referencia,OLD.cantidad_referencia,OLD.referencia_en)) THEN
   RAISE EXCEPTION 'Lectura verificada o referencia inmutable; registrar nueva verificación' USING ERRCODE='23514';
 END IF;
 IF NEW.version_referencia>e.version THEN RAISE EXCEPTION 'Referencia de versión futura' USING ERRCODE='23514'; END IF;
 SELECT coalesce(sum(cantidad_delta),0) INTO esperado FROM public.movimientos_inventario WHERE existencia_id=e.id AND version_saldo<=NEW.version_referencia;
 IF esperado<>NEW.cantidad_referencia THEN RAISE EXCEPTION 'Referencia incompatible con libro' USING ERRCODE='23514'; END IF;
 IF NEW.verificacion='verificado' THEN
   IF NEW.version_corte IS NULL OR NEW.version_corte<NEW.version_referencia OR NEW.version_corte>e.version OR NEW.conteo_efectivo_en<NEW.referencia_en OR NEW.registrado_en<NEW.conteo_efectivo_en THEN
     RAISE EXCEPTION 'Corte de conteo inválido' USING ERRCODE='23514';
   END IF;
   SELECT coalesce(sum(cantidad_delta),0) INTO esperado FROM public.movimientos_inventario WHERE existencia_id=e.id AND version_saldo<=NEW.version_corte;
   IF NEW.cantidad_esperada_corte IS DISTINCT FROM esperado THEN RAISE EXCEPTION 'Esperado del conteo no concilia' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validar_conteo_detalle BEFORE INSERT OR UPDATE ON conteos_detalle FOR EACH ROW EXECUTE FUNCTION validar_conteo_detalle();

CREATE FUNCTION validar_produccion_y_consumo() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE p public.producciones; d public.pedidos_detalle; e public.existencias; r public.recetas;
BEGIN
 IF TG_TABLE_NAME='producciones' THEN
   IF TG_OP='UPDATE' AND OLD.estado<>'borrador' THEN RAISE EXCEPTION 'Producción sellada' USING ERRCODE='23514'; END IF;
   IF NEW.modalidad='directa' THEN
     SELECT * INTO d FROM public.pedidos_detalle WHERE id=NEW.pedido_detalle_id FOR UPDATE;
     IF d.modalidad IS DISTINCT FROM 'directa' OR d.receta_id<>NEW.receta_id THEN RAISE EXCEPTION 'Preparación directa incompatible con pedido' USING ERRCODE='23514'; END IF;
   ELSE
     SELECT * INTO r FROM public.recetas WHERE id=NEW.receta_id;
     IF r.insumo_resultado_id IS NULL THEN RAISE EXCEPTION 'Producción anticipada requiere insumo de salida' USING ERRCODE='23514'; END IF;
   END IF;
 ELSIF TG_TABLE_NAME='consumos_pedidos' THEN
   SELECT * INTO d FROM public.pedidos_detalle WHERE id=NEW.pedido_detalle_id FOR UPDATE;
   SELECT * INTO e FROM public.existencias WHERE id=NEW.existencia_id;
   IF d.modalidad IS DISTINCT FROM 'preparado' OR d.insumo_preparado_id<>e.insumo_id THEN
     RAISE EXCEPTION 'Consumo de pedido solo sobre preparado asociado; no repetir ingredientes' USING ERRCODE='23514';
   END IF;
 ELSE
   SELECT * INTO p FROM public.producciones WHERE id=NEW.produccion_id FOR UPDATE;
   IF p.estado IS DISTINCT FROM 'borrador' THEN RAISE EXCEPTION 'Detalle de producción sellado' USING ERRCODE='23514'; END IF;
   IF TG_TABLE_NAME='porciones_preparadas' THEN
     SELECT * INTO r FROM public.recetas WHERE id=p.receta_id;
     SELECT * INTO e FROM public.existencias WHERE id=NEW.existencia_id;
     IF p.modalidad<>'anticipada' OR r.insumo_resultado_id IS DISTINCT FROM e.insumo_id OR e.lote_id IS NULL OR
       NOT EXISTS(SELECT 1 FROM public.insumos WHERE id=e.insumo_id AND tipo='preparado') THEN
       RAISE EXCEPTION 'Salida preparada incompatible o sin lote' USING ERRCODE='23514';
     END IF;
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validar_produccion BEFORE INSERT OR UPDATE ON producciones FOR EACH ROW EXECUTE FUNCTION validar_produccion_y_consumo();
CREATE TRIGGER validar_insumo_produccion BEFORE INSERT OR UPDATE ON producciones_detalle FOR EACH ROW EXECUTE FUNCTION validar_produccion_y_consumo();
CREATE TRIGGER validar_porcion BEFORE INSERT OR UPDATE ON porciones_preparadas FOR EACH ROW EXECUTE FUNCTION validar_produccion_y_consumo();
CREATE TRIGGER validar_consumo_pedido BEFORE INSERT ON consumos_pedidos FOR EACH ROW EXECUTE FUNCTION validar_produccion_y_consumo();

CREATE FUNCTION validar_traslado() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE d public.traslados_detalle; s public.traslados_despachos; a public.existencias; b public.existencias; c public.existencias; acumulado NUMERIC;
BEGIN
 IF TG_TABLE_NAME='traslados_detalle' THEN
   SELECT * INTO a FROM public.existencias WHERE id=NEW.existencia_origen_id;
   SELECT * INTO b FROM public.existencias WHERE id=NEW.existencia_transito_id;
   SELECT * INTO c FROM public.existencias WHERE id=NEW.existencia_destino_id;
   IF (a.insumo_id,a.lote_id) IS DISTINCT FROM (b.insumo_id,b.lote_id) OR (a.insumo_id,a.lote_id) IS DISTINCT FROM (c.insumo_id,c.lote_id) OR
     NOT EXISTS(SELECT 1 FROM public.ubicaciones_inventario WHERE id=b.ubicacion_id AND tipo='transito') THEN
      RAISE EXCEPTION 'Traslado debe conservar artículo y lote y usar custodia en tránsito' USING ERRCODE='23514';
   END IF;
 ELSIF TG_TABLE_NAME='traslados_despachos' THEN
   SELECT * INTO d FROM public.traslados_detalle WHERE id=NEW.traslado_detalle_id FOR UPDATE;
   SELECT coalesce(sum(cantidad_enviada),0) INTO acumulado FROM public.traslados_despachos WHERE traslado_detalle_id=d.id;
   IF acumulado+NEW.cantidad_enviada>d.cantidad_solicitada THEN RAISE EXCEPTION 'Despacho excede cantidad solicitada' USING ERRCODE='23514'; END IF;
 ELSE
   SELECT * INTO s FROM public.traslados_despachos WHERE id=NEW.despacho_id FOR UPDATE;
   SELECT coalesce(sum(cantidad_recibida),0) INTO acumulado FROM public.traslados_recepciones WHERE despacho_id=s.id;
   IF acumulado+NEW.cantidad_recibida>s.cantidad_enviada THEN RAISE EXCEPTION 'Recepción excede despacho' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validar_traslado_detalle BEFORE INSERT ON traslados_detalle FOR EACH ROW EXECUTE FUNCTION validar_traslado();
CREATE TRIGGER validar_despacho BEFORE INSERT ON traslados_despachos FOR EACH ROW EXECUTE FUNCTION validar_traslado();
CREATE TRIGGER validar_recepcion_traslado BEFORE INSERT ON traslados_recepciones FOR EACH ROW EXECUTE FUNCTION validar_traslado();

CREATE FUNCTION validar_movimiento() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE e public.existencias; a public.ajustes_inventario; ad public.ajustes_inventario_detalle; x RECORD; esperado NUMERIC; objetivo UUID;
BEGIN
 SELECT * INTO e FROM public.existencias WHERE id=NEW.existencia_id FOR UPDATE;
 IF NEW.version_saldo IS DISTINCT FROM e.version+1 OR e.cantidad+NEW.cantidad_delta<e.cantidad_reservada THEN
   RAISE EXCEPTION 'Versión obsoleta o saldo insuficiente' USING ERRCODE='23514';
 END IF;
 IF NEW.ajuste_detalle_id IS NOT NULL THEN
   SELECT * INTO ad FROM public.ajustes_inventario_detalle WHERE id=NEW.ajuste_detalle_id;
   SELECT * INTO a FROM public.ajustes_inventario WHERE id=ad.ajuste_id FOR UPDATE;
   IF a.estado IS DISTINCT FROM 'aprobado' OR ad.existencia_id<>e.id OR ad.version_esperada<>e.version OR NEW.cantidad_delta<>ad.cantidad_delta OR
      NOT public.usuario_tiene_permiso(a.empresa_id,a.sucursal_id,a.revisado_por,'inventario.ajustes.aprobar') THEN
      RAISE EXCEPTION 'Ajuste no aprobado, versión cambiada o detalle incompatible' USING ERRCODE='23514';
   END IF;
 ELSIF NEW.recepcion_detalle_id IS NOT NULL THEN
   SELECT rd.existencia_id,rd.cantidad_base,r.estado INTO x FROM public.recepciones_detalle rd JOIN public.recepciones r ON r.id=rd.recepcion_id WHERE rd.id=NEW.recepcion_detalle_id;
   IF x.estado IS DISTINCT FROM 'confirmada' OR x.existencia_id<>e.id OR x.cantidad_base<>NEW.cantidad_delta THEN RAISE EXCEPTION 'Recepción incompatible' USING ERRCODE='23514'; END IF;
 ELSIF NEW.produccion_detalle_id IS NOT NULL THEN
   SELECT pd.existencia_id,pd.cantidad_consumida_base,p.estado INTO x FROM public.producciones_detalle pd JOIN public.producciones p ON p.id=pd.produccion_id WHERE pd.id=NEW.produccion_detalle_id;
   IF x.estado IS DISTINCT FROM 'confirmada' OR x.existencia_id<>e.id OR -x.cantidad_consumida_base<>NEW.cantidad_delta THEN RAISE EXCEPTION 'Consumo de producción incompatible' USING ERRCODE='23514'; END IF;
 ELSIF NEW.porcion_preparada_id IS NOT NULL THEN
   SELECT pp.existencia_id,pp.cantidad_producida_base,p.estado INTO x FROM public.porciones_preparadas pp JOIN public.producciones p ON p.id=pp.produccion_id WHERE pp.id=NEW.porcion_preparada_id;
   IF x.estado IS DISTINCT FROM 'confirmada' OR x.existencia_id<>e.id OR x.cantidad_producida_base<>NEW.cantidad_delta THEN RAISE EXCEPTION 'Entrada preparada incompatible' USING ERRCODE='23514'; END IF;
 ELSIF NEW.consumo_pedido_id IS NOT NULL THEN
   SELECT * INTO x FROM public.consumos_pedidos WHERE id=NEW.consumo_pedido_id;
   IF x.existencia_id IS DISTINCT FROM e.id OR -x.cantidad_base<>NEW.cantidad_delta THEN RAISE EXCEPTION 'Consumo de preparado incompatible' USING ERRCODE='23514'; END IF;
 ELSIF NEW.traslado_despacho_id IS NOT NULL THEN
   SELECT td.*,s.cantidad_enviada INTO x FROM public.traslados_despachos s JOIN public.traslados_detalle td ON td.id=s.traslado_detalle_id WHERE s.id=NEW.traslado_despacho_id;
   IF NEW.tipo='traslado_salida' THEN objetivo=x.existencia_origen_id; esperado=-x.cantidad_enviada;
   ELSE objetivo=x.existencia_transito_id; esperado=x.cantidad_enviada; END IF;
   IF objetivo IS DISTINCT FROM e.id OR esperado<>NEW.cantidad_delta THEN RAISE EXCEPTION 'Despacho incompatible' USING ERRCODE='23514'; END IF;
 ELSIF NEW.traslado_recepcion_id IS NOT NULL THEN
   SELECT td.*,r.cantidad_recibida INTO x FROM public.traslados_recepciones r JOIN public.traslados_despachos s ON s.id=r.despacho_id JOIN public.traslados_detalle td ON td.id=s.traslado_detalle_id WHERE r.id=NEW.traslado_recepcion_id;
   IF NEW.tipo='traslado_transito_salida' THEN objetivo=x.existencia_transito_id; esperado=-x.cantidad_recibida;
   ELSE objetivo=x.existencia_destino_id; esperado=x.cantidad_recibida; END IF;
   IF objetivo IS DISTINCT FROM e.id OR esperado<>NEW.cantidad_delta THEN RAISE EXCEPTION 'Recepción de traslado incompatible' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validar_movimiento BEFORE INSERT ON movimientos_inventario FOR EACH ROW EXECUTE FUNCTION validar_movimiento();

CREATE FUNCTION conciliar_existencia() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE e public.existencias; objetivo UUID; saldo NUMERIC; maxima BIGINT; cuantos BIGINT;
BEGIN
 objetivo=CASE WHEN TG_TABLE_NAME='existencias' THEN NEW.id ELSE NEW.existencia_id END;
 SELECT * INTO e FROM public.existencias WHERE id=objetivo FOR UPDATE;
 SELECT coalesce(sum(cantidad_delta),0),coalesce(max(version_saldo),1),count(*) INTO saldo,maxima,cuantos FROM public.movimientos_inventario WHERE existencia_id=objetivo;
 IF e.cantidad<>saldo OR e.version<>maxima OR maxima<>cuantos+1 THEN
   RAISE EXCEPTION 'Existencia no concilia con libro y versiones: %',objetivo USING ERRCODE='23514';
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER conciliar_existencia AFTER INSERT OR UPDATE ON existencias DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_existencia();
CREATE CONSTRAINT TRIGGER conciliar_movimiento AFTER INSERT ON movimientos_inventario DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_existencia();

CREATE FUNCTION conciliar_origen_inventario() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE empresa UUID; objetivo UUID; n BIGINT; esperado BIGINT;
BEGIN
 empresa=NEW.empresa_id;
 IF TG_TABLE_NAME='ajustes_inventario' THEN
   IF NEW.estado='aplicado' THEN
     IF NOT EXISTS(SELECT 1 FROM public.ajustes_inventario_detalle WHERE ajuste_id=NEW.id) OR EXISTS(
       SELECT 1 FROM public.ajustes_inventario_detalle d LEFT JOIN public.movimientos_inventario m ON m.ajuste_detalle_id=d.id WHERE d.ajuste_id=NEW.id AND m.id IS NULL) THEN
       RAISE EXCEPTION 'Ajuste aplicado sin todos sus movimientos' USING ERRCODE='23514';
     END IF;
   END IF;
 ELSIF TG_TABLE_NAME='movimientos_inventario' THEN
   IF NEW.ajuste_detalle_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM public.ajustes_inventario a JOIN public.ajustes_inventario_detalle d ON d.ajuste_id=a.id WHERE d.id=NEW.ajuste_detalle_id AND a.estado='aplicado') THEN
     RAISE EXCEPTION 'Movimiento de ajuste sin aplicación en el mismo commit' USING ERRCODE='23514';
   END IF;
 ELSIF TG_TABLE_NAME='traslados_despachos' THEN
   SELECT count(*) INTO n FROM public.movimientos_inventario WHERE traslado_despacho_id=NEW.id;
   IF n<>2 THEN RAISE EXCEPTION 'Despacho sin pareja origen/tránsito' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='traslados_recepciones' THEN
   SELECT count(*) INTO n FROM public.movimientos_inventario WHERE traslado_recepcion_id=NEW.id;
   IF n<>2 THEN RAISE EXCEPTION 'Recepción sin pareja tránsito/destino' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='consumos_pedidos' THEN
   IF NOT EXISTS(SELECT 1 FROM public.movimientos_inventario WHERE consumo_pedido_id=NEW.id) THEN RAISE EXCEPTION 'Consumo sin movimiento' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='recepciones' THEN
   IF NEW.estado='confirmada' AND (NOT EXISTS(SELECT 1 FROM public.recepciones_detalle WHERE recepcion_id=NEW.id) OR EXISTS(SELECT 1 FROM public.recepciones_detalle d LEFT JOIN public.movimientos_inventario m ON m.recepcion_detalle_id=d.id WHERE d.recepcion_id=NEW.id AND m.id IS NULL)) THEN
      RAISE EXCEPTION 'Recepción confirmada incompleta' USING ERRCODE='23514';
   END IF;
 ELSIF TG_TABLE_NAME='producciones' AND NEW.estado='confirmada' THEN
   IF NOT EXISTS(SELECT 1 FROM public.producciones_detalle WHERE produccion_id=NEW.id) OR EXISTS(SELECT 1 FROM public.producciones_detalle d LEFT JOIN public.movimientos_inventario m ON m.produccion_detalle_id=d.id WHERE d.produccion_id=NEW.id AND m.id IS NULL) THEN
     RAISE EXCEPTION 'Producción sin consumo real completo' USING ERRCODE='23514';
   END IF;
   IF NEW.modalidad='anticipada' AND (NOT EXISTS(SELECT 1 FROM public.porciones_preparadas WHERE produccion_id=NEW.id) OR EXISTS(SELECT 1 FROM public.porciones_preparadas pp LEFT JOIN public.movimientos_inventario m ON m.porcion_preparada_id=pp.id WHERE pp.produccion_id=NEW.id AND m.id IS NULL)) THEN
      RAISE EXCEPTION 'Producción anticipada sin salida completa' USING ERRCODE='23514';
   END IF;
 END IF;
 RETURN NULL;
END $$;

CREATE FUNCTION sellar_recepcion() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.estado<>'borrador' THEN RAISE EXCEPTION 'Recepción sellada' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER sellar_recepcion BEFORE UPDATE ON recepciones FOR EACH ROW EXECUTE FUNCTION sellar_recepcion();
CREATE FUNCTION sellar_detalle_recepcion() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.recepciones WHERE id=NEW.recepcion_id AND estado='borrador' FOR UPDATE) THEN RAISE EXCEPTION 'Detalle de recepción sellado' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER sellar_detalle_recepcion BEFORE INSERT OR UPDATE ON recepciones_detalle FOR EACH ROW EXECUTE FUNCTION sellar_detalle_recepcion();

-- Serialización corta por empresa para invariantes financieros agregados.
-- El backend futuro podrá refinar este bloqueo sin debilitar los invariantes.
CREATE FUNCTION bloquear_finanzas() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('finanzas:'||NEW.empresa_id::text,0));
 RETURN NEW;
END $$;
CREATE FUNCTION validar_turno_y_pago() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE t public.turnos_caja; i public.intentos_pago; p public.pagos; saldo NUMERIC;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('finanzas:'||NEW.empresa_id::text,0));
 IF TG_TABLE_NAME='turnos_caja' THEN
   IF TG_OP='INSERT' AND NEW.estado<>'abierto' THEN RAISE EXCEPTION 'Turno debe abrirse primero' USING ERRCODE='23514'; END IF;
   IF TG_OP='UPDATE' THEN
     IF OLD.estado='cerrado' OR NOT ((OLD.estado='abierto' AND NEW.estado IN ('abierto','cerrando')) OR (OLD.estado='cerrando' AND NEW.estado IN ('cerrando','cerrado'))) THEN RAISE EXCEPTION 'Transición de turno inválida o cierre inmutable' USING ERRCODE='23514'; END IF;
     IF NEW.estado='cerrado' THEN
       IF EXISTS(SELECT 1 FROM public.intentos_pago WHERE turno_id=NEW.id AND estado IN ('admitido','requiere_revision')) THEN RAISE EXCEPTION 'Intentos pendientes impiden cerrar' USING ERRCODE='23514'; END IF;
       SELECT NEW.fondo_inicial+coalesce(sum(importe_delta),0) INTO saldo FROM public.movimientos_caja WHERE turno_id=NEW.id;
       IF NEW.efectivo_esperado IS DISTINCT FROM saldo THEN RAISE EXCEPTION 'Cierre no concilia con libro de caja' USING ERRCODE='23514'; END IF;
       IF NEW.efectivo_contado IS DISTINCT FROM saldo AND NOT EXISTS(SELECT 1 FROM public.autorizaciones_operativas WHERE id=NEW.autorizacion_cierre_id AND estado='aprobada' AND accion='cierre_diferencia') THEN RAISE EXCEPTION 'Diferencia de cierre sin aprobación' USING ERRCODE='23514'; END IF;
     END IF;
   END IF;
 ELSIF TG_TABLE_NAME='intentos_pago' THEN
   SELECT * INTO t FROM public.turnos_caja WHERE id=NEW.turno_id FOR UPDATE;
   IF TG_OP='INSERT' AND (t.estado IS DISTINCT FROM 'abierto' OR NEW.estado<>'admitido') THEN RAISE EXCEPTION 'Admisión solo en turno abierto' USING ERRCODE='23514'; END IF;
   IF TG_OP='UPDATE' AND (OLD.estado IN ('confirmado','rechazado') OR (NEW.cuenta_id,NEW.turno_id,NEW.cajero_id,NEW.clave_operacion,NEW.hash_solicitud) IS DISTINCT FROM (OLD.cuenta_id,OLD.turno_id,OLD.cajero_id,OLD.clave_operacion,OLD.hash_solicitud)) THEN RAISE EXCEPTION 'Intento sellado o identidad alterada' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='pagos' THEN
   SELECT * INTO t FROM public.turnos_caja WHERE id=NEW.turno_id FOR UPDATE;
   SELECT * INTO i FROM public.intentos_pago WHERE id=NEW.intento_id FOR UPDATE;
   IF t.estado NOT IN ('abierto','cerrando') OR i.estado<>'admitido' OR (i.cuenta_id,i.turno_id,i.cajero_id) IS DISTINCT FROM (NEW.cuenta_id,NEW.turno_id,NEW.registrado_por) OR NEW.hash_solicitud<>i.hash_solicitud THEN RAISE EXCEPTION 'Pago incompatible con intento o turno' USING ERRCODE='23514'; END IF;
 ELSE
   SELECT * INTO t FROM public.turnos_caja WHERE id=NEW.turno_id FOR UPDATE;
   IF t.estado='cerrado' THEN RAISE EXCEPTION 'No registrar efectivo en turno cerrado' USING ERRCODE='23514'; END IF;
   IF t.estado='cerrando' AND (NEW.pago_parte_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.pagos_partes pp JOIN public.pagos p ON p.id=pp.pago_id JOIN public.intentos_pago i ON i.id=p.intento_id WHERE pp.id=NEW.pago_parte_id AND i.creado_en<=t.inicio_cierre_en)) THEN RAISE EXCEPTION 'Cerrando solo termina cobros ya admitidos' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validar_turno BEFORE INSERT OR UPDATE ON turnos_caja FOR EACH ROW EXECUTE FUNCTION validar_turno_y_pago();
CREATE TRIGGER validar_intento BEFORE INSERT OR UPDATE ON intentos_pago FOR EACH ROW EXECUTE FUNCTION validar_turno_y_pago();
CREATE TRIGGER validar_pago BEFORE INSERT ON pagos FOR EACH ROW EXECUTE FUNCTION validar_turno_y_pago();
CREATE TRIGGER validar_movimiento_caja BEFORE INSERT ON movimientos_caja FOR EACH ROW EXECUTE FUNCTION validar_turno_y_pago();

CREATE FUNCTION conciliar_finanzas() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE e UUID=NEW.empresa_id;
BEGIN
 IF EXISTS(SELECT 1 FROM public.pagos p WHERE p.empresa_id=e AND
  (p.importe_total<>(SELECT coalesce(sum(pp.principal+pp.propina),0) FROM public.pagos_partes pp WHERE pp.pago_id=p.id)
   OR NOT EXISTS(SELECT 1 FROM public.intentos_pago i WHERE i.id=p.intento_id AND i.estado='confirmado'))) THEN
   RAISE EXCEPTION 'Pago no concilia con partes o confirmación' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM public.intentos_pago i WHERE i.empresa_id=e AND i.estado='confirmado' AND NOT EXISTS(SELECT 1 FROM public.pagos p WHERE p.intento_id=i.id)) THEN RAISE EXCEPTION 'Intento confirmado sin pago' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.pagos_partes pp JOIN public.pagos p ON p.id=pp.pago_id JOIN public.metodos_pago mp ON mp.id=pp.metodo_id WHERE pp.empresa_id=e AND
  (pp.principal<>(SELECT coalesce(sum(importe),0) FROM public.pagos_imputaciones WHERE pago_parte_id=pp.id)
  OR pp.propina<>(SELECT coalesce(sum(importe),0) FROM public.propinas WHERE pago_parte_id=pp.id)
  OR (mp.es_efectivo AND (pp.recibido IS NULL OR pp.recibido-pp.cambio<>pp.principal+pp.propina OR NOT EXISTS(SELECT 1 FROM public.movimientos_caja m WHERE m.pago_parte_id=pp.id AND m.turno_id=p.turno_id AND m.importe_delta=pp.principal+pp.propina)))
  OR (NOT mp.es_efectivo AND (pp.cambio<>0 OR EXISTS(SELECT 1 FROM public.movimientos_caja WHERE pago_parte_id=pp.id))))) THEN RAISE EXCEPTION 'Parte, imputación, propina o efectivo no concilian' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.pagos_imputaciones pi JOIN public.pagos_partes pp ON pp.id=pi.pago_parte_id JOIN public.pagos p ON p.id=pp.pago_id JOIN public.cuentas_asignaciones a ON a.id=pi.asignacion_id WHERE pi.empresa_id=e AND p.cuenta_id<>a.cuenta_id) THEN RAISE EXCEPTION 'Imputación fuera de cuenta' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.cuentas_asignaciones a WHERE a.empresa_id=e AND
   a.importe_original+(SELECT coalesce(sum(importe_delta),0) FROM public.cuentas_eventos WHERE asignacion_id=a.id) < (SELECT coalesce(sum(importe),0) FROM public.pagos_imputaciones WHERE asignacion_id=a.id)) THEN RAISE EXCEPTION 'Exigible menor al importe pagado' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.cuentas_asignaciones a JOIN public.pedidos_detalle d ON d.id=a.pedido_detalle_id WHERE a.empresa_id=e GROUP BY d.id,d.importe_original HAVING sum(a.importe_original)+(SELECT coalesce(sum(ce.importe_delta),0) FROM public.cuentas_eventos ce JOIN public.cuentas_asignaciones ca ON ca.id=ce.asignacion_id WHERE ca.pedido_detalle_id=d.id)>d.importe_original) THEN RAISE EXCEPTION 'Sobreasignación de producto' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.cuentas_eventos ce WHERE ce.empresa_id=e AND ce.tipo='redistribucion' AND NOT EXISTS(SELECT 1 FROM public.cuentas_eventos op JOIN public.cuentas_asignaciones a ON a.id=ce.asignacion_id JOIN public.cuentas_asignaciones b ON b.id=op.asignacion_id WHERE op.clave_operacion=ce.clave_operacion AND op.empresa_id=e AND op.asignacion_id=ce.asignacion_pareja_id AND op.asignacion_pareja_id=ce.asignacion_id AND op.importe_delta=-ce.importe_delta AND a.pedido_detalle_id=b.pedido_detalle_id)) THEN RAISE EXCEPTION 'Redistribución sin pareja compensada' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.propinas p WHERE p.empresa_id=e AND (SELECT coalesce(sum(importe),0) FROM public.desembolsos_propinas_detalle WHERE propina_id=p.id)>p.importe) THEN RAISE EXCEPTION 'Propina sobreentregada' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.desembolsos_propinas d WHERE d.empresa_id=e AND (d.importe<>(SELECT coalesce(sum(importe),0) FROM public.desembolsos_propinas_detalle WHERE desembolso_id=d.id) OR NOT EXISTS(SELECT 1 FROM public.movimientos_caja m WHERE m.desembolso_id=d.id AND m.turno_id=d.turno_id AND m.importe_delta=-d.importe))) THEN RAISE EXCEPTION 'Desembolso sin detalle o salida exacta' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.desembolsos_propinas_detalle dd JOIN public.desembolsos_propinas d ON d.id=dd.desembolso_id JOIN public.propinas p ON p.id=dd.propina_id WHERE dd.empresa_id=e AND d.beneficiario_id<>p.beneficiario_id) THEN RAISE EXCEPTION 'Beneficiario incompatible' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.descuentos_asignaciones da JOIN public.cuentas_eventos ce ON ce.id=da.evento_cuenta_id WHERE da.empresa_id=e AND (ce.asignacion_id<>da.asignacion_id OR ce.importe_delta<>-da.importe OR ce.tipo<>'descuento')) THEN RAISE EXCEPTION 'Descuento duplicado o incompatible con evento' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.descuentos_aplicados d JOIN public.descuentos_solicitudes s ON s.id=d.solicitud_id WHERE d.empresa_id=e AND (s.estado<>'aprobado' OR d.importe>s.base_elegible OR d.importe<>(SELECT coalesce(sum(importe),0) FROM public.descuentos_asignaciones WHERE descuento_id=d.id))) THEN RAISE EXCEPTION 'Descuento no autorizado o reparto incorrecto' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;

CREATE FUNCTION validar_reserva() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE r public.reservas; mesa UUID;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('reservas:'||NEW.empresa_id::text||':'||NEW.sucursal_id::text,0));
 IF TG_TABLE_NAME='reservas_mesas' THEN
   SELECT * INTO r FROM public.reservas WHERE id=NEW.reserva_id;
   IF r.estado='confirmada' AND EXISTS(SELECT 1 FROM public.reservas_mesas rm JOIN public.reservas rr ON rr.id=rm.reserva_id WHERE rm.mesa_id=NEW.mesa_id AND rr.estado='confirmada' AND rr.id<>r.id AND tstzrange(rr.inicio,rr.fin,'[)') && tstzrange(r.inicio,r.fin,'[)')) THEN RAISE EXCEPTION 'Reserva superpuesta' USING ERRCODE='23514'; END IF;
 ELSE
   IF NEW.estado='confirmada' AND EXISTS(SELECT 1 FROM public.reservas_mesas propia JOIN public.reservas_mesas otra ON otra.mesa_id=propia.mesa_id JOIN public.reservas rr ON rr.id=otra.reserva_id WHERE propia.reserva_id=NEW.id AND rr.id<>NEW.id AND rr.estado='confirmada' AND tstzrange(rr.inicio,rr.fin,'[)') && tstzrange(NEW.inicio,NEW.fin,'[)')) THEN RAISE EXCEPTION 'Reserva superpuesta' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validar_reserva BEFORE INSERT OR UPDATE ON reservas FOR EACH ROW EXECUTE FUNCTION validar_reserva();
CREATE TRIGGER validar_reserva_mesa BEFORE INSERT OR UPDATE ON reservas_mesas FOR EACH ROW EXECUTE FUNCTION validar_reserva();

CREATE FUNCTION limpiar_auditoria(v JSONB) RETURNS JSONB LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE result JSONB; k TEXT; item JSONB;
BEGIN
 IF v IS NULL THEN RETURN NULL; END IF;
 IF jsonb_typeof(v)='object' THEN
   result='{}'::jsonb;
   FOR k,item IN SELECT * FROM jsonb_each(v) LOOP
     IF k !~* '(password|contrasena|contraseña|token|secret|credential|credencial|pin|cvv|pan_tarjeta)' THEN result=result||jsonb_build_object(k,limpiar_auditoria(item)); END IF;
   END LOOP;
   RETURN result;
 ELSIF jsonb_typeof(v)='array' THEN
   SELECT coalesce(jsonb_agg(limpiar_auditoria(value)),'[]'::jsonb) INTO result FROM jsonb_array_elements(v);
   RETURN result;
 END IF;
 RETURN v;
END $$;
CREATE FUNCTION validar_auditoria() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 NEW.datos_anteriores=public.limpiar_auditoria(NEW.datos_anteriores);
 NEW.datos_nuevos=public.limpiar_auditoria(NEW.datos_nuevos);
 IF NEW.sesion_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.sesiones_usuario s WHERE s.id=NEW.sesion_id AND s.empresa_id=NEW.empresa_id AND (NEW.sucursal_id IS NULL OR s.sucursal_id=NEW.sucursal_id) AND s.usuario_id IS NOT DISTINCT FROM NEW.usuario_id) THEN RAISE EXCEPTION 'Sesión de auditoría incompatible' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER limpiar_auditoria BEFORE INSERT ON auditoria_eventos FOR EACH ROW EXECUTE FUNCTION validar_auditoria();
CREATE FUNCTION auditar_cambio() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE anterior JSONB; nuevo JSONB; fila JSONB; empresa UUID; actor UUID; sesion UUID; sucursal UUID;
BEGIN
 IF TG_OP<>'INSERT' THEN anterior=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN nuevo=to_jsonb(NEW); END IF;
 fila=coalesce(nuevo,anterior);
 empresa=CASE WHEN TG_TABLE_NAME='empresas' THEN (fila->>'id')::uuid ELSE (fila->>'empresa_id')::uuid END;
 actor=nullif(current_setting('app.usuario_id',true),'')::uuid;
 sesion=nullif(current_setting('app.sesion_id',true),'')::uuid;
 sucursal=(fila->>'sucursal_id')::uuid;
 INSERT INTO public.auditoria_eventos(empresa_id,sucursal_id,usuario_id,sesion_id,actor_tipo,modulo,entidad,registro_id,accion,datos_anteriores,datos_nuevos,motivo,ip,clave_operacion)
 VALUES(empresa,sucursal,actor,sesion,CASE WHEN actor IS NULL THEN 'sistema' ELSE 'usuario' END,TG_ARGV[0],TG_TABLE_NAME,(fila->>'id')::uuid,TG_OP,anterior,nuevo,nullif(current_setting('app.motivo',true),''),nullif(current_setting('app.ip',true),'')::inet,nullif(current_setting('app.clave_operacion',true),'')::uuid);
 RETURN NULL;
END $$;

CREATE VIEW v_stock_bajo AS
 SELECT p.empresa_id,p.sucursal_id,p.insumo_id,p.ubicacion_id,p.stock_minimo,p.stock_objetivo,
 coalesce(s.fisico,0) AS cantidad_fisica,coalesce(s.disponible,0) AS disponible,
 greatest(p.stock_objetivo-coalesce(s.disponible,0),0) AS reposicion_sugerida
 FROM politicas_stock p LEFT JOIN LATERAL (
  SELECT sum(e.cantidad) AS fisico,
   sum(CASE WHEN l.bloqueado OR (l.fecha_vencimiento IS NOT NULL AND l.fecha_vencimiento < (clock_timestamp() AT TIME ZONE sc.zona_horaria)::date) THEN 0 ELSE e.cantidad-e.cantidad_reservada END) AS disponible
  FROM existencias e JOIN sucursales sc ON sc.id=e.sucursal_id LEFT JOIN lotes_insumos l ON l.id=e.lote_id
  WHERE e.empresa_id=p.empresa_id AND e.sucursal_id=p.sucursal_id AND e.insumo_id=p.insumo_id AND e.ubicacion_id=p.ubicacion_id
 ) s ON true WHERE p.activa AND coalesce(s.disponible,0)<=p.stock_minimo;

CREATE VIEW v_saldos_cuentas AS
 SELECT a.empresa_id,a.sucursal_id,a.cuenta_id,
 sum(a.importe_original+coalesce(ev.delta,0)) AS exigible,
 sum(coalesce(pg.pagado,0)) AS pagado,
 sum(a.importe_original+coalesce(ev.delta,0)-coalesce(pg.pagado,0)) AS pendiente
 FROM cuentas_asignaciones a
 LEFT JOIN LATERAL(SELECT sum(importe_delta) delta FROM cuentas_eventos WHERE asignacion_id=a.id) ev ON true
 LEFT JOIN LATERAL(SELECT sum(importe) pagado FROM pagos_imputaciones WHERE asignacion_id=a.id) pg ON true
 GROUP BY a.empresa_id,a.sucursal_id,a.cuenta_id;

COMMENT ON VIEW v_stock_bajo IS 'Disponible por ubicación: físico menos reservado, excluyendo lotes bloqueados o vencidos; alerta disponible <= mínimo. No suma padres e hijos.';
COMMENT ON TABLE catering_planificacion IS 'Estimaciones sin reserva, consumo ni movimiento automático. Ciclo operativo pendiente de validación.';
COMMENT ON TABLE producciones_detalle IS 'cantidad_consumida_base es la salida total real; cantidad_merma_base está incluida y no se vuelve a descontar.';
COMMENT ON TABLE porciones_preparadas IS 'Origen de preparados por producción/lote; disponible se deriva de existencias y no se duplica en esta tabla.';
COMMENT ON TABLE auditoria_eventos IS 'Append-only con JSON sanitizado por clave; el backend no debe introducir secretos en texto libre. Contexto app.* por transacción.';
COMMENT ON TABLE configuraciones IS 'Configuración tipada por clave validada por el backend; no almacenar secretos.';

CREATE TRIGGER identidad BEFORE UPDATE ON empresas FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON empresas FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON empresas FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON empresas FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE empresas IS 'FastRestaurant v2: empresas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON sucursales FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON sucursales FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON sucursales FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON sucursales FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE sucursales IS 'FastRestaurant v2: sucursales. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON usuarios FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON usuarios FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON usuarios FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON usuarios FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE usuarios IS 'FastRestaurant v2: usuarios. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON roles FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON roles FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON roles FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON roles FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE roles IS 'FastRestaurant v2: roles. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON permisos FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON permisos FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON permisos FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON permisos FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE permisos IS 'FastRestaurant v2: permisos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON roles_permisos FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON roles_permisos FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON roles_permisos FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE roles_permisos IS 'FastRestaurant v2: roles permisos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON usuarios_sucursales_roles FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON usuarios_sucursales_roles FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON usuarios_sucursales_roles FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON usuarios_sucursales_roles FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE usuarios_sucursales_roles IS 'FastRestaurant v2: usuarios sucursales roles. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON sesiones_usuario FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON sesiones_usuario FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON sesiones_usuario FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON sesiones_usuario FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE sesiones_usuario IS 'FastRestaurant v2: sesiones usuario. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON configuraciones FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON configuraciones FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON configuraciones FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON configuraciones FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE configuraciones IS 'FastRestaurant v2: configuraciones. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON unidades_medida FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON unidades_medida FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON unidades_medida FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON unidades_medida FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE unidades_medida IS 'FastRestaurant v2: unidades medida. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON categorias_insumos FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON categorias_insumos FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON categorias_insumos FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON categorias_insumos FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE categorias_insumos IS 'FastRestaurant v2: categorias insumos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON insumos FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON insumos FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON insumos FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON insumos FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE insumos IS 'FastRestaurant v2: insumos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON equivalencias_unidad FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON equivalencias_unidad FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON equivalencias_unidad FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON equivalencias_unidad FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE equivalencias_unidad IS 'FastRestaurant v2: equivalencias unidad. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON proveedores FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON proveedores FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON proveedores FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON proveedores FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE proveedores IS 'FastRestaurant v2: proveedores. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON insumos_proveedores FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON insumos_proveedores FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON insumos_proveedores FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON insumos_proveedores FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE insumos_proveedores IS 'FastRestaurant v2: insumos proveedores. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON ubicaciones_inventario FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON ubicaciones_inventario FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON ubicaciones_inventario FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON ubicaciones_inventario FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE ubicaciones_inventario IS 'FastRestaurant v2: ubicaciones inventario. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON lotes_insumos FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON lotes_insumos FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON lotes_insumos FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON lotes_insumos FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE lotes_insumos IS 'FastRestaurant v2: lotes insumos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON existencias FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON existencias FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON existencias FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON existencias FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE existencias IS 'FastRestaurant v2: existencias. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON politicas_stock FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON politicas_stock FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON politicas_stock FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON politicas_stock FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE politicas_stock IS 'FastRestaurant v2: politicas stock. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON compras FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON compras FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON compras FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON compras FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE compras IS 'FastRestaurant v2: compras. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON compras_detalle FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON compras_detalle FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON compras_detalle FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON compras_detalle FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE compras_detalle IS 'FastRestaurant v2: compras detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON recepciones FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON recepciones FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON recepciones FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON recepciones FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
CREATE CONSTRAINT TRIGGER conciliar_origen AFTER INSERT OR UPDATE ON recepciones DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_origen_inventario();
COMMENT ON TABLE recepciones IS 'FastRestaurant v2: recepciones. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON recepciones_detalle FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON recepciones_detalle FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON recepciones_detalle FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON recepciones_detalle FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE recepciones_detalle IS 'FastRestaurant v2: recepciones detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON eventos_catering FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON eventos_catering FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON eventos_catering FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON eventos_catering FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE eventos_catering IS 'FastRestaurant v2: eventos catering. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON catering_planificacion FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON catering_planificacion FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON catering_planificacion FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON catering_planificacion FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE catering_planificacion IS 'FastRestaurant v2: catering planificacion. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON traslados FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON traslados FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON traslados FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON traslados FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE traslados IS 'FastRestaurant v2: traslados. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON traslados_detalle FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON traslados_detalle FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON traslados_detalle FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON traslados_detalle FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE traslados_detalle IS 'FastRestaurant v2: traslados detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON traslados_despachos FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON traslados_despachos FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON traslados_despachos FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON traslados_despachos FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
CREATE CONSTRAINT TRIGGER conciliar_origen AFTER INSERT OR UPDATE ON traslados_despachos DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_origen_inventario();
COMMENT ON TABLE traslados_despachos IS 'FastRestaurant v2: traslados despachos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON traslados_recepciones FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON traslados_recepciones FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON traslados_recepciones FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON traslados_recepciones FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
CREATE CONSTRAINT TRIGGER conciliar_origen AFTER INSERT OR UPDATE ON traslados_recepciones DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_origen_inventario();
COMMENT ON TABLE traslados_recepciones IS 'FastRestaurant v2: traslados recepciones. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON conteos_inventario FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON conteos_inventario FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON conteos_inventario FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON conteos_inventario FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE conteos_inventario IS 'FastRestaurant v2: conteos inventario. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON conteos_detalle FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON conteos_detalle FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON conteos_detalle FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON conteos_detalle FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE conteos_detalle IS 'FastRestaurant v2: conteos detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON conteos_eventos FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON conteos_eventos FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON conteos_eventos FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON conteos_eventos FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE conteos_eventos IS 'FastRestaurant v2: conteos eventos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON ajustes_inventario FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON ajustes_inventario FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON ajustes_inventario FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
CREATE CONSTRAINT TRIGGER conciliar_origen AFTER INSERT OR UPDATE ON ajustes_inventario DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_origen_inventario();
COMMENT ON TABLE ajustes_inventario IS 'FastRestaurant v2: ajustes inventario. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON ajustes_inventario_detalle FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON ajustes_inventario_detalle FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON ajustes_inventario_detalle FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON ajustes_inventario_detalle FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE ajustes_inventario_detalle IS 'FastRestaurant v2: ajustes inventario detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON categorias_menu FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON categorias_menu FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON categorias_menu FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON categorias_menu FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE categorias_menu IS 'FastRestaurant v2: categorias menu. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON productos_menu FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON productos_menu FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON productos_menu FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON productos_menu FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE productos_menu IS 'FastRestaurant v2: productos menu. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON recetas FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON recetas FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON recetas FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON recetas FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE recetas IS 'FastRestaurant v2: recetas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON recetas_ingredientes FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON recetas_ingredientes FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON recetas_ingredientes FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON recetas_ingredientes FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE recetas_ingredientes IS 'FastRestaurant v2: recetas ingredientes. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON productos_sucursales FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON productos_sucursales FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON productos_sucursales FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON productos_sucursales FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE productos_sucursales IS 'FastRestaurant v2: productos sucursales. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON areas_mesas FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON areas_mesas FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON areas_mesas FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON areas_mesas FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE areas_mesas IS 'FastRestaurant v2: areas mesas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON mesas FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON mesas FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON mesas FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON mesas FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE mesas IS 'FastRestaurant v2: mesas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON sesiones_mesa FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON sesiones_mesa FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON sesiones_mesa FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON sesiones_mesa FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE sesiones_mesa IS 'FastRestaurant v2: sesiones mesa. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON sesiones_mesa_mesas FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON sesiones_mesa_mesas FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON sesiones_mesa_mesas FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON sesiones_mesa_mesas FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE sesiones_mesa_mesas IS 'FastRestaurant v2: sesiones mesa mesas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON reservas FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON reservas FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON reservas FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON reservas FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE reservas IS 'FastRestaurant v2: reservas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON reservas_mesas FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON reservas_mesas FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON reservas_mesas FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE reservas_mesas IS 'FastRestaurant v2: reservas mesas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON pedidos FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON pedidos FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON pedidos FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON pedidos FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE pedidos IS 'FastRestaurant v2: pedidos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON pedidos_detalle FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON pedidos_detalle FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON pedidos_detalle FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON pedidos_detalle FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE pedidos_detalle IS 'FastRestaurant v2: pedidos detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON pedidos_eventos FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON pedidos_eventos FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON pedidos_eventos FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON pedidos_eventos FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE pedidos_eventos IS 'FastRestaurant v2: pedidos eventos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON delivery_info FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON delivery_info FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON delivery_info FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON delivery_info FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE delivery_info IS 'FastRestaurant v2: delivery info. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON pickup_info FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON pickup_info FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON pickup_info FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON pickup_info FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE pickup_info IS 'FastRestaurant v2: pickup info. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON estaciones_cocina FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON estaciones_cocina FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON estaciones_cocina FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON estaciones_cocina FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE estaciones_cocina IS 'FastRestaurant v2: estaciones cocina. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON productos_estaciones FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON productos_estaciones FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON productos_estaciones FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON productos_estaciones FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE productos_estaciones IS 'FastRestaurant v2: productos estaciones. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON comandas FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON comandas FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON comandas FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON comandas FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE comandas IS 'FastRestaurant v2: comandas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON comandas_detalle FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON comandas_detalle FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON comandas_detalle FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON comandas_detalle FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE comandas_detalle IS 'FastRestaurant v2: comandas detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON cocina_eventos FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON cocina_eventos FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON cocina_eventos FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON cocina_eventos FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE cocina_eventos IS 'FastRestaurant v2: cocina eventos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON producciones FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON producciones FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON producciones FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON producciones FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
CREATE CONSTRAINT TRIGGER conciliar_origen AFTER INSERT OR UPDATE ON producciones DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_origen_inventario();
COMMENT ON TABLE producciones IS 'FastRestaurant v2: producciones. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON producciones_detalle FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON producciones_detalle FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON producciones_detalle FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON producciones_detalle FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE producciones_detalle IS 'FastRestaurant v2: producciones detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON porciones_preparadas FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON porciones_preparadas FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON porciones_preparadas FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON porciones_preparadas FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
COMMENT ON TABLE porciones_preparadas IS 'FastRestaurant v2: porciones preparadas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON consumos_pedidos FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON consumos_pedidos FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON consumos_pedidos FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON consumos_pedidos FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
CREATE CONSTRAINT TRIGGER conciliar_origen AFTER INSERT OR UPDATE ON consumos_pedidos DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_origen_inventario();
COMMENT ON TABLE consumos_pedidos IS 'FastRestaurant v2: consumos pedidos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON movimientos_inventario FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON movimientos_inventario FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON movimientos_inventario FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON movimientos_inventario FOR EACH ROW EXECUTE FUNCTION auditar_cambio('inventario');
CREATE CONSTRAINT TRIGGER conciliar_origen AFTER INSERT OR UPDATE ON movimientos_inventario DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_origen_inventario();
COMMENT ON TABLE movimientos_inventario IS 'FastRestaurant v2: movimientos inventario. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON autorizaciones_operativas FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON autorizaciones_operativas FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON autorizaciones_operativas FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON autorizaciones_operativas FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE autorizaciones_operativas IS 'FastRestaurant v2: autorizaciones operativas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON pedidos_revisiones FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON pedidos_revisiones FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON pedidos_revisiones FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON pedidos_revisiones FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE pedidos_revisiones IS 'FastRestaurant v2: pedidos revisiones. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON cuentas FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON cuentas FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON cuentas FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON cuentas FOR EACH ROW EXECUTE FUNCTION auditar_cambio('finanzas');
CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON cuentas FOR EACH ROW EXECUTE FUNCTION bloquear_finanzas();
CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON cuentas DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_finanzas();
COMMENT ON TABLE cuentas IS 'FastRestaurant v2: cuentas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON cuentas_asignaciones FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON cuentas_asignaciones FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON cuentas_asignaciones FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON cuentas_asignaciones FOR EACH ROW EXECUTE FUNCTION auditar_cambio('finanzas');
CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON cuentas_asignaciones FOR EACH ROW EXECUTE FUNCTION bloquear_finanzas();
CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON cuentas_asignaciones DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_finanzas();
COMMENT ON TABLE cuentas_asignaciones IS 'FastRestaurant v2: cuentas asignaciones. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON cuentas_eventos FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON cuentas_eventos FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON cuentas_eventos FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON cuentas_eventos FOR EACH ROW EXECUTE FUNCTION auditar_cambio('finanzas');
CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON cuentas_eventos FOR EACH ROW EXECUTE FUNCTION bloquear_finanzas();
CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON cuentas_eventos DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_finanzas();
COMMENT ON TABLE cuentas_eventos IS 'FastRestaurant v2: cuentas eventos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON metodos_pago FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON metodos_pago FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON metodos_pago FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON metodos_pago FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE metodos_pago IS 'FastRestaurant v2: metodos pago. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON cajas FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON cajas FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON cajas FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON cajas FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE cajas IS 'FastRestaurant v2: cajas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON cajas_usuarios FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON cajas_usuarios FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON cajas_usuarios FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON cajas_usuarios FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE cajas_usuarios IS 'FastRestaurant v2: cajas usuarios. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON cajas_metodos_pago FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON cajas_metodos_pago FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON cajas_metodos_pago FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON cajas_metodos_pago FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE cajas_metodos_pago IS 'FastRestaurant v2: cajas metodos pago. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON turnos_caja FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON turnos_caja FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON turnos_caja FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON turnos_caja FOR EACH ROW EXECUTE FUNCTION auditar_cambio('finanzas');
CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON turnos_caja FOR EACH ROW EXECUTE FUNCTION bloquear_finanzas();
CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON turnos_caja DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_finanzas();
COMMENT ON TABLE turnos_caja IS 'FastRestaurant v2: turnos caja. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON intentos_pago FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON intentos_pago FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON intentos_pago FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON intentos_pago FOR EACH ROW EXECUTE FUNCTION auditar_cambio('finanzas');
CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON intentos_pago FOR EACH ROW EXECUTE FUNCTION bloquear_finanzas();
CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON intentos_pago DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_finanzas();
COMMENT ON TABLE intentos_pago IS 'FastRestaurant v2: intentos pago. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON intentos_pago_eventos FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON intentos_pago_eventos FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON intentos_pago_eventos FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON intentos_pago_eventos FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE intentos_pago_eventos IS 'FastRestaurant v2: intentos pago eventos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON pagos FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON pagos FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON pagos FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON pagos FOR EACH ROW EXECUTE FUNCTION auditar_cambio('finanzas');
CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON pagos FOR EACH ROW EXECUTE FUNCTION bloquear_finanzas();
CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON pagos DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_finanzas();
COMMENT ON TABLE pagos IS 'FastRestaurant v2: pagos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON pagos_partes FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON pagos_partes FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON pagos_partes FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON pagos_partes FOR EACH ROW EXECUTE FUNCTION auditar_cambio('finanzas');
CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON pagos_partes FOR EACH ROW EXECUTE FUNCTION bloquear_finanzas();
CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON pagos_partes DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_finanzas();
COMMENT ON TABLE pagos_partes IS 'FastRestaurant v2: pagos partes. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON pagos_imputaciones FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON pagos_imputaciones FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON pagos_imputaciones FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON pagos_imputaciones FOR EACH ROW EXECUTE FUNCTION auditar_cambio('finanzas');
CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON pagos_imputaciones FOR EACH ROW EXECUTE FUNCTION bloquear_finanzas();
CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON pagos_imputaciones DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_finanzas();
COMMENT ON TABLE pagos_imputaciones IS 'FastRestaurant v2: pagos imputaciones. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON propinas FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON propinas FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON propinas FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON propinas FOR EACH ROW EXECUTE FUNCTION auditar_cambio('finanzas');
CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON propinas FOR EACH ROW EXECUTE FUNCTION bloquear_finanzas();
CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON propinas DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_finanzas();
COMMENT ON TABLE propinas IS 'FastRestaurant v2: propinas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON desembolsos_propinas FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON desembolsos_propinas FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON desembolsos_propinas FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON desembolsos_propinas FOR EACH ROW EXECUTE FUNCTION auditar_cambio('finanzas');
CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON desembolsos_propinas FOR EACH ROW EXECUTE FUNCTION bloquear_finanzas();
CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON desembolsos_propinas DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_finanzas();
COMMENT ON TABLE desembolsos_propinas IS 'FastRestaurant v2: desembolsos propinas. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON desembolsos_propinas_detalle FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON desembolsos_propinas_detalle FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON desembolsos_propinas_detalle FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON desembolsos_propinas_detalle FOR EACH ROW EXECUTE FUNCTION auditar_cambio('finanzas');
CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON desembolsos_propinas_detalle FOR EACH ROW EXECUTE FUNCTION bloquear_finanzas();
CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON desembolsos_propinas_detalle DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_finanzas();
COMMENT ON TABLE desembolsos_propinas_detalle IS 'FastRestaurant v2: desembolsos propinas detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON ajustes_cierre FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON ajustes_cierre FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON ajustes_cierre FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON ajustes_cierre FOR EACH ROW EXECUTE FUNCTION auditar_cambio('finanzas');
CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON ajustes_cierre FOR EACH ROW EXECUTE FUNCTION bloquear_finanzas();
CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON ajustes_cierre DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_finanzas();
COMMENT ON TABLE ajustes_cierre IS 'FastRestaurant v2: ajustes cierre. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON traspasos_efectivo FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON traspasos_efectivo FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON traspasos_efectivo FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON traspasos_efectivo FOR EACH ROW EXECUTE FUNCTION auditar_cambio('finanzas');
CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON traspasos_efectivo FOR EACH ROW EXECUTE FUNCTION bloquear_finanzas();
CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON traspasos_efectivo DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_finanzas();
COMMENT ON TABLE traspasos_efectivo IS 'FastRestaurant v2: traspasos efectivo. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON movimientos_caja FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON movimientos_caja FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON movimientos_caja FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON movimientos_caja FOR EACH ROW EXECUTE FUNCTION auditar_cambio('finanzas');
CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON movimientos_caja FOR EACH ROW EXECUTE FUNCTION bloquear_finanzas();
CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON movimientos_caja DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_finanzas();
COMMENT ON TABLE movimientos_caja IS 'FastRestaurant v2: movimientos caja. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON descuentos_solicitudes FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON descuentos_solicitudes FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON descuentos_solicitudes FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON descuentos_solicitudes FOR EACH ROW EXECUTE FUNCTION auditar_cambio('finanzas');
CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON descuentos_solicitudes FOR EACH ROW EXECUTE FUNCTION bloquear_finanzas();
CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON descuentos_solicitudes DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_finanzas();
COMMENT ON TABLE descuentos_solicitudes IS 'FastRestaurant v2: descuentos solicitudes. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON descuentos_solicitudes_detalle FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON descuentos_solicitudes_detalle FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON descuentos_solicitudes_detalle FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON descuentos_solicitudes_detalle FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE descuentos_solicitudes_detalle IS 'FastRestaurant v2: descuentos solicitudes detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON descuentos_aplicados FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON descuentos_aplicados FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON descuentos_aplicados FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON descuentos_aplicados FOR EACH ROW EXECUTE FUNCTION auditar_cambio('finanzas');
CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON descuentos_aplicados FOR EACH ROW EXECUTE FUNCTION bloquear_finanzas();
CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON descuentos_aplicados DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_finanzas();
COMMENT ON TABLE descuentos_aplicados IS 'FastRestaurant v2: descuentos aplicados. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON descuentos_asignaciones FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON descuentos_asignaciones FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON descuentos_asignaciones FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON descuentos_asignaciones FOR EACH ROW EXECUTE FUNCTION auditar_cambio('finanzas');
CREATE TRIGGER a_bloquear_finanzas BEFORE INSERT OR UPDATE ON descuentos_asignaciones FOR EACH ROW EXECUTE FUNCTION bloquear_finanzas();
CREATE CONSTRAINT TRIGGER conciliar_finanzas AFTER INSERT OR UPDATE ON descuentos_asignaciones DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conciliar_finanzas();
COMMENT ON TABLE descuentos_asignaciones IS 'FastRestaurant v2: descuentos asignaciones. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON documentos FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON documentos FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON documentos FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON documentos FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE documentos IS 'FastRestaurant v2: documentos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON documentos_detalle FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON documentos_detalle FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON documentos_detalle FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON documentos_detalle FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE documentos_detalle IS 'FastRestaurant v2: documentos detalle. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON impresoras FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON impresoras FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON impresoras FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON impresoras FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE impresoras IS 'FastRestaurant v2: impresoras. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON rutas_impresion FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON rutas_impresion FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON rutas_impresion FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON rutas_impresion FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE rutas_impresion IS 'FastRestaurant v2: rutas impresion. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON trabajos_impresion FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON trabajos_impresion FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER no_borrar BEFORE DELETE ON trabajos_impresion FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON trabajos_impresion FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE trabajos_impresion IS 'FastRestaurant v2: trabajos impresion. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON intentos_impresion FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON intentos_impresion FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON intentos_impresion FOR EACH ROW EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON intentos_impresion FOR EACH ROW EXECUTE FUNCTION auditar_cambio('operacion');
COMMENT ON TABLE intentos_impresion IS 'FastRestaurant v2: intentos impresion. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
CREATE TRIGGER identidad BEFORE UPDATE ON auditoria_eventos FOR EACH ROW EXECUTE FUNCTION proteger_identidad();
CREATE TRIGGER no_truncar BEFORE TRUNCATE ON auditoria_eventos FOR EACH STATEMENT EXECUTE FUNCTION proteger_historia();
CREATE TRIGGER historia BEFORE UPDATE OR DELETE ON auditoria_eventos FOR EACH ROW EXECUTE FUNCTION proteger_historia();
COMMENT ON TABLE auditoria_eventos IS 'FastRestaurant v2: auditoria eventos. Ámbito y referencias protegidos; reglas transaccionales en docs/reglas_negocio_v2.md.';
REVOKE ALL ON auditoria_eventos FROM PUBLIC;
REVOKE ALL ON movimientos_inventario FROM PUBLIC;
REVOKE ALL ON schema_migrations FROM PUBLIC;
