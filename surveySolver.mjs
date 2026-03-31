/**
 * Survey Solver - محرك حل الاستبيانات عبر Puppeteer
 */
import puppeteer from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import { analyzeQuestion } from './aiSolver.mjs';
import fs from 'fs';

puppeteer.use(StealthPlugin());

const delay = (min, max) => new Promise(r => setTimeout(r, Math.floor(Math.random() * ((max || min) - min) + min)));
const typingDelay = () => Math.floor(Math.random() * 150 + 50);

async function humanType(page, selector, text) {
  try {
    await page.click(selector);
    await delay(200, 500);
    for (const char of String(text)) await page.keyboard.type(char, { delay: typingDelay() });
  } catch {}
}

function formatElapsed(ms) {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return m > 0 ? `${m}م ${sec}ث` : `${sec}ث`;
}

// ===== بناء خيارات Chrome =====
function buildLaunchOptions(proxyInfo) {
  const args = [
    '--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage',
    '--disable-accelerated-2d-canvas', '--no-first-run', '--no-zygote',
    '--disable-gpu', '--disable-blink-features=AutomationControlled',
    '--disable-infobars', '--window-size=1366,768',
    '--disable-web-security', '--disable-features=IsolateOrigins,site-per-process',
    '--disable-site-isolation-trials', '--disable-extensions',
    '--disable-background-networking', '--disable-default-apps',
    '--disable-sync', '--metrics-recording-only',
    '--safebrowsing-disable-auto-update', '--password-store=basic',
    '--use-mock-keychain', '--ignore-certificate-errors',
    '--proxy-bypass-list=<-loopback>',
    // تحسين الخفاء
    '--disable-automation-extension', '--excludeSwitches=enable-automation',
    '--disable-notifications', '--disable-popup-blocking'
  ];

  if (proxyInfo) {
    const proxyServer = (proxyInfo.protocol === 'socks5' || proxyInfo.protocol === 'socks4')
      ? `${proxyInfo.protocol}://${proxyInfo.host}:${proxyInfo.port}`
      : `${proxyInfo.host}:${proxyInfo.port}`;
    args.push(`--proxy-server=${proxyServer}`);
    console.log(`[Proxy] Using: ${proxyServer}`);
  }

  let executablePath;
  const paths = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome-stable', '/usr/bin/google-chrome',
    '/usr/bin/chromium-browser', '/usr/bin/chromium',
    '/usr/local/bin/chrome', '/app/.chrome/chrome'
  ].filter(Boolean);
  for (const p of paths) { if (fs.existsSync(p)) { executablePath = p; break; } }

  const opts = { headless: 'new', args, defaultViewport: { width: 1366, height: 768 }, ignoreHTTPSErrors: true, timeout: 60000 };
  if (executablePath) opts.executablePath = executablePath;
  return opts;
}

// ===== إطلاق المتصفح مع اختبار البروكسي =====
export async function launchBrowser(proxyInfo) {
  const opts = buildLaunchOptions(proxyInfo);
  const browser = await puppeteer.launch(opts);

  if (proxyInfo) {
    const testPage = await browser.newPage();
    try {
      if (proxyInfo.username) await testPage.authenticate({ username: proxyInfo.username, password: proxyInfo.password });
      await testPage.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36');
      const res = await testPage.goto('http://ip-api.com/json/?fields=status,country,query', { waitUntil: 'domcontentloaded', timeout: 20000 });
      const body = await res.text();
      const json = JSON.parse(body);
      if (json.status !== 'success') throw new Error('IP API returned: ' + body.slice(0, 100));
      console.log(`[Proxy] ✅ Chrome proxy OK — IP: ${json.query}, Country: ${json.country}`);
    } catch (err) {
      await testPage.close().catch(() => {});
      await browser.close().catch(() => {});
      throw new Error(`البروكسي لا يعمل مع Chrome: ${err.message}\n\nاحذف البروكسي من الإعدادات أو غيّره وأعد المحاولة.`);
    }
    await testPage.close().catch(() => {});
  }

  return browser;
}

