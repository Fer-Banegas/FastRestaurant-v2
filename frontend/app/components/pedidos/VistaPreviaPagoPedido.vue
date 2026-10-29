<template>
  <section class="flow-card payment-preview" aria-labelledby="payment-preview-title">
    <header class="flow-card-heading"><IconoAplicacion name="money" /><div><h2 id="payment-preview-title">Estado de pago del pedido</h2><p>Los pagos se registrarán mediante el flujo de caja.</p></div></header>
    <div class="payment-preview-options"><div class="payment-pending"><IconoAplicacion name="clock" /><div><strong>Pendiente de cobro</strong><p>No hay un pago registrado para esta vista previa.</p></div></div><div class="payment-unavailable"><IconoAplicacion name="lock" /><div><strong>Pagado por el cliente</strong><p>Se habilitará con un pago confirmado. No puede marcarse manualmente.</p></div></div></div>
  </section>
</template>
