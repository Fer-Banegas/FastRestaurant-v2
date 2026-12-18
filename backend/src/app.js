/* Este archivo reúne las rutas de la API, los límites de solicitudes y las respuestas de error comunes. */
import kitchenPrintAgentRoutes from './routes/kitchen-print-agent.routes.js';
import express from 'express';
import { hasCapability } from './config/database-profile.js';
import documentArchiveRoutes from './routes/document-archive.routes.js';
import menuRoutes from './routes/menu.routes.js';
import inventoryRoutes from './routes/inventory.routes.js';
import authRoutes from './routes/auth.routes.js';
import kitchenPilotRoutes from './routes/kitchen-pilot.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import { readiness } from './routes/health.routes.js';
import reportsRoutes from './routes/reports.routes.js';
/* Crea la aplicación Express que recibirá las solicitudes. */
const app=express();
app.disable('x-powered-by');
/* Aplica a toda la API los encabezados de caché y tipo de contenido. */
app.use('/api',(_req,res,next)=>{
  res.set('Cache-Control','no-store');
  res.set('X-Content-Type-Options','nosniff');
  next();
});
app.get('/api/health/ready', readiness());
const productionCapability = capability => (_req, res, next) => {
  if (process.env.FASTRESTAURANT_DB_PROFILE !== 'production' || hasCapability(capability)) return next();
  return res.status(403).json({ message: 'Operación no habilitada en esta instalación.' });
};
app.use('/api/pedidos/caja', productionCapability('cashier'));
app.use('/api/pedidos', productionCapability('orders'));
app.use('/api/inventario', productionCapability('inventory'));
app.use('/api/menu', productionCapability('menu'));
app.use('/api/reportes', productionCapability('reports'));

/* Aplica un límite propio al contenido JSON que recibe /api/inventario/recepciones. */
app.use('/api/inventario/recepciones',express.json({limit:'11mb'}));
/* Aplica un límite propio al contenido JSON que recibe /api/inventario/catalogo/importar. */
app.use('/api/inventario/catalogo/importar',express.json({limit:'5mb'}));
/* Aplica un límite propio al contenido JSON que recibe /api/inventario/borradores-recepcion. */
app.use('/api/inventario/borradores-recepcion',express.json({limit:'11mb'}));
/* Aplica un límite propio al contenido JSON que recibe /api/pedidos/borradores. */
app.use('/api/pedidos/borradores',express.json({limit:'256kb'}));
/* Aplica un límite propio al contenido JSON que recibe /api/pedidos/operativo/apartado. */
app.use('/api/pedidos/operativo/apartado',express.json({limit:'256kb'}));
/* Aplica un límite propio al contenido JSON que recibe /api/menu. */
app.use('/api/menu',express.json({limit:'5mb'}));
/* Aplica un límite propio al contenido JSON que recibe /api/pedidos/caja/:id/cobro. */
app.use('/api/pedidos/caja/:id/cobro',express.json({limit:'7mb'}));
/* Aplica el límite general de JSON a las rutas que no tienen uno propio. */
app.use('/api/documentos/pdf',documentArchiveRoutes);
app.use(express.json({limit:'8kb'}));
/* Conecta las solicitudes de /api/menu con su grupo de rutas. */
app.use('/api/menu',menuRoutes);
/* Conecta las solicitudes de /api/auth con su grupo de rutas. */
app.use('/api/auth',authRoutes);
/* Conecta las solicitudes de /api/dashboard con su grupo de rutas. */
app.use('/api/dashboard',dashboardRoutes);
app.use('/api/reportes',reportsRoutes);
// La API administrativa se conserva para el ensayo aislado. Se habilitará tras su aceptación.
/* Conecta las solicitudes de /api/inventario con su grupo de rutas. */
app.use('/api/inventario',inventoryRoutes);
/* Conecta las solicitudes de /api/pedidos con su grupo de rutas. */
app.use('/api/pedidos',kitchenPilotRoutes);
/* Conecta las solicitudes de /api/impresion/agente con su grupo de rutas. */
app.use('/api/impresion/agente',kitchenPrintAgentRoutes);
/* Responde cuando ninguna ruta de la API coincide con la solicitud. */
app.use('/api',(_req,res)=>res.status(404).json({message:'Ruta no disponible.'}));
/* El cliente recibe mensajes controlados. El registro interno usa el código del error, sin el cuerpo de la solicitud. */
app.use((error,_req,res,_next)=>{
  if(error.type==='entity.parse.failed'||error.type==='entity.too.large')return res.status(error.status).json({message:'La solicitud no es válida.'});
  console.error('Error de API:',/^[A-Z0-9_]+$/.test(error.code||'')?error.code:'INTERNAL_ERROR');
  res.status(503).json({message:'No fue posible consultar el servidor. Intenta nuevamente.'});
});
export default app;
