'use client';

import { Suspense, useEffect } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { PageSkeleton } from '@/components/loading-state';
import { QueryErrorState } from '@/components/query-error-state';
import { useOrder } from '@/hooks/use-orders';

export default function OrderInvoicePage() {
  return (
    <Suspense fallback={<PageSkeleton cards={0} />}>
      <OrderInvoicePageContent />
    </Suspense>
  );
}

function OrderInvoicePageContent() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const order = useOrder(id);
  const invoiceId = order.data?.invoice?.id;

  useEffect(() => {
    if (!invoiceId) return;
    const query = searchParams.toString();
    router.replace(`/admin/invoices/${invoiceId}${query ? `?${query}` : ''}`);
  }, [invoiceId, router, searchParams]);

  if (order.isError) return <QueryErrorState error={order.error} onRetry={() => order.refetch()} />;
  if (order.isLoading || invoiceId) return <PageSkeleton cards={0} />;

  return <p className="text-sm text-muted-foreground">This order has no invoice.</p>;
}
