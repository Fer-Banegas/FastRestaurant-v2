// Loaded only for HEIC previews; the original receipt attachment is never replaced.
export async function heicPreview(attachment){
 const bytes=Uint8Array.from(atob(attachment.datos),char=>char.charCodeAt(0))
 const {heicTo}=await import('heic-to/csp')
 return heicTo({blob:new Blob([bytes],{type:'image/heic'}),type:'image/jpeg',quality:.85})
}