// ===== إعداد الصفحة =====
async function setupPage(page, proxyInfo, solveLanguage = 'en') {
  if (proxyInfo?.username) {
    await page.authenticate({ username: proxyInfo.username, password: proxyInfo.password });
  }

  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
    Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3, 4, 5] });
    Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en', 'ar'] });
    window.chrome = { runtime: {}, loadTimes: () => {}, csi: () => {} };
    const origQuery = window.navigator.permissions.query;
    window.navigator.permissions.query = (p) =>
      p.name === 'notifications' ? Promise.resolve({ state: Notification.permission }) : origQuery(p);
    // إخفاء Headless
    Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 1 });
    Object.defineProperty(screen, 'availTop', { get: () => 0 });
  });

  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36');
  await page.setExtraHTTPHeaders({
    'Accept-Language': solveLanguage === 'en' ? 'en-US,en;q=0.9' : 'ar-SA,ar;q=0.9,en-US;q=0.8',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'sec-ch-ua': '"Google Chrome";v="124", "Chromium";v="124"',
    'sec-ch-ua-platform': '"Windows"'
  });
}

// ===== كشف رابط الإتمام =====
async function extractCompletionUrl(page, surveyUrl) {
  try {
    const links = await page.evaluate(() =>
      [...document.querySelectorAll('a[href]')].map(a => a.href).filter(Boolean)
    );
    const pattern = /complete|finish|done|thank|redirect|return|panel|reward|point|credit|token|psid|extsid|close|end/i;
    return links.find(l => pattern.test(l) && l !== surveyUrl) || null;
  } catch { return null; }
}

// ===== ملء رقم الهاتف =====
async function fillPhoneNumbers(page, phone) {
  if (!phone) return 0;
  return await page.evaluate((ph) => {
    let filled = 0;
    const inputs = document.querySelectorAll('input[type="tel"], input[name*="phone"], input[name*="Phone"], input[id*="phone"], input[id*="Phone"], input[placeholder*="phone"], input[placeholder*="Phone"]');
    inputs.forEach(input => {
      if (!input.value && input.offsetParent !== null) {
        input.value = ph;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        filled++;
      }
    });
    return filled;
  }, phone);
}

