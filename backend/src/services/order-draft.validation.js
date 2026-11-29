/* Este archivo reúne los borradores de pedido, sus reglas y su recuperación. */
import {ReceiptError} from './inventory-receipt.validation.js';
/* Prepara los datos de borrador, identificador único que usa esta operación. */
export const draftUuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const fail=()=>{throw new ReceiptError(400,'Revisa los datos del borrador de pedido.');};
/* Prepara los datos de texto que usa esta operación. */
const text=(v,max=3000)=>{if(typeof v!=='string'||v.length>max)fail();return v;};
const integer=(v,min,max)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail();return v;};
/* Valida los datos que corresponden a pedido, borrador. */
export function validateOrderDraft(body){
 if(!body||!(body.revision===null||draftUuid(body.revision))||body.operation!=null&&!draftUuid(body.operation))fail();
 const command={revision:body.revision,operation:body.operation??null};
 if(body.data===null)return {...command,data:null};
 const d=body.data;
 if(!d||!['local','delivery','pickup'].includes(d.channel)||!Array.isArray(d.lines)||d.lines.length>100||!Array.isArray(d.products)||d.products.length>100||!d.details)fail();
 if(d.accountId!=null&&(!draftUuid(d.accountId)||d.channel!=='local'))fail();
 const details={};
 const fields={local:{customer:'',people:1,tableId:null,customerNotes:'',instructions:''},delivery:{company:'',driver:'',driverPhone:'',receiver:'',phone:'',city:'',address:'',reference:'',timing:'asap',scheduledAt:'',instructions:''},pickup:{customer:'',phone:'',samePerson:true,collector:'',collectorPhone:'',timing:'asap',scheduledAt:'',instructions:''}};
 for(const [channel,shape] of Object.entries(fields)){
  const input=d.details[channel];if(!input||typeof input!=='object')fail();details[channel]={};
  for(const [key,defaultValue] of Object.entries(shape)){
   const value=input[key];
   if(key==='tableId'){if(value!==null)integer(value,1,100000);details[channel][key]=value;}
   else if(key==='people'){
    if(!Number.isSafeInteger(value)||value<1||value>20)throw new ReceiptError(400,'Indica entre 1 y 20 personas en Datos del pedido.');
    details[channel][key]=value;
   }
   else if(channel==='local'&&key==='customer'){
    // Una cuenta vinculada conserva el nombre histórico, que se comprueba al enviar.
    const limit=d.accountId?100:70;
    if(typeof value!=='string'||value.length>limit)throw new ReceiptError(400,`El nombre del cliente admite hasta ${limit} caracteres.`);
    details[channel][key]=value;
   }
   else if(typeof defaultValue==='boolean'){if(typeof value!=='boolean')fail();details[channel][key]=value;}
   else details[channel][key]=text(value);
  }
 }
 const ids=new Set();
 const products=d.products.map(p=>{
  if(!p||!Array.isArray(p.options)||p.options.length>100||!Array.isArray(p.ingredients)||p.ingredients.length>100)fail();
  const id=text(p.id,120);if(ids.has(id))fail();ids.add(id);
  const options=p.options.map(o=>({id:text(o.id,120),label:text(o.label,200),price:integer(o.price,0,100000000)}));
  const ingredients=p.ingredients.map(i=>({supplyId:text(i.supplyId,120),name:text(i.name,200),portions:typeof i.portions==='number'&&Number.isFinite(i.portions)&&i.portions>0&&i.portions<=100000?i.portions:(fail()),inventory:i.inventory===true}));
  return {id,name:text(p.name,120),category:text(p.category,50),description:text(p.description??''),price:integer(p.price,0,100000000),code:text(p.code??'',50),recipe:text(p.recipe??''),active:p.active!==false,icon:text(p.icon??'cutlery',50),options,ingredients};
 });
 const lineIds=new Set();
 const lines=d.lines.map(l=>{
  if(!l||!ids.has(l.productId)||!Array.isArray(l.optionIds)||l.optionIds.length>100)fail();
  const id=integer(l.id,1,100000000);if(lineIds.has(id))fail();lineIds.add(id);
  let composition=null;
  if(l.composition!=null){
   if(!Array.isArray(l.composition)||l.composition.length>60)fail();
   composition=l.composition.map(i=>{
    if(!i||!draftUuid(i.supplyId))fail();
    const item={supplyId:i.supplyId,name:text(i.name,200),portions:integer(i.portions,1,100000)};
    if(i.replaces!=null){
     if(!Array.isArray(i.replaces)||i.replaces.length>100)fail();
     item.replaces=i.replaces.map(origin=>{
      if(!origin||!draftUuid(origin.supplyId))fail();
      return {supplyId:origin.supplyId,portions:integer(origin.portions,1,100000)};
     });
    }
    return item;
   });
   if(new Set(composition.map(i=>i.supplyId)).size!==composition.length)fail();
  }
  return {id,composition,productId:text(l.productId,120),quantity:integer(l.quantity,1,99),optionIds:l.optionIds.map(id=>text(id,120)),notes:text(l.notes,200),basePrice:integer(l.basePrice,0,100000000),unitPrice:integer(l.unitPrice,0,100000000)};
 });
 return {...command,data:{channel:d.channel,step:integer(d.step,1,3),details,lines,products,...(d.accountId?{accountId:d.accountId}:{})}};
}
