import 'package:flutter/services.dart';
import '../../compartido/conexion/cliente_api.dart';

/// Android reutiliza el módulo web completo del servidor LAN.
/// El canal nativo no recibe credenciales PostgreSQL ni contraseñas.
class InventarioIntegrado {
  static const canal = MethodChannel('fastrestaurant/inventario');
  static const rutas = {
    '/inventario',
    '/inventario/insumos',
    '/inventario/proveedores',
  };

  Future<void> abrir(
    ClienteApi api,
    String ruta, {
    required bool oscuro,
  }) async {
    if (!rutas.contains(ruta)) {
      throw const ErrorApi('Pantalla de inventario no válida.');
    }
    // Verificación vigente antes de transferir la sesión al visor del mismo origen.
    final sesion = await api.solicitar('GET', '/api/auth/me');
    if (!(sesion['permisos'] as List).contains('inventario.ver')) {
      throw const ErrorApi(
        'No tienes permiso para consultar inventario.',
        estado: 403,
      );
    }
    final cookie = api.cookieParaVistaIntegrada();
    const web = String.fromEnvironment('WEB_BASE_URL');
    final origenWeb = web.isEmpty ? api.base : Uri.parse(web);
    // Una cookie solo se comparte con el mismo origen de la API configurada.
    // Para API separada, usar su proxy web como API_BASE_URL.
    if (origenWeb.origin != api.base.origin) {
      throw const ErrorApi(
        'Configura API_BASE_URL con el proxy web del mismo servidor que WEB_BASE_URL.',
      );
    }
    try {
      await canal.invokeMethod<void>('abrir', {
        'origen': origenWeb.origin,
        'ruta': ruta,
        'cookie': cookie,
        'oscuro': oscuro,
      });
    } on MissingPluginException {
      throw const ErrorApi(
        'El inventario integrado está disponible primero en Android. Reinicia la app después de compilar.',
      );
    } on PlatformException {
      throw const ErrorApi(
        'No fue posible abrir el inventario. Comprueba la dirección del servidor web.',
      );
    }
  }
}