// ===== حل الاستبيان =====
// options: { isCancelled, startTime, minSurveyTime, solveLanguage, phone }
export async function solveSurvey(surveyUrl, profile, proxyInfo, onProgress, onNeedHelp, options = {}) {
  const {
    isCancelled = () => false,
    startTime = Date.now(),
    minSurveyTime = 0,
    solveLanguage = 'en',
    phone = null,
    userApiKey = null
  } = options;

  let browser;
  try {
    browser = await launchBrowser(proxyInfo);
    const page = await browser.newPage();
    await setupPage(page, proxyInfo, solveLanguage);

    let lastPageUrl = surveyUrl;
    page.on('response', (r) => {
      const url = r.url();
      if (r.status() < 400 && url.startsWith('http') && !/google|analytics|facebook|gtm|doubleclick/i.test(url))
        lastPageUrl = url;
    });

    await onProgress('🌐 Opening survey...');
    await page.goto(surveyUrl, { waitUntil: 'networkidle2', timeout: 45000 });
    await delay(2000, 4000);

    let pageNum = 1;
    let completedUrl = null;
    let noQuestionsCount = 0;
    const errors = [];

    // --- Main survey loop ---
    while (pageNum <= 60) {
      if (isCancelled()) break;

      const currentUrl = page.url();
      const elapsed = formatElapsed(Date.now() - startTime);
      console.log(`[PAGE ${pageNum}] ${currentUrl}`);

      await onProgress(`📄 Page ${pageNum} | ⏱ ${elapsed}`);

      // فحص الإتمام
      const isComplete = await checkIfCompleted(page);
      console.log(`[PAGE ${pageNum}] complete=${isComplete}`);
      if (isComplete) {
        const cLink = await extractCompletionUrl(page, surveyUrl);
        completedUrl = cLink || currentUrl;
        console.log(`[DONE] URL: ${completedUrl}`);
        break;
      }

      // ملء أرقام الهواتف
      if (phone) {
        const filled = await fillPhoneNumbers(page, phone);
        if (filled > 0) console.log(`[Phone] Filled ${filled} phone field(s)`);
      }

      const pageData = await extractPageElements(page);
      console.log(`[PAGE ${pageNum}] questions=${pageData.questions.length} captcha=${pageData.hasCaptcha}`);

      // كابتشا
      if (pageData.hasCaptcha) {
        const screenshot = await page.screenshot({ encoding: 'base64', fullPage: false }).catch(() => null);
        const action = await onNeedHelp({ type: 'captcha', screenshot });
        if (action === 'cancel' || isCancelled()) break;
        await delay(2000, 3000);
        continue;
      }

      // معالجة الأسئلة
      let questionCount = 0;
      for (const question of pageData.questions) {
        if (isCancelled()) break;
        questionCount++;
        try {
          const result = await analyzeQuestion(question.text, question.options, profile, solveLanguage, userApiKey);
          console.log(`[Q${questionCount}] type=${result.type} ans=${result.answer}`);

          if (result.type === 'captcha') {
            const screenshot = await page.screenshot({ encoding: 'base64', fullPage: false }).catch(() => null);
            const action = await onNeedHelp({ type: 'captcha', screenshot });
            if (action === 'cancel' || isCancelled()) { questionCount = -1; break; }
            continue;
          }
          if (result.type === 'uncertain') {
            const screenshot = await page.screenshot({ encoding: 'base64', fullPage: false }).catch(() => null);
            const action = await onNeedHelp({ type: 'uncertain', question: question.text, screenshot });
            if (action === 'cancel' || isCancelled()) { questionCount = -1; break; }
            continue;
          }
          await applyAnswer(page, question, result);
          await delay(600, 1800);
        } catch (err) {
          console.error(`[Q${questionCount}] Error: ${err.message}`);
          errors.push(`Page ${pageNum} Q${questionCount}: ${err.message}`);
        }
      }

      if (questionCount === -1 || isCancelled()) break;

      if (questionCount === 0) {
        noQuestionsCount++;
        if (noQuestionsCount >= 3) {
          const cLink = await extractCompletionUrl(page, surveyUrl);
          completedUrl = cLink || currentUrl;
          break;
        }
        await delay(3000, 5000);
        continue;
      }

      noQuestionsCount = 0;
      await delay(800, 2000);

      // ملء رقم الهاتف مجدداً قبل الضغط على التالي
      if (phone) await fillPhoneNumbers(page, phone);

      const prevUrl = page.url();
      const nextClicked = await clickNextButton(page);
      if (!nextClicked) {
        const cLink = await extractCompletionUrl(page, surveyUrl);
        completedUrl = cLink || currentUrl;
        break;
      }

      // انتظار التنقل
      try {
        await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 10000 });
      } catch {
        await delay(2000, 3000);
      }

      const newUrl = page.url();
      if (newUrl !== prevUrl) lastPageUrl = newUrl;
      pageNum++;
    }

    // انتظار الحد الأدنى للوقت
    if (minSurveyTime > 0) {
      const elapsed = Date.now() - startTime;
      const minMs = minSurveyTime * 60 * 1000;
      if (elapsed < minMs) {
        const waitMs = minMs - elapsed;
        await onProgress(`⏳ Waiting minimum time... (${formatElapsed(waitMs)} remaining)`);
        await delay(waitMs, waitMs + 1000);
      }
    }

    const finalUrl = completedUrl || page.url() || lastPageUrl;
    const wasCancelled = isCancelled();
    await browser.close();
    return { success: !wasCancelled, cancelled: wasCancelled, url: finalUrl, errors, pagesSolved: pageNum };

  } catch (err) {
    if (browser) await browser.close().catch(() => {});
    throw err;
  }
}

