export function notificationPopoverPlacement(rectangulo, areaVisible) {
  const { left: izquierda = 0, top: arriba = 0, width: ancho, height: alto } = areaVisible
  const anchoPanel = Math.min(420, Math.max(0, ancho - 24))
  const bordeSuperiorPanel = rectangulo.bottom

  // Alinea el panel con el icono y limita su posición a los bordes visibles.
  const izquierdaMinima = izquierda + 12
  const izquierdaMaxima = izquierda + ancho - anchoPanel - 12
  const izquierdaPreferida = rectangulo.right - anchoPanel
  const izquierdaPanel = Math.max(izquierdaMinima, Math.min(izquierdaPreferida, izquierdaMaxima))
  const espacioInferior = Math.max(0, arriba + alto - bordeSuperiorPanel - 12)

  return {
    left: `${izquierdaPanel}px`,
    top: `${bordeSuperiorPanel}px`,
    width: `${anchoPanel}px`,
    maxHeight: `${Math.min(540, espacioInferior)}px`,
  }
}
