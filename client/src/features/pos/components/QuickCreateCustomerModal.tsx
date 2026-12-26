import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { UserPlus } from 'lucide-react'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Button, Input, Modal, toast } from '../../../components/ui'
import { queryKeys } from '../../../lib/query-keys'
import { customersService } from '../../../services/customers.service'
import { getErrorMessage } from '../../../utils/error'

export const PHONE_PATTERN = /^[0-9]{10,11}$/
export const PHONE_ERROR = 'Số điện thoại không hợp lệ (10–11 số)'

const schema = z.object({
  fullName: z.string().trim().min(1, 'Nhập họ tên khách hàng'),
  phoneNumber: z
    .string()
    .transform((v) => v.replace(/\s+/g, ''))
    .refine((v) => PHONE_PATTERN.test(v), PHONE_ERROR),
})
type FormValues = z.infer<typeof schema>

interface QuickCreateCustomerModalProps {
  initial: FormValues
  onClose: () => void
  onCreated: (customerId: number) => void
}

/** CUS-02: tạo nhanh khách tại quầy rồi gắn luôn vào đơn. */
export function QuickCreateCustomerModal({ initial, onClose, onCreated }: QuickCreateCustomerModalProps) {
  const queryClient = useQueryClient()
  const {
    register,
    handleSubmit,
    setFocus,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: initial })

  // Modal tự focus nút Đóng khi mở; chờ xong rồi đưa con trỏ vào ô còn thiếu.
  useEffect(() => {
    const timer = window.setTimeout(() => setFocus(initial.fullName ? 'phoneNumber' : 'fullName'), 0)
    return () => window.clearTimeout(timer)
  }, [initial.fullName, setFocus])

  const create = useMutation({
    mutationFn: (values: FormValues) => customersService.createCustomer(values),
    onSuccess: (res) => {
      toast.success('Đã tạo khách hàng mới')
      void queryClient.invalidateQueries({ queryKey: queryKeys.customers.all })
      onCreated(res.data.id)
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })
  const submit = handleSubmit((values) => create.mutate(values))

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      busy={create.isPending}
      title="Tạo khách hàng nhanh"
      description="Khách mới bắt đầu ở hạng khởi điểm và được gắn ngay vào đơn đang lập."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={create.isPending}>
            Hủy
          </Button>
          <Button
            icon={<UserPlus className="size-4" aria-hidden="true" />}
            loading={create.isPending}
            onClick={() => void submit()}
          >
            Tạo và gắn vào đơn
          </Button>
        </>
      }
    >
      <form className="space-y-4" onSubmit={(e) => void submit(e)} noValidate>
        <Input label="Họ tên khách hàng" required error={errors.fullName?.message} {...register('fullName')} />
        <Input
          label="Số điện thoại"
          required
          type="tel"
          inputMode="tel"
          error={errors.phoneNumber?.message}
          {...register('phoneNumber')}
        />
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  )
}
