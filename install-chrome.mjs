/**
 * سكريبت تثبيت Chrome تلقائياً عند الـ postinstall
 */
import { execSync } from 'child_process';
import fs from 'fs';

const CHROME_PATHS = [
  '/usr/bin/google-chrome-stable',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
];

const chromeExists = CHROME_PATHS.some(p => fs.existsSync(p));

if (!chromeExists && !process.env.SKIP_CHROME_INSTALL) {
  console.log('📦 Installing Puppeteer Chrome...');
  try {
    execSync('node node_modules/puppeteer/install.mjs', { stdio: 'inherit' });
    console.log('✅ Chrome installed successfully');
  } catch (err) {
    console.warn('⚠️ Could not install Chrome automatically:', err.message);
    console.warn('Please set CHROME_PATH environment variable to your Chrome executable.');
  }
} else {
  console.log('✅ Chrome already available or SKIP_CHROME_INSTALL is set');
}
