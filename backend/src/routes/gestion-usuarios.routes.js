import { Router } from 'express';
import { requireBrowserIntent, requireSession } from '../middleware/auth.js';
import { crearControladorGestionUsuarios } from '../controllers/gestion-usuarios.controller.js';
import { crearRepositorioGestionUsuarios } from '../repositories/gestion-usuarios.repository.js';
import { crearServicioGestionUsuarios } from '../services/gestion-usuarios.service.js';

export function crearRutasGestionUsuarios({
  autenticar = requireSession,
  repositorio = crearRepositorioGestionUsuarios(),
} = {}) {
  const rutas = Router();
  const controlador = crearControladorGestionUsuarios(crearServicioGestionUsuarios(repositorio));

  rutas.use(autenticar);
  rutas.get('/usuarios', controlador.listar);
  rutas.get('/usuarios/:id', controlador.detalle);
  rutas.get('/usuarios/:id/acceso', controlador.consultarAcceso);
  rutas.put('/usuarios/:id/roles', requireBrowserIntent, controlador.asignarRoles);
  rutas.delete('/usuarios/:id/acceso', requireBrowserIntent, controlador.retirarSucursal);
  rutas.post('/usuarios/:id/preparar-activacion', requireBrowserIntent, controlador.prepararActivacion);
  rutas.post('/usuarios/:id/desactivar', requireBrowserIntent, controlador.desactivar);
  rutas.get('/roles', controlador.roles);
  rutas.get('/sucursales', controlador.sucursales);
  rutas.post('/usuarios', requireBrowserIntent, controlador.crear);
  rutas.patch('/usuarios/:id', requireBrowserIntent, controlador.editar);

  return rutas;
}
