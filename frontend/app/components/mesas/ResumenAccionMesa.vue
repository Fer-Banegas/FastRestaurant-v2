<script setup>
import {tableStatusLabels} from '~/data/tablesPreview'
defineProps({table:{type:Object,required:true},people:{type:Number,default:null}})
</script>
<template>
  <div :class="['table-action-summary',table.status]"><IconoMesaPlano :number="table.id" /><div><div class="table-action-badges"><span><i class="table-state-dot" :class="table.status" />{{ tableStatusLabels[table.status] }}</span><span v-if="table.elapsed"><IconoAplicacion name="clock" />{{ table.elapsed }}</span><span v-else-if="table.reservation"><IconoAplicacion name="calendar" />{{ table.reservation }}</span></div><p v-if="people"><IconoAplicacion name="users" />{{ people }} {{ people===1?'persona':'personas' }}<small>Dato de vista previa</small></p></div></div>
</template>
