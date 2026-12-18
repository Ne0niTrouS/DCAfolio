import type { DataClient } from '@dcafolio/data';
import { ASSET_CLASSES, CHART_RANGES } from '@dcafolio/shared';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import { NotSignedInError } from './signed-in-client';
import { ToolInputError } from './symbols';
import {
  getAllocation,
  getPortfolioSummary,
  getPortfolioValueHistory,
  getPriceHistory,
  getSyncStatus,
  listDividends,
  listHoldings,
  listTransactions,
  type ToolContext,
} from './tools';

export type ServerDeps = {
  /** Resolved per call: the local server re-reads its session file, the remote one has a token. */
  getClient: () => Promise<DataClient>;
  now: () => Date;
};

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;

const FIGURES =
  'Amounts are THB decimal strings; a null figure means no price is known, never zero.';

const date = z.string().describe('A date, YYYY-MM-DD');
const range = z.enum(CHART_RANGES);

type CallResult = { content: { type: 'text'; text: string }[]; isError?: boolean };

function failure(message: string): CallResult {
  return { isError: true, content: [{ type: 'text', text: message }] };
}

/** The same server for both transports; only where the client comes from differs. */
export function createServer(deps: ServerDeps): McpServer {
  const server = new McpServer({ name: 'dcafolio', version: '1.0.0' });

  function run<I>(handler: (ctx: ToolContext, input: I) => Promise<object>) {
    return async (input: I): Promise<CallResult> => {
      try {
        const ctx = { client: await deps.getClient(), now: deps.now() };
        const result = await handler(ctx, input);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (error) {
        if (error instanceof NotSignedInError || error instanceof ToolInputError) {
          return failure(error.message);
        }
        const message = error instanceof Error ? error.message : String(error);
        return failure(`could not read portfolio data: ${message}`);
      }
    };
  }

  server.registerTool(
    'get_portfolio_summary',
    {
      title: 'Portfolio summary',
      description: `Totals for the whole portfolio: invested, value, profit/loss, return, dividends, DCA per month. ${FIGURES} hasIncompletePricing means some holding has no price, so value and profit cover only the priced ones.`,
      inputSchema: {},
      annotations: READ_ONLY,
    },
    run(getPortfolioSummary),
  );

  server.registerTool(
    'list_holdings',
    {
      title: 'Holdings',
      description: `Each asset held: quantity (shares, fund units or baht-weight of gold), average cost, latest price and its date and status (fresh, stale, missing), value, profit/loss, dividends, share of the portfolio. ${FIGURES}`,
      inputSchema: { assetClass: z.enum(ASSET_CLASSES).optional() },
      annotations: READ_ONLY,
    },
    run(listHoldings),
  );

  server.registerTool(
    'get_allocation',
    {
      title: 'Allocation by asset class',
      description: `How the priced value splits across Thai stocks, mutual funds and gold. ${FIGURES}`,
      inputSchema: {},
      annotations: READ_ONLY,
    },
    run(getAllocation),
  );

  server.registerTool(
    'list_transactions',
    {
      title: 'Purchases',
      description: `Recorded purchases, newest first. total counts every match before limit (default 100, at most 1000). ${FIGURES}`,
      inputSchema: {
        symbol: z.string().optional(),
        from: date.optional(),
        to: date.optional(),
        limit: z.number().int().optional(),
      },
      annotations: READ_ONLY,
    },
    run(listTransactions),
  );

  server.registerTool(
    'list_dividends',
    {
      title: 'Dividends',
      description: `Dividends received, newest first. note is the owner's own text. ${FIGURES}`,
      inputSchema: {
        symbol: z.string().optional(),
        from: date.optional(),
        to: date.optional(),
      },
      annotations: READ_ONLY,
    },
    run(listDividends),
  );

  server.registerTool(
    'get_price_history',
    {
      title: 'Price history',
      description: 'Recorded daily prices of one asset over a range (default 3M).',
      inputSchema: { symbol: z.string(), range: range.optional() },
      annotations: READ_ONLY,
    },
    run(getPriceHistory),
  );

  server.registerTool(
    'get_portfolio_value_history',
    {
      title: 'Portfolio value over time',
      description: `Invested and value per day with a recorded price, over a range (default 1Y). value is null on a day some holding had no price yet. ${FIGURES}`,
      inputSchema: { range: range.optional() },
      annotations: READ_ONLY,
    },
    run(getPortfolioValueHistory),
  );

  server.registerTool(
    'get_sync_status',
    {
      title: 'Price sync status',
      description:
        'Recent price-sync runs with their errors, and how many holdings have a stale or missing price.',
      inputSchema: { limit: z.number().int().optional() },
      annotations: READ_ONLY,
    },
    run(getSyncStatus),
  );

  server.registerPrompt(
    'monthly_review',
    {
      title: 'Monthly portfolio review',
      description: "Review this month's purchases, value and returns.",
    },
    () => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: 'Review my DCAfolio portfolio for the past month. Call get_portfolio_summary, list_holdings, list_transactions for the last month, list_dividends for the last month and get_sync_status. Say first whether any price is stale or missing, and treat those holdings as unvalued rather than as losses. Then cover what I bought, how value and returns moved, and anything that stands out. Answer in the language I write in.',
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    'allocation_check',
    {
      title: 'Allocation check',
      description: 'Compare the split across asset classes and holdings.',
    },
    () => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: "Check my DCAfolio allocation. Call get_allocation and list_holdings. Show the split by asset class and the largest holdings by share of value, note any holding without a price, and point out concentration. Don't recommend trades unless I ask. Answer in the language I write in.",
          },
        },
      ],
    }),
  );

  return server;
}
