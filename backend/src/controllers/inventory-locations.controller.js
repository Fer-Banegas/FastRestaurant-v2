/* Este archivo reúne las operaciones sobre las ubicaciones de inventario. */
import {listInventoryLocations,manageInventoryLocation,LocationError} from '../repositories/inventory-locations.repository.js';
export async function locations(req,res,next){try{res.json(await listInventoryLocations(req.session))}catch(e){handle(e,res,next)}}
export async function manage(req,res,next){try{res.json(await manageInventoryLocation(req.session,req.body))}catch(e){handle(e,res,next)}}
function handle(e,res,next){if(e instanceof LocationError)return res.status(e.status).json({message:e.message});if(e.code==='23505')return res.status(409).json({message:'El código ya existe. Utiliza otro código.'});if(['23514','23503'].includes(e.code))return res.status(409).json({message:'La operación no cumple las restricciones. No se aplicó ningún cambio.'});next(e)}
