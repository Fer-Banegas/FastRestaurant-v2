import 'dart:convert';
import 'dart:io';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/compartido/conexion/cliente_api.dart';
import 'package:mobile/modulos/autenticacion/servicio_autenticacion.dart';

void main() {
  final binding = TestWidgetsFlutterBinding.ensureInitialized();
  // Esta suite levanta su propio servidor de prueba en loopback.
  HttpOverrides.global = null;
  const canal = MethodChannel('fastrestaurant/sesion');
  test(
    'Conserva cookie, identifica solicitudes y descarta sesión expirada',
    () async {
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      final api = ClienteApi('http://127.0.0.1:${server.port}');
      addTearDown(() async {
        api.cerrar();
        await server.close(force: true);
      });
      final guardadas = <String, String>{};
      final mensajero = binding.defaultBinaryMessenger;
      mensajero.setMockMethodCallHandler(canal, (llamada) async {
        final argumentos = llamada.arguments as Map;
        final origen = argumentos['origen'] as String;
        switch (llamada.method) {
          case 'guardar':
            guardadas[origen] = argumentos['cookie'] as String;
          case 'leer':
            return guardadas[origen];
          case 'borrar':
            guardadas.remove(origen);
        }
        return null;
      });
      addTearDown(() => mensajero.setMockMethodCallHandler(canal, null));
      var consultas = 0;
      server.listen((request) async {
        expect(request.headers.value('X-FastRestaurant-Request'), '1');
        if (request.uri.path.endsWith('/login')) {
          final body = jsonDecode(await utf8.decoder.bind(request).join());
          expect(body['identifier'], 'usuario');
          request.response.cookies.add(
            Cookie('fr_session', 'sesion-prueba')..httpOnly = true,
          );
          request.response.write('{}');
        } else {
          expect(request.headers.contentType, isNull);
          consultas++;
          if (consultas <= 2) {
            expect(request.cookies.single.value, 'sesion-prueba');
          }
          if (consultas == 1) {
            request.response.write('{"usuario":{"nombre":"Prueba"}}');
          } else {
            if (consultas == 3) expect(request.cookies, isEmpty);
            request.response.statusCode = 401;
            request.response.write('{"message":"Sesión expirada"}');
          }
        }
        await request.response.close();
      });
      final auth = ServicioAutenticacion(api);
      expect(
        (await auth.iniciarSesion(' usuario ', 'clave'))['usuario']['nombre'],
        'Prueba',
      );
      api.cerrar();
      final nuevaApp = ClienteApi(api.base.origin);
      addTearDown(nuevaApp.cerrar);
      expect(await nuevaApp.restaurarCookie(), isTrue);
      final otraDireccion = ClienteApi('http://localhost:${server.port}');
      addTearDown(otraDireccion.cerrar);
      expect(await otraDireccion.restaurarCookie(), isFalse);
      final authRestaurada = ServicioAutenticacion(nuevaApp);
      await expectLater(
        authRestaurada.consultarSesion(),
        throwsA(isA<ErrorApi>().having((e) => e.estado, 'estado', 401)),
      );
      expect(guardadas, isEmpty);
      await expectLater(
        authRestaurada.consultarSesion(),
        throwsA(isA<ErrorApi>()),
      );
    },
  );

  test('Rechaza orígenes con credenciales o rutas', () {
    for (final url in [
      '',
      'ftp://servidor',
      'http://user:secret@servidor',
      'http://servidor/api',
    ]) {
      expect(() => ClienteApi(url), throwsA(isA<ErrorApi>()));
    }
  });
}
