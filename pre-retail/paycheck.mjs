// Tilikohtainen netto A/B-verokortin ennakonpidätyksellä. Sama malli kuin
// vuosilaskennassa: perusprosentti tulorajaan asti, lisäprosentti ylittävältä osalta.
export function paycheckView(input) {
  const {baseGross, raise, raiseMonth, grossPerWeekend, hours, rate, extraRate, otherDeductions} = input;
  const values = [baseGross, raise, raiseMonth, grossPerWeekend, hours, rate, extraRate, otherDeductions];
  if (!values.every(value => Number.isFinite(value) && value >= 0)) return null;
  const annualBase = baseGross * (1 + (raise / 100) * (13 - raiseMonth) / 12);
  const keep = percent => 1 - otherDeductions / 100 - percent / 100;
  const hourly = amount => hours > 0 ? amount / hours : null;
  const within = grossPerWeekend * keep(rate), over = grossPerWeekend * keep(extraRate);
  return {
    annualBase,
    base2w: annualBase * keep(rate) / 26, baseMonth: annualBase * keep(rate) / 12,
    weekendWithin: within, weekendOver: over,
    hourWithin: hourly(within), hourOver: hourly(over)
  };
}
