/**
 * Supabase data access shared by the web app and the MCP servers.
 *
 * Every query takes the client it reads through. No React, no Node APIs:
 * row mapping and calculation-input shaping only, so a figure read here is the
 * same figure wherever it is shown.
 */
export * from './client';
export * from './fetch-all';
export * from './mappers';
export * from './transactions';
export * from './dividends';
export * from './prices';
export * from './price-history';
export * from './sync-logs';
export * from './positions';
