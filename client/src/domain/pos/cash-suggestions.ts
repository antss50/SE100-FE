const NOTE_STEPS = [50_000, 100_000, 200_000, 500_000, 1_000_000]

/**
 * Gợi ý số tiền khách có thể đưa (ngoài "vừa đủ"): làm tròn lên theo mệnh giá thường gặp.
 * Trả các mức lớn hơn số phải trả, tăng dần, không trùng.
 */
export function cashSuggestions(due: number, limit = 3): number[] {
  if (due <= 0) return []
  const amounts = NOTE_STEPS.map((step) => Math.ceil(due / step) * step).filter((amount) => amount > due)
  return [...new Set(amounts)].sort((a, b) => a - b).slice(0, limit)
}
