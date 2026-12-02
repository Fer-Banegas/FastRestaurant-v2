let themeTransition

export function useColorTheme(){
 const theme=useState('color-theme',()=> 'light')
 function apply(value){theme.value=value;document.documentElement.dataset.theme=value;document.documentElement.style.colorScheme=value}
 function toggle(){
  if(themeTransition)return
  const value=theme.value==='dark'?'light':'dark'
  const update=()=>{
   apply(value)
   try{localStorage.setItem('fastrestaurant.theme',value)}catch{/* La preferencia se conserva en esta pestaña. */}
   return nextTick()
  }
  if(!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches){
   update()
   return
  }
  const root=document.documentElement
  root.classList.add('changing-color-theme')
  themeTransition=document.startViewTransition(update)
  const cleanup=()=>{
   root.classList.remove('changing-color-theme')
   themeTransition=undefined
  }
  themeTransition.finished.then(cleanup,cleanup)
 }
 return {theme,toggle,apply}
}
