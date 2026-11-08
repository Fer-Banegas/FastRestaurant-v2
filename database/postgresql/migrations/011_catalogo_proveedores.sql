-- Identificador automático compartido por todos los puntos de alta de proveedores.
ALTER TABLE proveedores ADD COLUMN numero BIGINT GENERATED ALWAYS AS IDENTITY;
ALTER TABLE proveedores ADD CONSTRAINT uq_proveedores_numero UNIQUE(numero);
ALTER TABLE proveedores ADD COLUMN giro TEXT;
ALTER TABLE proveedores ADD COLUMN cargo TEXT;
ALTER TABLE proveedores ADD COLUMN ciudad TEXT;
ALTER TABLE proveedores ADD COLUMN departamento TEXT;
COMMENT ON COLUMN proveedores.numero IS 'Número automático e inmutable para mostrar el código PRV; puede contener saltos.';
