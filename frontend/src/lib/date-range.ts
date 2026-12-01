export function dateRange(days: number) {
  const today = new Date();
  const firstDay = new Date(today.getFullYear(), today.getMonth(), today.getDate() - days + 1);
  return { from: firstDay.toLocaleDateString('sv-SE'), to: today.toLocaleDateString('sv-SE') };
}

export function dateRangeParams(from: string, to: string) {
  return {
    from: new Date(from + 'T00:00:00').toISOString(),
    // PostgreSQL stores microseconds. Include the last microsecond of the end date.
    to: new Date(to + 'T23:59:59.999').toISOString().replace(/Z$/, '999Z'),
  };
}
