/**
 * Leaves the app for another site: the end of an OAuth consent, which hands
 * the browser back to the app that asked. Its own module so tests can stand in
 * for the navigation that jsdom cannot perform.
 */
export function leavePage(url: string): void {
  window.location.assign(url);
}
