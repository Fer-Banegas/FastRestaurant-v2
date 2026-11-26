CREATE TABLE folios_diarios_comandas (
  empresa_id uuid NOT NULL,
  sucursal_id uuid NOT NULL,
  fecha date NOT NULL,
  ultimo integer NOT NULL CHECK (ultimo > 0),
  PRIMARY KEY (empresa_id, sucursal_id, fecha),
  FOREIGN KEY (empresa_id, sucursal_id) REFERENCES sucursales (empresa_id, id)
);
