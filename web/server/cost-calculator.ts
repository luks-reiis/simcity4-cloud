export interface CostRates {
  vmHourlyBrl: number
  diskMonthlyBrl: number
}

export interface MonthlyEstimate {
  hours: number
  vmCostBrl: number
  diskCostBrl: number
  totalBrl: number
}

const round2 = (value: number) => Math.round(value * 100) / 100

export function sessionCostBrl(durationMs: number, vmHourlyBrl: number): number {
  return round2((durationMs / 3_600_000) * vmHourlyBrl)
}

export function monthlyEstimate(hours: number, rates: CostRates): MonthlyEstimate {
  const vmCostBrl = round2(hours * rates.vmHourlyBrl)
  const diskCostBrl = round2(rates.diskMonthlyBrl)
  return { hours: round2(hours), vmCostBrl, diskCostBrl, totalBrl: round2(vmCostBrl + diskCostBrl) }
}
