package com.example.mobile

import android.content.Intent
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    private var inventarioResultado: MethodChannel.Result? = null
    @Deprecated("Android activity result compatible con FlutterActivity")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 7301) {
            inventarioResultado?.success(null)
            inventarioResultado = null
        }
    }
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "fastrestaurant/inventario")
            .setMethodCallHandler { call, result ->
                if (call.method != "abrir") { result.notImplemented(); return@setMethodCallHandler }
                val origen = call.argument<String>("origen") ?: ""
                val ruta = call.argument<String>("ruta") ?: ""
                val cookie = call.argument<String>("cookie") ?: ""
                if (inventarioResultado != null || !InventarioActivity.configuracionValida(origen, ruta, cookie)) {
                    result.error("INVALID_CONFIG", "No se pudo abrir inventario", null)
                    return@setMethodCallHandler
                }
                inventarioResultado = result
                @Suppress("DEPRECATION")
                startActivityForResult(Intent(this, InventarioActivity::class.java)
                    .putExtra("origen", origen).putExtra("ruta", ruta)
                    .putExtra("cookie", cookie).putExtra("oscuro", call.argument<Boolean>("oscuro") ?: true), 7301)
            }
        val sesionSegura by lazy { SesionSegura(applicationContext) }
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "fastrestaurant/sesion")
            .setMethodCallHandler { call, result ->
                val origen = call.argument<String>("origen")
                if (origen.isNullOrBlank()) {
                    result.error("INVALID_ORIGIN", "Origen de sesión inválido", null)
                    return@setMethodCallHandler
                }
                try {
                    when (call.method) {
                        "leer" -> result.success(sesionSegura.leer(origen))
                        "guardar" -> {
                            sesionSegura.guardar(origen, requireNotNull(call.argument<String>("cookie")))
                            result.success(null)
                        }
                        "borrar" -> {
                            sesionSegura.borrar(origen)
                            result.success(null)
                        }
                        else -> result.notImplemented()
                    }
                } catch (_: Exception) {
                    result.error("SESSION_STORAGE", "Almacenamiento de sesión no disponible", null)
                }
            }
        val preferencias = getSharedPreferences("fastrestaurant_preferencias", MODE_PRIVATE)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "fastrestaurant/preferencias")
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "leerUsuario" -> result.success(preferencias.getString("usuario_recordado", null))
                    "guardarUsuario", "borrarUsuario" -> {
                        val editor = preferencias.edit()
                        if (call.method == "guardarUsuario") {
                            val usuario = (call.arguments as? String)?.trim()
                            if (usuario == null || usuario.length > 254) {
                                result.error("INVALID_USER", "Usuario no válido", null)
                                return@setMethodCallHandler
                            }
                            editor.putString("usuario_recordado", usuario)
                        } else editor.remove("usuario_recordado")
                        if (editor.commit()) result.success(null)
                        else result.error("SAVE_FAILED", "No se pudo guardar la preferencia", null)
                    }
                    else -> result.notImplemented()
                }
            }
    }
}
