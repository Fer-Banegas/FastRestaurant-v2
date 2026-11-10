import 'package:flutter/services.dart';

/// Preferencia privada del dispositivo. Nunca recibe contraseña ni sesión.
class UsuarioRecordado {
  static const canal = MethodChannel('fastrestaurant/preferencias');
  Future<String?> leer() => canal.invokeMethod<String>('leerUsuario');
  Future<void> guardar(String usuario) =>
      canal.invokeMethod<void>('guardarUsuario', usuario.trim());
  Future<void> borrar() => canal.invokeMethod<void>('borrarUsuario');
}
