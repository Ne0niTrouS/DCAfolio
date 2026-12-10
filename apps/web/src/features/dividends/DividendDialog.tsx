import type { DividendWithStock, Stock } from '@dcafolio/shared';
import { useState } from 'react';

import { Modal } from '@/components/Modal';
import type { TranslationKey } from '@/i18n/en';
import { useT } from '@/i18n/use-language';
import { mapDataError } from '@/lib/errors';

import { DividendForm } from './DividendForm';
import { useCreateDividend, useUpdateDividend, type DividendInput } from './mutations';

type DividendDialogProps = {
  stocks: Stock[];
  /** Present when editing; absent when adding. */
  dividend?: DividendWithStock | undefined;
  today: string;
  onClose: () => void;
};

export function DividendDialog({ stocks, dividend, today, onClose }: DividendDialogProps) {
  const t = useT();
  const create = useCreateDividend();
  const update = useUpdateDividend();
  const [error, setError] = useState<TranslationKey | null>(null);

  const isEdit = dividend !== undefined;

  function handleSubmit(values: DividendInput) {
    setError(null);
    const onError = (cause: unknown) => setError(mapDataError(cause));

    if (isEdit) {
      update.mutate({ id: dividend.id, input: values }, { onSuccess: onClose, onError });
    } else {
      create.mutate(values, { onSuccess: onClose, onError });
    }
  }

  return (
    <Modal title={t(isEdit ? 'dividend.editTitle' : 'dividend.addTitle')} onClose={onClose}>
      <DividendForm
        stocks={stocks}
        today={today}
        submitLabel={t(isEdit ? 'common.save' : 'dividend.add')}
        pending={create.isPending || update.isPending}
        error={error}
        onSubmit={handleSubmit}
        onCancel={onClose}
        initialValues={
          dividend
            ? {
                payDate: dividend.payDate,
                stockId: dividend.stockId,
                amount: dividend.amount,
                note: dividend.note ?? '',
              }
            : undefined
        }
      />
    </Modal>
  );
}
