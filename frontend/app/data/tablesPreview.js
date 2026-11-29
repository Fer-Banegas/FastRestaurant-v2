// Distribución ilustrativa del prototipo de Mesas; no describe ocupación real.
/* Este archivo reúne el funcionamiento de tables vista previa. */
export const tablesPreview = [
  {id:1,name:'Mesa 1',people:0,capacity:4,status:'available'},
  {id:2,name:'Mesa 2',people:4,capacity:4,status:'occupied',elapsedSeconds:1695},
  {id:3,name:'Mesa 3',people:0,capacity:4,status:'available'},
  {id:4,name:'Mesa 4',people:2,capacity:4,status:'reserved',reservation:'07:00 p. m.',reservationMinute:1140},
  {id:5,name:'Mesa 5',people:0,capacity:4,status:'available'},
  {id:6,name:'Mesa 6',people:2,capacity:4,status:'occupied',elapsedSeconds:4329},
  {id:7,name:'Mesa 7',people:6,capacity:6,status:'reserved',reservation:'06:30 p. m.',reservationMinute:1110},
  {id:8,name:'Mesa 8',people:0,capacity:4,status:'available'},
]
/* Define las opciones de mesa, estado que se usan en esta sección. */
export const tableStatusLabels={available:'Disponible',occupied:'Ocupada',reserved:'Reservada'}

export function previewTablesAt(localMinute, elapsedSeconds = 0) {
  const [hour, minute] = localMinute.slice(-5).split(':').map(Number)
  const minuteOfDay = hour * 60 + minute
  return tablesPreview.map(table => {
    if (table.status === 'reserved' && minuteOfDay < table.reservationMinute - 60) {
      return { ...table, status: 'available', people: 0, reservation: undefined }
    }
    if (table.status === 'occupied') {
      const seconds = table.elapsedSeconds + elapsedSeconds
      return { ...table, elapsed: formatTableElapsed(seconds) }
    }
    return table
  })
}

export function formatTableElapsed(seconds) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(part => String(part).padStart(2, '0')).join(':')
}
