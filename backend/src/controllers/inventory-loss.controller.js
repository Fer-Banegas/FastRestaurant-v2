/* Este archivo reúne el registro y la consulta de pérdidas de inventario. */
import {lossCatalog,lossRequests,requestLoss,reviewLoss,validateLoss} from '../repositories/inventory-loss.repository.js'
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
export const history = handle(req=>lossRequests(req.session))
export const request = handle(req=>{
 const input = validateLoss(req.body)
 if (!input.direct) throw new OutgoingError(400,'Las bajas nuevas se registran mediante la aplicación directa.')
 return requestLoss(req.session,input)
})
export const review = handle(req=>reviewLoss(req.session,req.params.id,req.body))
