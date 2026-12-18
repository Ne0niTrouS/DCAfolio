import { bahtWeightToGrams } from '@dcafolio/calculation';
import { formatShares, type AssetUnit } from '@dcafolio/shared';

import { useT } from '@/i18n/use-language';

function grams(value: string): string | null {
  try {
    return bahtWeightToGrams(value);
  } catch {
    return null;
  }
}

/**
 * A holding's quantity in its own unit. Gold also shows grams: a small bar is
 * sold by the gram, and "0.0656 baht-weight" does not read as "1 gram".
 */
export function Quantity({ value, unit }: { value: string; unit: AssetUnit }) {
  const t = useT();
  const inGrams = unit === 'baht_weight' ? grams(value) : null;

  return (
    <>
      {formatShares(value)} {t(`unit.${unit}`)}
      {inGrams === null ? null : (
        <span className="ml-1 text-ink-faint">{t('unit.grams', { grams: inGrams })}</span>
      )}
    </>
  );
}
