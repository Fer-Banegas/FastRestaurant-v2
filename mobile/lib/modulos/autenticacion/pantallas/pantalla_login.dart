import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import '../../../compartido/preferencias/usuario_recordado.dart';
import '../../../compartido/conexion/cliente_api.dart';
import '../../../compartido/conexion/vista_web_integrada.dart';
import '../../../compartido/componentes/logotipo.dart';
import '../servicio_autenticacion.dart';
import '../../inicio/pantallas/pantalla_dashboard.dart';

/// Acceso móvil conectado a la autenticación compartida con la web.
class PantallaLogin extends StatefulWidget {
  const PantallaLogin({super.key, required this.cambiarTema});
  final VoidCallback cambiarTema;
  @override
  State<PantallaLogin> createState() => _PantallaLoginState();
}

class _PantallaLoginState extends State<PantallaLogin> {
  final _usuario = TextEditingController();
  final _clave = TextEditingController();
  ClienteApi? _api;
  ServicioAutenticacion? _auth;
  Map<String, dynamic>? _sesion;
  List<dynamic> _sucursales = [];
  String? _sucursal;
  String _mensaje = '';
  final _formulario = GlobalKey<FormState>();
  bool _visible = false;
  bool _ocupado = false;
  bool _aperturaAutomaticaPendiente = false;
  bool _reintentarSesion = false;
  bool _recordar = false;
  bool _preferenciasListas = false;
  final _preferencias = UsuarioRecordado();
  bool get _usaNavegacionWeb =>
      !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  void _abrirInicioAlAutenticar() {
    if (!_usaNavegacionWeb) return;
    setState(() => _aperturaAutomaticaPendiente = true);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && !_ocupado && _sesion != null) _abrirInicio();
    });
  }

  Future<void> _abrirInicio() => _ejecutar(() async {
    setState(() {
      _aperturaAutomaticaPendiente = false;
      _mensaje = '';
    });
    await VistaWebIntegrada().abrir(
      _api!,
      '/dashboard',
      oscuro: Theme.of(context).brightness == Brightness.dark,
    );
    if (mounted) await _auth!.consultarSesion();
  });

  Future<void> _cargarUsuario() async {
    try {
      final usuario = await _preferencias.leer();
      if (mounted &&
          _usuario.text.isEmpty &&
          usuario != null &&
          usuario.isNotEmpty) {
        setState(() {
          _usuario.text = usuario;
          _recordar = true;
        });
      }
    } catch (_) {
      /* El acceso sigue disponible sin almacenamiento nativo. */
    } finally {
      if (mounted) setState(() => _preferenciasListas = true);
    }
  }

  Future<void> _guardarPreferencia() async {
    try {
      if (_recordar) {
        await _preferencias.guardar(_usuario.text);
      } else {
        await _preferencias.borrar();
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => _mensaje =
              'No se pudo guardar la preferencia de usuario en este dispositivo.',
        );
      }
    }
  }

  @override
  void initState() {
    super.initState();
    _cargarUsuario();
    const direccion = String.fromEnvironment('API_BASE_URL');
    try {
      _api = ClienteApi(direccion);
      _auth = ServicioAutenticacion(_api!);
      _restaurarSesion();
    } on ErrorApi catch (e) {
      _mensaje = e.mensaje;
    }
  }

  Future<void> _restaurarSesion() async {
    setState(() {
      _ocupado = true;
      _reintentarSesion = false;
      _mensaje = '';
    });
    try {
      if (!await _api!.restaurarCookie() || !mounted) return;
      final datos = await _auth!.consultarSesion();
      if (mounted) {
        setState(() => _sesion = datos);
        _abrirInicioAlAutenticar();
      }
    } on ErrorApi catch (error) {
      if (!mounted || error.estado == 401) return;
      setState(() {
        _mensaje = error.mensaje;
        _reintentarSesion = true;
      });
    } finally {
      if (mounted) setState(() => _ocupado = false);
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

  Future<void> _entrar() async {
    if (_ocupado || _auth == null || !_formulario.currentState!.validate()) {
      return;
    }
    FocusScope.of(context).unfocus();
    setState(() => _mensaje = "");
    await _ejecutar(() async {
      final datos = await _auth!.iniciarSesion(
        _usuario.text,
        _clave.text,
        sucursalId: _sucursal,
      );
      await _guardarPreferencia();
      _clave.clear();
      if (mounted) {
        setState(() {
          _sesion = datos;
          _sucursales = [];
          _sucursal = null;
          _mensaje = 'Sesión iniciada correctamente.';
        });
        _abrirInicioAlAutenticar();
      }
    });
  }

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
    final oscuro = Theme.of(context).brightness == Brightness.dark;
    final fondo = oscuro ? const Color(0xff272832) : const Color(0xfff5f5f7);
    final tarjeta = oscuro ? const Color(0xff22232d) : Colors.white;
    if (_usaNavegacionWeb && (_ocupado || _aperturaAutomaticaPendiente)) {
      return Scaffold(
        backgroundColor: fondo,
        body: const SafeArea(
          child: Center(
            child: Padding(
              padding: EdgeInsets.symmetric(horizontal: 32),
              child: SizedBox(
                width: 280,
                child: LinearProgressIndicator(
                  semanticsLabel: 'Cargando sesión',
                ),
              ),
            ),
          ),
        ),
      );
    }
    if (_sesion != null && _usaNavegacionWeb) {
      return Scaffold(
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Logotipo(),
                  if (_mensaje.isNotEmpty) Text(_mensaje),
                  FilledButton(
                    onPressed: _abrirInicio,
                    child: const Text('Abrir FastRestaurant'),
                  ),
                  TextButton(
                    onPressed: _ocupado
                        ? null
                        : () => _ejecutar(() async {
                            await _auth!.cerrarSesion();
                            if (mounted) {
                              setState(() {
                                _sesion = null;
                                _mensaje = '';
                              });
                            }
                          }),
                    child: const Text('Cerrar sesión'),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
    }
    if (_sesion != null) {
      return PantallaDashboard(
        api: _api!,
        sesion: _sesion!,
        cambiarTema: widget.cambiarTema,
        salir: () => setState(() {
          _sesion = null;
          _mensaje = '';
        }),
      );
    }
    return Scaffold(
      backgroundColor: fondo,
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, espacio) {
            final formulario = Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 440),
                child: Container(
                  margin: EdgeInsets.symmetric(
                    horizontal: espacio.maxWidth < 360 ? 12 : 20,
                  ),
                  padding: EdgeInsets.all(espacio.maxWidth < 360 ? 18 : 24),
                  decoration: BoxDecoration(
                    color: tarjeta,
                    borderRadius: BorderRadius.circular(22),
                    border: Border.all(
                      color: oscuro
                          ? const Color(0xff393b48)
                          : const Color(0xffedeff4),
                    ),
                    boxShadow: const [
                      BoxShadow(
                        color: Color(0x40000000),
                        blurRadius: 36,
                        offset: Offset(0, 12),
                      ),
                    ],
                  ),
                  child: _crearFormulario(disponible),
                ),
              ),
            );
            return Stack(
              children: [
                Positioned.fill(
                  child: Image.asset(
                    'assets/imagenes/login_restaurante.webp',
                    fit: BoxFit.cover,
                  ),
                ),
                Positioned.fill(
                  child: ColoredBox(
                    color: Colors.black.withValues(alpha: oscuro ? .64 : .26),
                  ),
                ),
                Positioned.fill(
                  child: SingleChildScrollView(
                    keyboardDismissBehavior:
                        ScrollViewKeyboardDismissBehavior.onDrag,
                    child: ConstrainedBox(
                      constraints: BoxConstraints(minHeight: espacio.maxHeight),
                      child: Padding(
                        padding: const EdgeInsets.only(top: 62, bottom: 20),
                        child: formulario,
                      ),
                    ),
                  ),
                ),
                Positioned(
                  top: 8,
                  right: 16,
                  child: IconButton.filledTonal(
                    tooltip: oscuro
                        ? 'Activar modo claro'
                        : 'Activar modo oscuro',
                    onPressed: widget.cambiarTema,
                    icon: Icon(
                      oscuro
                          ? Icons.light_mode_outlined
                          : Icons.dark_mode_outlined,
                    ),
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }

  Widget _crearFormulario(bool disponible) => Form(
    key: _formulario,
    child: AutofillGroup(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Center(child: Logotipo()),
          const SizedBox(height: 20),
          Text(
            'Bienvenido de nuevo',
            textAlign: TextAlign.center,
            style: Theme.of(
              context,
            ).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 22),
          const Text(
            'Usuario o correo electrónico',
            style: TextStyle(fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 6),
          TextFormField(
            controller: _usuario,
            enabled: !_ocupado,
            autocorrect: false,
            enableSuggestions: false,
            autofillHints: const [AutofillHints.username],
            textInputAction: TextInputAction.next,
            validator: (v) => v == null || v.trim().isEmpty
                ? 'Ingresa tu usuario o correo.'
                : v.length > 254
                ? 'El usuario es demasiado largo.'
                : null,
            onChanged: (_) {
              if (_recordar) _guardarPreferencia();
              if (_sucursales.isNotEmpty) {
                setState(() {
                  _sucursales = [];
                  _sucursal = null;
                });
              }
            },
            decoration: const InputDecoration(
              contentPadding: EdgeInsets.symmetric(
                horizontal: 12,
                vertical: 13,
              ),
              hintText: 'Usuario o correo',
              prefixIcon: Icon(Icons.person_outline),
            ),
          ),
          const SizedBox(height: 14),
          const Text(
            'Contraseña',
            style: TextStyle(fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 6),
          TextFormField(
            controller: _clave,
            enabled: !_ocupado,
            obscureText: !_visible,
            autocorrect: false,
            enableSuggestions: false,
            autofillHints: const [AutofillHints.password],
            textInputAction: TextInputAction.done,
            onFieldSubmitted: (_) => _entrar(),
            validator: (v) => v == null || v.isEmpty
                ? 'Ingresa tu contraseña.'
                : v.length > 256
                ? 'La contraseña es demasiado larga.'
                : null,
            decoration: InputDecoration(
              contentPadding: const EdgeInsets.symmetric(
                horizontal: 12,
                vertical: 13,
              ),
              hintText: 'Tu contraseña',
              prefixIcon: const Icon(Icons.lock_outline),
              suffixIcon: IconButton(
                tooltip: _visible ? 'Ocultar contraseña' : 'Mostrar contraseña',
                onPressed: () => setState(() => _visible = !_visible),
                icon: Icon(
                  _visible
                      ? Icons.visibility_off_outlined
                      : Icons.visibility_outlined,
                ),
              ),
            ),
          ),
          if (_sucursales.isNotEmpty) ...[
            const SizedBox(height: 20),
            DropdownButtonFormField<String>(
              initialValue: _sucursal,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Sucursal'),
              validator: (v) => v == null ? 'Selecciona una sucursal.' : null,
              items: _sucursales
                  .map(
                    (s) => DropdownMenuItem(
                      value: s['id'] as String,
                      child: Text(s['nombre'] as String),
                    ),
                  )
                  .toList(),
              onChanged: _ocupado ? null : (v) => setState(() => _sucursal = v),
            ),
          ],
          const SizedBox(height: 8),
          CheckboxListTile(
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            title: const Text('Recordar usuario'),
            value: _recordar,
            onChanged: _ocupado || !_preferenciasListas
                ? null
                : (valor) {
                    setState(() => _recordar = valor ?? false);
                    _guardarPreferencia();
                  },
          ),
          if (_mensaje.isNotEmpty) ...[
            Semantics(
              liveRegion: true,
              child: Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Theme.of(context).colorScheme.errorContainer,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  _mensaje,
                  style: TextStyle(
                    color: Theme.of(context).colorScheme.onErrorContainer,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 16),
          ],
          const SizedBox(height: 8),
          FilledButton(
            style: FilledButton.styleFrom(
              minimumSize: const Size.fromHeight(50),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
            ),
            onPressed: disponible ? _entrar : null,
            child: _ocupado
                ? const SizedBox(
                    width: 24,
                    height: 24,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Colors.white,
                    ),
                  )
                : const Wrap(
                    alignment: WrapAlignment.center,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 8,
                    children: [
                      Text(
                        'Iniciar sesión',
                        style: TextStyle(
                          fontWeight: FontWeight.w700,
                          fontSize: 17,
                        ),
                      ),
                      Icon(Icons.arrow_forward, size: 18),
                    ],
                  ),
          ),
          if (_reintentarSesion)
            TextButton(
              onPressed: disponible ? _restaurarSesion : null,
              child: const Text('Reintentar sesión guardada'),
            ),
          Align(
            alignment: Alignment.center,
            child: TextButton(
              onPressed: _ocupado
                  ? null
                  : () => showDialog<void>(
                      context: context,
                      builder: (context) => AlertDialog(
                        title: const Text('Recuperar acceso'),
                        content: const Text(
                          'La recuperación de contraseña todavía no está disponible. Contacta al administrador del sistema.',
                        ),
                        actions: [
                          TextButton(
                            onPressed: () => Navigator.pop(context),
                            child: const Text('Entendido'),
                          ),
                        ],
                      ),
                    ),
              child: const Text('¿Olvidaste tu contraseña?'),
            ),
          ),
        ],
      ),
    ),
  );
}
