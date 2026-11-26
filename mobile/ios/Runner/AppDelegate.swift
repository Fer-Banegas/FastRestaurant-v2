import Flutter
import UIKit

@main
@objc class AppDelegate: FlutterAppDelegate {
  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    if let controller = window?.rootViewController as? FlutterViewController {
      let canal = FlutterMethodChannel(name: "fastrestaurant/preferencias", binaryMessenger: controller.binaryMessenger)
      canal.setMethodCallHandler { call, result in
        let preferencias = UserDefaults.standard
        switch call.method {
        case "leerUsuario": result(preferencias.string(forKey: "usuario_recordado"))
        case "leerGruposSidebar": result(preferencias.stringArray(forKey: "sidebar_grupos") ?? [])
        case "guardarGruposSidebar":
          let validos = ["Pedidos", "Inventario", "Descuentos", "Reportes"]
          guard let grupos = call.arguments as? [String], grupos.count <= validos.count,
                grupos.allSatisfy({ validos.contains($0) }) else {
            result(FlutterError(code: "INVALID_SIDEBAR_GROUPS", message: "Grupos de menú no válidos", details: nil)); return
          }
          preferencias.set(grupos, forKey: "sidebar_grupos")
          result(nil)
        case "guardarUsuario":
          guard let usuario = call.arguments as? String, usuario.count <= 254 else {
            result(FlutterError(code: "INVALID_USER", message: "Usuario no válido", details: nil)); return
          }
          preferencias.set(usuario.trimmingCharacters(in: .whitespacesAndNewlines), forKey: "usuario_recordado")
          result(nil)
        case "borrarUsuario": preferencias.removeObject(forKey: "usuario_recordado"); result(nil)
        default: result(FlutterMethodNotImplemented)
        }
      }
    }
    GeneratedPluginRegistrant.register(with: self)
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }
}
