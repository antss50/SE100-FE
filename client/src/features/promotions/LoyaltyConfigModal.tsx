import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Button, Input, Modal, toast } from '../../components/ui'
import { queryKeys } from '../../lib/query-keys'
import { promotionsService } from '../../services/promotions.service'
import type { CustomerTierCode, LoyaltyConfigData } from '../../types/api'
import { getErrorMessage } from '../../utils/error'

const SPEND_ERROR = 'Nhập mức chi tiêu lớn hơn 0'
const PERCENT_ERROR = 'Nhập từ 0 đến 100'

const spend = z.string().refine((v) => Number(v) > 0, SPEND_ERROR)
const percent = z.string().refine((v) => v.trim() !== '' && Number(v) >= 0 && Number(v) <= 100, PERCENT_ERROR)

const schema = z
  .object({
    amountPerPoint: z.string().refine((v) => Number(v) > 0, 'Nhập số tiền lớn hơn 0'),
    spend: z.object({ SILVER: spend, GOLD: spend, DIAMOND: spend }),
    discount: z.object({ BRONZE: percent, SILVER: percent, GOLD: percent, DIAMOND: percent }),
  })
  .superRefine((v, ctx) => {
    if (Number(v.spend.GOLD) <= Number(v.spend.SILVER)) {
      ctx.addIssue({ code: 'custom', path: ['spend', 'GOLD'], message: 'Phải lớn hơn mức của hạng Bạc' })
    }
    if (Number(v.spend.DIAMOND) <= Number(v.spend.GOLD)) {
      ctx.addIssue({ code: 'custom', path: ['spend', 'DIAMOND'], message: 'Phải lớn hơn mức của hạng Vàng' })
    }
  })
type FormValues = z.infer<typeof schema>

const TIERS = [
  { code: 'BRONZE', label: 'Hạng Đồng', spend: 0, discount: 0 },
  { code: 'SILVER', label: 'Hạng Bạc', spend: 3_000_000, discount: 5 },
  { code: 'GOLD', label: 'Hạng Vàng', spend: 10_000_000, discount: 8 },
  { code: 'DIAMOND', label: 'Hạng Kim cương', spend: 25_000_000, discount: 12 },
] as const

function toFormValues(config: LoyaltyConfigData): FormValues {
  const minSpend = (i: number) => String(config.tiers.find((t) => t.tier === TIERS[i].code)?.minSpend ?? TIERS[i].spend)
  const discount = (i: number) => String(config.tiers.find((t) => t.tier === TIERS[i].code)?.discountPercent ?? TIERS[i].discount)
  return {
    amountPerPoint: String(config.amountPerPoint || 10_000),
    spend: { SILVER: minSpend(1), GOLD: minSpend(2), DIAMOND: minSpend(3) },
    discount: { BRONZE: discount(0), SILVER: discount(1), GOLD: discount(2), DIAMOND: discount(3) },
  }
}

interface LoyaltyConfigModalProps {
  config: LoyaltyConfigData
  /** Mở từ thẻ của hạng nào thì đưa con trỏ tới ô của hạng đó. */
  focusTier: CustomerTierCode | null
  onClose: () => void
  onSaved: (config: LoyaltyConfigData) => void
}

/** CUS-05: cấu hình tỷ lệ tích điểm, ngưỡng chi tiêu và mức giảm của 4 hạng thẻ. */
export function LoyaltyConfigModal({ config, focusTier, onClose, onSaved }: LoyaltyConfigModalProps) {
  const queryClient = useQueryClient()
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: toFormValues(config) })

  // Modal tự focus nút Đóng khi mở; chờ xong rồi mới đưa con trỏ vào ô nhập.
  useEffect(() => {
    const id = !focusTier ? 'amount-per-point' : focusTier === 'BRONZE' ? 'discount-BRONZE' : `spend-${focusTier}`
    const timer = window.setTimeout(() => document.getElementById(id)?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [focusTier])

  const save = useMutation({
    mutationFn: (values: FormValues) =>
      promotionsService.updateLoyaltyConfig({
        amountPerPoint: Number(values.amountPerPoint),
        redemptionValuePerPoint: config.redemptionValuePerPoint ?? 100,
        tiers: TIERS.map(({ code }) => ({
          ...config.tiers.find((t) => t.tier === code),
          tier: code,
          minSpend: code === 'BRONZE' ? 0 : Number(values.spend[code]),
          discountPercent: Number(values.discount[code]),
        })),
      }),
    onSuccess: (res) => {
      toast.success('Đã lưu cấu hình hạng thẻ')
      void queryClient.invalidateQueries({ queryKey: queryKeys.customers.all })
      onSaved(res.data)
    },
    onError: (e) => toast.error(getErrorMessage(e, 'Không thể lưu cấu hình hạng thẻ')),
  })

  return (
    <Modal
      open
      onClose={onClose}
      busy={save.isPending}
      title="Cấu hình tích điểm và hạng thẻ"
      description="Chỉ áp dụng cho đơn hoàn tất sau khi lưu, không tính lại điểm hay hạng của các đơn trước."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            Hủy
          </Button>
          <Button type="submit" form="loyalty-config-form" loading={save.isPending}>
            Lưu thay đổi
          </Button>
        </>
      }
    >
      <form id="loyalty-config-form" className="space-y-5" onSubmit={handleSubmit((values) => save.mutate(values))} noValidate>
        <Input
          id="amount-per-point"
          label="Số tiền tích được 1 điểm (đ)"
          type="number"
          required
          error={errors.amountPerPoint?.message}
          {...register('amountPerPoint')}
        />

        <section className="space-y-3">
          <h3 className="text-sm font-bold text-ink">Chi tiêu tích lũy tối thiểu (đ)</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            {TIERS.map(({ code, label }) =>
              code === 'BRONZE' ? (
                <Input key={code} label={label} type="number" value={0} disabled />
              ) : (
                <Input
                  key={code}
                  id={`spend-${code}`}
                  label={label}
                  type="number"
                  required
                  error={errors.spend?.[code]?.message}
                  {...register(`spend.${code}`)}
                />
              )
            )}
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-bold text-ink">Giảm giá trên mỗi đơn (%)</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            {TIERS.map(({ code, label }) => (
              <Input
                key={code}
                id={`discount-${code}`}
                label={label}
                type="number"
                required
                error={errors.discount?.[code]?.message}
                {...register(`discount.${code}`)}
              />
            ))}
          </div>
        </section>
      </form>
    </Modal>
  )
}
