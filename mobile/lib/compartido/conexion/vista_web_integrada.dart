import 'package:flutter/services.dart';
import 'cliente_api.dart';

/// Android reutiliza el módulo web completo del servidor LAN.
/// El canal nativo no recibe credenciales PostgreSQL ni contraseñas.
class VistaWebIntegrada {
  static const canal = MethodChannel('fastrestaurant/vista_web');
  static const rutasInventario = {
    '/inventario',
    '/inventario/insumos',
    '/inventario/proveedores',
  };

  static const rutasPedidos = {'/pedidos/nuevo', '/mesas'};

  Future<void> abrir(
    ClienteApi api,
    String ruta, {
    required bool oscuro,
  }) async {
    final inventario = rutasInventario.contains(ruta);
    if (ruta != '/dashboard' && !inventario && !rutasPedidos.contains(ruta)) {
      throw const ErrorApi('Pantalla no válida.');
    }
    // Verificación vigente antes de transferir la sesión al visor del mismo origen.
    final sesion = await api.solicitar('GET', '/api/auth/me');
    final permisos = sesion['permisos'] as List;
    final permitido =
        ruta == '/dashboard' ||
        (inventario
            ? permisos.contains('inventario.ver')
            : permisos.contains('dashboard.ver') &&
                  (permisos.contains('pedidos.ver_propios') ||
                      permisos.contains('pedidos.ver_sucursal')));
    if (!permitido) {
      throw const ErrorApi(
        'No tienes permiso para abrir esta pantalla.',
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
        'La vista integrada está disponible primero en Android. Reinicia la app después de compilar.',
      );
    } on PlatformException {
      throw const ErrorApi(
        'No fue posible abrir la pantalla. Comprueba la dirección del servidor web.',
      );
    }
  }
}
