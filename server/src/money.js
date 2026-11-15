// Prices are in Tunisian dinars with 3 decimals (1 TND = 1000 millimes).
// JavaScript decimals are not exact (0.1 + 0.2 = 0.30000000000000004), so
// totals are added up in whole millimes and converted back at the end.
export const toMillimes = (dinars) => Math.round(Number(dinars) * 1000);
export const toDinars = (millimes) => millimes / 1000;

// Total of [{ quantity, unit_price }] lines, in dinars.
export function totalOf(lines) {
  const millimes = lines.reduce(
    (sum, line) => sum + line.quantity * toMillimes(line.unit_price),
    0
  );
  return toDinars(millimes);
}
