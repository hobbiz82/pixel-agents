/**
 * mptl fork (Q25, Surface): tests point HOME at a temp folder, but on Windows
 * os.homedir() reads USERPROFILE, so those tests wrote into the real
 * ~/.pixel-agents (measured 01/12: config.json with test asset folders and
 * bypassPermissions on, a 1×1 layout.json). On Windows, make os.homedir()
 * follow HOME, as it does on macOS and Linux.
 */
import { createRequire, syncBuiltinESMExports } from 'node:module';

if (process.platform === 'win32') {
  const require = createRequire(import.meta.url);
  const os = require('node:os') as typeof import('node:os');
  const real = os.homedir.bind(os);
  os.homedir = () => process.env.HOME || real();
  syncBuiltinESMExports();
}
