import { formatDate, formatMoney, type DividendWithStock } from '@dcafolio/shared';
import { useState } from 'react';

import { Alert } from '@/components/Alert';
import { Button } from '@/components/Button';
import { Modal } from '@/components/Modal';
import type { TranslationKey } from '@/i18n/en';
import { useT } from '@/i18n/use-language';
import { mapDataError } from '@/lib/errors';

import { useDeleteDividend } from './mutations';

export function DeleteDividendDialog({
  dividend,
  onClose,
}: {
  dividend: DividendWithStock;
  onClose: () => void;
}) {
  const t = useT();
  const remove = useDeleteDividend();
  const [error, setError] = useState<TranslationKey | null>(null);

  function handleDelete() {
    setError(null);
    remove.mutate(dividend.id, {
      onSuccess: onClose,
      onError: (cause) => setError(mapDataError(cause)),
    });
  }

  return (
    <Modal title={t('dividend.deleteTitle')} onClose={onClose}>
      <div className="flex flex-col gap-4">
        {error ? <Alert>{t(error)}</Alert> : null}

        <dl className="rounded-xl border border-border-subtle bg-surface-sunken px-3 py-3 text-sm">
          <div className="flex justify-between">
            <dt className="text-ink-muted">{t('dividend.asset')}</dt>
            <dd className="font-semibold text-ink">{dividend.stock.symbol}</dd>
          </div>
          <div className="mt-1.5 flex justify-between">
            <dt className="text-ink-muted">{t('dividend.payDate')}</dt>
            <dd className="tnum text-ink">{formatDate(dividend.payDate)}</dd>
          </div>
          <div className="mt-1.5 flex justify-between">
            <dt className="text-ink-muted">{t('dividend.amount')}</dt>
            <dd className="tnum text-ink">{formatMoney(dividend.amount)}</dd>
          </div>
        </dl>

        <p className="text-sm text-ink-muted">{t('dividend.deleteWarning')}</p>

        <div className="flex gap-3">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            type="button"
            variant="danger"
            className="flex-1"
            pending={remove.isPending}
            onClick={handleDelete}
          >
            {t('common.delete')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
