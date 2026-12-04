// Coordinates stay relative to the field, avoiding viewport/ancestor offsets.
/* Este archivo reúne el funcionamiento de inventario selector posición. */
export function inventoryDropdownPlacement(rect, viewport, contentHeight = 320, extraWidth = 0) {
 const gap=4, gutter=8;
 const top=viewport.top+gutter, bottom=viewport.top+viewport.height-gutter;
 const right=viewport.left+viewport.width-gutter;
 const width=Math.min(rect.width+extraWidth,viewport.width-2*gutter);
 const desired=Math.min(Math.max(contentHeight,44),320);
 const below=Math.max(0,bottom-rect.bottom-gap), above=Math.max(0,rect.top-top-gap);
 let x=0,y=rect.height+gap,height=desired;
 // A usable list below is preferable to insisting that all options fit.
 const usableBelow=Math.min(desired,180);
 const middle=rect.top>=viewport.top+viewport.height*.25&&rect.bottom<=viewport.top+viewport.height*.8;
 if(below>=usableBelow){height=Math.min(desired,below)}
 else if(!extraWidth&&middle&&right-rect.right-gap>=width&&bottom-top>=desired){
  x=rect.width+gap;
  y=Math.max(top,Math.min(rect.top,bottom-desired))-rect.top;
 }else if(above>below){height=Math.min(desired,above);y=-height-gap}
 else height=Math.min(desired,below);
 x=Math.max(viewport.left+gutter-rect.left,Math.min(x,right-width-rect.left));
 return {position:'absolute',left:`${x}px`,top:`${y}px`,bottom:'auto',width:`${width}px`,maxHeight:`${height}px`};
}
/* Prepara los datos de selector que usa esta operación. */
export function dropdownViewport(){
 const v=window.visualViewport;
 return {top:v?.offsetTop||0,left:v?.offsetLeft||0,width:v?.width||window.innerWidth,height:v?.height||window.innerHeight};
}
