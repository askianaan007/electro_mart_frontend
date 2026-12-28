'use client';

import { PageHeader } from '@/components/page-header';
import { SupplierReturnForm } from '@/components/admin/supplier-return-form';

export default function NewSupplierReturnPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="New return to supplier"
        description="Send back defective or unwanted goods, many products at once. No bill needed"
        backHref="/admin/supplier-returns"
      />
      <SupplierReturnForm />
    </div>
  );
}
