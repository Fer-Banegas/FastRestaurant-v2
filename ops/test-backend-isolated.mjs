// Selección explícita porque otras suites abren bases DEV o TEST.
import { spawnSync } from 'node:child_process';

const suites = [
  'database-durability', 'health-ready', 'inventory-conservation',
  'inventory-draft-notice', 'inventory-draft-sync-client', 'inventory-dropdown-placement',
  'inventory-entry-next-row', 'inventory-location-presentation', 'inventory-receipt-date',
  'inventory-receipt-state', 'inventory-receipt-storage-mode', 'kitchen-ticket-changes',
  'menu-photo', 'notification-popover-placement', 'order-composition-dialog',
  'order-composition-pricing', 'order-composition', 'order-draft-client', 'order-document-archive',
  'database-profile',
  'recipe-add-picker', 'recipe-cost', 'user-administration-access',
];

const result = spawnSync(process.execPath, [
  '--test', ...suites.map(name => `backend/tests/${name}.test.js`),
], { cwd: new URL('../', import.meta.url), stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
