// Palkka Pre-retail ONLY: provisional 2027 whole-year tax + mandatory
// employee contribution reference. NOT a tax-card calculator.
// Veronmaksajain Keskusliitto, 20 November 2026: "Arvioita palkansaajan
// veroprosentin muutoksesta 2026-2027", projection using 3.2% wage growth.
// https://www.veronmaksajat.fi/globalassets/2-tutkimustilastot/21-suomen-verot--menot/palkansaajan-veroprosentin-muutos-2027_201126.pdf
//
// Source table's gross is the 2026 starting income (12.5 monthly wages).
// The 2027 rate applies to projected 2027 income = 2026 gross x 1.032.
// The published 2027 all-in rates are rounded to 0.1 percentage points.
// Values below are therefore ESTIMATES, not precise actual after-tax figures.
// No interpolation outside the source range; no invented tax-card percentage.
import { registerYearReference } from "./net-reference-2026.mjs";

const sourceUrl = "https://www.veronmaksajat.fi/globalassets/2-tutkimustilastot/21-suomen-verot--menot/palkansaajan-veroprosentin-muutos-2027_201126.pdf";
const projectedWageFactor = 1.032;
const published = Object.freeze([
  [20000, 9.5], [25000, 14.4], [30000, 18.4], [35000, 21.1],
  [37500, 22.3], [40000, 23.8], [45000, 26.5], [50000, 28.9],
  [56250, 31.3], [62500, 33.3], [75000, 36.5], [87500, 38.7],
  [100000, 40.4], [125000, 42.8]
]);

const netAnchors = Object.freeze(published.map(([gross2026, allInRate2027]) => {
  const gross2027 = Math.round(gross2026 * projectedWageFactor * 100) / 100;
  const estimatedNet = Math.round(gross2027 * (1 - allInRate2027 / 100) * 100) / 100;
  return Object.freeze([gross2027, estimatedNet]);
}));

export function referenceNet2027(gross) {
  if (!Number.isFinite(gross) || gross < netAnchors[0][0] ||
      gross > netAnchors.at(-1)[0]) return null;
  for (let i=0;i<netAnchors.length-1;i++) {
    const [g1,n1]=netAnchors[i], [g2,n2]=netAnchors[i+1];
    if (gross < g1 || gross > g2) continue;
    const net = n1 + (gross-g1)*(n2-n1)/(g2-g1);
    return {gross,net,effectiveAllInPercent:(1-net/gross)*100,
      interpolated:gross!==g1&&gross!==g2,forecast:true};
  }
  const [g,n]=netAnchors.at(-1);
  return {gross:g,net:n,effectiveAllInPercent:(1-n/g)*100,interpolated:false,forecast:true};
}

// Each value is a SECANT between published estimated net points, not the
// legislated marginal tax on the next euro. Mark the legend accordingly.
const marginalAnchors = Object.freeze(netAnchors.map(([gross], i) => {
  const [g1,n1]=netAnchors[Math.max(0,i-1)];
  const [g2,n2]=netAnchors[i===0?1:i];
  return Object.freeze([gross,100*(1-(n2-n1)/(g2-g1))]);
}));

registerYearReference({
  year:2027,
  forecast:true,
  sourceDate:"2026-11-20",
  projectedWageFactor,
  sourceUrl,
  netAnchors,
  marginalAnchors,
  netAt:referenceNet2027
});
