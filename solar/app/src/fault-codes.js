// Verified LuxPower SNA3000-6000 WPV fault (E) and warning (W) codes - specifically the SNA
// line (Jon's SNA5000), not the differently-numbered "LXP Hybrid" line, which uses a different
// register map despite similar model names/capacities (confirmed while researching this: the
// official luxpowertek.com "Hybrid 3-6K" manual gives W027="No AC connection", while multiple
// SNA-specific sources agree on W027="Battery open" - these are genuinely different products).
//
// Only codes with a confirmed, cross-verified description are listed. A code not in this table
// is shown as "not in the verified list" rather than guessed at - per instruction, nothing here
// is invented.
//
// Sources cross-checked: the official SNA-EN-UM-1.0-05 manual (luxpowertek.com, explicitly valid
// for SNA3000/4000/5000/6000 WPV), the LuxpowerTek ECO Hybrid SNA3000-6000W WPV manual, and an
// independent fault-code index covering the same model range - all agree on the entries below.
export const FAULT_CODES = {
  0: 'Internal communication fault 1',
  2: 'Bat On Mos fail',
  3: 'CT fail',
  8: 'CAN communication error in parallel system',
  9: 'Master lost in parallel system',
  10: 'Multiple master in parallel system',
  11: 'AC inconsistent in parallel system',
  12: 'Off-grid output short circuit',
  13: 'UPS reserve current',
  15: 'Phase error in three-phase parallel system',
  16: 'Relay fault',
  17: 'Internal communication fault 2',
  18: 'Internal communication fault 3',
  19: 'Bus voltage high',
  20: 'EPS connection fault',
  21: 'PV voltage high',
  24: 'PV short (both strings)',
  25: 'Temperature over range',
  31: 'Internal communication fault 4',
};

export const WARNING_CODES = {
  0: 'Communication failure with battery',
  3: 'Communication failure with meter',
  4: 'Battery failure (charge/discharge blocked by BMS)',
  8: 'Software mismatch',
  9: 'Fan stuck',
  12: 'Bat On Mos',
  13: 'Overtemperature (NTC reading too high)',
  18: 'AC frequency out of range',
  25: 'Battery voltage high',
  26: 'Battery voltage low',
  27: 'Battery open',
  28: 'EPS overload',
  29: 'EPS voltage high',
  31: 'EPS DCV high',
};

// Specifically called out for extra visibility in the Faults & Warnings card.
export const HIGHLIGHTED_CODES = { E: [20], W: [28] };
