import type { Region } from "./statistics.contracts.js";

/**
 * Countries by UN M49 region (unstats.un.org, "Standard country or area codes for statistical use"), as ISO 3166-1
 * alpha-2 codes. Taiwan and Kosovo, absent from M49, follow their geographic region. Codes Matomo can return outside
 * this table (xx for unknown, Antarctica, its own placeholders) count as Unknown.
 */
const M49: Record<Region, string> = {
  africa:
    "DZ EG LY MA SD TN EH IO BI KM DJ ER ET TF KE MG MW MU YT MZ RE RW SC SO SS UG TZ ZM ZW AO CM CF TD CG CD GQ GA ST " +
    "BW SZ LS NA ZA BJ BF CV CI GM GH GN GW LR ML MR NE NG SH SN SL TG",
  americas:
    "AI AG AW BS BB BQ VG KY CU CW DM DO GD GP HT JM MQ MS PR BL KN LC MF VC SX TT TC VI BZ CR SV GT HN MX NI PA AR BO " +
    "BV BR CL CO EC FK GF GY PY PE GS SR UY VE BM CA GL PM US",
  asia:
    "KZ KG TJ TM UZ CN HK MO KP JP MN KR TW BN KH ID LA MY MM PH SG TH TL VN AF BD BT IN IR MV NP PK LK AM AZ BH CY GE " +
    "IQ IL JO KW LB OM QA SA PS SY TR AE YE",
  europe:
    "BY BG CZ HU PL MD RO RU SK UA AX DK EE FO FI GG IS IE IM JE LV LT NO SJ SE GB AL AD BA HR GI GR VA IT MT ME MK PT " +
    "SM RS SI ES XK AT BE FR DE LI LU MC NL CH",
  oceania: "AU NZ HM NF CX CC FJ NC PG SB VU GU KI MH FM NR MP PW UM AS CK PF NU PN WS TK TO TV WF",
};

const REGION_OF = new Map<string, Region>(
  (Object.entries(M49) as [Region, string][]).flatMap(([region, codes]) => codes.split(" ").map((code) => [code, region] as const)),
);

export const REGION_LABELS: Record<Region, string> = {
  africa: "Africa",
  americas: "Americas",
  asia: "Asia",
  europe: "Europe",
  oceania: "Oceania",
};

/** A country's region, or null for Unknown (no code, xx, or a code outside the table). */
export const regionOf = (code: string): Region | null => REGION_OF.get(code.toUpperCase()) ?? null;

const names = new Intl.DisplayNames(["en"], { type: "region" });

/** A country's English name ("CH" → "Switzerland"), or its code when there is none. */
export function countryLabel(code: string): string {
  try {
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}
