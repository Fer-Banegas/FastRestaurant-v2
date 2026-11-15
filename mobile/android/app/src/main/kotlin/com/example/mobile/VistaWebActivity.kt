package com.example.mobile

import android.app.Activity
import android.app.AlertDialog
import android.content.ClipData
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Build
import android.provider.MediaStore
import android.view.View
import android.webkit.*
import android.widget.*
import androidx.core.content.FileProvider
import java.io.File
import org.json.JSONObject
import android.util.Base64

/** Visor del módulo web existente. No modifica reglas ni opera fuera de la LAN configurada. */
class VistaWebActivity : Activity() {
    companion object {
        fun configuracionValida(origen: String, ruta: String, cookie: String): Boolean {
            val uri = Uri.parse(origen)
            return uri.scheme in listOf("http", "https") && !uri.host.isNullOrEmpty() &&
                uri.userInfo == null && uri.query == null && uri.fragment == null &&
                (uri.path.isNullOrEmpty() || uri.path == "/") &&
                ruta in listOf("/inventario", "/inventario/insumos", "/inventario/proveedores", "/pedidos/nuevo", "/mesas") &&
                Regex("^fr_session=[0-9a-f]{64}; Path=/; HttpOnly; SameSite=Lax(; Secure)?$").matches(cookie)
        }
    }
    private lateinit var web: WebView
    private lateinit var origen: String
    private lateinit var progreso: ProgressBar
    private lateinit var error: TextView
    private var selector: ValueCallback<Array<Uri>>? = null
    private var pendiente: ByteArray? = null
    private var permiteDescarga = false
    private var inventario = false
    private var cargado = false
    private var impresion: WebView? = null
    private fun mismoOrigen(url: String): Boolean {
        val u = Uri.parse(url); val o = Uri.parse(origen)
        fun puerto(u: Uri) = if (u.port >= 0) u.port else if (u.scheme == "https") 443 else 80
        return u.scheme == o.scheme && u.host == o.host && puerto(u) == puerto(o) && u.userInfo == null
    }
    private fun esRutaInventario(path: String) =
        path == "/inventario" || path.startsWith("/inventario/")

