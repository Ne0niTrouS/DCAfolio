import {
  formatDate,
  formatMoney,
  validateManualPriceDraft,
  type AssetUnit,
  type ManualPriceFieldErrors,
} from '@dcafolio/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/Alert';
import { Button } from '@/components/Button';
import { TextField } from '@/components/TextField';
import type { TranslationKey } from '@/i18n/en';
import { useT } from '@/i18n/use-language';
import { EdgeFunctionError, invokeEdgeFunction } from '@/lib/edge-function';
import { queryKeys } from '@/lib/query-client';

type ManualPriceFormProps = {
  stockId: string;
  unit: AssetUnit;
  /** ISO `YYYY-MM-DD`, injected so the future-date rule is testable. */
  today: string;
};

type Saved = { price: string; priceDate: string };

/**
 * A price typed in by the owner, for a day no source covers.
 *
 * Closed until asked for: it is the exception, and an open form beside every
 * price would suggest prices are normally typed. The write goes through the
 * `manual-price` Edge Function, which checks the same rules and decides.
 */
export function ManualPriceForm({ stockId, unit, today }: ManualPriceFormProps) {
  const t = useT();
  const queryClient = useQueryClient();

  const [open, setOpen] = useState(false);
  const [priceDate, setPriceDate] = useState(today);
  const [price, setPrice] = useState('');
  const [fieldErrors, setFieldErrors] = useState<ManualPriceFieldErrors>({});
  const [saved, setSaved] = useState<Saved | null>(null);

  const mutation = useMutation({
    mutationFn: (draft: { priceDate: string; price: string }) =>
      invokeEdgeFunction('manual-price', { stockId, ...draft }),
    onSuccess: (_result, draft) => {
      setSaved({ price: draft.price.replace(/,/g, ''), priceDate: draft.priceDate });
      setPrice('');
      void queryClient.invalidateQueries({ queryKey: queryKeys.marketPrices });
    },
  });

  const serverError: TranslationKey | null = mutation.error
    ? mutation.error instanceof EdgeFunctionError
      ? mutation.error.key
      : 'error.generic'
    : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    setSaved(null);

    const errors = validateManualPriceDraft({ priceDate, price }, today);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    mutation.mutate({ priceDate, price });
  }

  if (!open) {
    return (
      <div>
        <Button variant="secondary" type="button" onClick={() => setOpen(true)}>
          {t('manualPrice.open')}
        </Button>
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={submit}
      aria-label={t('manualPrice.title')}
      className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-surface-raised p-4 shadow-sm"
    >
      <h2 className="text-sm font-semibold tracking-tight text-ink">
        {t('manualPrice.title')}
      </h2>
      <p className="text-xs text-ink-muted">{t('manualPrice.hint')}</p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextField
          label={t('manualPrice.date')}
          type="date"
          max={today}
          value={priceDate}
          error={fieldErrors.priceDate ? t(fieldErrors.priceDate) : undefined}
          onChange={(event) => setPriceDate(event.target.value)}
        />
        <TextField
          label={t('manualPrice.price', { unit: t(`unit.${unit}`) })}
          type="text"
          inputMode="decimal"
          value={price}
          error={fieldErrors.price ? t(fieldErrors.price) : undefined}
          onChange={(event) => setPrice(event.target.value)}
        />
      </div>

      {serverError ? <Alert>{t(serverError)}</Alert> : null}
      {saved ? (
        <Alert tone="success">
          {t('manualPrice.saved', {
            // Four decimals for a fund's NAV, satang for everything else.
            price: formatMoney(saved.price, unit === 'unit' ? 4 : 2),
            date: formatDate(saved.priceDate),
          })}
        </Alert>
      ) : null}

      <div className="flex gap-2">
        <Button type="submit" pending={mutation.isPending}>
          {t('manualPrice.save')}
        </Button>
        <Button variant="secondary" type="button" onClick={() => setOpen(false)}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  );
}
