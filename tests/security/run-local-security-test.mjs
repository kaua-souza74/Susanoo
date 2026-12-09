import { prepareLocalSecurityTests } from './local-network-guard.mjs';

prepareLocalSecurityTests();
const target = process.argv[2];
if (!target) throw new Error('Pass a security test module path');
await import(new URL(target, `file://${process.cwd().replaceAll('\\', '/')}/`));
