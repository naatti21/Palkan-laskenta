// Montako työviikonloppua vuodessa vaaditaan nettotavoitteeseen kortilla A ja B.
// Lukee ennusteen valmiit vuosinetot (ennakonpidätysmalli), ei laske veroa itse.
export function weekendsForNet(series, target) {
  if (!Number.isFinite(target) || target <= 0) return null;
  const cents = value => Math.round(value * 100);
  const first = key => series.find(point => cents(point[key]) >= cents(target))?.n ?? null;
  return {A: first("netA"), B: first("netB")};
}
