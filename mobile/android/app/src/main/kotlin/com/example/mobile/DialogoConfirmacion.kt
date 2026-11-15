package com.example.mobile

import android.app.Activity
import android.app.Dialog
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.view.Gravity
import android.view.Window
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** Confirmación visual de FastRestaurant sin dependencias adicionales. */
object DialogoConfirmacion {
    fun mostrar(activity: Activity, oscuro: Boolean, inventario: Boolean, confirmar: () -> Unit) {
        if (activity.isFinishing || activity.isDestroyed) return
        fun dp(value: Int) = (value * activity.resources.displayMetrics.density).toInt()
        val rojo = Color.rgb(239, 27, 37)
        val fondo = if (oscuro) Color.rgb(34, 35, 46) else Color.WHITE
        val borde = if (oscuro) Color.rgb(53, 65, 84) else Color.rgb(220, 224, 231)
        val texto = if (oscuro) Color.rgb(231, 235, 245) else Color.rgb(31, 35, 45)
        val secundario = if (oscuro) Color.rgb(180, 191, 208) else Color.rgb(86, 99, 117)
        fun superficie(color: Int, radio: Int, contorno: Boolean = false) = GradientDrawable().apply {
            setColor(color); cornerRadius = dp(radio).toFloat()
            if (contorno) setStroke(dp(1), borde)
        }
        val dialogo = Dialog(activity)
        dialogo.requestWindowFeature(Window.FEATURE_NO_TITLE)
        val panel = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(24), dp(24), dp(24), dp(24))
            background = superficie(fondo, 24, true)
        }
        panel.addView(TextView(activity).apply {
            text = "↩"; textSize = 28f; setTextColor(Color.rgb(240, 120, 131))
            gravity = Gravity.CENTER; importantForAccessibility = android.view.View.IMPORTANT_FOR_ACCESSIBILITY_NO
            background = superficie(if (oscuro) Color.rgb(63, 39, 51) else Color.rgb(255, 234, 236), 16)
        }, LinearLayout.LayoutParams(dp(52), dp(52)).apply { bottomMargin = dp(20) })
        panel.addView(TextView(activity).apply {
            text = "Volver a la aplicación"; textSize = 23f; setTextColor(texto)
            typeface = Typeface.create("sans-serif", Typeface.BOLD)
            if (android.os.Build.VERSION.SDK_INT >= 28) isAccessibilityHeading = true
        }, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(12) })
        panel.addView(TextView(activity).apply {
            text = if (inventario) "Comprueba que terminaste la operación. Los borradores de recepción conservan las mismas reglas de la web y nunca registran existencias automáticamente."
            else "Al volver se cerrará la vista previa y se perderán los cambios del carrito."
            textSize = 15f; setTextColor(secundario); setLineSpacing(dp(3).toFloat(), 1f)
        }, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(24) })
        fun boton(etiqueta: String, principal: Boolean, accion: () -> Unit) = Button(activity).apply {
            text = etiqueta; isAllCaps = false; textSize = 16f
            typeface = Typeface.create("sans-serif", Typeface.BOLD)
            setTextColor(if (principal) Color.WHITE else texto)
            minHeight = dp(52); minimumHeight = dp(52)
            setPadding(dp(16), dp(12), dp(16), dp(12))
            background = RippleDrawable(ColorStateList.valueOf(Color.argb(45, 255, 255, 255)),
                superficie(if (principal) rojo else fondo, 14, !principal), null)
            setOnClickListener { dialogo.dismiss(); accion() }
        }
        panel.addView(boton("Volver", true, confirmar), LinearLayout.LayoutParams(-1, -2))
        panel.addView(boton("Seguir aquí", false) {}, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(10) })
        val scroll = ScrollView(activity).apply { isFillViewport = false; addView(panel); clipToOutline = true; background = superficie(fondo, 24) }
        dialogo.setContentView(scroll)
        dialogo.setCanceledOnTouchOutside(false)
        dialogo.show()
        dialogo.window?.apply {
            setBackgroundDrawableResource(android.R.color.transparent)
            addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
            attributes = attributes.apply { dimAmount = .65f; gravity = Gravity.CENTER }
            val metrics = activity.resources.displayMetrics
            setLayout(minOf(metrics.widthPixels - dp(40), dp(420)), WindowManager.LayoutParams.WRAP_CONTENT)
            // Mantiene accesibles los botones en horizontal o con texto ampliado.
            decorView.post {
                val alturaMaxima = metrics.heightPixels - dp(96)
                if (decorView.height > alturaMaxima) setLayout(attributes.width, alturaMaxima)
            }
        }
    }
}
