import { describe, expect, it } from 'vitest'
import { cashSuggestions } from './cash-suggestions'

describe('cashSuggestions: gợi ý tiền khách đưa', () => {
  it('làm tròn lên theo mệnh giá, tăng dần và không trùng', () => {
    expect(cashSuggestions(5_350_000)).toEqual([5_400_000, 5_500_000, 6_000_000])
    expect(cashSuggestions(166_000)).toEqual([200_000, 500_000, 1_000_000])
  })

  it('không gợi ý lại đúng số phải trả và không gợi ý khi không phải thu tiền', () => {
    expect(cashSuggestions(1_000_000)).toEqual([])
    expect(cashSuggestions(500_000)).toEqual([600_000, 1_000_000])
    expect(cashSuggestions(0)).toEqual([])
  })
})
