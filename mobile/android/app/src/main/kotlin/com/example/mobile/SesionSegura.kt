package com.example.mobile

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import java.io.File
import java.security.KeyStore
import java.security.MessageDigest
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

internal class SesionSegura(private val context: Context) {
    private val alias = "fastrestaurant.sesion"
    private val almacen = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

    private fun archivo(origen: String): AtomicFile {
        val huella = MessageDigest.getInstance("SHA-256")
            .digest(origen.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
        return AtomicFile(File(context.noBackupFilesDir, "sesion-$huella"))
    }

    fun leer(origen: String): String? {
        val archivo = archivo(origen)
        val datos = try {
            archivo.readFully()
        } catch (_: java.io.FileNotFoundException) {
            return null
        }
        val clave = almacen.getKey(alias, null) as? SecretKey ?: return null
        val cifrado = Cipher.getInstance("AES/GCM/NoPadding")
        cifrado.init(Cipher.DECRYPT_MODE, clave, GCMParameterSpec(128, datos, 0, 12))
        cifrado.updateAAD(origen.toByteArray(Charsets.UTF_8))
        return cifrado.doFinal(datos, 12, datos.size - 12).toString(Charsets.UTF_8)
    }

    fun guardar(origen: String, cookie: String) {
        val clave = almacen.getKey(alias, null) as? SecretKey
            ?: KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
                init(
                    KeyGenParameterSpec.Builder(
                        alias,
                        KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
                    )
                        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                        .build()
                )
                generateKey()
            }
        val cifrado = Cipher.getInstance("AES/GCM/NoPadding")
        cifrado.init(Cipher.ENCRYPT_MODE, clave)
        cifrado.updateAAD(origen.toByteArray(Charsets.UTF_8))
        val datos = cifrado.iv + cifrado.doFinal(cookie.toByteArray(Charsets.UTF_8))
        val archivo = archivo(origen)
        val salida = archivo.startWrite()
        try {
            salida.write(datos)
            archivo.finishWrite(salida)
        } catch (error: Exception) {
            archivo.failWrite(salida)
            throw error
        }
    }

    fun borrar(origen: String) = archivo(origen).delete()
}
