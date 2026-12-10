import assert from 'node:assert/strict'
import { test } from 'node:test'
import { monthlyEstimate, sessionCostBrl } from './cost-calculator.ts'

test('sessionCostBrl converte duração em horas e arredonda para centavos', () => {
  assert.equal(sessionCostBrl(90 * 60_000, 0.1425), 0.21)
})

test('monthlyEstimate soma VM por horas e disco fixo', () => {
  const result = monthlyEstimate(10, { vmHourlyBrl: 0.15, diskMonthlyBrl: 49.9 })
  assert.deepEqual(result, { hours: 10, vmCostBrl: 1.5, diskCostBrl: 49.9, totalBrl: 51.4 })
})
