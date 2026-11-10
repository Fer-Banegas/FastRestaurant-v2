import '../../compartido/conexion/cliente_api.dart';

class ServicioAutenticacion {
  ServicioAutenticacion(this.api);
  final ClienteApi api;

  Future<Map<String, dynamic>> iniciarSesion(
    String usuario,
    String clave, {
    String? sucursalId,
  }) async {
    await api.solicitar(
      'POST',
      '/api/auth/login',
      cuerpo: {
        'identifier': usuario.trim(),
        'password': clave,
        'branchId': ?sucursalId,
      },
    );
    return consultarSesion();
  }

  Future<Map<String, dynamic>> consultarSesion() =>
      api.solicitar('GET', '/api/auth/me');
  Future<void> cerrarSesion() async {
    await api.solicitar('POST', '/api/auth/logout');
  }
}
