// Ejemplos visuales independientes de PostgreSQL y de la sesión autenticada.
/* Este archivo reúne el funcionamiento de management vista previa. */
export const previewStaff=[
 ['Ana Martínez','amartinez','Cajero','La Ceiba','Activo'],['Carlos López','clopez','Gerente','La Ceiba','Activo'],['José Ramírez','jramirez','Cajero','Tela','Activo'],['Sara Mejía','smejia','Mesero','La Ceiba','Activo'],['Luis Fernández','lfernandez','Cocina','La Ceiba','Activo'],['María Torres','mtorres','Mesero','Roatán','Activo'],['Diego Castillo','dcastillo','Cocina','Tela','Inactivo'],['Fernando Banegas','fbanegas','Propietario','Todas','Activo']
].map(([name,username,role,branch,status],i)=>({id:i+1,name,username,roles:[role],branches:branch==='Todas'?['La Ceiba','Tela','Roatán']:[branch],status,email:'',phone:''}))
/* Define las opciones de vista previa que se usan en esta sección. */
export const previewAccess=['Ver mesas','Registrar pedidos','Cobrar y cerrar cuentas','Aplicar propinas','Solicitar descuentos','Solicitar anulaciones','Aprobar descuentos','Aprobar anulaciones','Ver reportes','Realizar cierre de caja','Gestionar inventario','Configuración del sistema']
export const previewRoles=['Cajero','Gerente','Mesero','Cocina','Propietario'].map(name=>({name,permissions:[]}))
export const reportSupplies=[
 ['Tomate','Verduras','kg',8.5,45.2,60,45,28,'Normal'],['Pollo (pechuga)','Carnes','kg',12,32.5,50,38,55,'Normal'],['Cebolla','Verduras','kg',5,28.1,40,35,18,'Stock bajo'],['Arroz','Granos','kg',20,25,50,30,22,'Normal'],['Aceite vegetal','Bebidas','L',4,18.7,30,26,42,'Stock bajo'],['Leche','Lácteos','L',6,15.3,24,18,28,'Normal'],['Queso mozzarella','Lácteos','kg',3.5,12.8,15,11.5,120,'Stock bajo'],['Refresco cola','Bebidas','L',15,11.6,24,9,12,'Normal']
].map(([name,category,unit,stock,consumption,entries,exits,cost,status])=>({name,category,unit,stock,consumption,entries,exits,cost,status}))
export const reportSales=[['20:24','Mesa 5',850,'Tarjeta'],['19:48','Mesa 2',450,'Efectivo'],['19:15','Mesa 8',720,'Transferencia'],['18:37','Mesa 1',320,'Efectivo'],['18:12','Mesa 4',610,'Tarjeta']].map(([time,table,total,method])=>({date:'2026-09-30',time,table,total,method}))
