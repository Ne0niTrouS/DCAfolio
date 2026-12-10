import { validateDividend, type DividendFieldErrors, type Stock } from '@dcafolio/shared';
import { useMemo, useState, type FormEvent } from 'react';

import { Alert } from '@/components/Alert';
import { Button } from '@/components/Button';
import { ComboBox, type ComboBoxOption } from '@/components/ComboBox';
import { TextField } from '@/components/TextField';
import type { TranslationKey } from '@/i18n/en';
import { useT } from '@/i18n/use-language';

import type { DividendInput } from './mutations';

type DividendFormProps = {
  /** Only what is held: a dividend is paid on something you own. */
  stocks: Stock[];
  initialValues?: Partial<DividendInput>;
  submitLabel: string;
  pending?: boolean;
  error?: TranslationKey | null;
  /** ISO `YYYY-MM-DD`, injected so the future-date rule is testable. */
  today: string;
  onSubmit: (values: DividendInput) => void;
  onCancel: () => void;
};

export function DividendForm({
  stocks,
  initialValues,
  submitLabel,
  pending = false,
  error = null,
  today,
  onSubmit,
  onCancel,
}: DividendFormProps) {
  const t = useT();
  const [values, setValues] = useState<DividendInput>({
    payDate: initialValues?.payDate ?? today,
    stockId: initialValues?.stockId ?? '',
    amount: initialValues?.amount ?? '',
    note: initialValues?.note ?? '',
  });
  const [fieldErrors, setFieldErrors] = useState<DividendFieldErrors>({});

  const options = useMemo<ComboBoxOption[]>(
    () => stocks.map((stock) => ({ value: stock.id, label: stock.symbol, hint: stock.nameTh })),
    [stocks],
  );

  function update<K extends keyof DividendInput>(key: K, value: DividendInput[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors = validateDividend(values, today);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;
    onSubmit(values);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      {error ? <Alert>{t(error)}</Alert> : null}

      <TextField
        label={t('dividend.payDate')}
        type="date"
        max={today}
        value={values.payDate}
        error={fieldErrors.payDate ? t(fieldErrors.payDate) : undefined}
        onChange={(event) => update('payDate', event.target.value)}
      />

      <ComboBox
        label={t('dividend.asset')}
        value={values.stockId}
        placeholder={t('purchase.selectStock')}
        error={fieldErrors.stockId ? t(fieldErrors.stockId) : undefined}
        options={options}
        onChange={(stockId) => update('stockId', stockId)}
      />

      <TextField
        label={t('dividend.amount')}
        type="text"
        inputMode="decimal"
        placeholder="540.00"
        hint={t('dividend.amountHint')}
        value={values.amount}
        error={fieldErrors.amount ? t(fieldErrors.amount) : undefined}
        onChange={(event) => update('amount', event.target.value)}
      />

      <TextField
        label={t('dividend.note')}
        type="text"
        maxLength={200}
        value={values.note}
        error={fieldErrors.note ? t(fieldErrors.note) : undefined}
        onChange={(event) => update('note', event.target.value)}
      />

      <div className="mt-2 flex gap-3">
        <Button type="button" variant="secondary" className="flex-1" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" className="flex-1" pending={pending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
