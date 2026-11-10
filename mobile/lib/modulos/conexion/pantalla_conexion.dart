import 'package:flutter/material.dart';
import '../../compartido/conexion/cliente_api.dart';
import '../autenticacion/servicio_autenticacion.dart';

/// Pantalla técnica provisional, pendiente del diseño de login del propietario.
class PantallaConexion extends StatefulWidget {
  const PantallaConexion({super.key});
  @override
  State<PantallaConexion> createState() => _PantallaConexionState();
}

class _PantallaConexionState extends State<PantallaConexion> {
  final _usuario = TextEditingController();
  final _clave = TextEditingController();
  ClienteApi? _api;
  ServicioAutenticacion? _auth;
  Map<String, dynamic>? _sesion;
  List<dynamic> _sucursales = [];
  String? _sucursal;
  String _mensaje = 'Comprueba la conexión antes de iniciar sesión.';
  bool _ocupado = false;

  @override
  void initState() {
    super.initState();
    const direccion = String.fromEnvironment('API_BASE_URL');
    try {
      _api = ClienteApi(direccion);
      _auth = ServicioAutenticacion(_api!);
    } on ErrorApi catch (e) {
      _mensaje = e.mensaje;
    }
  }

  Future<void> _ejecutar(Future<void> Function() accion) async {
    setState(() => _ocupado = true);
    try {
      await accion();
    } on ErrorApi catch (e) {
      if (!mounted) return;
      setState(() {
        _mensaje = e.mensaje;
        if (e.estado == 401) _sesion = null;
        if (e.estado == 409) {
          _sucursales = e.datos['branches'] as List<dynamic>? ?? [];
        }
      });
    } catch (_) {
      if (mounted) {
        setState(() => _mensaje = 'No fue posible completar la comprobación.');
      }
    } finally {
      if (mounted) setState(() => _ocupado = false);
    }
  }

  Future<void> _comprobar() => _ejecutar(() async {
    try {
      final datos = await _auth!.consultarSesion();
      if (mounted) {
        setState(() {
          _sesion = datos;
          _mensaje = 'Sesión verificada con el servidor.';
        });
      }
    } on ErrorApi catch (e) {
      if (e.estado != 401) rethrow;
      if (mounted) {
        setState(() {
          _sesion = null;
          _mensaje =
              'API disponible. Inicia sesión para comprobar el acceso a tus datos.';
        });
      }
    }
  });

  Future<void> _entrar() => _ejecutar(() async {
    final datos = await _auth!.iniciarSesion(
      _usuario.text,
      _clave.text,
      sucursalId: _sucursal,
    );
    _clave.clear();
    if (mounted) {
      setState(() {
        _sesion = datos;
        _sucursales = [];
        _sucursal = null;
        _mensaje = 'Sesión iniciada y verificada con el backend.';
      });
    }
  });

  @override
  void dispose() {
    _usuario.dispose();
    _clave.dispose();
    _api?.cerrar();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final disponible = !_ocupado && _auth != null;
    return Scaffold(
      appBar: AppBar(title: const Text('FastRestaurant')),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: ListView(
              padding: const EdgeInsets.all(24),
              shrinkWrap: true,
              children: [
                Text(
                  'Conexión al sistema',
                  style: Theme.of(context).textTheme.headlineSmall,
                ),
                const SizedBox(height: 8),
                const Text(
                  'Comprobación técnica provisional. Usa las cuentas existentes del sistema.',
                ),
                const SizedBox(height: 16),
                Semantics(liveRegion: true, child: Text(_mensaje)),
                if (_ocupado) const LinearProgressIndicator(),
                const SizedBox(height: 16),
                OutlinedButton(
                  onPressed: disponible ? _comprobar : null,
                  child: const Text('Comprobar conexión y sesión'),
                ),
                if (_sesion == null) ...[
                  TextField(
                    controller: _usuario,
                    enabled: !_ocupado,
                    autocorrect: false,
                    decoration: const InputDecoration(
                      labelText: 'Usuario o correo',
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _clave,
                    enabled: !_ocupado,
                    obscureText: true,
                    autocorrect: false,
                    enableSuggestions: false,
                    decoration: const InputDecoration(labelText: 'Contraseña'),
                  ),
                  if (_sucursales.isNotEmpty)
                    DropdownButtonFormField<String>(
                      initialValue: _sucursal,
                      decoration: const InputDecoration(labelText: 'Sucursal'),
                      items: _sucursales
                          .map(
                            (s) => DropdownMenuItem(
                              value: s['id'] as String,
                              child: Text(s['nombre'] as String),
                            ),
                          )
                          .toList(),
                      onChanged: _ocupado
                          ? null
                          : (v) => setState(() => _sucursal = v),
                    ),
                  const SizedBox(height: 20),
                  FilledButton(
                    onPressed: disponible ? _entrar : null,
                    child: const Text('Iniciar sesión de prueba'),
                  ),
                ] else ...[
                  Text('Usuario: ${_sesion!['usuario']['nombre']}'),
                  Text('Sucursal: ${_sesion!['sucursal']['nombre']}'),
                  const SizedBox(height: 12),
                  const Text(
                    'Conexión autenticada. Las pantallas del sistema se incorporarán en las siguientes entregas.',
                  ),
                  TextButton(
                    onPressed: disponible
                        ? () => _ejecutar(() async {
                            await _auth!.cerrarSesion();
                            if (mounted) {
                              setState(() {
                                _sesion = null;
                                _mensaje = 'Sesión cerrada en el servidor.';
                              });
                            }
                          })
                        : null,
                    child: const Text('Cerrar sesión'),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
