// Abre hacia la izquierda de la campana y mantiene el panel dentro de la pantalla.
/* Este archivo reúne el funcionamiento de notificación popover posición. */
export function notificationPopoverPlacement(rect,viewport,contentBottom){
 const {left=0,top=0,width,height}=viewport
 const panelWidth=Math.min(Math.round(209*1.2),Math.max(0,width-24))
 const y=rect.bottom
 const room=Math.max(80,top+height-y-12)
 const contentRoom=Number.isFinite(contentBottom)&&contentBottom-y>=160?contentBottom-y:room
 return {left:`${Math.max(left+12,Math.min(rect.right-panelWidth,left+width-panelWidth-12))}px`,top:`${y}px`,width:`${panelWidth}px`,maxHeight:`${Math.min(320,room,contentRoom)}px`}
}
