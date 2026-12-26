import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '../../../lib/query-keys'
import { customersService } from '../../../services/customers.service'
import { usePosStore } from '../pos-store'

/** Khách đang gắn vào đơn (dùng chung cho khối khách hàng và khối ưu đãi). */
export function usePosCustomer() {
  const customerId = usePosStore((s) => s.customerId)
  return useQuery({
    queryKey: queryKeys.customers.detail(customerId ?? 0),
    queryFn: () => customersService.getCustomerByCode(String(customerId)),
    enabled: customerId !== null,
  })
}
