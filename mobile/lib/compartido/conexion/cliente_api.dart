import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';

class ErrorApi implements Exception {
  const ErrorApi(this.mensaje, {this.estado, this.datos = const {}});
  final String mensaje;
  final int? estado;
  final Map<String, dynamic> datos;
  @override
  String toString() => mensaje;
}

/// Transporte nativo con persistencia cifrada de sesión en Android.
/// No registra credenciales, no reintenta escrituras ni sigue redirecciones.
class ClienteApi {
  ClienteApi(String direccion) : base = Uri.parse(direccion) {
    if (!['http', 'https'].contains(base.scheme) ||
        base.host.isEmpty ||
        base.userInfo.isNotEmpty ||
        base.hasQuery ||
        base.hasFragment ||
        (base.path.isNotEmpty && base.path != '/')) {
      throw const ErrorApi(
        'Configura API_BASE_URL con el origen HTTP o HTTPS del servidor, sin /api.',
      );
    }
    _http.connectionTimeout = const Duration(seconds: 8);
  }
  final Uri base;
  final HttpClient _http = HttpClient();
  Cookie? _sesion;
  static const _almacen = MethodChannel('fastrestaurant/sesion');

  Future<bool> restaurarCookie() async {
    if (_sesion != null) return true;
    try {
      final guardada = await _almacen.invokeMethod<String>('leer', {
        'origen': base.origin,
      });
      if (guardada == null) return false;
      final cookie = Cookie.fromSetCookieValue(guardada);
      if (cookie.name != 'fr_session' ||
          cookie.value.isEmpty ||
          (cookie.secure && base.scheme != 'https')) {
        return false;
      }
      _sesion = cookie;
      return true;
    } on MissingPluginException {
      return false;
    } on PlatformException {
      return false;
    } on FormatException {
      return false;
    }
  }

  Future<void> _actualizarCookie(Cookie? cookie) async {
    _sesion = cookie;
    try {
      await _almacen.invokeMethod<void>(cookie == null ? 'borrar' : 'guardar', {
        'origen': base.origin,
        if (cookie != null) 'cookie': cookie.toString(),
      });
    } on MissingPluginException {
      // La sesión sigue disponible en memoria si la plataforma no ofrece el canal.
    } on PlatformException {
      // El servidor sigue siendo la autoridad sobre la sesión.
    }
  }

  Future<Map<String, dynamic>> solicitar(
    String metodo,
    String ruta, {
    Map<String, dynamic>? cuerpo,
  }) async {
    if (!ruta.startsWith('/api/') ||
        ruta.contains('..') ||
        ruta.contains('#')) {
      throw const ErrorApi('Ruta de API no válida.');
    }
    HttpClientRequest? solicitud;
    try {
      return await (() async {
        solicitud = await _http.openUrl(metodo, base.resolve(ruta));
        final request = solicitud!;
        request.followRedirects = false;
        request.headers.set(HttpHeaders.acceptHeader, 'application/json');
        request.headers.set('X-FastRestaurant-Request', '1');
        if (metodo != 'GET') request.headers.contentType = ContentType.json;
        final sesionEnviada = _sesion;
        if (sesionEnviada != null &&
            (!sesionEnviada.secure || base.scheme == 'https')) {
          request.cookies.add(sesionEnviada);
        }
        if (metodo != 'GET') {
          final contenido = utf8.encode(jsonEncode(cuerpo ?? {}));
          request.contentLength = contenido.length;
          request.add(contenido);
        }
        final response = await request.close();
        final texto = await utf8.decoder.bind(response).join();
        Map<String, dynamic> datos = {};
        if (texto.isNotEmpty) {
          try {
            datos = jsonDecode(texto) as Map<String, dynamic>;
          } catch (_) {
            throw const ErrorApi(
              'El servidor no devolvió una respuesta de API válida.',
            );
          }
        }
        if (identical(_sesion, sesionEnviada)) {
          if (response.statusCode == 401 && sesionEnviada != null) {
            await _actualizarCookie(null);
          } else {
            for (final cookie in response.cookies) {
              if (cookie.name == 'fr_session') {
                await _actualizarCookie(
                  cookie.maxAge == 0 || cookie.value.isEmpty ? null : cookie,
                );
                break;
              }
            }
          }
        }
        if (response.statusCode < 200 || response.statusCode >= 300) {
          throw ErrorApi(
            datos['message'] is String
                ? datos['message'] as String
                : 'No fue posible completar la solicitud.',
            estado: response.statusCode,
            datos: datos,
          );
        }
        return datos;
      })().timeout(const Duration(seconds: 15));
    } on TimeoutException {
      solicitud?.abort();
      throw const ErrorApi(
        'El servidor tardó demasiado. Comprueba la conexión a la red local.',
      );
    } on SocketException {
      throw const ErrorApi(
        'No se pudo conectar. Revisa el Wi-Fi, la dirección y que el servidor esté encendido.',
      );
    } on HandshakeException {
      throw const ErrorApi(
        'No se pudo verificar la conexión segura con el servidor.',
      );
    } on HttpException {
      throw const ErrorApi('Se interrumpió la comunicación con el servidor.');
    }
  }

  /// Solo para la vista nativa del mismo origen; nunca usar en URLs o logs.
  String cookieParaVistaIntegrada() {
    if (_sesion == null) {
      throw const ErrorApi('Inicia sesión nuevamente.', estado: 401);
    }
    return '${_sesion!.name}=${_sesion!.value}; Path=/; HttpOnly; SameSite=Lax${_sesion!.secure ? '; Secure' : ''}';
  }

  void cerrar() {
    _sesion = null;
    _http.close(force: true);
  }
}
