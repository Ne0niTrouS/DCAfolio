import { pricePerShare } from '@dcafolio/calculation';
import {
  UNAVAILABLE,
  formatMoney,
  hasErrors,
  validateTransaction,
  type AssetClass,
  type Stock,
  type TransactionFieldErrors,
} from '@dcafolio/shared';
import { useMemo, useState, type FormEvent } from 'react';

import { Alert } from '@/components/Alert';
import { Button } from '@/components/Button';
import { ComboBox, type ComboBoxOption } from '@/components/ComboBox';
import { TextField } from '@/components/TextField';
import type { TranslationKey } from '@/i18n/en';
import { useT } from '@/i18n/use-language';

import type { TransactionInput } from './mutations';

export type TransactionFormValues = TransactionInput;

/** In the order they are offered: what is bought most often first. */
const ASSET_CLASSES: readonly AssetClass[] = ['thai_stock', 'mutual_fund', 'gold'];

type TransactionFormProps = {
  stocks: Stock[];
  initialValues?: Partial<TransactionFormValues>;
  submitLabel: string;
  pending?: boolean;
  error?: TranslationKey | null;
  /** ISO `YYYY-MM-DD`. Injected so the future-date rule is testable. */
  today: string;
  onSubmit: (values: TransactionFormValues) => void;
  onCancel: () => void;
};

/** Safe to compute mid-typing: an incomplete value simply has no price yet. */
function calculatedPrice(investedAmount: string, shares: string): string | null {
  try {
    return pricePerShare(investedAmount, shares);
  } catch {
    return null;
  }
}

export function TransactionForm({
  stocks,
  initialValues,
  submitLabel,
  pending = false,
  error = null,
  today,
  onSubmit,
  onCancel,
}: TransactionFormProps) {
  const t = useT();

  const [values, setValues] = useState<TransactionFormValues>({
    purchaseDate: initialValues?.purchaseDate ?? today,
    stockId: initialValues?.stockId ?? '',
    investedAmount: initialValues?.investedAmount ?? '',
    shares: initialValues?.shares ?? '',
  });
  const [fieldErrors, setFieldErrors] = useState<TransactionFieldErrors>({});

  // An edit opens on the type of the asset bought; a new purchase on stocks.
  const [assetClass, setAssetClass] = useState<AssetClass>(
    () =>
      stocks.find((stock) => stock.id === initialValues?.stockId)?.assetClass ?? 'thai_stock',
  );

  const derivedPrice = useMemo(
    () => calculatedPrice(values.investedAmount, values.shares),
    [values.investedAmount, values.shares],
  );

  // The quantity is asked for in the unit of the asset chosen: shares, fund
  // units or baht-weight. Shares until something is chosen.
  const unit = stocks.find((stock) => stock.id === values.stockId)?.unit ?? 'share';

  // Only the chosen type is listed. Both the symbol and the Thai name are
  // searchable: "ปตท" finds PTT.
  const stockOptions = useMemo<ComboBoxOption[]>(
    () =>
      stocks
        .filter((stock) => stock.assetClass === assetClass)
        .map((stock) => ({ value: stock.id, label: stock.symbol, hint: stock.nameTh })),
    [stocks, assetClass],
  );

  function chooseClass(next: AssetClass) {
    setAssetClass(next);
    const ofClass = stocks.filter((stock) => stock.assetClass === next);
    const current = ofClass.some((stock) => stock.id === values.stockId);
    // A type with a single asset, gold today, needs no second choice.
    const only = ofClass.length === 1 ? ofClass[0]?.id : undefined;
    update('stockId', current ? values.stockId : (only ?? ''));
  }

  function update<K extends keyof TransactionFormValues>(
    key: K,
    value: TransactionFormValues[K],
  ) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors = validateTransaction(values, today);
    setFieldErrors(errors);
    if (hasErrors(errors)) return;

    onSubmit({
      purchaseDate: values.purchaseDate.trim(),
      stockId: values.stockId,
      investedAmount: values.investedAmount.trim(),
      shares: values.shares.trim(),
    });
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      {error ? <Alert>{t(error)}</Alert> : null}

      <TextField
        label={t('purchase.purchaseDate')}
        type="date"
        max={today}
        value={values.purchaseDate}
        error={fieldErrors.purchaseDate ? t(fieldErrors.purchaseDate) : undefined}
        onChange={(event) => update('purchaseDate', event.target.value)}
      />

      <div role="group" aria-label={t('purchase.assetClass')} className="flex flex-col gap-1.5">
        <span aria-hidden="true" className="text-sm font-medium text-ink">
          {t('purchase.assetClass')}
        </span>
        <div className="grid grid-cols-3 gap-1.5">
          {ASSET_CLASSES.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={option === assetClass}
              onClick={() => chooseClass(option)}
              className={`min-h-10 rounded-xl px-2 text-sm font-semibold transition-colors ${
                option === assetClass
                  ? 'bg-accent text-white'
                  : 'bg-surface-sunken text-ink-muted hover:text-ink'
              }`}
            >
              {t(`assetClass.${option}`)}
            </button>
          ))}
        </div>
      </div>

      <ComboBox
        // Remounted per type, so a search typed for one type is not left over.
        key={assetClass}
        label={t(`purchase.asset.${assetClass}`)}
        value={values.stockId}
        placeholder={t(`purchase.select.${assetClass}`)}
        error={fieldErrors.stockId ? t(fieldErrors.stockId) : undefined}
        options={stockOptions}
        onChange={(stockId) => update('stockId', stockId)}
      />

      <TextField
        label={t('purchase.investedAmount')}
        type="text"
        inputMode="decimal"
        placeholder="12500"
        value={values.investedAmount}
        error={fieldErrors.investedAmount ? t(fieldErrors.investedAmount) : undefined}
        onChange={(event) => update('investedAmount', event.target.value)}
      />

      <TextField
        label={t(`received.${unit}`)}
        type="text"
        inputMode="decimal"
        placeholder="200"
        value={values.shares}
        error={fieldErrors.shares ? t(fieldErrors.shares) : undefined}
        onChange={(event) => update('shares', event.target.value)}
      />

      <p className="flex items-baseline justify-between gap-3 rounded-xl border border-accent/20 bg-accent-subtle px-3 py-2.5 text-sm text-ink-muted">
        {t('purchase.calculated')}
        <span className="tnum text-base font-semibold text-accent-strong">
          {derivedPrice === null
            ? UNAVAILABLE
            : t(`per.${unit}`, { value: formatMoney(derivedPrice) })}
        </span>
      </p>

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
