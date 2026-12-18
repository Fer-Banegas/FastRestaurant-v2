import pg from 'pg';

let conexionesAdministrativas;

function obtenerConexionesAdministrativas() {
  if (conexionesAdministrativas) {
    return conexionesAdministrativas;
  }

  const { DB_NAME, DB_HOST, DB_PORT, DB_USERS_ADMIN_PASSWORD } = process.env;
  const puerto = Number(DB_PORT);
  if (DB_NAME !== 'fastrestaurant_v2_prod' || !DB_HOST || !DB_USERS_ADMIN_PASSWORD
      || !Number.isInteger(puerto) || puerto < 1 || puerto > 65535) {
    throw new Error('Conexión administrativa no disponible.');
  }

  // La conexión habitual conserva sus permisos. Esta cuenta solo ejecuta las funciones autorizadas.
  conexionesAdministrativas = new pg.Pool({
    database: DB_NAME,
    host: DB_HOST,
    port: puerto,
    user: 'fastrestaurant_v2_users_api',
    password: DB_USERS_ADMIN_PASSWORD,
    ssl: { rejectUnauthorized: true },
    max: 4,
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
    options: '-c synchronous_commit=on',
  });
  conexionesAdministrativas.on('error', () => {
    console.error('Conexión administrativa de usuarios interrumpida.');
  });
  return conexionesAdministrativas;
}

export function crearRepositorioGestionUsuarios(cliente) {
  function consultarBase(sentencia, parametros) {
    return (cliente ?? obtenerConexionesAdministrativas()).query(sentencia, parametros);
  }

  return {
    async consultar(contexto, consulta, objetivo, pagina) {
      const { rows: [fila] } = await consultarBase(
        'SELECT public.consultar_gestion_usuarios($1, $2, $3, $4, $5) AS resultado',
        [contexto.token, contexto.sucursal, consulta, objetivo, pagina],
      );
      return fila.resultado;
    },
    async consultarAcceso(contexto, objetivo) {
      const { rows: [fila] } = await consultarBase(
        'SELECT public.consultar_acceso_gestion_usuario($1, $2, $3) AS resultado',
        [contexto.token, contexto.sucursal, objetivo],
      );
      return fila.resultado;
    },
    async modificarAcceso(contexto, objetivo, version, operacion, roles) {
      const { rows: [fila] } = await consultarBase(
        'SELECT public.modificar_acceso_gestion_usuario($1, $2, $3, $4, $5, $6) AS resultado',
        [contexto.token, contexto.sucursal, objetivo, version, operacion, roles],
      );
      return fila.resultado;
    },
    async guardar(contexto, objetivo, version, datos) {
      // Una sentencia contiene la autorización, escritura y auditoría en la misma transacción.
      const { rows: [fila] } = await consultarBase(
        'SELECT public.guardar_gestion_usuario($1, $2, $3, $4, $5) AS resultado',
        [contexto.token, contexto.sucursal, objetivo, version, datos],
      );
      return fila.resultado;
    },
  };
}
