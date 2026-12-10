import { useMutation, useQueryClient } from '@tanstack/react-query';

import { queryKeys } from '@/lib/query-client';
import { supabase } from '@/lib/supabase';

export type DividendInput = {
  payDate: string;
  stockId: string;
  /** Decimal string — sent as text so PostgreSQL parses it into numeric. */
  amount: string;
  note: string;
};

function toRow(input: DividendInput) {
  // user_id is deliberately absent: the column defaults to auth.uid() and the
  // RLS INSERT policy checks it, so the client never chooses an owner.
  const note = input.note.trim();
  return {
    stock_id: input.stockId,
    pay_date: input.payDate,
    amount: input.amount.trim(),
    note: note === '' ? null : note,
  };
}

export async function createDividend(input: DividendInput): Promise<void> {
  const { error } = await supabase.from('dividends').insert(toRow(input));
  if (error) throw error;
}

export async function updateDividend(id: string, input: DividendInput): Promise<void> {
  const { error } = await supabase.from('dividends').update(toRow(input)).eq('id', id);
  if (error) throw error;
}

export async function deleteDividend(id: string): Promise<void> {
  const { error } = await supabase.from('dividends').delete().eq('id', id);
  if (error) throw error;
}

function useDividendMutation<TVariables>(mutationFn: (variables: TVariables) => Promise<void>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.dividends }),
  });
}

export function useCreateDividend() {
  return useDividendMutation(createDividend);
}

export function useUpdateDividend() {
  return useDividendMutation(({ id, input }: { id: string; input: DividendInput }) =>
    updateDividend(id, input),
  );
}

export function useDeleteDividend() {
  return useDividendMutation((id: string) => deleteDividend(id));
}
