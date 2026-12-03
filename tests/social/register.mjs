import { register } from 'node:module';

// Node's type stripper does not add .ts to extensionless imports. Next resolves
// those imports for the app. This hook is only for the node:test run.
register(new URL('./resolve-ts.mjs', import.meta.url));
