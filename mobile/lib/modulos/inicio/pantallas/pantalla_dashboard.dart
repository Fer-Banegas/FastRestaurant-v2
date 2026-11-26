import 'dart:async';
import '../../../compartido/conexion/vista_web_integrada.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../../compartido/conexion/cliente_api.dart';
import '../../../compartido/componentes/logotipo.dart';

class PantallaDashboard extends StatefulWidget {
  const PantallaDashboard({
    super.key,
    required this.api,
    required this.sesion,
    required this.cambiarTema,
    required this.salir,
  });
  final ClienteApi api;
  final Map<String, dynamic> sesion;
  final VoidCallback cambiarTema;
  final VoidCallback salir;
  @override
  State<PantallaDashboard> createState() => _PantallaDashboardState();
}

class _PantallaDashboardState extends State<PantallaDashboard>
    with WidgetsBindingObserver {
  Map<String, dynamic>? _datos;
  String? _error;
  bool _cargando = false;
  String _estado = 'todos', _tipo = 'todos', _busqueda = '';
  int _pagina = 1;
  Timer? _timer, _debounce;
  bool _visible = true;
  bool _sidebarAbierto = true;
  static const _preferencias = MethodChannel('fastrestaurant/preferencias');
  Set<String> _gruposAbiertos = {};
  bool _gruposCargados = false;
  final _buscar = TextEditingController();
  final _rolagem = ScrollController();
  bool _puede(String permiso) =>
      (widget.sesion['permisos'] as List).contains(permiso);
  bool get _finanzas => _puede('dashboard.finanzas.ver');
  static const _estados = {
    'todos': 'Todos los estados',
    'activos': 'Activos',
    'historial': 'Historial',
    'borrador': 'Borrador',
    'confirmado': 'Pendiente',
    'en_preparacion': 'En preparación',
    'listo': 'Listo',
    'servido': 'Servido',
    'finalizado': 'Finalizado',
    'cancelado': 'Cancelado',
  };
  static const _tipos = {
    'todos': 'Todos los tipos',
    'local': 'Consumo en local',
    'delivery': 'Delivery',
    'pickup': 'Para llevar',
  };
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _cargarGrupos();
    _cargar();
    _timer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (_visible) _cargar();
    });
  }

  Future<void> _cargarGrupos() async {
    try {
      final grupos = await _preferencias.invokeListMethod<String>(
        'leerGruposSidebar',
      );
      if (!mounted || _gruposCargados) return;
      setState(() {
        _gruposAbiertos = grupos?.toSet() ?? {};
        _gruposCargados = true;
      });
    } on MissingPluginException {
      // Se conserva la selección en memoria.
    } on PlatformException {
      // Se conserva la selección en memoria.
    }
  }

  Future<void> _guardarGrupo(String titulo, bool abierto) async {
    _gruposCargados = true;
    if (abierto) {
      _gruposAbiertos.add(titulo);
    } else {
      _gruposAbiertos.remove(titulo);
    }
    try {
      await _preferencias.invokeMethod<void>(
        'guardarGruposSidebar',
        _gruposAbiertos.toList(),
      );
    } on MissingPluginException {
      // Se conserva la selección en memoria.
    } on PlatformException {
      // Se conserva la selección en memoria.
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState estado) {
    _visible = estado == AppLifecycleState.resumed;
    if (_visible) _cargar();
  }

  Future<void> _cargar() async {
    if (_cargando) return;
    setState(() {
      _cargando = true;
      _error = null;
    });
    try {
      // Refresca permisos actuales antes de mostrar información del resumen.
      final sesion = await widget.api.solicitar('GET', '/api/auth/me');
      final query = Uri(
        queryParameters: {
          'status': _estado,
          'type': _tipo,
          'search': _busqueda,
          'page': '$_pagina',
        },
      ).query;
      final datos = await widget.api.solicitar('GET', '/api/dashboard?$query');
      if (mounted) {
        setState(() {
          widget.sesion
            ..clear()
            ..addAll(sesion);
          _datos = datos;
        });
      }
    } on ErrorApi catch (e) {
      if (!mounted) return;
      if (e.estado == 401) {
        widget.salir();
        return;
      }
      setState(() {
        _error = e.mensaje;
        _datos = null;
      });
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = 'No pudimos cargar el resumen. Vuelve a intentarlo.';
          _datos = null;
        });
      }
    } finally {
      if (mounted) setState(() => _cargando = false);
    }
  }

  void _filtrar({String? estado, String? tipo}) {
    setState(() {
      _estado = estado ?? _estado;
      _tipo = tipo ?? _tipo;
      _pagina = 1;
    });
    _cargar();
  }

  Future<void> _cerrarSesion() async {
    if (_cargando) return;
    setState(() => _cargando = true);
    try {
      await widget.api.solicitar('POST', '/api/auth/logout');
      if (mounted) widget.salir();
    } on ErrorApi catch (e) {
      if (mounted) setState(() => _error = e.mensaje);
    } finally {
      if (mounted) setState(() => _cargando = false);
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _timer?.cancel();
    _debounce?.cancel();
    _buscar.dispose();
    _rolagem.dispose();
    super.dispose();
  }

  String _dinero(dynamic valor) => valor == null
      ? '—'
      : '${widget.sesion['moneda'] == 'HNL' ? 'L' : widget.sesion['moneda']} ${num.tryParse('$valor')?.toStringAsFixed(2) ?? '—'}';
  Widget _tarjeta(Widget child, {double espacio = 20}) => Container(
    padding: EdgeInsets.all(espacio),
    decoration: BoxDecoration(
      color: Theme.of(context).brightness == Brightness.dark
          ? const Color(0xff22232e)
          : Colors.white,
      border: Border.all(
        color: Theme.of(context).brightness == Brightness.dark
            ? const Color(0xff354154)
            : const Color(0xffdce0e7),
      ),
      borderRadius: BorderRadius.circular(20),
    ),
    child: child,
  );
  Widget _indicador(
    String titulo,
    String valor,
    String detalle,
    IconData icono,
    Color color,
  ) => Tooltip(
    message: '$titulo\n$valor\n$detalle',
    excludeFromSemantics: true,
    child: _tarjeta(
      ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 94),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(
              height: MediaQuery.textScalerOf(context).scale(28),
              child: Row(
                children: [
                  Icon(icono, color: color, size: 13),
                  const SizedBox(width: 4),
                  Expanded(
                    child: Text(
                      titulo,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 11,
                        height: 1.2,
                        color: Theme.of(context).colorScheme.onSurfaceVariant,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 5),
            Text(
              valor,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 5),
            Text(
              detalle,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(color: color, fontSize: 11),
            ),
          ],
        ),
      ),
      espacio: 7,
    ),
  );

  Widget _filaResumen(List<Widget> tarjetas) => IntrinsicHeight(
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < tarjetas.length; i++) ...[
          if (i > 0) const SizedBox(width: 6),
          Expanded(key: ValueKey('indicador-$i'), child: tarjetas[i]),
        ],
      ],
    ),
  );

  Future<void> _abrirVistaWeb(String ruta, bool drawer) async {
    if (drawer) Navigator.pop(context);
    try {
      await VistaWebIntegrada().abrir(
        widget.api,
        ruta,
        oscuro: Theme.of(context).brightness == Brightness.dark,
      );
      if (mounted) await _cargar();
    } on ErrorApi catch (e) {
      if (!mounted) return;
      if (e.estado == 401) {
        widget.salir();
        return;
      }
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(e.mensaje)));
    }
  }

  Widget _pendiente(String titulo, IconData icono) => ListTile(
    enabled: false,
    leading: Icon(icono),
    title: Text(titulo),
    subtitle: const Text(
      'Próximamente en móvil',
      style: TextStyle(fontSize: 11),
    ),
  );
  Widget _grupo(String titulo, IconData icono, List<Widget> opciones) =>
      ExpansionTile(
        key: ValueKey((titulo, _gruposCargados)),
        initiallyExpanded: _gruposAbiertos.contains(titulo),
        onExpansionChanged: (abierto) => _guardarGrupo(titulo, abierto),
        leading: Icon(icono),
        title: Text(titulo),
        childrenPadding: const EdgeInsets.only(left: 12),
        children: opciones,
      );
  Widget _menu({bool drawer = false}) => SafeArea(
    child: ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Align(
          alignment: Alignment.centerRight,
          child: IconButton(
            tooltip: 'Cerrar menú',
            icon: const Icon(Icons.close),
            onPressed: () {
              if (drawer) {
                Navigator.pop(context);
              } else {
                setState(() => _sidebarAbierto = false);
              }
            },
          ),
        ),
        const Padding(
          padding: EdgeInsets.symmetric(vertical: 20),
          child: Logotipo(),
        ),
        Text('${widget.sesion['empresa']}', textAlign: TextAlign.center),
        const SizedBox(height: 24),
        ListTile(
          selected: _estado == 'todos',
          leading: const Icon(Icons.home_outlined),
          title: const Text('Inicio'),
          onTap: _cargando
              ? null
              : () {
                  if (drawer) Navigator.pop(context);
                  _filtrar(estado: 'todos');
                },
        ),
        if (_puede('dashboard.ver') &&
            (_puede('pedidos.ver_sucursal') ||
                _puede('pedidos.ver_propios'))) ...[
          ListTile(
            leading: const Icon(Icons.shopping_bag_outlined),
            title: const Text('Nuevo pedido'),
            onTap: () => _abrirVistaWeb('/pedidos/nuevo', drawer),
          ),
          ListTile(
            leading: const Icon(Icons.table_restaurant_outlined),
            title: const Text('Mesas'),
            onTap: () => _abrirVistaWeb('/mesas', drawer),
          ),
        ],
        if (_puede('pedidos.ver_sucursal') ||
            _puede('pedidos.ver_propios')) ...[
          _grupo('Pedidos', Icons.receipt_long_outlined, [
            ListTile(
              selected: _estado == 'activos',
              leading: const Icon(Icons.receipt_long_outlined),
              title: const Text('Pedidos activos'),
              onTap: _cargando
                  ? null
                  : () {
                      if (drawer) Navigator.pop(context);
                      _filtrar(estado: 'activos');
                    },
            ),
            ListTile(
              selected: _estado == 'historial',
              leading: const Icon(Icons.history),
              title: const Text('Historial de pedidos'),
              onTap: _cargando
                  ? null
                  : () {
                      if (drawer) Navigator.pop(context);
                      _filtrar(estado: 'historial');
                    },
            ),
          ]),
        ],
        if (_puede('inventario.ver'))
          _grupo('Inventario', Icons.inventory_2_outlined, [
            ListTile(
              leading: const Icon(Icons.inventory_2_outlined),
              title: const Text('Inventario'),
              onTap: () => _abrirVistaWeb('/inventario', drawer),
            ),
            ListTile(
              leading: const Icon(Icons.shopping_bag_outlined),
              title: const Text('Insumos'),
              onTap: () => _abrirVistaWeb('/inventario/insumos', drawer),
            ),
            ListTile(
              leading: const Icon(Icons.local_shipping_outlined),
              title: const Text('Proveedores'),
              onTap: () => _abrirVistaWeb('/inventario/proveedores', drawer),
            ),
          ]),
        _grupo('Descuentos', Icons.sell_outlined, [
          _pendiente('Otorgar descuento', Icons.sell_outlined),
        ]),
        if (_puede('dashboard.ver')) ...[
          _grupo('Reportes', Icons.bar_chart, [
            _pendiente('Reporte financiero', Icons.bar_chart),
            _pendiente('Reporte de insumos', Icons.inventory_2_outlined),
          ]),
          _pendiente('Usuarios y roles', Icons.people_outline),
          _pendiente('Configuración', Icons.settings_outlined),
        ],
        const Divider(),
        ListTile(
          leading: const Icon(Icons.circle, color: Color(0xff75cfb5), size: 12),
          title: Text('${widget.sesion['sucursal']['nombre']}'),
          subtitle: const Text('Sesión activa'),
        ),
        ListTile(
          enabled: !_cargando,
          leading: const Icon(Icons.logout),
          title: const Text('Cerrar sesión'),
          onTap: _cerrarSesion,
        ),
      ],
    ),
  );

  Widget _perfil(double ancho) {
    final usuario = widget.sesion['usuario'] as Map;
    final nombre = '${usuario['nombre']}';
    final roles = (usuario['roles'] as List? ?? []).join(' · ');
    final iniciales = nombre
        .split(' ')
        .where((v) => v.isNotEmpty)
        .take(2)
        .map((v) => v[0])
        .join()
        .toUpperCase();
    return SizedBox(
      width: ancho,
      child: PopupMenuButton<String>(
        tooltip: 'Opciones de $nombre',
        onSelected: (valor) {
          if (valor == 'salir') _cerrarSesion();
        },
        itemBuilder: (_) => [
          PopupMenuItem(enabled: false, child: Text(nombre)),
          PopupMenuItem(
            enabled: false,
            child: Text(
              roles.isEmpty ? '${widget.sesion['sucursal']['nombre']}' : roles,
            ),
          ),
          PopupMenuItem(
            enabled: false,
            child: Text('${widget.sesion['sucursal']['nombre']}'),
          ),
          const PopupMenuDivider(),
          if (_puede('dashboard.ver'))
            const PopupMenuItem(
              enabled: false,
              child: Text('Configuración · Próximamente'),
            ),
          PopupMenuItem(
            value: 'salir',
            enabled: !_cargando,
            child: const Text('Cerrar sesión'),
          ),
        ],
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
          child: Row(
            children: [
              CircleAvatar(
                radius: 16,
                child: Text(iniciales, style: const TextStyle(fontSize: 12)),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      nombre,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    Text(
                      roles.isEmpty
                          ? '${widget.sesion['sucursal']['nombre']}'
                          : roles,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 10),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final anchoPantalla = MediaQuery.sizeOf(context).width;
    final ancho = anchoPantalla >= 1000;
    final oscuro = Theme.of(context).brightness == Brightness.dark;
    final stats = _datos?['stats'] as Map?;
    return Scaffold(
      backgroundColor: oscuro
          ? const Color(0xff15161d)
          : const Color(0xfff5f5f7),
      appBar: AppBar(
        titleSpacing: 0,
        leading: ancho
            ? IconButton(
                tooltip: _sidebarAbierto ? 'Cerrar menú' : 'Abrir menú',
                icon: Icon(_sidebarAbierto ? Icons.menu_open : Icons.menu),
                onPressed: () =>
                    setState(() => _sidebarAbierto = !_sidebarAbierto),
              )
            : null,
        title: const Text(
          'Inicio',
          overflow: TextOverflow.ellipsis,
          style: TextStyle(fontWeight: FontWeight.bold),
        ),
        actions: [
          if (anchoPantalla >= 480)
            IconButton(
              tooltip: 'Actualizar',
              onPressed: _cargando ? null : _cargar,
              icon: const Icon(Icons.refresh),
            ),
          IconButton(
            tooltip: oscuro ? 'Activar modo claro' : 'Activar modo oscuro',
            onPressed: widget.cambiarTema,
            icon: Icon(
              oscuro ? Icons.light_mode_outlined : Icons.dark_mode_outlined,
            ),
          ),
          _perfil(
            anchoPantalla < 360
                ? 140
                : anchoPantalla < 600
                ? 176
                : 260,
          ),
        ],
      ),
      drawer: ancho ? null : Drawer(child: _menu(drawer: true)),
      body: Row(
        children: [
          if (ancho && _sidebarAbierto) SizedBox(width: 280, child: _menu()),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _cargar,
              child: Scrollbar(
                controller: _rolagem,
                child: ListView(
                  key: const ValueKey('dashboard-scroll'),
                  controller: _rolagem,
                  padding: EdgeInsets.fromLTRB(
                    20,
                    20,
                    20,
                    24 + MediaQuery.paddingOf(context).bottom,
                  ),
                  physics: const AlwaysScrollableScrollPhysics(),
                  children: [
                    if (_datos != null)
                      Text(
                        '${_datos!['fecha']}',
                        style: const TextStyle(color: Color(0xfff07883)),
                      ),
                    const SizedBox(height: 10),
                    Text(
                      'Hola, ${widget.sesion['usuario']['nombre'].toString().split(' ').first}',
                      style: Theme.of(context).textTheme.headlineSmall
                          ?.copyWith(fontWeight: FontWeight.bold),
                    ),
                    const SizedBox(height: 8),
                    const Text('Este es el resumen de tu restaurante hoy.'),
                    const SizedBox(height: 24),
                    if (_cargando) const LinearProgressIndicator(),
                    if (_error != null)
                      _tarjeta(
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(_error!),
                            TextButton(
                              onPressed: _cargando ? null : _cargar,
                              child: const Text('Reintentar'),
                            ),
                          ],
                        ),
                      ),
                    if (_datos != null) ...[
                      _filaResumen([
                        if (_finanzas)
                          _indicador(
                            'Ventas de hoy',
                            _dinero(_datos!['finance']?['ventas']),
                            'Principal cobrado · sin propinas',
                            Icons.payments_outlined,
                            const Color(0xfff07883),
                          ),
                        _indicador(
                          'Pedidos activos',
                          '${stats?['activos'] ?? '—'}',
                          '${stats?['listos'] ?? '—'} listos para entregar',
                          Icons.schedule,
                          const Color(0xfff6c66c),
                        ),
                        _indicador(
                          'Pedidos completados',
                          '${stats?['completados'] ?? '—'}',
                          'Pedidos de hoy finalizados',
                          Icons.check,
                          const Color(0xff75cfb5),
                        ),
                        if (_finanzas)
                          _indicador(
                            'Ticket promedio',
                            _dinero(_datos!['finance']?['promedio']),
                            'Por pago · sin propinas',
                            Icons.trending_up,
                            const Color(0xff98b2fa),
                          ),
                      ]),
                      const SizedBox(height: 20),
                      _tarjeta(
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Text(
                              _estado == 'activos'
                                  ? 'Pedidos activos'
                                  : _estado == 'historial'
                                  ? 'Historial de pedidos'
                                  : 'Pedidos recientes',
                              style: Theme.of(context).textTheme.titleLarge
                                  ?.copyWith(fontWeight: FontWeight.bold),
                            ),
                            const SizedBox(height: 6),
                            Text(
                              '${_datos!['alcance'] == 'propios' ? 'Tus pedidos' : 'Toda la sucursal'} · Últimos movimientos',
                            ),
                            Align(
                              alignment: Alignment.centerRight,
                              child: TextButton.icon(
                                onPressed: _cargando ? null : _cargar,
                                icon: const Icon(Icons.refresh),
                                label: const Text('Actualizar'),
                              ),
                            ),
                            const SizedBox(height: 12),
                            TextField(
                              controller: _buscar,
                              maxLength: 100,
                              decoration: const InputDecoration(
                                hintText: 'Buscar pedido, mesa…',
                                prefixIcon: Icon(Icons.search),
                                counterText: '',
                              ),
                              onChanged: (v) {
                                _debounce?.cancel();
                                _debounce = Timer(
                                  const Duration(milliseconds: 350),
                                  () {
                                    _busqueda = v.trim();
                                    _pagina = 1;
                                    _cargar();
                                  },
                                );
                              },
                            ),
                            const SizedBox(height: 16),
                            DropdownButtonFormField<String>(
                              initialValue: _estado,
                              key: ValueKey(_estado),
                              isExpanded: true,
                              decoration: const InputDecoration(
                                labelText: 'Estado',
                              ),
                              items: _estados.entries
                                  .map(
                                    (e) => DropdownMenuItem(
                                      value: e.key,
                                      child: Text(e.value),
                                    ),
                                  )
                                  .toList(),
                              onChanged: _cargando
                                  ? null
                                  : (v) => _filtrar(estado: v),
                            ),
                            const SizedBox(height: 16),
                            DropdownButtonFormField<String>(
                              initialValue: _tipo,
                              isExpanded: true,
                              decoration: const InputDecoration(
                                labelText: 'Tipo',
                              ),
                              items: _tipos.entries
                                  .map(
                                    (e) => DropdownMenuItem(
                                      value: e.key,
                                      child: Text(e.value),
                                    ),
                                  )
                                  .toList(),
                              onChanged: _cargando
                                  ? null
                                  : (v) => _filtrar(tipo: v),
                            ),
                            const SizedBox(height: 28),
                            if ((_datos!['orders'] as List).isEmpty)
                              Padding(
                                padding: const EdgeInsets.symmetric(
                                  vertical: 28,
                                ),
                                child: Column(
                                  children: [
                                    const Icon(
                                      Icons.receipt_long_outlined,
                                      size: 42,
                                    ),
                                    const SizedBox(height: 20),
                                    Text(
                                      _busqueda.isNotEmpty ||
                                              _estado != 'todos' ||
                                              _tipo != 'todos'
                                          ? 'No hay pedidos con estos filtros'
                                          : 'Todavía no hay pedidos',
                                      textAlign: TextAlign.center,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.bold,
                                        fontSize: 18,
                                      ),
                                    ),
                                    const SizedBox(height: 12),
                                    const Text(
                                      'Aquí aparecerán los pedidos registrados en esta sucursal según tus permisos.',
                                      textAlign: TextAlign.center,
                                    ),
                                  ],
                                ),
                              ),
                            for (final pedido in _datos!['orders'] as List) ...[
                              ListTile(
                                contentPadding: EdgeInsets.zero,
                                title: Text(
                                  '#${pedido['codigo']} · ${pedido['cliente_nombre'] ?? (pedido['mesa'] == null ? 'Sin cliente' : 'Mesa ${pedido['mesa']}')}',
                                ),
                                subtitle: Text(
                                  '${_tipos[pedido['tipo']] ?? pedido['tipo']} · ${_estados[pedido['estado']] ?? pedido['estado']}',
                                ),
                                trailing: _finanzas
                                    ? Text(_dinero(pedido['total']))
                                    : null,
                              ),
                              const Divider(),
                            ],
                            Wrap(
                              alignment: WrapAlignment.spaceBetween,
                              crossAxisAlignment: WrapCrossAlignment.center,
                              children: [
                                Text('${_datos!['total']} pedidos'),
                                Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    IconButton(
                                      tooltip: 'Página anterior',
                                      onPressed: !_cargando && _pagina > 1
                                          ? () {
                                              _pagina--;
                                              _cargar();
                                            }
                                          : null,
                                      icon: const Icon(Icons.chevron_left),
                                    ),
                                    Text('$_pagina'),
                                    IconButton(
                                      tooltip: 'Página siguiente',
                                      onPressed:
                                          !_cargando &&
                                              _pagina * 10 <
                                                  (_datos!['total'] as num)
                                          ? () {
                                              _pagina++;
                                              _cargar();
                                            }
                                          : null,
                                      icon: const Icon(Icons.chevron_right),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ],
                    const SizedBox(height: 20),
                    Text(
                      '${widget.sesion['sucursal']['nombre']} · Actualización cada 30 segundos',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
