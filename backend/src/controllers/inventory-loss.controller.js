/* Este archivo reúne el registro y la consulta de pérdidas de inventario. */
import {lossCatalog,requestLoss,reviewLoss,validateLoss} from '../repositories/inventory-loss.repository.js'
import {OutgoingError} from '../services/inventory-outgoing.validation.js'

const handle = action => async (req,res,next) => {
 try {
  res.json(await action(req))
 } catch (error) {
  if (error instanceof OutgoingError) return res.status(error.status).json({message:error.message})
  if (['23505','40001','40P01'].includes(error.code)) return res.status(409).json({message:'La solicitud o el inventario cambiaron. Actualiza antes de continuar.'})
  next(error)
 }
}
export const catalog = handle(req=>lossCatalog(req.session,req.query.ubicacion))
export const request = handle(req=>requestLoss(req.session,validateLoss(req.body)))
export const review = handle(req=>reviewLoss(req.session,req.params.id,req.body))
