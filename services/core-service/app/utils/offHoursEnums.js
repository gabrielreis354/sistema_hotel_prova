// Entrada antecipada e saída tardia (SPEC-12, CA-12.u). Allowlists do model e dos CHECKs do banco
// (database/applyDbConstraints.js), sem dependência de model.
export const OFF_HOURS_KINDS = Object.freeze({ EARLY_CHECK_IN: 'EARLY_CHECK_IN', LATE_CHECK_OUT: 'LATE_CHECK_OUT' });
export const OFF_HOURS_DECISIONS = Object.freeze({ CHARGE: 'CHARGE', WAIVE: 'WAIVE' });
