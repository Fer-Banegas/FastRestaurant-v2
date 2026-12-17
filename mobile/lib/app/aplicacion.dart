import 'package:flutter/material.dart';
import 'dart:ui' show PointerDeviceKind;
import '../modulos/autenticacion/pantallas/pantalla_login.dart';

class Aplicacion extends StatefulWidget {
  const Aplicacion({super.key});
  @override
  State<Aplicacion> createState() => _AplicacionState();
}

class _AplicacionState extends State<Aplicacion> {
  bool _oscuro = true;
  ThemeData _crearTema(Brightness brillo) {
    final esquema = ColorScheme.fromSeed(
      seedColor: const Color(0xffed1c24),
      brightness: brillo,
    );
    final colorBorde = brillo == Brightness.dark
        ? const Color(0xff555c6e)
        : const Color(0xffa6adba);
    return ThemeData(
      useMaterial3: true,
      colorScheme: esquema,
      inputDecorationTheme: InputDecorationTheme(
        filled: false,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 16,
          vertical: 18,
        ),
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(14)),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: BorderSide(color: colorBorde),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: Color(0xfff07883), width: 2),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: const Color(0xffef1b25),
          foregroundColor: Colors.white,
          minimumSize: const Size(double.infinity, 56),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => MaterialApp(
    scrollBehavior: const MaterialScrollBehavior().copyWith(
      dragDevices: {
        PointerDeviceKind.touch,
        PointerDeviceKind.mouse,
        PointerDeviceKind.trackpad,
        PointerDeviceKind.stylus,
      },
    ),
    title: 'FastRestaurant',
    debugShowCheckedModeBanner: false,
    theme: _crearTema(Brightness.light),
    darkTheme: _crearTema(Brightness.dark),
    themeMode: _oscuro ? ThemeMode.dark : ThemeMode.light,
    home: PantallaLogin(cambiarTema: () => setState(() => _oscuro = !_oscuro)),
  );
}
