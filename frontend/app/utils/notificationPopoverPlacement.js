export function notificationPopoverPlacement(rect, viewport) {
 const {left=0,top=0,width,height}=viewport
 const panelWidth=Math.min(420,Math.max(0,width-24))
 const y=rect.bottom
 const room=Math.max(0,top+height-y-12)
 return {left:`${Math.max(left+12,Math.min(rect.right-panelWidth,left+width-panelWidth-12))}px`,top:`${y}px`,width:`${panelWidth}px`,maxHeight:`${Math.min(540,room)}px`}
}
