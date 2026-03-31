import 'dotenv/config';
import TelegramBot from 'node-telegram-bot-api';
import { t, getRoleLabel } from './i18n.mjs';
import {
  getUser, getAllUsers, setUser, getUserRole, banUser, unbanUser, isUserBanned,
  setUserPermissions, getUserPermissions, hasPermission,
  getUserSettings, setUserSettings, getUserApiKey, setUserApiKey,
  getAccounts, getAccount, saveAccount, deleteAccount, generateAccountId,
  logError, getErrorLog, clearErrorLog,
  getSurveySites, addSurveySite, removeSurveySite,
  logSurveyResult, getSurveyHistory
} from './db.mjs';
import { saveProxy, loadProxy, clearProxy, parseProxyUrl, verifyProxy } from './proxy.mjs';
import { solveSurvey } from './surveySolver.mjs';
import { generateAIProfile } from './aiSolver.mjs';
import { getProfile, saveProfile, formatProfileForDisplay, PROFILE_FIELDS } from './profile.mjs';

const TOKEN = process.env.BOT_TOKEN;
const OWNER_ID = parseInt(process.env.ADMIN_ID || '0');

if (!TOKEN) { console.error('❌ BOT_TOKEN required'); process.exit(1); }
if (!OWNER_ID) { console.error('❌ ADMIN_ID required'); process.exit(1); }

const bot = new TelegramBot(TOKEN, { polling: true });
const states = {};      // { userId: { action, data } }
const surveys = {};     // { surveyKey: { url, startTime, cancelled, waitForInput, accountId, userId, chatId, msgId } }

console.log(`🤖 Bot started | Owner: ${OWNER_ID}`);

