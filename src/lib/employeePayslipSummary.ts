/** Tax-year grouping is based on the recorded UK pay date, not the browser's timezone. */
export function ukPayslipTaxYear(payDate: string | null | undefined): string | null {
  if (!payDate || !/^\d{4}-\d{2}-\d{2}$/.test(payDate)) return null;
  const date = new Date(payDate + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== payDate) return null;
  const year = date.getUTCFullYear();
  const start = payDate.slice(5) >= "04-06" ? year : year - 1;
  return `${start}/${start + 1}`;
}

export function sumRecordedPence(values: readonly unknown[]): number | null {
  let sum = 0;
  for (const value of values) {
    if (typeof value !== "number" || !Number.isSafeInteger(value)) return null;
    sum += value;
    if (!Number.isSafeInteger(sum)) return null;
  }
  return sum;
}

export function formatRecordedPence(value: number | null | undefined): string {
  return typeof value === "number" && Number.isSafeInteger(value)
    ? new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(value / 100)
    : "—";
}
