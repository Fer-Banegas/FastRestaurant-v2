import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/aplicacion.dart';
import 'package:mobile/compartido/preferencias/usuario_recordado.dart';

void main() {
  testWidgets('Recupera solo usuario y desmarcar lo borra', (tester) async {
    String? guardado = 'usuario.prueba';
    final llamadas = <MethodCall>[];
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      UsuarioRecordado.canal,
      (call) async {
        llamadas.add(call);
        switch (call.method) {
          case 'leerUsuario':
            return guardado;
          case 'guardarUsuario':
            guardado = call.arguments as String;
            return null;
          case 'borrarUsuario':
            guardado = null;
            return null;
        }
        return null;
      },
    );
    addTearDown(
      () => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        UsuarioRecordado.canal,
        null,
      ),
    );
    await tester.pumpWidget(const Aplicacion());
    await tester.pumpAndSettle();
    expect(
      tester
          .widget<TextFormField>(find.byType(TextFormField).first)
          .controller!
          .text,
      'usuario.prueba',
    );
    expect(
      tester
          .widget<TextFormField>(find.byType(TextFormField).last)
          .controller!
          .text,
      isEmpty,
    );
    await tester.ensureVisible(find.text('Recordar usuario'));
    await tester.tap(find.text('Recordar usuario'));
    await tester.pumpAndSettle();
    expect(guardado, isNull);
    await tester.tap(find.text('Recordar usuario'));
    await tester.pumpAndSettle();
    expect(guardado, 'usuario.prueba');
    expect(
      llamadas
          .where((c) => c.method == 'guardarUsuario')
          .every((c) => c.arguments == 'usuario.prueba'),
      isTrue,
    );
  });
}