// ==================== HELPERS ====================
function escHtml(str) {
  return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
function getLang(userId) { return getUserSettings(userId).language || 'ar'; }
function getSolveLang(userId) { return getUserSettings(userId).solveLanguage || 'en'; }
function getMinTime(userId) { return getUserSettings(userId).minSurveyTime || 0; }
function tr(userId, key, ...args) { return t(getLang(userId), key, ...args); }

function isOwner(userId) { return Number(userId) === OWNER_ID; }
function isAdmin(userId) {
  if (isOwner(userId)) return true;
  const user = getUser(userId);
  return user?.role === 'admin';
}
function canAccess(userId) {
  if (isOwner(userId)) return true;
  const user = getUser(userId);
  if (!user) return false;
  if (isUserBanned(userId, OWNER_ID)) return false;
  return true;
}

function userMainMenu(userId) {
  const lang = getLang(userId);
  const role = getUserRole(userId, OWNER_ID);
  const rows = [
    [t(lang,'menu_solve'), t(lang,'menu_accounts')],
    [t(lang,'menu_profile'), t(lang,'menu_proxy')],
    [t(lang,'menu_settings'), t(lang,'menu_reports')],
    [t(lang,'menu_sites'), t(lang,'menu_help')],
  ];
  if (isAdmin(userId)) rows.push([t(lang,'menu_admin')]);
  return { keyboard: rows, resize_keyboard: true };
}

async function safeSend(chatId, text, opts = {}) {
  try { return await bot.sendMessage(chatId, text, { parse_mode: 'HTML', ...opts }); } catch {}
}
async function safeEdit(chatId, msgId, text, opts = {}) {
  try { return await bot.editMessageText(text, { chat_id: chatId, message_id: msgId, parse_mode: 'HTML', ...opts }); } catch {}
}

function formatElapsed(ms) {
  const s = Math.floor(ms / 1000), m = Math.floor(s / 60);
  return m > 0 ? `${m}m ${s % 60}s` : `${s}s`;
}

// ==================== START & ROUTING ====================
bot.onText(/\/start/, async (msg) => {
  const userId = msg.from.id;
  const chatId = msg.chat.id;
  const lang = getLang(userId);
  if (!canAccess(userId) && !isOwner(userId)) {
    if (isUserBanned(userId, OWNER_ID)) {
      const user = getUser(userId);
      return safeSend(chatId, user?.banInfo?.reason ? tr(userId,'banned_reason', user.banInfo.reason) : tr(userId,'banned'));
    }
    return safeSend(chatId, tr(userId,'unauthorized'));
  }
  // Register user if new
  if (!getUser(userId) && !isOwner(userId)) setUser(userId, { role: 'user' });
  const role = getUserRole(userId, OWNER_ID);
  await safeSend(chatId, tr(userId,'start_msg', getRoleLabel(lang, role)), { reply_markup: userMainMenu(userId) });
});

bot.onText(/\/help/, async (msg) => {
  if (!canAccess(msg.from.id) && !isOwner(msg.from.id)) return;
  await safeSend(msg.chat.id, tr(msg.from.id,'help_text'));
});

bot.onText(/\/status/, async (msg) => {
  const userId = msg.from.id;
  const active = Object.values(surveys).filter(s => s.userId === userId);
  if (active.length === 0) return safeSend(msg.chat.id, tr(userId,'no_active_survey'));
  const list = active.map(s => `🔗 ${escHtml(s.url)}\n⏱ ${formatElapsed(Date.now()-s.startTime)}`).join('\n\n');
  await safeSend(msg.chat.id, tr(userId,'active_surveys', list));
});

bot.onText(/\/cancel/, async (msg) => {
  const userId = msg.from.id;
  const active = Object.values(surveys).filter(s => s.userId === userId);
  if (active.length === 0) return safeSend(msg.chat.id, tr(userId,'no_active_survey'));
  active.forEach(s => {
    s.cancelled = true;
    if (s.waitForInput) { s.waitForInput('cancel'); s.waitForInput = null; }
  });
  await safeSend(msg.chat.id, tr(userId,'survey_cancelled'));
});

// ==================== MESSAGE ROUTER ====================
bot.on('message', async (msg) => {
  const userId = msg.from.id;
  const chatId = msg.chat.id;
  const text = (msg.text || '').trim();
  if (!text || !msg.from) return;

  if (!canAccess(userId) && !isOwner(userId)) {
    if (isUserBanned(userId, OWNER_ID)) return safeSend(chatId, tr(userId,'banned'));
    return safeSend(chatId, tr(userId,'unauthorized'));
  }

  // Handle waiting for captcha/uncertain input
  const activeSurveyKey = Object.keys(surveys).find(k => surveys[k].userId === userId && surveys[k].waitForInput);
  if (activeSurveyKey) {
    const survey = surveys[activeSurveyKey];
    const lang = getLang(userId);
    const continueBtn = t(lang,'captcha_continue');
    const cancelBtn = t(lang,'captcha_cancel');
    if (text === continueBtn || text === '✅ Continue' || text === '✅ استمر') {
      survey.waitForInput('continue');
      survey.waitForInput = null;
      return safeSend(chatId, '▶️ Continuing...', { reply_markup: { keyboard: [[tr(userId,'cancel_survey_btn')]], resize_keyboard: true } });
    }
    if (text === cancelBtn || text === '❌ Cancel Survey' || text === '❌ إلغاء الاستبيان') {
      survey.cancelled = true;
      survey.waitForInput('cancel');
      survey.waitForInput = null;
      return safeSend(chatId, tr(userId,'survey_cancelled'), { reply_markup: userMainMenu(userId) });
    }
  }

  // Cancel active survey
  const activeSurvey = Object.values(surveys).find(s => s.userId === userId);
  if (text === tr(userId,'cancel_survey_btn') || text === '🛑 إلغاء الاستبيان' || text === '🛑 Cancel Survey') {
    if (activeSurvey) {
      activeSurvey.cancelled = true;
      if (activeSurvey.waitForInput) { activeSurvey.waitForInput('cancel'); activeSurvey.waitForInput = null; }
      return safeSend(chatId, tr(userId,'survey_cancelled'), { reply_markup: userMainMenu(userId) });
    }
    return safeSend(chatId, tr(userId,'no_active_survey'));
  }

  // Handle state machine
  const state = states[userId];
  if (state?.action) { await handleState(userId, chatId, text, msg, state); return; }

  // Direct URL → solve survey
  if (text.startsWith('http://') || text.startsWith('https://')) {
    await startSurvey(chatId, userId, text); return;
  }

  const lang = getLang(userId);
  // Main menu routing
  switch (text) {
    case t(lang,'menu_solve'): return safeSend(chatId, tr(userId,'send_url'));
    case t(lang,'menu_profile'): return showProfileMenu(chatId, userId);
    case t(lang,'menu_accounts'): return showAccountsMenu(chatId, userId);
    case t(lang,'menu_proxy'): return showProxyMenu(chatId, userId);
    case t(lang,'menu_settings'): return showSettingsMenu(chatId, userId);
    case t(lang,'menu_reports'): return showReportsMenu(chatId, userId);
    case t(lang,'menu_sites'): return showSitesMenu(chatId, userId);
    case t(lang,'menu_admin'): if (isAdmin(userId)) return showAdminMenu(chatId, userId); break;
    case t(lang,'menu_help'): return safeSend(chatId, tr(userId,'help_text'));
    default: await safeSend(chatId, tr(userId,'unknown_command'));
  }
});

// ==================== SURVEY ====================
async function startSurvey(chatId, userId, url, accountId = null) {
  if (!hasPermission(userId, OWNER_ID, 'canSolve') && !isOwner(userId))
    return safeSend(chatId, tr(userId,'no_permission'));

  const surveyKey = `${userId}_${Date.now()}`;
  if (Object.values(surveys).some(s => s.userId === userId && !s.cancelled))
    return safeSend(chatId, tr(userId,'survey_active'));

  // Load account/profile/proxy/phone
  let profile, phone, proxyData;
  if (accountId) {
    const acc = getAccount(accountId);
    profile = acc?.profile || getProfile(userId);
    phone = acc?.phone || null;
    proxyData = acc?.proxy || loadProxy();
  } else {
    // Use selected account if any
    const userSettings = getUserSettings(userId);
    const selectedAccountId = userSettings.selectedAccountId;
    if (selectedAccountId) {
      const acc = getAccount(selectedAccountId);
      if (acc) { profile = acc.profile; phone = acc.phone; proxyData = acc.proxy || loadProxy(); }
    }
    if (!profile) { profile = getProfile(userId); proxyData = loadProxy(); }
  }

  const statusMsg = await safeSend(chatId, tr(userId,'survey_start', escHtml(url)),
    { reply_markup: { keyboard: [[tr(userId,'cancel_survey_btn')]], resize_keyboard: true } });

  const startTime = Date.now();
  surveys[surveyKey] = { url, startTime, cancelled: false, waitForInput: null, userId, chatId, accountId, msgId: statusMsg?.message_id };

  const safeEditMsg = async (text) => {
    if (statusMsg?.message_id) await safeEdit(chatId, statusMsg.message_id, text);
  };

  try {
    const result = await solveSurvey(url, profile, proxyData,
      // onProgress
      async (msg) => {
        if (surveys[surveyKey]?.cancelled) return;
        const elapsed = formatElapsed(Date.now() - startTime);
        await safeEditMsg(tr(userId,'survey_progress', escHtml(url), escHtml(msg), elapsed));
      },
      // onNeedHelp - returns promise resolved by user
      async ({ type, question, screenshot }) => {
        const lang = getLang(userId);
        const msg = type === 'captcha'
          ? t(lang,'captcha_detected')
          : t(lang,'uncertain_q', escHtml(question || ''));
        await safeEditMsg(msg + '\n\n' + t(lang,'captcha_waiting'));
        if (screenshot) {
          const buf = Buffer.from(screenshot, 'base64');
          await bot.sendPhoto(chatId, buf, { caption: '📸 Screenshot' }).catch(() => {});
        }
        await safeSend(chatId, '⬇️', {
          reply_markup: {
            keyboard: [[t(lang,'captcha_continue')], [t(lang,'captcha_cancel')]],
            resize_keyboard: true, one_time_keyboard: true
          }
        });
        // Wait for user input (resolved in message handler)
        return new Promise((resolve) => { surveys[surveyKey].waitForInput = resolve; });
      },
      // options
      {
        isCancelled: () => surveys[surveyKey]?.cancelled === true,
        startTime,
        minSurveyTime: getMinTime(userId),
        solveLanguage: getSolveLang(userId),
        phone,
        userApiKey: getUserApiKey(userId)
      }
    );

    const wasCancelled = surveys[surveyKey]?.cancelled || result.cancelled;
    delete surveys[surveyKey];
    logSurveyResult(userId, accountId, url, { success: result.success, url: result.url, errors: result.errors, pages: result.pagesSolved });

    if (wasCancelled) {
      await safeEditMsg(tr(userId,'survey_cancelled'));
    } else if (result.success) {
      await safeEditMsg(tr(userId,'survey_done', escHtml(result.url)));
      await safeSend(chatId, result.url, { reply_markup: userMainMenu(userId) });
      if (result.errors?.length > 0)
        await safeSend(chatId, `⚠️ Minor issues during solving:\n${result.errors.slice(0,5).map(e=>`• ${escHtml(e)}`).join('\n')}`);
    }
  } catch (err) {
    delete surveys[surveyKey];
    console.error('[Survey Error]', err.message, err.stack);
    logError(userId, url, err.message, 'survey');
    if (err.message.startsWith('QUOTA_EXCEEDED')) {
      await safeEditMsg(tr(userId,'quota_error'));
      await safeSend(chatId, '⬇️', { reply_markup: userMainMenu(userId), disable_web_page_preview: true });
    } else {
      await safeEditMsg(tr(userId,'survey_error', escHtml(err.message)));
      await safeSend(chatId, '⬇️', { reply_markup: userMainMenu(userId) });
    }
  }
}

// ==================== PROFILE ====================
async function showProfileMenu(chatId, userId) {
  const profile = getProfile(userId);
  const lang = getLang(userId);
  let text = `${t(lang,'profile_title')}\n\n`;
  if (profile && Object.keys(profile).length > 0) {
    text += formatProfileForDisplay(profile);
  } else {
    text += t(lang,'profile_empty');
  }
  await safeSend(chatId, text, {
    reply_markup: {
      inline_keyboard: [
        [{ text: t(lang,'profile_edit'), callback_data: 'profile_edit' }],
        [{ text: t(lang,'profile_ai_gen'), callback_data: 'profile_ai_gen' }],
        [{ text: t(lang,'profile_phone'), callback_data: 'profile_phone' }],
        [{ text: t(lang,'back'), callback_data: 'back_main' }]
      ]
    }
  });
}

// ==================== ACCOUNTS ====================
async function showAccountsMenu(chatId, userId) {
  const lang = getLang(userId);
  const accounts = getAccounts(userId);
  const settings = getUserSettings(userId);
  let text = `${t(lang,'accounts_title')}\n\n`;

  if (accounts.length === 0) {
    text += t(lang,'accounts_empty');
  } else {
    accounts.forEach((acc, i) => {
      const selected = settings.selectedAccountId === acc.id;
      text += `${selected ? '✅' : '⬜'} <b>${escHtml(acc.name)}</b> [${acc.id.slice(-6)}]\n`;
      if (acc.profile?.age) text += `  👤 ${acc.profile.name || ''} | Age: ${acc.profile.age}\n`;
      if (acc.phone) text += `  📱 ${acc.phone}\n`;
      text += '\n';
    });
  }

  const keyboard = [];
  accounts.forEach(acc => {
    keyboard.push([
      { text: `✅ ${acc.name}`, callback_data: `acc_select_${acc.id}` },
      { text: '🤖 AI Profile', callback_data: `acc_ai_${acc.id}` },
      { text: '🗑', callback_data: `acc_del_${acc.id}` }
    ]);
  });
  keyboard.push([{ text: t(lang,'account_add'), callback_data: 'acc_add' }]);
  keyboard.push([{ text: t(lang,'back'), callback_data: 'back_main' }]);

  await safeSend(chatId, text, { reply_markup: { inline_keyboard: keyboard } });
}

// ==================== PROXY ====================
async function showProxyMenu(chatId, userId) {
  const lang = getLang(userId);
  if (!hasPermission(userId, OWNER_ID, 'canProxy') && !isOwner(userId))
    return safeSend(chatId, t(lang,'no_permission'));
  const proxy = loadProxy();
  const text = `${t(lang,'proxy_title')}\n\n${proxy ? t(lang,'proxy_current', proxy.full) : t(lang,'proxy_none')}`;
  await safeSend(chatId, text, {
    reply_markup: {
      inline_keyboard: [
        [{ text: t(lang,'proxy_add'), callback_data: 'proxy_add' }],
        [{ text: t(lang,'proxy_check'), callback_data: 'proxy_check' }],
        [{ text: t(lang,'proxy_delete'), callback_data: 'proxy_delete' }],
        [{ text: t(lang,'back'), callback_data: 'back_main' }]
      ]
    }
  });
}

// ==================== SETTINGS ====================
async function showSettingsMenu(chatId, userId) {
  const lang = getLang(userId);
  const settings = getUserSettings(userId);
  const hasApiKey = !!settings.userApiKey;
  const text = `${t(lang,'settings_title')}\n\n` +
    `🌐 Bot Language: <b>${settings.language === 'ar' ? '🇸🇦 Arabic' : '🇬🇧 English'}</b>\n` +
    `📝 Solve Language: <b>${settings.solveLanguage === 'en' ? '🇬🇧 English' : '🇸🇦 Arabic'}</b>\n` +
    `⏱ Min Time: <b>${settings.minSurveyTime || 0} min</b>\n` +
    `🔑 AI Key: <b>${hasApiKey ? '✅ Personal Key' : '🔲 Bot Key'}</b>`;
  await safeSend(chatId, text, {
    reply_markup: {
      inline_keyboard: [
        [{ text: t(lang,'settings_language'), callback_data: 'set_lang' }],
        [{ text: t(lang,'settings_solve_lang'), callback_data: 'set_solve_lang' }],
        [{ text: t(lang,'settings_min_time'), callback_data: 'set_min_time' }],
        [{ text: t(lang,'settings_api_key'), callback_data: 'set_api_key' }],
        [{ text: t(lang,'back'), callback_data: 'back_main' }]
      ]
    }
  });
}

async function showApiKeyMenu(chatId, userId) {
  const lang = getLang(userId);
  const hasApiKey = !!getUserApiKey(userId);
  const kb = [
    [{ text: t(lang,'api_key_add_btn'), callback_data: 'api_key_add' }],
  ];
  if (hasApiKey) kb.push([{ text: t(lang,'api_key_del_btn'), callback_data: 'api_key_del' }]);
  kb.push([{ text: t(lang,'back'), callback_data: 'settings_back' }]);
  await safeSend(chatId, t(lang,'api_key_title', hasApiKey), {
    reply_markup: { inline_keyboard: kb },
    disable_web_page_preview: true
  });
}

// ==================== REPORTS ====================
async function showReportsMenu(chatId, userId) {
  const lang = getLang(userId);
  const keyboard = [
    [{ text: t(lang,'report_survey'), callback_data: 'report_my_surveys' }],
    [{ text: t(lang,'back'), callback_data: 'back_main' }]
  ];
  if (isAdmin(userId)) keyboard.splice(1, 0, [{ text: t(lang,'report_bot'), callback_data: 'report_bot_errors' }]);
  await safeSend(chatId, t(lang,'reports_title'), { reply_markup: { inline_keyboard: keyboard } });
}

// ==================== SURVEY SITES ====================
async function showSitesMenu(chatId, userId) {
  const lang = getLang(userId);
  const sites = getSurveySites();
  let text = `${t(lang,'sites_title')}\n\n`;
  sites.forEach((s, i) => { text += `${i+1}. <b>${escHtml(s.name)}</b> — <code>${escHtml(s.url)}</code>\n`; if (s.notes) text += `   📝 ${escHtml(s.notes)}\n`; });
  const keyboard = [];
  if (hasPermission(userId, OWNER_ID, 'canSites') || isOwner(userId)) {
    keyboard.push([{ text: t(lang,'sites_add'), callback_data: 'sites_add' }]);
    // Build remove buttons in groups of 3
    const chunks = [];
    sites.forEach((s, i) => { const ci = Math.floor(i/3); if (!chunks[ci]) chunks[ci]=[]; chunks[ci].push({ text: `🗑 ${s.name}`, callback_data: `sites_del_${s.id}` }); });
    chunks.forEach(row => keyboard.push(row));
  }
  keyboard.push([{ text: t(lang,'back'), callback_data: 'back_main' }]);
  await safeSend(chatId, text, { reply_markup: { inline_keyboard: keyboard } });
}

// ==================== ADMIN ====================
async function showAdminMenu(chatId, userId) {
  if (!isAdmin(userId)) return safeSend(chatId, tr(userId,'no_permission'));
  const lang = getLang(userId);
  const allUsers = getAllUsers();
  const totalUsers = Object.keys(allUsers).length;
  const activeSurveysCount = Object.keys(surveys).length;
  const text = `${t(lang,'admin_title')}\n\n👥 Users: ${totalUsers}\n🔄 Active Surveys: ${activeSurveysCount}`;
  const kb = [
    [{ text: t(lang,'admin_users'), callback_data: 'admin_users' }],
    [{ text: t(lang,'admin_bot_log'), callback_data: 'admin_bot_log' }],
    [{ text: t(lang,'admin_stats'), callback_data: 'admin_stats' }],
    [{ text: t(lang,'admin_broadcast'), callback_data: 'admin_broadcast' }],
    [{ text: t(lang,'back'), callback_data: 'back_main' }]
  ];
  await safeSend(chatId, text, { reply_markup: { inline_keyboard: kb } });
}

async function showUsersPanel(chatId, userId) {
  if (!isAdmin(userId)) return;
  const lang = getLang(userId);
  const allUsers = getAllUsers();
  let text = `👥 <b>Users (${Object.keys(allUsers).length}):</b>\n\n`;
  Object.values(allUsers).slice(0, 20).forEach(u => {
    const role = getUserRole(u.userId, OWNER_ID);
    text += `• <code>${u.userId}</code> — ${getRoleLabel(lang, role)}\n`;
  });
  const kb = [
    [{ text: t(lang,'admin_add_user'), callback_data: 'admin_add_user' }],
    [{ text: t(lang,'admin_ban'), callback_data: 'admin_ban_user' }],
    [{ text: t(lang,'admin_unban'), callback_data: 'admin_unban_user' }],
    [{ text: t(lang,'admin_set_admin'), callback_data: 'admin_make_admin' }],
    [{ text: t(lang,'admin_remove_admin'), callback_data: 'admin_demote' }],
    [{ text: t(lang,'admin_permissions'), callback_data: 'admin_perms' }],
    [{ text: t(lang,'back'), callback_data: 'admin_back' }]
  ];
  await safeSend(chatId, text, { reply_markup: { inline_keyboard: kb } });
}

// ==================== CALLBACK QUERY ====================
bot.on('callback_query', async (q) => {
  const userId = q.from.id;
  const chatId = q.message.chat.id;
  const data = q.data;
  const lang = getLang(userId);
  await bot.answerCallbackQuery(q.id).catch(() => {});

  if (!canAccess(userId) && !isOwner(userId)) return;

  // --- Back ---
  if (data === 'back_main') {
    await safeSend(chatId, tr(userId,'start_msg', getRoleLabel(lang, getUserRole(userId, OWNER_ID))), { reply_markup: userMainMenu(userId) });
    return;
  }
  if (data === 'admin_back') return showAdminMenu(chatId, userId);

  // --- Profile ---
  if (data === 'profile_edit') {
    states[userId] = { action: 'profile_field_select' };
    const fields = PROFILE_FIELDS.slice(0, 20);
    const kb = fields.map((f, i) => [{ text: f.label, callback_data: `pf_${f.key}` }]);
    kb.push([{ text: t(lang,'back'), callback_data: 'back_main' }]);
    return safeSend(chatId, '✏️ Select field to edit:', { reply_markup: { inline_keyboard: kb } });
  }
  if (data === 'profile_ai_gen') {
    await safeSend(chatId, t(lang,'profile_ai_generating'));
    try {
      const aiProfile = await generateAIProfile('', getUserApiKey(userId));
      const current = getProfile(userId) || {};
      saveProfile(userId, { ...current, ...aiProfile });
      await safeSend(chatId, `${t(lang,'profile_ai_done')}\n\n${formatProfileForDisplay(aiProfile)}`);
    } catch (err) {
      if (err.message.startsWith('QUOTA_EXCEEDED')) {
        await safeSend(chatId, t(lang,'quota_error'), { disable_web_page_preview: true });
      } else {
        await safeSend(chatId, t(lang,'profile_ai_error', escHtml(err.message)));
      }
    }
    return showProfileMenu(chatId, userId);
  }
  if (data === 'profile_phone') {
    states[userId] = { action: 'set_phone' };
    return safeSend(chatId, '📱 Send your phone number:');
  }
  if (data.startsWith('pf_')) {
    const key = data.slice(3);
    const field = PROFILE_FIELDS.find(f => f.key === key);
    if (!field) return;
    if (field.options) {
      const kb = field.options.map(o => [{ text: o, callback_data: `pfv_${key}_${o}` }]);
      return safeSend(chatId, `Select for <b>${field.label}</b>:`, { reply_markup: { inline_keyboard: kb } });
    }
    states[userId] = { action: 'profile_set_field', field: key };
    return safeSend(chatId, `Enter value for <b>${field.label}</b>:`);
  }
  if (data.startsWith('pfv_')) {
    const parts = data.slice(4).split('_');
    const key = parts[0];
    const value = parts.slice(1).join('_');
    const profile = getProfile(userId) || {};
    profile[key] = value;
    saveProfile(userId, profile);
    await safeSend(chatId, t(lang,'profile_saved'));
    return showProfileMenu(chatId, userId);
  }

  // --- Accounts ---
  if (data === 'acc_add') {
    states[userId] = { action: 'acc_name' };
    return safeSend(chatId, t(lang,'account_name_ask'));
  }
  if (data.startsWith('acc_select_')) {
    const accId = data.slice(11);
    setUserSettings(userId, { selectedAccountId: accId });
    const acc = getAccount(accId);
    await safeSend(chatId, t(lang,'account_selected', escHtml(acc?.name || accId)));
    return showAccountsMenu(chatId, userId);
  }
  if (data.startsWith('acc_del_')) {
    const accId = data.slice(8);
    deleteAccount(accId);
    const settings = getUserSettings(userId);
    if (settings.selectedAccountId === accId) setUserSettings(userId, { selectedAccountId: null });
    await safeSend(chatId, t(lang,'account_deleted'));
    return showAccountsMenu(chatId, userId);
  }
  if (data.startsWith('acc_ai_')) {
    const accId = data.slice(7);
    const acc = getAccount(accId);
    if (!acc) return;
    await safeSend(chatId, t(lang,'profile_ai_generating'));
    try {
      const aiProfile = await generateAIProfile('', getUserApiKey(userId));
      acc.profile = aiProfile;
      saveAccount(acc);
      await safeSend(chatId, `${t(lang,'profile_ai_done')}\n\n${formatProfileForDisplay(aiProfile)}`);
    } catch (err) {
      if (err.message.startsWith('QUOTA_EXCEEDED')) {
        await safeSend(chatId, t(lang,'quota_error'), { disable_web_page_preview: true });
      } else {
        await safeSend(chatId, t(lang,'profile_ai_error', escHtml(err.message)));
      }
    }
    return showAccountsMenu(chatId, userId);
  }

  // --- Proxy ---
  if (data === 'proxy_add') {
    states[userId] = { action: 'proxy_input' };
    return safeSend(chatId, t(lang,'proxy_ask'));
  }
  if (data === 'proxy_check') {
    const proxy = loadProxy();
    if (!proxy) return safeSend(chatId, t(lang,'proxy_none'));
    await safeSend(chatId, t(lang,'proxy_checking'));
    const res = await verifyProxy(proxy.full);
    return safeSend(chatId, res.ok ? t(lang,'proxy_ok', res.msg || proxy.full) : t(lang,'proxy_fail', res.error));
  }
  if (data === 'proxy_delete') {
    clearProxy();
    return safeSend(chatId, t(lang,'proxy_deleted'));
  }

  // --- Settings ---
  if (data === 'set_lang') {
    return safeSend(chatId, '🌐 Choose bot language:', {
      reply_markup: { inline_keyboard: [
        [{ text: t(lang,'lang_ar'), callback_data: 'lang_ar' }, { text: t(lang,'lang_en'), callback_data: 'lang_en' }]
      ]}
    });
  }
  if (data === 'lang_ar') { setUserSettings(userId, { language: 'ar' }); return safeSend(chatId, '✅ اللغة: العربية'); }
  if (data === 'lang_en') { setUserSettings(userId, { language: 'en' }); return safeSend(chatId, '✅ Language: English'); }
  if (data === 'set_solve_lang') {
    return safeSend(chatId, t(lang,'settings_solve_lang') + ':', {
      reply_markup: { inline_keyboard: [
        [{ text: t(lang,'solve_lang_en'), callback_data: 'slang_en' }, { text: t(lang,'solve_lang_ar'), callback_data: 'slang_ar' }]
      ]}
    });
  }
  if (data === 'slang_en') { setUserSettings(userId, { solveLanguage: 'en' }); return safeSend(chatId, '✅ Solving in English'); }
  if (data === 'slang_ar') { setUserSettings(userId, { solveLanguage: 'ar' }); return safeSend(chatId, '✅ الحل بالعربية'); }
  if (data === 'set_min_time') {
    states[userId] = { action: 'set_min_time' };
    return safeSend(chatId, t(lang,'settings_min_time_ask'));
  }
  if (data === 'settings_back') return showSettingsMenu(chatId, userId);
  if (data === 'set_api_key') return showApiKeyMenu(chatId, userId);
  if (data === 'api_key_add') {
    states[userId] = { action: 'set_api_key' };
    return safeSend(chatId, t(lang,'api_key_ask'), { disable_web_page_preview: true });
  }
  if (data === 'api_key_del') {
    setUserApiKey(userId, null);
    await safeSend(chatId, t(lang,'api_key_deleted'));
    return showApiKeyMenu(chatId, userId);
  }

  // --- Reports ---
  if (data === 'report_my_surveys') {
    const history = getSurveyHistory(userId, 20);
    if (history.length === 0) return safeSend(chatId, t(lang,'report_empty'));
    let text = `${t(lang,'report_survey_title')}\n\n`;
    history.forEach((r, i) => {
      const status = r.result?.success ? '✅' : '❌';
      text += `${i+1}. ${status} <code>${escHtml(r.url.slice(0, 60))}</code>\n`;
      text += `   ⏱ ${new Date(r.time).toLocaleString()} | Pages: ${r.result?.pages || '?'}\n`;
      if (r.result?.errors?.length > 0) text += `   ⚠️ ${r.result.errors.length} issue(s)\n`;
      text += '\n';
    });
    return safeSend(chatId, text, { reply_markup: { inline_keyboard: [[{ text: t(lang,'back'), callback_data: 'back_main' }]] } });
  }
  if (data === 'report_bot_errors') {
    if (!isAdmin(userId)) return safeSend(chatId, t(lang,'no_permission'));
    const logs = getErrorLog(null, null, 20);
    if (logs.length === 0) return safeSend(chatId, t(lang,'report_empty'));
    let text = `${t(lang,'report_bot_title')}\n\n`;
    logs.forEach((l, i) => { text += `${i+1}. [${l.type}] User <code>${l.userId}</code>\n   ${escHtml(l.error.slice(0, 100))}\n   <i>${l.time}</i>\n\n`; });
    return safeSend(chatId, text, { reply_markup: { inline_keyboard: [
      [{ text: t(lang,'report_clear'), callback_data: 'report_clear_all' }],
      [{ text: t(lang,'back'), callback_data: 'back_main' }]
    ]}});
  }
  if (data === 'report_clear_all') {
    if (!isAdmin(userId)) return;
    clearErrorLog();
    return safeSend(chatId, t(lang,'report_cleared'));
  }

  // --- Sites ---
  if (data === 'sites_add') {
    if (!hasPermission(userId, OWNER_ID, 'canSites') && !isOwner(userId)) return safeSend(chatId, t(lang,'no_permission'));
    states[userId] = { action: 'sites_add_name' };
    return safeSend(chatId, t(lang,'sites_ask_name'));
  }
  if (data.startsWith('sites_del_')) {
    if (!hasPermission(userId, OWNER_ID, 'canSites') && !isOwner(userId)) return safeSend(chatId, t(lang,'no_permission'));
    removeSurveySite(data.slice(10));
    await safeSend(chatId, t(lang,'sites_removed'));
    return showSitesMenu(chatId, userId);
  }

  // --- Admin ---
  if (data === 'admin_users') return showUsersPanel(chatId, userId);
  if (data === 'admin_add_user') { states[userId] = { action: 'admin_add_user' }; return safeSend(chatId, t(lang,'admin_ask_userid')); }
  if (data === 'admin_ban_user') { states[userId] = { action: 'admin_ban_userid' }; return safeSend(chatId, t(lang,'admin_ask_userid')); }
  if (data === 'admin_unban_user') { states[userId] = { action: 'admin_unban_userid' }; return safeSend(chatId, t(lang,'admin_ask_userid')); }
  if (data === 'admin_make_admin') { states[userId] = { action: 'admin_make_admin' }; return safeSend(chatId, t(lang,'admin_ask_userid')); }
  if (data === 'admin_demote') { states[userId] = { action: 'admin_demote' }; return safeSend(chatId, t(lang,'admin_ask_userid')); }
  if (data === 'admin_perms') { states[userId] = { action: 'admin_perms_userid' }; return safeSend(chatId, t(lang,'admin_ask_userid')); }
  if (data === 'admin_broadcast') { states[userId] = { action: 'admin_broadcast' }; return safeSend(chatId, t(lang,'admin_broadcast_ask')); }
  if (data === 'admin_bot_log') {
    const logs = getErrorLog(null, null, 30);
    if (logs.length === 0) return safeSend(chatId, t(lang,'report_empty'));
    let text = `${t(lang,'report_bot_title')}\n\n`;
    logs.forEach((l, i) => { text += `${i+1}. [${l.type}] <code>${l.userId}</code> — ${escHtml(l.error.slice(0,120))}\n<i>${l.time}</i>\n\n`; });
    return safeSend(chatId, text.slice(0, 4000));
  }
  if (data === 'admin_stats') {
    const allUsers = getAllUsers();
    const total = Object.keys(allUsers).length;
    const admins = Object.values(allUsers).filter(u => u.role === 'admin').length;
    const banned = Object.values(allUsers).filter(u => u.banned).length;
    const history = getSurveyHistory(null, 100);
    const successful = history.filter(h => h.result?.success).length;
    return safeSend(chatId, `📊 <b>Bot Statistics</b>\n\n👥 Total users: ${total}\n⭐ Admins: ${admins}\n🚫 Banned: ${banned}\n📋 Total surveys logged: ${history.length}\n✅ Successful: ${successful}\n🔄 Active now: ${Object.keys(surveys).length}`);
  }

  // --- Permissions panel ---
  if (data.startsWith('perm_toggle_')) {
    const parts = data.slice(12).split('_');
    const targetId = parts[0];
    const perm = parts[1];
    if (!isAdmin(userId)) return;
    const current = getUserPermissions(targetId, OWNER_ID);
    setUserPermissions(targetId, { [perm]: !current[perm] });
    await showPermPanel(chatId, userId, targetId);
  }
});

async function showPermPanel(chatId, adminId, targetId) {
  const lang = getLang(adminId);
  const perms = getUserPermissions(targetId, OWNER_ID);
  const permKeys = [
    { key: 'canSolve', label: t(lang,'perm_solve') },
    { key: 'canProxy', label: t(lang,'perm_proxy') },
    { key: 'canProfile', label: t(lang,'perm_profile') },
    { key: 'canReports', label: t(lang,'perm_reports') },
    { key: 'canAccounts', label: t(lang,'perm_accounts') },
    { key: 'canSites', label: t(lang,'perm_sites') },
  ];
  const text = `🔧 <b>Permissions for user <code>${targetId}</code>:</b>`;
  const kb = permKeys.map(p => [{
    text: `${perms[p.key] ? '✅' : '❌'} ${p.label}`,
    callback_data: `perm_toggle_${targetId}_${p.key}`
  }]);
  kb.push([{ text: t(lang,'back'), callback_data: 'admin_users' }]);
  await safeSend(chatId, text, { reply_markup: { inline_keyboard: kb } });
}

// ==================== STATE HANDLER ====================
async function handleState(userId, chatId, text, msg, state) {
  const lang = getLang(userId);
  delete states[userId];

  switch (state.action) {
    // Profile field
    case 'profile_set_field': {
      const profile = getProfile(userId) || {};
      profile[state.field] = text;
      saveProfile(userId, profile);
      await safeSend(chatId, t(lang,'profile_saved'));
      return showProfileMenu(chatId, userId);
    }
    case 'set_phone': {
      const profile = getProfile(userId) || {};
      profile.phone = text;
      saveProfile(userId, profile);
      await safeSend(chatId, `✅ Phone saved: ${escHtml(text)}`);
      return;
    }
    // Account
    case 'acc_name': {
      const accId = generateAccountId();
      const profile = getProfile(userId) || {};
      const phone = profile.phone || null;
      saveAccount({ id: accId, userId, name: text, profile: { ...profile }, phone, proxy: null, createdAt: new Date().toISOString() });
      await safeSend(chatId, t(lang,'account_created', escHtml(text)));
      return showAccountsMenu(chatId, userId);
    }
    // Proxy
    case 'proxy_input': {
      await safeSend(chatId, t(lang,'proxy_checking'));
      const result = await verifyProxy(text);
      if (result.ok) {
        saveProxy(result.parsed);
        await safeSend(chatId, t(lang,'proxy_ok', result.msg || text));
      } else {
        await safeSend(chatId, t(lang,'proxy_fail', result.error));
      }
      return showProxyMenu(chatId, userId);
    }
    // Settings
    case 'set_min_time': {
      const mins = parseInt(text);
      if (isNaN(mins) || mins < 0) return safeSend(chatId, '❌ Invalid number');
      setUserSettings(userId, { minSurveyTime: mins });
      return safeSend(chatId, t(lang,'settings_min_time_saved', mins));
    }
    case 'set_api_key': {
      if (!text.startsWith('sk-')) {
        await safeSend(chatId, t(lang,'api_key_invalid'));
        return showApiKeyMenu(chatId, userId);
      }
      setUserApiKey(userId, text.trim());
      await safeSend(chatId, t(lang,'api_key_saved'));
      return showApiKeyMenu(chatId, userId);
    }
    // Sites
    case 'sites_add_name': {
      states[userId] = { action: 'sites_add_url', name: text };
      return safeSend(chatId, t(lang,'sites_ask_url'));
    }
    case 'sites_add_url': {
      states[userId] = { action: 'sites_add_notes', name: state.name, url: text };
      return safeSend(chatId, t(lang,'sites_ask_notes'));
    }
    case 'sites_add_notes': {
      addSurveySite({ name: state.name, url: state.url, notes: text === '-' ? '' : text });
      await safeSend(chatId, t(lang,'sites_added', escHtml(state.name)));
      return showSitesMenu(chatId, userId);
    }
    // Admin
    case 'admin_add_user': {
      if (!isAdmin(userId)) return;
      const targetId = text.trim();
      if (!getUser(targetId)) setUser(targetId, { role: 'user' });
      return safeSend(chatId, t(lang,'admin_user_added', targetId));
    }
    case 'admin_ban_userid': {
      if (!isAdmin(userId)) return;
      states[userId] = { action: 'admin_ban_reason', targetId: text.trim() };
      return safeSend(chatId, t(lang,'admin_ask_reason'));
    }
    case 'admin_ban_reason': {
      if (!isAdmin(userId)) return;
      const reason = text === '-' ? '' : text;
      banUser(state.targetId, userId, reason, true);
      return safeSend(chatId, t(lang,'admin_user_banned', state.targetId));
    }
    case 'admin_unban_userid': {
      if (!isAdmin(userId)) return;
      unbanUser(text.trim());
      return safeSend(chatId, t(lang,'admin_user_unbanned', text.trim()));
    }
    case 'admin_make_admin': {
      if (!isOwner(userId)) return safeSend(chatId, t(lang,'no_permission'));
      const tid = text.trim();
      setUser(tid, { role: 'admin' });
      return safeSend(chatId, t(lang,'admin_set_admin_done', tid));
    }
    case 'admin_demote': {
      if (!isAdmin(userId)) return;
      const tid = text.trim();
      setUser(tid, { role: 'user' });
      return safeSend(chatId, t(lang,'admin_remove_admin_done', tid));
    }
    case 'admin_perms_userid': {
      if (!isAdmin(userId)) return;
      const tid = text.trim();
      if (!getUser(tid)) setUser(tid, { role: 'user' });
      return showPermPanel(chatId, userId, tid);
    }
    case 'admin_broadcast': {
      if (!isAdmin(userId)) return;
      const allUsers = getAllUsers();
      let sent = 0;
      for (const uid of Object.keys(allUsers)) {
        try { await bot.sendMessage(uid, `📢 ${text}`, { parse_mode: 'HTML' }); sent++; } catch {}
        await new Promise(r => setTimeout(r, 50));
      }
      return safeSend(chatId, t(lang,'admin_broadcast_done', sent));
    }
    default:
      return safeSend(chatId, tr(userId,'unknown_command'));
  }
}

// Global error handling
bot.on('polling_error', (err) => {
  console.error('[polling_error]', err.message);
  logError(0, '', err.message, 'bot');
});
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
  logError(0, '', String(reason), 'bot');
});
