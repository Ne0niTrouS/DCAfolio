import type { DataClient } from '@dcafolio/data';
import { createSupabaseMock } from '@dcafolio/data/testing';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';

import { createServer } from '../server';
import { NotSignedInError } from '../signed-in-client';

const NOW = new Date('2026-08-20T10:00:00.000Z');

const ROW = {
  id: 'tx-1',
  user_id: 'owner',
  stock_id: 'stock-cpall',
  purchase_date: '2026-08-03',
  invested_amount: '12500.00',
  shares: '200.0000',
  created_at: '2026-08-03T03:00:00.000Z',
  updated_at: '2026-08-03T03:00:00.000Z',
  stocks: {
    id: 'stock-cpall',
    symbol: 'CPALL',
    name_th: 'ซีพี ออลล์',
    market: 'SET',
    asset_class: 'thai_stock',
    unit: 'share',
    is_active: true,
  },
};

function clientWithTransactions(): DataClient {
  const tables: Record<string, unknown[]> = { transactions: [ROW] };
  return {
    from: (table: string) =>
      createSupabaseMock({ data: tables[table] ?? [] }).supabase.from(table),
  } as unknown as DataClient;
}

let client: Client;

async function connect(getClient: () => Promise<DataClient>) {
  const server = createServer({ getClient, now: () => NOW });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  client = new Client({ name: 'test', version: '0' });
  await client.connect(clientSide);
}

afterEach(async () => {
  await client?.close();
});

function text(result: Awaited<ReturnType<Client['callTool']>>): string {
  const content = result.content as { type: string; text: string }[];
  return content[0]!.text;
}

describe('the MCP server', () => {
  it('lists the eight read-only tools', async () => {
    await connect(async () => clientWithTransactions());

    const { tools } = await client.listTools();

    expect(tools.map((tool) => tool.name).sort()).toEqual([
      'get_allocation',
      'get_portfolio_summary',
      'get_portfolio_value_history',
      'get_price_history',
      'get_sync_status',
      'list_dividends',
      'list_holdings',
      'list_transactions',
    ]);
    expect(tools.every((tool) => tool.annotations?.readOnlyHint === true)).toBe(true);
  });

  it('answers get_portfolio_summary as JSON', async () => {
    await connect(async () => clientWithTransactions());

    const result = await client.callTool({ name: 'get_portfolio_summary', arguments: {} });

    expect(result.isError).toBeFalsy();
    expect(JSON.parse(text(result))).toMatchObject({
      totalInvested: '12500.00',
      currentValue: null,
      hasIncompletePricing: true,
    });
  });

  it('answers isError with the sign-in hint when not signed in', async () => {
    await connect(async () => {
      throw new NotSignedInError();
    });

    const result = await client.callTool({ name: 'list_holdings', arguments: {} });

    expect(result.isError).toBe(true);
    expect(text(result)).toBe('not signed in — run npm run mcp:login');
  });

  it('names a bad input back to the caller', async () => {
    await connect(async () => clientWithTransactions());

    const result = await client.callTool({
      name: 'list_transactions',
      arguments: { from: '2026-09-01', to: '2026-08-01' },
    });

    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/later than/);
  });

  it('reports any other failure without hiding that data could not be read', async () => {
    await connect(async () => {
      throw new Error('fetch failed');
    });

    const result = await client.callTool({ name: 'get_allocation', arguments: {} });

    expect(result.isError).toBe(true);
    expect(text(result)).toBe('could not read portfolio data: fetch failed');
  });

  it('lists the monthly_review and allocation_check prompts', async () => {
    await connect(async () => clientWithTransactions());

    const { prompts } = await client.listPrompts();

    expect(prompts.map((prompt) => prompt.name).sort()).toEqual([
      'allocation_check',
      'monthly_review',
    ]);
  });
});
