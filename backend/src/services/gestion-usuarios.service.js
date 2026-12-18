const formatoIdentificador = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const camposEditables = new Set(['nombre_completo', 'nombre_usuario', 'correo', 'telefono']);

function solicitudInvalida() {
  return Object.assign(new Error('Datos administrativos no válidos.'), { code: '22023' });
}

export function crearServicioGestionUsuarios(repositorio) {
  return {
    consultar(contexto, consulta, objetivo = null, paginaSolicitada = '1') {
      if (objetivo !== null && !formatoIdentificador.test(objetivo)) {
        throw solicitudInvalida();
      }

      if (typeof paginaSolicitada !== 'string' || !/^[1-9][0-9]{0,4}$/.test(paginaSolicitada)) {
        throw solicitudInvalida();
      }
      const pagina = Number(paginaSolicitada);
      if (pagina > 10000) {
        throw solicitudInvalida();
      }
      return repositorio.consultar(contexto, consulta, objetivo, pagina);
    },

    consultarAcceso(contexto, objetivo) {
      if (!formatoIdentificador.test(objetivo)) {
        throw solicitudInvalida();
      }
      return repositorio.consultarAcceso(contexto, objetivo);
    },

    modificarAcceso(contexto, objetivo, operacion, cuerpo) {
      if (!formatoIdentificador.test(objetivo) || !cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
        throw solicitudInvalida();
      }
      const { version, roles, ...otrosCampos } = cuerpo;
      if (typeof version !== 'string' || !version.length || version.length > 64 || Object.keys(otrosCampos).length) {
        throw solicitudInvalida();
      }

      if (operacion === 'asignar_roles') {
        if (!Array.isArray(roles) || !roles.length || roles.length > 50
            || roles.some(rol => typeof rol !== 'string' || !formatoIdentificador.test(rol))) {
          throw solicitudInvalida();
        }
      } else if (Object.hasOwn(cuerpo, 'roles')) {
        throw solicitudInvalida();
      }

      return repositorio.modificarAcceso(contexto, objetivo, version, operacion, roles ?? null);
    },

    guardar(contexto, objetivo, cuerpo) {
      if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
        throw solicitudInvalida();
      }

      const { version, ...datos } = cuerpo;
      const campos = Object.keys(datos);
      if (!campos.length || campos.some(campo => !camposEditables.has(campo))) {
        throw solicitudInvalida();
      }

      // La revisión viaja como texto para conservar exactamente los microsegundos de PostgreSQL.
      if (objetivo !== null) {
        if (!formatoIdentificador.test(objetivo) || typeof version !== 'string' || !version.length || version.length > 64) {
          throw solicitudInvalida();
        }
      } else if (Object.hasOwn(cuerpo, 'version')) {
        throw solicitudInvalida();
      }

      for (const campo of campos) {
        const valor = datos[campo];
        const admiteNulo = campo === 'correo' || campo === 'telefono';
        if (valor === null && admiteNulo) {
          continue;
        }
        if (typeof valor !== 'string' || valor.includes('\u0000')) {
          throw solicitudInvalida();
        }
      }
      return repositorio.guardar(contexto, objetivo, version ?? null, datos);
    },
  };
}
