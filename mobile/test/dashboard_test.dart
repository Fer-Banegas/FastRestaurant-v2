import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/compartido/conexion/cliente_api.dart';
import 'package:mobile/modulos/inicio/pantallas/pantalla_dashboard.dart';

Map<String, dynamic> sesion(bool finanzas) => {
  'usuario': {'nombre': 'Usuario de prueba'},
  'empresa': 'Restaurante de pruebas',
  'sucursal': {'nombre': 'Sucursal de prueba'},
  'moneda': 'HNL',
  'permisos': [
    'dashboard.ver',
    'pedidos.ver_propios',
    if (finanzas) 'dashboard.finanzas.ver',
  ],
};

class ApiPrueba extends ClienteApi {
  ApiPrueba(this.finanzas) : super('http://localhost');
  final bool finanzas;
  @override
  Future<Map<String, dynamic>> solicitar(
    String metodo,
    String ruta, {
    Map<String, dynamic>? cuerpo,
  }) async {
    if (ruta.endsWith('/me')) return sesion(finanzas);
    return {
      'fecha': '2026-11-09',
      'stats': {'activos': 0, 'listos': 0, 'completados': 0},
      'finance': finanzas ? {'ventas': '0.00', 'promedio': null} : null,
      'orders': [],
      'total': 0,
      'alcance': 'propios',
    };
  }
}

void main() {
  testWidgets('Dashboard adaptable y finanzas solo con permiso', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.view.resetPhysicalSize);
    for (final finanzas in [true, false]) {
      for (final size in [
        const Size(320, 640),
        const Size(390, 844),
        const Size(430, 932),
        const Size(844, 390),
        const Size(768, 1024),
        const Size(1200, 800),
      ]) {
        tester.view.physicalSize = size;
        final api = ApiPrueba(finanzas);
        await tester.pumpWidget(
          MaterialApp(
            home: PantallaDashboard(
              key: UniqueKey(),
              api: api,
              sesion: sesion(finanzas),
              cambiarTema: () {},
              salir: () {},
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        expect(
          find.text('Ventas de hoy'),
          finanzas ? findsOneWidget : findsNothing,
        );
        if (finanzas && size.width == 320) {
          final primera = tester.getRect(
            find.byKey(const ValueKey('indicador-0')),
          );
          final segunda = tester.getRect(
            find.byKey(const ValueKey('indicador-1')),
          );
          final tercera = tester.getRect(
            find.byKey(const ValueKey('indicador-2')),
          );
          final cuarta = tester.getRect(
            find.byKey(const ValueKey('indicador-3')),
          );
          expect(primera.top, segunda.top);
          expect(primera.bottom, segunda.bottom);
          expect(primera.top, tercera.top);
          expect(primera.bottom, tercera.bottom);
          expect(tercera.top, cuarta.top);
          expect(tercera.bottom, cuarta.bottom);
          expect(primera.right, lessThan(segunda.left));
          expect(primera.width, closeTo(cuarta.width, 0.01));
          expect(
            tester.getRect(find.byKey(const ValueKey('indicador-3'))).right,
            lessThanOrEqualTo(size.width),
          );
          final scroll = find.byKey(const ValueKey('dashboard-scroll'));
          await tester.drag(scroll, const Offset(0, -1400));
          await tester.pumpAndSettle();
          expect(
            tester.getTopLeft(find.text('Todavía no hay pedidos')).dy,
            lessThan(size.height),
          );
          expect(
            tester.getTopLeft(find.text('Todavía no hay pedidos')).dy,
            greaterThan(0),
          );
          expect(tester.takeException(), isNull);
        }
        if (size.width == 1200) {
          expect(find.byType(ExpansionTile), findsWidgets);
          await tester.tap(find.byTooltip('Cerrar menú').first);
          await tester.pumpAndSettle();
          expect(find.byType(ExpansionTile), findsNothing);
          await tester.tap(find.byTooltip('Abrir menú'));
          await tester.pumpAndSettle();
          expect(find.byType(ExpansionTile), findsWidgets);
        }
        await tester.pumpWidget(const SizedBox());
        api.cerrar();
      }
    }
  });
}
