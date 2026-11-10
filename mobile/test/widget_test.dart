import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/aplicacion.dart';

void main() {
  testWidgets('Login adaptable al ancho, orientación y teclado', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.view.resetViewInsets);
    for (final size in [
      const Size(320, 640),
      const Size(390, 844),
      const Size(844, 390),
      const Size(768, 1024),
      const Size(1200, 800),
    ]) {
      tester.view.physicalSize = size;
      await tester.pumpWidget(const Aplicacion());
      await tester.pumpAndSettle();
      expect(find.text('Bienvenido de nuevo'), findsOneWidget);
      expect(tester.takeException(), isNull);
    }
    tester.view.physicalSize = const Size(390, 844);
    tester.view.viewInsets = const FakeViewPadding(bottom: 300);
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Iniciar sesión'));
    expect(tester.takeException(), isNull);
  });
  testWidgets('Permite mostrar contraseña y cambiar tema', (tester) async {
    await tester.pumpWidget(const Aplicacion());
    expect(
      tester.widget<TextFormField>(find.byType(TextFormField).last),
      isNotNull,
    );
    await tester.tap(find.byTooltip('Mostrar contraseña'));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Ocultar contraseña'), findsOneWidget);
    await tester.tap(find.byTooltip('Activar modo claro'));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Activar modo oscuro'), findsOneWidget);
  });
}
