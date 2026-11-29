/* Este archivo reúne el funcionamiento de use color tema. */
export function useColorTheme(){
 const theme=useState('color-theme',()=> 'light')
 function apply(value){theme.value=value;document.documentElement.dataset.theme=value;document.documentElement.style.colorScheme=value}
 function toggle(){const value=theme.value==='dark'?'light':'dark';apply(value);try{localStorage.setItem('fastrestaurant.theme',value)}catch{/* Preferencia solo en esta pestaña si el navegador bloquea almacenamiento. */}}
 return {theme,toggle,apply}
}
