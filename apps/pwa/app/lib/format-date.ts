// The whole product is French: dates are shown as DD/MM/YYYY in the Paris time zone,
// whatever the time zone of the server or of the visitor.
const formatter = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Europe/Paris',
});

export function formatDate(value: Date | string | number): string {
  return formatter.format(new Date(value));
}
