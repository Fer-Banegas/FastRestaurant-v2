<script setup>
defineProps({ canDeclarePaid: Boolean })
const paymentStatus = defineModel({ type: String, default: 'pending' })
</script>

<template>
  <section class="flow-card payment-preview" aria-labelledby="payment-preview-title">
    <header class="flow-card-heading">
      <IconoAplicacion name="money" />
      <div>
        <h2 id="payment-preview-title">Estado de pago del pedido</h2>
        <p id="order-payment-required">Confirma que el cliente ya pagó antes de enviar el pedido a cocina.</p>
      </div>
    </header>
    <div class="payment-preview-options" role="group" aria-labelledby="payment-preview-title">
      <div class="payment-pending">
        <label>
          <input v-model="paymentStatus" type="radio" name="external-payment-status" value="pending" disabled>
          <span><strong>Pendiente de cobro</strong><small>Delivery y Pickup requieren pago previo.</small></span>
        </label>
      </div>
      <div :class="{ 'payment-unavailable': !canDeclarePaid }">
        <label>
          <input v-model="paymentStatus" type="radio" name="external-payment-status" value="paid" :disabled="!canDeclarePaid">
          <span><strong>Pagado por el cliente</strong><small>{{ canDeclarePaid ? 'Declara que ya recibiste el pago. Esta opción no registra un cobro en Caja.' : 'Requiere autorización de Caja.' }}</small></span>
        </label>
      </div>
    </div>
  </section>
</template>

<style scoped>
.payment-preview-options > div {
  padding: 0;
}
.payment-preview-options label {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 44px;
  padding: 14px 16px;
  cursor: pointer;
}
.payment-preview-options input {
  flex: none;
  accent-color: #c91930;
}
.payment-preview-options small {
  display: block;
  margin-top: 4px;
  font-size: .75rem;
  color: var(--text-secondary, #64748e);
}
.payment-preview-options > div:has(input:checked) {
  border-color: #c91930;
}
.payment-preview-options label:has(input:disabled) {
  cursor: not-allowed;
}
</style>
