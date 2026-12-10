import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestDb, type TestDb } from './helpers/test-db';

/**
 * Two presses that arrive together both pass the cooldown check, because it
 * reads the log before either has written to it. The database holds the line:
 * only one run may be `running` at a time.
 */
describe('one sync at a time', () => {
  let db: TestDb;

  beforeAll(async () => {
    db = await createTestDb();
  });

  afterAll(async () => {
    await db.close();
  });

  async function asService<T>(work: () => Promise<T>): Promise<T> {
    await db.exec('set role service_role');
    try {
      return await work();
    } finally {
      await db.exec('reset role');
    }
  }

  it('refuses a second running sync', async () => {
    await asService(async () => {
      await db.query(
        `insert into public.price_sync_logs (provider, status) values ('yahoo', 'running')`,
      );
      await expect(
        db.query(
          `insert into public.price_sync_logs (provider, status) values ('yahoo', 'running')`,
        ),
      ).rejects.toThrow(/price_sync_logs_one_running/);
    });
  });

  it('allows the next run once the first has finished', async () => {
    await asService(async () => {
      await db.query(
        `update public.price_sync_logs set status = 'success' where status = 'running'`,
      );
      await db.query(
        `insert into public.price_sync_logs (provider, status) values ('yahoo', 'running')`,
      );
    });
  });

  it('keeps any number of finished runs', async () => {
    await asService(async () => {
      for (const status of ['success', 'partial', 'failed', 'failed']) {
        await db.query(
          `insert into public.price_sync_logs (provider, status) values ('yahoo', $1)`,
          [status],
        );
      }
    });
  });
});