// ===== استخراج عناصر الصفحة =====
async function extractPageElements(page) {
  return await page.evaluate(() => {
    const questions = [];
    let hasCaptcha = false;

    if (document.querySelector('.g-recaptcha, .h-captcha, [data-sitekey], #captcha, iframe[src*="recaptcha"], iframe[src*="hcaptcha"]') ||
        /captcha|robot|human verification/i.test(document.body.innerText))
      hasCaptcha = true;

    function findQuestionText(el) {
      const containers = [
        el.closest('fieldset'),
        el.closest('[class*="question"]'), el.closest('[class*="Question"]'),
        el.closest('[class*="item"]'), el.closest('.form-group'),
        el.closest('li'), el.closest('tr'), el.closest('div')
      ].filter(Boolean);
      for (const container of containers) {
        const textEl = container.querySelector('legend, h1, h2, h3, h4, h5, p, [class*="text"], [class*="label"], [class*="title"], [class*="question"]');
        if (textEl && textEl !== el && textEl.innerText.trim().length > 2) return textEl.innerText.trim().slice(0, 400);
        const clone = container.cloneNode(true);
        clone.querySelectorAll('input,select,textarea,button,script,style,svg').forEach(e => e.remove());
        const txt = clone.innerText.trim();
        if (txt.length > 2 && txt.length < 500) return txt;
      }
      if (el.id) {
        const lbl = document.querySelector(`label[for="${el.id}"]`);
        if (lbl) return lbl.innerText.trim();
      }
      return el.placeholder || el.name || '';
    }

    // Radio groups
    const radioGroups = {};
    document.querySelectorAll('input[type="radio"]').forEach(r => {
      if (!r.name) return;
      if (!radioGroups[r.name]) radioGroups[r.name] = [];
      radioGroups[r.name].push(r);
    });
    Object.entries(radioGroups).forEach(([name, radios], i) => {
      const options = radios.map(r => {
        const lbl = document.querySelector(`label[for="${r.id}"]`) || r.closest('label');
        return (lbl?.innerText || r.value || '').trim();
      }).filter(t => t.length > 0);
      questions.push({ id: `r_${i}`, type: 'radio', text: findQuestionText(radios[0]), options, elements: radios.map(r => ({ id: r.id, name: r.name, value: r.value })) });
    });

    // Checkbox groups
    const cbGroups = {};
    document.querySelectorAll('input[type="checkbox"]').forEach(c => {
      if (!c.name) return;
      const key = c.name.replace(/\[\]$/, '');
      if (!cbGroups[key]) cbGroups[key] = [];
      cbGroups[key].push(c);
    });
    Object.entries(cbGroups).forEach(([name, checks], i) => {
      const options = checks.map(c => {
        const lbl = document.querySelector(`label[for="${c.id}"]`) || c.closest('label');
        return (lbl?.innerText || c.value || '').trim();
      }).filter(t => t.length > 0);
      questions.push({ id: `c_${i}`, type: 'checkbox', text: findQuestionText(checks[0]), options, elements: checks.map(c => ({ id: c.id, name: c.name, value: c.value })) });
    });

    // Selects
    document.querySelectorAll('select').forEach((el, i) => {
      if (el.closest('[class*="captcha"]')) return;
      const options = [...el.options].map(o => o.text.trim()).filter(t => t && !/^[-—]|^select|^choose|^اختر|^--/i.test(t));
      if (options.length === 0) return;
      questions.push({ id: `s_${i}`, type: 'select', text: findQuestionText(el), options, selector: el.id ? `#${el.id}` : `[name="${el.name}"]`, name: el.name });
    });

    // Text inputs
    document.querySelectorAll('textarea, input[type="text"], input[type="email"], input[type="number"]').forEach((el, i) => {
      if (el.closest('[class*="captcha"],[class*="search"]') || el.offsetParent === null) return;
      const txt = findQuestionText(el) || el.placeholder || '';
      if (!txt || txt.length < 2) return;
      // تخطي حقول الهاتف (ستُملأ تلقائياً)
      if (/phone|tel|mobile|هاتف|جوال/i.test(el.name + el.id + el.placeholder)) return;
      questions.push({ id: `t_${i}`, type: el.tagName === 'TEXTAREA' ? 'textarea' : 'text', text: txt, options: [], selector: el.id ? `#${el.id}` : `[name="${el.name}"]`, name: el.name });
    });

    return { questions, hasCaptcha };
  });
}

