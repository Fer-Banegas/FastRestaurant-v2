import express from 'express';
import inventoryRoutes from './routes/inventory.routes.js';
import authRoutes from './routes/auth.routes.js';
import kitchenPilotRoutes from './routes/kitchen-pilot.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
const app=express();
app.disable('x-powered-by');
app.use('/api',(_req,res,next)=>{
  res.set('Cache-Control','no-store');
  res.set('X-Content-Type-Options','nosniff');
  next();
});
app.use('/api/inventario/recepciones',express.json({limit:'11mb'}));
app.use('/api/inventario/catalogo/importar',express.json({limit:'5mb'}));
app.use(express.json({limit:'8kb'}));
app.use('/api/auth',authRoutes);
app.use('/api/dashboard',dashboardRoutes);
app.use('/api/inventario',inventoryRoutes);
app.use('/api/pedidos',kitchenPilotRoutes);
app.use('/api',(_req,res)=>res.status(404).json({message:'Ruta no disponible.'}));
app.use((error,_req,res,_next)=>{
  if(error.type==='entity.parse.failed'||error.type==='entity.too.large')return res.status(error.status).json({message:'La solicitud no es válida.'});
  console.error('Error de API:',/^[A-Z0-9_]+$/.test(error.code||'')?error.code:'INTERNAL_ERROR');
  res.status(503).json({message:'No fue posible consultar el servidor. Intenta nuevamente.'});
});
export default app;
