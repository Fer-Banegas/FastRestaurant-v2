/* Este archivo reúne la conexión compartida con PostgreSQL. */
import pg from 'pg';

const { Pool } = pg;

export const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  options: '-c synchronous_commit=on',
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (error) => {
  console.error('Error en una conexión inactiva de PostgreSQL:', error.message);
});

/* Pregunta a PostgreSQL qué base y qué usuario se están usando en la conexión. */
export async function verificarConexion(queryTimeout) {
  const resultado = await pool.query(
    {
      text: 'SELECT current_database() AS base_de_datos, current_user AS usuario'
        + (process.env.FASTRESTAURANT_DB_PROFILE === 'production'
          ? ', public.fastrestaurant_runtime_ready() AS production_ready' : ''),
      query_timeout: queryTimeout,
    }
  );

  return resultado.rows[0];
}