// ===== تطبيق الإجابة =====
async function applyAnswer(page, question, result) {
  try {
    if (question.type === 'radio' && result.type === 'choice') {
      await page.evaluate((q, answer) => {
        const name = q.elements?.[0]?.name;
        if (!name) return;
        const radios = [...document.querySelectorAll(`input[name="${name}"]`)];
        // ابحث عن الخيار المناسب
        let target = radios.find(r => {
          const lbl = document.querySelector(`label[for="${r.id}"]`) || r.closest('label');
          const txt = (lbl?.innerText || r.value || '').toLowerCase();
          return txt.includes(answer.toLowerCase()) || r.value === answer;
        });
        // fallback: اختر بالرقم إذا كان الجواب رقماً
        if (!target && /^\d+$/.test(answer)) {
          const idx = parseInt(answer) - 1;
          target = radios[idx] || radios[0];
        }
        if (!target) target = radios[0];
        target.click();
        target.dispatchEvent(new Event('change', { bubbles: true }));
      }, question, result.answer);

    } else if (question.type === 'checkbox' && (result.type === 'choice' || result.type === 'multi')) {
      await page.evaluate((q, result) => {
        const answers = Array.isArray(result.answers) ? result.answers : [result.answer];
        q.elements.forEach(el => {
          const input = document.querySelector(`#${el.id}`) || document.querySelector(`[name="${el.name}"][value="${el.value}"]`);
          if (!input) return;
          const lbl = document.querySelector(`label[for="${input.id}"]`) || input.closest('label');
          const txt = (lbl?.innerText || input.value || '').toLowerCase();
          const shouldCheck = answers.some(a => txt.includes(a.toLowerCase()) || input.value === a);
          if (shouldCheck !== input.checked) {
            input.click();
            input.dispatchEvent(new Event('change', { bubbles: true }));
          }
        });
      }, question, result);

    } else if ((question.type === 'text' || question.type === 'textarea') && result.type === 'text') {
      const sel = question.selector;
      if (sel) await humanType(page, sel, result.answer);

    } else if (question.type === 'select' && result.type === 'choice') {
      const sel = question.selector;
      if (!sel) return;
      await page.evaluate((selector, answer) => {
        const el = document.querySelector(selector);
        if (!el) return;
        const opt = [...el.options].find(o => o.text.toLowerCase().includes(answer.toLowerCase()) || o.value === answer);
        if (opt) {
          el.value = opt.value;
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }, sel, result.answer);
    }
  } catch (err) { console.error('[applyAnswer]', err.message); }
}

// ===== النقر على زر التالي =====
async function clickNextButton(page) {
  const result = await page.evaluate(() => {
    const nextPat = /next|التالي|continue|submit|إرسال|متابعة|forward|proceed|done|finish|complete|ok\b|موافق|تأكيد|confirm|save|حفظ/i;

    // 1. زر بنص واضح
    const allBtns = [...document.querySelectorAll('button, input[type="submit"], input[type="button"], input[type="image"]')];
    const namedBtn = allBtns.find(b => {
      if (b.disabled || b.offsetParent === null) return false;
      const t = (b.innerText || b.value || b.title || b.alt || '').trim();
      return nextPat.test(t);
    });
    if (namedBtn) { namedBtn.click(); return { ok: true, via: namedBtn.innerText || namedBtn.value }; }

    // 2. رابط بنص واضح
    const links = [...document.querySelectorAll('a[href]')];
    const namedLink = links.find(a => nextPat.test(a.innerText || a.textContent || ''));
    if (namedLink) { namedLink.click(); return { ok: true, via: 'link:' + namedLink.innerText.trim() }; }

    // 3. آخر زر مرئي في النموذج
    const visibleBtns = allBtns.filter(b => {
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && !b.disabled && b.type !== 'reset' && b.type !== 'button';
    });
    if (visibleBtns.length > 0) {
      const last = visibleBtns[visibleBtns.length - 1];
      last.click();
      return { ok: true, via: 'last:' + (last.innerText || last.value) };
    }

    return { ok: false };
  });
  console.log(`[Next] ${JSON.stringify(result)}`);
  return result.ok;
}

// ===== هل اكتمل الاستبيان؟ =====
async function checkIfCompleted(page) {
  return await page.evaluate(() => {
    const text = document.body.innerText.toLowerCase();
    const url = window.location.href.toLowerCase();
    const words = ['thank you', 'شكراً', 'شكرا', 'شكرًا', 'تم الإرسال', 'اكتمل', 'completed',
      'finished', 'survey complete', 'response recorded', 'well done', 'تم التسجيل',
      'has been submitted', 'submission received', 'you have finished', 'survey is complete',
      'your response has', 'thank you for', 'you\'ve completed'];
    const urlWords = /complete|finish|thank|done|end\b|submit.*success/i;
    return words.some(w => text.includes(w)) || urlWords.test(url);
  });
}
