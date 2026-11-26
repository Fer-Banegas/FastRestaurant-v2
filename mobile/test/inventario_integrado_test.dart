import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/compartido/conexion/cliente_api.dart';
import 'package:mobile/compartido/conexion/vista_web_integrada.dart';

class ApiInventarioPrueba extends ClienteApi {
  ApiInventarioPrueba(this.permitido) : super('http://servidor:3000');
  final bool permitido;
  @override
  Future<Map<String, dynamic>> solicitar(
    String metodo,
    String ruta, {
    Map<String, dynamic>? cuerpo,
  }) async => {
    'permisos': permitido ? ['inventario.ver'] : [],
  };
  @override
  String cookieParaVistaIntegrada() => 'cookie-de-prueba';
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test('Verifica permiso vigente y limita las rutas de entrada', () async {
    final denegada = ApiInventarioPrueba(false);
    final permitida = ApiInventarioPrueba(true);
    addTearDown(denegada.cerrar);
    addTearDown(permitida.cerrar);
    await expectLater(
      VistaWebIntegrada().abrir(denegada, '/inventario', oscuro: true),
      throwsA(isA<ErrorApi>().having((e) => e.estado, 'estado', 403)),
    );
    await expectLater(
      VistaWebIntegrada().abrir(
        permitida,
        'https://otro-servidor',
        oscuro: true,
      ),
      throwsA(isA<ErrorApi>()),
    );
    MethodCall? llamada;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(VistaWebIntegrada.canal, (call) async {
          llamada = call;
          return null;
        });
    addTearDown(
      () => TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(VistaWebIntegrada.canal, null),
    );
    await VistaWebIntegrada().abrir(
      permitida,
      '/inventario/insumos',
      oscuro: true,
    );
    expect(llamada?.method, 'abrir');
    expect(llamada?.arguments['origen'], 'http://servidor:3000');
    expect(llamada?.arguments['ruta'], '/inventario/insumos');
    await VistaWebIntegrada().abrir(denegada, '/dashboard', oscuro: true);
    expect(llamada?.arguments['ruta'], '/dashboard');
  });
}
