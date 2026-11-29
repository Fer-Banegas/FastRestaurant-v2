// Genera variantes de las declaraciones de color existentes. Ejecutar al cambiar la paleta.
// No transforma imágenes, SVG, tamaños ni composición. No requiere dependencias.
/* Este archivo reúne el funcionamiento de generate dark tema. */
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const directory=new URL('../app/assets/css/',import.meta.url)
const files=['main.css','dashboard.css','order.css','order-flow.css','tables.css','inventory.css','management.css']
/* Prepara los datos de color que usa esta operación. */
function color(token,property){
 let hex=token.slice(1);if(hex.length===3||hex.length===4)hex=[...hex].map(c=>c+c).join('')
 const rgb=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)),alpha=hex.length===8?hex.slice(6):''
 const max=Math.max(...rgb),min=Math.min(...rgb),light=(max+min)/2,chromatic=max-min>35
 let target
 if(property==='color'||property==='fill'||property==='stroke'){
  if(min>235)return token
  target=chromatic?rgb.map(c=>Math.round(c*.55+255*.45)):[190,204,225]
  if(max<120||light<90&&!chromatic)target=[230,237,248]
 }else if(property.includes('border')||property==='outline-color'){
  target=chromatic?rgb.map(c=>Math.round(c*.42+35*.58)):[53,68,90]
 }else{
  if(light<100)return token
  if(chromatic&&min<150)return token // Botones y estados saturados conservan su identidad.
  target=chromatic?rgb.map((c,i)=>Math.round(c*.11+[24,34,50][i]*.89)):(light>245?[26,36,52]:light>225?[30,42,60]:[39,52,72])
 }
 return '#'+target.map(c=>c.toString(16).padStart(2,'0')).join('')+alpha
}
/* Prepara los datos de valor que usa esta operación. */
function value(value,property,selector=''){
 const keepControl=/button|icon|\.red\b|\.amber\b|\.green\b|\.blue\b|tag|badge|status|chip|active|selected|count|chart|ranking|bar|brand-mark/i.test(selector)
 const recolor=result=>property.startsWith('background')&&!keepControl?result.replace(/#([\da-f]{6})([\da-f]{2})?/gi,(match,hex,alpha='')=>{
  const rgb=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16))
  if(Math.max(...rgb)>85||Math.max(...rgb)-Math.min(...rgb)>32)return match
  const average=rgb.reduce((a,b)=>a+b)/3
  return (average<30?'#1d1d26':average<41?'#22222d':'#2a2a36')+alpha
 }):result
 return recolorValue(value,property,recolor)
}
/* Prepara los datos de valor que usa esta operación. */
function recolorValue(value,property,recolor){return recolor(value.replace(/#[\da-f]{3,8}\b|\bwhite\b|\bblack\b/gi,t=>color(t.toLowerCase()==='white'?'#ffffff':t.toLowerCase()==='black'?'#000000':t,property)))}
function convert(css){
 let result='',offset=0
 while(offset<css.length){const open=css.indexOf('{',offset);if(open<0)break;let depth=1,end=open+1;while(end<css.length&&depth){if(css[end]==='{')depth++;if(css[end]==='}')depth--;end++}
 const selector=css.slice(offset,open).trim(),body=css.slice(open+1,end-1);offset=end
 if(selector.startsWith('@')){if(selector.startsWith('@media')&&!selector.includes('print')){const nested=convert(body);if(nested)result+=`${selector}{\n${nested}}\n`}continue}
 const declarations=body.split(';').map(d=>{const i=d.indexOf(':');if(i<0)return '';const property=d.slice(0,i).trim(),original=d.slice(i+1).trim();if(!/^(color|background|background-color|border|border-color|border-(top|bottom|left|right)(-color)?|fill|stroke|outline-color)$/.test(property))return '';const changed=value(original,property,selector);return changed!==original?`${property}:${changed}`:''}).filter(Boolean)
 if(declarations.length){const prefixed=selector.split(',').map(s=>s.trim()===':root'?'html[data-theme="dark"]':`html[data-theme="dark"] ${s.trim()}`).join(',');result+=`${prefixed}{${declarations.join(';')}}\n`}
 }
 return result
}
const css=files.map(name=>convert(readFileSync(new URL(name,directory),'utf8').replace(/\/\*[\s\S]*?\*\//g,''))).join('\n')
const extras=`
html[data-theme="dark"]{color-scheme:dark;background:#15151c;color:#e6edf8}
html[data-theme="dark"] body{background:#15151c;color:#e6edf8}
html[data-theme="dark"] .dashboard-shell{--muted:#9aabc4;--border:#35445a;background:#15151c}
html[data-theme="dark"] :is(.dashboard-sidebar,.dashboard-topbar){background:#1d1d26}
html[data-theme="dark"] .dashboard-nav .selected{background:#402432;color:#ff8795}
html[data-theme="dark"] .dashboard-search{border-color:#35445a}
html[data-theme="dark"] .floor-table-top{fill:#27374f}
html[data-theme="dark"] .floor-table-chairs{fill:#3b4d68;stroke:#91a6c9}
html[data-theme="dark"] .occupied .floor-table-chairs{fill:#56303b;stroke:#ff8795}
html[data-theme="dark"] .reserved .floor-table-chairs{fill:#493261;stroke:#c69aff}
html[data-theme="dark"] .floor-table-number{fill:#eef4ff}
html[data-theme="dark"] .table-filters .active{background:#de1730;color:white}
html[data-theme="dark"] .table-filter-count{background:#27374f}
html[data-theme="dark"] .presentation:before{background:linear-gradient(180deg,#1d1d26f5 0%,#1d1d26ed 50%,#1d1d2680 72%,transparent 92%),url('/images/login-restaurant.webp') center bottom/100% 100% no-repeat}
html[data-theme="dark"] :is(input,textarea,select){color-scheme:dark}
html[data-theme="dark"] :is(input,textarea)::placeholder{color:#96a8c2;opacity:1}
html[data-theme="dark"] :is(.field-error,.submit-notice){color:#ff8d9d}
html[data-theme="dark"] :is(.brand-mark,.submit-button,.inventory-primary-button,.inventory-blue-button,.order-primary-button){color:#fff}
html[data-theme="dark"] .theme-toggle{background:#24334a;color:#ffcf65;border-color:#43536d}
html[data-theme="dark"] :is(.report-donut,.chart-bars>span,.report-ranking i,.inventory-capacity-bar span){filter:none}
html[data-theme="dark"] .report-donut{background:conic-gradient(#4e88ff 0 47%,#35c598 47% 73%,#ffc438 73% 85%,#b181f4 85%)}
html[data-theme="dark"] .inventory-capacity-bar{background:#383847;border:1px solid #525265}
html[data-theme="dark"] .inventory-capacity-bar>span.blue{background:linear-gradient(90deg,#3b82f6,#60a5fa)}
html[data-theme="dark"] .inventory-capacity-bar>span.green{background:linear-gradient(90deg,#10b981,#4adeb1)}
html[data-theme="dark"] .inventory-capacity-bar>span.amber{background:linear-gradient(90deg,#f59e0b,#fcd34d)}
html[data-theme="dark"] .inventory-zone-table table{background:#292d40;border-color:#626b88}
html[data-theme="dark"] .inventory-zone-table th{background:#3b425b;color:#f1f4ff;border-color:#697590}
html[data-theme="dark"] .inventory-zone-table tbody tr{background:#292d40}
html[data-theme="dark"] .inventory-zone-table tbody tr:nth-child(even){background:#30354a}
html[data-theme="dark"] .inventory-zone-table tbody tr:hover{background:#3b4660}
html[data-theme="dark"] .inventory-zone-table td{color:#e1e8f7;border-color:#626b88;background:inherit}
html[data-theme="dark"] .inventory-zone-table td strong{color:#fff}
html[data-theme="dark"] .inventory-zone-table td .inventory-zone-product>svg{color:#b9c9ea}
html[data-theme="dark"] .inventory-white-grid table{background:#fff;border-color:#cbd3dd}
html[data-theme="dark"] .inventory-white-grid th:nth-child(n){background:#edf1f5;color:#24354b;border-color:#cbd3dd}
html[data-theme="dark"] .inventory-white-grid tbody tr:nth-child(n){background:#fff}
html[data-theme="dark"] .inventory-white-grid td:nth-child(n){background:#fff;color:#24354b;border-color:#cbd3dd}
html[data-theme="dark"] .inventory-white-grid tbody tr:hover td{background:#f1f7fc}
html[data-theme="dark"] .inventory-white-grid td strong{color:#1b2d44}
html[data-theme="dark"] .inventory-white-grid td small,html[data-theme="dark"] .inventory-white-grid td:before{color:#52647b}
html[data-theme="dark"] .inventory-white-grid .management-tag{background:#e0f6eb;color:#16714e}
html[data-theme="dark"] .inventory-white-grid .management-tag.low{background:#ffe8ec;color:#b42340}
html[data-theme="dark"] .inventory-white-grid .management-tag.inactive{background:#eef0f4;color:#536174}
html[data-theme="dark"] .inventory-white-grid .inventory-table-loading{background:#fff;color:#334155}
html[data-theme="dark"] .inventory-zone-summary>.inventory-low-highlight{background:transparent;border:0;border-right:1px solid #35445a;border-radius:0}
html[data-theme="dark"] .inventory-zone-summary>.inventory-low-highlight strong{color:#ffd379}
html[data-theme="dark"] .inventory-zone-summary>.inventory-low-highlight p,html[data-theme="dark"] .inventory-low-highlight small{color:#ffdc98}
html[data-theme="dark"] .inventory-white-grid .inventory-sort-button{background:transparent;color:#24354b;border:0}
@media(max-width:800px){html[data-theme="dark"] .inventory-zone-summary>.inventory-low-highlight{border-right:0;border-bottom:1px solid #35445a}}
html[data-theme="dark"] .inventory-entry-scroll,html[data-theme="dark"] .inventory-entry-grid td{background:#fff;color:#24354b;border-color:#cbd3dd}
html[data-theme="dark"] .inventory-entry-grid th{background:#edf1f5;color:#24354b;border-color:#cbd3dd}
html[data-theme="dark"] .inventory-entry-grid :is(input:not([type=checkbox]),select,textarea){background:#fff;color:#24354b;border-color:#d6dfe8;color-scheme:light}
html[data-theme="dark"] .inventory-entry-grid input:disabled{background:#edf1f5}
html[data-theme="dark"] .inventory-entry-grid small{color:#52647b}
html[data-theme="dark"] .inventory-entry-grid .inventory-entry-error{background:#fff0f1;color:#a71d36}
html[data-theme="dark"] .inventory-entry-grid .inventory-entry-remove{background:#fff0f1;color:#a71d36}
html[data-theme="dark"] .inventory-entry-compact .inventory-entry-grid th{background:#ed1727;color:#fff}
html[data-theme="dark"] .inventory-entry-compact .inventory-entry-grid .entry-incoming{background:#fff8ea}
html[data-theme="dark"] .inventory-entry-compact .inventory-entry-grid .entry-projected{background:#eaf8ef}
html[data-theme="dark"] .inventory-entry-grid .entry-detail-button{background:#f5f8fc;color:#263e60;border-color:#ccd5e1}
html[data-theme="dark"] .entry-expanded-panel h3{color:#24354b}
html[data-theme="dark"] .entry-expanded-panel .inventory-preview-note{color:#52647b}
html[data-theme="dark"] :is(dialog)::backdrop{background:#050a14bb}
`
const base=`.login-shell{position:relative}.login-theme-control{position:absolute;right:18px;top:15px;z-index:2}.theme-toggle{display:inline-grid;place-items:center;flex-shrink:0;width:38px;height:38px;min-width:38px;border:1px solid #e2e8f2;border-radius:10px;background:#fff;color:#536987}.theme-toggle svg{width:20px;height:20px}.theme-toggle:focus-visible{outline:3px solid #ed242e;outline-offset:3px}@media(max-width:560px){.login-card{padding-top:72px}.login-theme-control{top:max(14px,env(safe-area-inset-top));right:max(18px,env(safe-area-inset-right))}.topbar-actions{gap:6px}.theme-toggle{width:36px;height:36px;min-width:36px}}
`
writeFileSync(new URL('dark.css',directory),'/* Generado por scripts/generate-dark-theme.mjs; paleta complementaria, sin filtros sobre imágenes. */\n'+base+'\n@media screen{\n'+css+extras+'\n}\n')
console.log('Generado',fileURLToPath(new URL('dark.css',directory)))