    private fun pantallaPermitida(url: String): Boolean {
        val path = Uri.parse(url).path ?: ""
        return mismoOrigen(url) && (
            path == "/pedidos/nuevo" || path == "/mesas" ||
                (inventario && esRutaInventario(path))
            )
    }
    @Suppress("SetJavaScriptEnabled")
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        origen = intent.getStringExtra("origen") ?: ""
        val ruta = intent.getStringExtra("ruta") ?: ""
        val cookie = intent.getStringExtra("cookie") ?: ""
        if (!configuracionValida(origen, ruta, cookie)) { finish(); return }
        inventario = ruta.startsWith("/inventario")
        // Evita que el token permanezca en los extras o en el estado guardado.
        intent.removeExtra("cookie")
        val oscuro = intent.getBooleanExtra("oscuro", true)
        val fondo = if (oscuro) Color.rgb(21,22,29) else Color.WHITE
        val texto = if (oscuro) Color.rgb(231,235,245) else Color.rgb(31,35,45)
        val contenedor = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(fondo) }
        // Respeta barras del sistema y teclado sin dimensiones específicas del dispositivo.
        contenedor.setOnApplyWindowInsetsListener { v, insets ->
            if (Build.VERSION.SDK_INT >= 30) {
                val safe = insets.getInsets(android.view.WindowInsets.Type.systemBars() or android.view.WindowInsets.Type.displayCutout() or android.view.WindowInsets.Type.ime())
                v.setPadding(safe.left, safe.top, safe.right, safe.bottom)
            } else {
                @Suppress("DEPRECATION")
                v.setPadding(insets.systemWindowInsetLeft, insets.systemWindowInsetTop, insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
            }
            insets
        }
        progreso = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal)
        contenedor.addView(progreso, LinearLayout.LayoutParams(-1, 4))
        error = TextView(this).apply { setTextColor(texto); setPadding(20,16,20,16); visibility = View.GONE }
        contenedor.addView(error)
        web = WebView(this).apply {
            setBackgroundColor(fondo)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = true
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            settings.setSupportMultipleWindows(false)
            settings.cacheMode = WebSettings.LOAD_NO_CACHE
            @Suppress("DEPRECATION")
            settings.saveFormData = false
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false)
        web.addJavascriptInterface(Descargas(), "FastRestaurantAndroid")
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url.toString()
                if (url.startsWith("blob:")) { descargar(url, "reporte.pdf"); return true }
                if (pantallaPermitida(url)) return false
                if (mismoOrigen(url) && request.url.path in listOf("/dashboard", "/login")) { confirmarSalida(); return true }
                Toast.makeText(this@VistaWebActivity, "Vuelve a la app para consultar otros módulos.", Toast.LENGTH_SHORT).show()
                return true
            }
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val url = request.url.toString()
                if (mismoOrigen(url) || url.startsWith("blob:") || url.startsWith("data:")) return null
                return WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", emptyMap(), java.io.ByteArrayInputStream(ByteArray(0)))
            }
            override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) { progreso.visibility = View.VISIBLE; error.visibility = View.GONE }
            override fun onPageFinished(view: WebView, url: String) {
                progreso.visibility = View.GONE
                if (!pantallaPermitida(url)) return
                cargado = true
                val tema = if (oscuro) "dark" else "light"
                web.evaluateJavascript("""
                    (()=>{
                      if (!window.__frAndroid) {
                        window.__frAndroid=true;
                        try { if(!localStorage.getItem('fastrestaurant.theme')) { localStorage.setItem('fastrestaurant.theme','$tema'); document.documentElement.dataset.theme='$tema';window.dispatchEvent(new StorageEvent('storage',{key:'fastrestaurant.theme'})); } } catch(e){}
                        // Conserva el nombre real del archivo generado por el módulo web.
                        const clickOriginal=HTMLAnchorElement.prototype.click;
                        HTMLAnchorElement.prototype.click=function(){
                          if(this.download || this.href.startsWith('blob:')){FastRestaurantAndroid.descargar(this.href,this.download||'reporte.pdf');return;}
                          return clickOriginal.call(this);
                        };
                        const permitida = path => path === '/pedidos/nuevo' || path === '/mesas' ||
                          ($inventario && (path === '/inventario' || path.startsWith('/inventario/')));
                        document.addEventListener('click',e=>{
                          const a=e.target.closest?.('a');if(!a)return;
                          if(a.download || a.href.startsWith('blob:')){e.preventDefault();e.stopImmediatePropagation();FastRestaurantAndroid.descargar(a.href,a.download||'reporte.pdf');return;}
                          try {const u=new URL(a.href);if(u.origin===location.origin && !permitida(u.pathname)){e.preventDefault();e.stopImmediatePropagation();FastRestaurantAndroid.fueraDeModulo(u.pathname);}}catch(x){}
                        },true);
                        window.print=()=>FastRestaurantAndroid.imprimir(document.documentElement.outerHTML);
                        document.addEventListener('load',e=>{if(e.target.tagName==='IFRAME'){try{e.target.contentWindow.print=()=>FastRestaurantAndroid.imprimir(e.target.contentDocument.documentElement.outerHTML);}catch(x){}}},true);
                      }
                    })();
                """.trimIndent(), null)
            }
            override fun onReceivedError(view: WebView, request: WebResourceRequest, failure: WebResourceError) {
                if (request.isForMainFrame) mostrarError("No se pudo cargar esta pantalla. Comprueba el Wi-Fi y que web y backend estén encendidos; toca este aviso para reintentar. No se confirmó ninguna operación.")
            }
            override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
                if (request.isForMainFrame) mostrarError("El servidor no pudo mostrar esta pantalla. Comprueba la sesión y la dirección web de la instalación.")
            }
            override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, failure: android.net.http.SslError) { handler.cancel(); mostrarError("No se pudo verificar el certificado del servidor.") }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView, value: Int) { progreso.progress = value }
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                entregarAdjunto(null)
                selector = callback
                AlertDialog.Builder(this@VistaWebActivity)
                    .setTitle("Adjuntar factura")
                    .setItems(arrayOf("Galería", "Archivos")) { _, opcion ->
                        abrirSelectorAdjunto(galeria = opcion == 0)
                    }
                    .setNegativeButton("Cancelar") { _, _ -> entregarAdjunto(null) }
                    .setOnCancelListener { entregarAdjunto(null) }
                    .show()
                return true
            }
            override fun onJsBeforeUnload(view: WebView, url: String, message: String, result: JsResult): Boolean {
                AlertDialog.Builder(this@VistaWebActivity).setMessage("Hay un formulario abierto. ¿Salir de esta pantalla?")
                    .setPositiveButton("Salir") { _, _ -> result.confirm() }.setNegativeButton("Seguir editando") { _, _ -> result.cancel() }.setOnCancelListener { result.cancel() }.show()
                return true
            }
        }
        error.setOnClickListener { web.reload() }
        web.setDownloadListener { url, _, disposition, _, _ -> descargar(url, URLUtil.guessFileName(url, disposition, null)) }
        contenedor.addView(web, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(contenedor)
        contenedor.requestApplyInsets()
        if (Build.VERSION.SDK_INT >= 33) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT) { retroceder() }
        }
        CookieManager.getInstance().setCookie(origen, cookie) { ok ->
            if (ok) web.loadUrl(origen + ruta) else mostrarError("No se pudo compartir la sesión. Vuelve a iniciar sesión en la app.")
        }
    }
    private fun mostrarError(mensaje: String) { runOnUiThread { progreso.visibility = View.GONE; error.text = mensaje; error.visibility = View.VISIBLE } }
    private fun confirmarSalida() {
        // Consulta el tema actual del módulo, también si se cambió dentro de la web.
        web.evaluateJavascript("document.documentElement.dataset.theme") { tema ->
            val oscuro = when (tema) {
                "\"dark\"" -> true
                "\"light\"" -> false
                else -> intent.getBooleanExtra("oscuro", true)
            }
            DialogoConfirmacion.mostrar(this, oscuro, esRutaInventario(Uri.parse(web.url ?: "").path.orEmpty())) { finish() }
        }
    }
    @Deprecated("Back compatible con Android anterior")
    override fun onBackPressed() { retroceder() }
    private fun retroceder() {
        web.evaluateJavascript("Boolean(document.querySelector('.entry-registered-dialog[open]'))") { confirmacionAbierta ->
            if (confirmacionAbierta != "true" && !isFinishing && !isDestroyed) {
                if (web.canGoBack()) web.goBack() else confirmarSalida()
            }
        }
    }
    private fun descargar(url: String, nombre: String) {
        if (!(url.startsWith("blob:$origen/") || mismoOrigen(url))) return
        permiteDescarga = true
        val link = JSONObject.quote(url); val filename = JSONObject.quote(nombre)
        web.evaluateJavascript("""fetch($link,{credentials:'same-origin'}).then(r=>{if(!r.ok)throw Error();return r.blob()}).then(b=>{if(b.size>24000000)throw Error();let f=new FileReader();f.onload=()=>FastRestaurantAndroid.guardar($filename,b.type,f.result.split(',')[1]);f.readAsDataURL(b)}).catch(()=>FastRestaurantAndroid.falloDescarga());""", null)
    }
    inner class Descargas {
        @JavascriptInterface fun fueraDeModulo(ruta: String) {
            runOnUiThread {
                if (ruta == "/dashboard" || ruta == "/login") confirmarSalida()
                else Toast.makeText(this@VistaWebActivity, "Vuelve a la app para consultar otros módulos.", Toast.LENGTH_SHORT).show()
            }
        }
        @JavascriptInterface fun descargar(url: String, nombre: String) {
            runOnUiThread { this@VistaWebActivity.descargar(url, nombre) }
        }
        @JavascriptInterface fun guardar(nombre: String, tipo: String, datos: String) {
            if (!permiteDescarga || datos.length > 32000000) return
            permiteDescarga = false
            try {
                val bytes = Base64.decode(datos, Base64.DEFAULT)
                runOnUiThread {
                    if (pendiente != null) return@runOnUiThread
                    pendiente = bytes
                    @Suppress("DEPRECATION")
                    startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply { addCategory(Intent.CATEGORY_OPENABLE); type = if (tipo.matches(Regex("^[a-zA-Z0-9.+-]+/[a-zA-Z0-9.+-]+$"))) tipo else "application/octet-stream"; putExtra(Intent.EXTRA_TITLE, nombre.substringAfterLast('/').take(160)) }, 7303)
                }
            } catch (_: Exception) { falloDescarga() }
        }
        @JavascriptInterface fun falloDescarga() { permiteDescarga = false; mostrarError("No se pudo preparar la descarga. Vuelve a intentarlo desde el reporte.") }
        private fun avisarErrorAlCompartir(mensaje: String) {
            runOnUiThread { Toast.makeText(this@VistaWebActivity, mensaje, Toast.LENGTH_LONG).show() }
        }
        @JavascriptInterface fun compartirPdf(nombre: String, datos: String) {
            if (!nombre.matches(Regex("^FastRestaurant-[a-zA-Z0-9_-]{1,120}\\.pdf$")) ||
                datos.length > 32000000) {
                avisarErrorAlCompartir("El comprobante no se pudo compartir o es demasiado grande.")
                return
            }
            runOnUiThread {
                if (!cargado || !pantallaPermitida(web.url ?: "")) return@runOnUiThread
                try {
                    val bytes = Base64.decode(datos, Base64.DEFAULT)
                    require(bytes.size >= 5 && bytes.copyOfRange(0, 5).contentEquals("%PDF-".toByteArray()))
                    val carpeta = File(cacheDir, "comprobantes")
                    carpeta.listFiles()?.filter { System.currentTimeMillis() - it.lastModified() > 86400000L }
                        ?.forEach { it.delete() }
                    check(carpeta.isDirectory || carpeta.mkdirs())
                    val archivo = File(carpeta, nombre).apply { writeBytes(bytes) }
                    val uri = FileProvider.getUriForFile(this@VistaWebActivity, "$packageName.comprobantes", archivo)
                    val compartir = Intent(Intent.ACTION_SEND).apply {
                        type = "application/pdf"
                        putExtra(Intent.EXTRA_STREAM, uri)
                        clipData = ClipData.newRawUri(nombre, uri)
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                    startActivity(Intent.createChooser(compartir, "Compartir comprobante"))
                } catch (_: Exception) {
                    avisarErrorAlCompartir("No se pudo compartir el comprobante. Vuelve a intentarlo.")
                }
            }
        }
        @JavascriptInterface fun imprimir(html: String) {
            if (html.length > 4000000) return
            runOnUiThread {
                if (!cargado || !pantallaPermitida(web.url ?: "")) return@runOnUiThread
                AlertDialog.Builder(this@VistaWebActivity).setTitle("Imprimir reporte")
                    .setMessage("Se abrirá el diálogo de Android con papel A4 vertical. Puedes elegir Guardar como PDF o una impresora configurada en el dispositivo.")
                    .setNegativeButton("Cancelar", null)
                    .setPositiveButton("Continuar") { _, _ ->
                        impresion?.destroy()
                        val vista = WebView(this@VistaWebActivity)
                        impresion = vista
                        vista.settings.javaScriptEnabled = false
                        vista.settings.allowFileAccess = false
                        vista.webViewClient = object : WebViewClient() {
                            override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest): WebResourceResponse? {
                                if (r.url.toString().startsWith("data:")) return null
                                return WebResourceResponse("text/plain", "UTF-8", java.io.ByteArrayInputStream(ByteArray(0)))
                            }
                            override fun onPageFinished(v: WebView, url: String) {
                                val manager = getSystemService(PRINT_SERVICE) as android.print.PrintManager
                                manager.print("FastRestaurant-Inventario", v.createPrintDocumentAdapter("FastRestaurant-Inventario"),
                                    android.print.PrintAttributes.Builder().setMediaSize(android.print.PrintAttributes.MediaSize.ISO_A4.asPortrait()).build())
                            }
                        }
                        vista.loadDataWithBaseURL(origen, html, "text/html", "UTF-8", null)
                    }.show()
            }
        }
    }
    @Suppress("DEPRECATION")
    private fun abrirSelectorAdjunto(galeria: Boolean) {
        val intent = if (galeria && Build.VERSION.SDK_INT >= 33) {
            Intent(MediaStore.ACTION_PICK_IMAGES).apply { type = "image/*" }
        } else if (galeria) {
            Intent(Intent.ACTION_GET_CONTENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "image/*"
            }
        } else {
            Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "*/*"
                putExtra(Intent.EXTRA_MIME_TYPES, arrayOf(
                    "application/pdf", "image/jpeg", "image/png", "image/heic", "image/heif"
                ))
            }
        }
        try {
            startActivityForResult(intent, 7302)
        } catch (_: android.content.ActivityNotFoundException) {
            entregarAdjunto(null)
            Toast.makeText(this, "No se pudo abrir el selector", Toast.LENGTH_SHORT).show()
        }
    }

    private fun entregarAdjunto(uri: Uri?) {
        val pendiente = selector
        selector = null
        pendiente?.onReceiveValue(uri?.let { arrayOf(it) })
    }

    @Deprecated("Activity results compatible con Android anterior")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 7302) entregarAdjunto(data?.data?.takeIf { resultCode == RESULT_OK })
        if (requestCode == 7303) {
            val bytes = pendiente; pendiente = null
            if (resultCode == RESULT_OK && data?.data != null && bytes != null) {
                try { contentResolver.openOutputStream(data.data!!)?.use { it.write(bytes) } ?: throw java.io.IOException()
                    Toast.makeText(this, "Archivo guardado", Toast.LENGTH_SHORT).show()
                } catch (_: Exception) { mostrarError("No se pudo guardar el archivo en el destino seleccionado.") }
            }
        }
    }
    override fun onDestroy() {
        entregarAdjunto(null); pendiente = null
        impresion?.destroy(); impresion = null
        if (::web.isInitialized) { web.removeJavascriptInterface("FastRestaurantAndroid"); web.stopLoading(); web.destroy() }
        if (::origen.isInitialized) CookieManager.getInstance().setCookie(origen, "fr_session=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax")
        super.onDestroy()
    }
}
