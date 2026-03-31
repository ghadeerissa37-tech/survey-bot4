import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.join(__dirname, 'data');

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}
function readJson(file, def) {
  ensureDir();
  const p = path.join(DATA_DIR, file);
  try { if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf-8')); } catch {}
  return typeof def === 'function' ? def() : def;
}
function writeJson(file, data) {
  ensureDir();
  fs.writeFileSync(path.join(DATA_DIR, file), JSON.stringify(data, null, 2));
}

// ==================== USERS ====================
export function getUser(userId) {
  return readJson('users.json', {})[String(userId)] || null;
}
export function getAllUsers() {
  return readJson('users.json', {});
}
export function setUser(userId, data) {
  const users = readJson('users.json', {});
  users[String(userId)] = { ...users[String(userId)], ...data, userId: String(userId) };
  writeJson('users.json', users);
}
export function getUserRole(userId, ownerId) {
  if (String(userId) === String(ownerId)) return 'owner';
  const user = getUser(userId);
  if (!user) return 'unknown';
  if (user.banned) return 'banned';
  return user.role || 'user';
}
export function banUser(userId, by, reason = '', permanent = true, durationMs = null) {
  const users = readJson('users.json', {});
  const id = String(userId);
  if (!users[id]) users[id] = { userId: id };
  users[id].banned = true;
  users[id].banInfo = { by: String(by), reason, permanent, until: (!permanent && durationMs) ? Date.now() + durationMs : null, at: Date.now() };
  writeJson('users.json', users);
}
export function unbanUser(userId) {
  const users = readJson('users.json', {});
  const id = String(userId);
  if (users[id]) { users[id].banned = false; delete users[id].banInfo; writeJson('users.json', users); }
}
export function isUserBanned(userId, ownerId) {
  if (String(userId) === String(ownerId)) return false;
  const user = getUser(userId);
  if (!user?.banned) return false;
  if (user.banInfo?.permanent === false && user.banInfo?.until && Date.now() > user.banInfo.until) {
    unbanUser(userId);
    return false;
  }
  return true;
}
export function setUserPermissions(userId, perms) {
  const users = readJson('users.json', {});
  const id = String(userId);
  if (!users[id]) users[id] = { userId: id, role: 'user' };
  users[id].permissions = { ...users[id].permissions, ...perms };
  writeJson('users.json', users);
}
export function getUserPermissions(userId, ownerId) {
  if (String(userId) === String(ownerId)) return { all: true };
  const user = getUser(userId);
  if (!user) return {};
  if (user.role === 'admin') return { canSolve: true, canProxy: true, canProfile: true, canReports: true, canAccounts: true, canSites: true };
  const defaults = { canSolve: true, canProxy: false, canProfile: true, canReports: true, canAccounts: true, canSites: false };
  return { ...defaults, ...user.permissions };
}
export function hasPermission(userId, ownerId, perm) {
  const perms = getUserPermissions(userId, ownerId);
  return perms.all === true || perms[perm] === true;
}

// ==================== SETTINGS (per user) ====================
export function getUserSettings(userId) {
  const s = readJson('settings.json', {})[String(userId)];
  return { language: 'ar', minSurveyTime: 0, solveLanguage: 'en', userApiKey: null, ...s };
}
export function setUserSettings(userId, data) {
  const all = readJson('settings.json', {});
  all[String(userId)] = { ...getUserSettings(userId), ...data };
  writeJson('settings.json', all);
}
export function getUserApiKey(userId) {
  return getUserSettings(userId).userApiKey || null;
}
export function setUserApiKey(userId, key) {
  setUserSettings(userId, { userApiKey: key || null });
}

// ==================== ACCOUNTS ====================
export function getAccounts(userId) {
  const all = readJson('accounts.json', {});
  return Object.values(all).filter(a => String(a.userId) === String(userId));
}
export function getAccount(accountId) {
  return readJson('accounts.json', {})[String(accountId)] || null;
}
export function saveAccount(account) {
  const all = readJson('accounts.json', {});
  all[String(account.id)] = { ...account, userId: String(account.userId) };
  writeJson('accounts.json', all);
}
export function deleteAccount(accountId) {
  const all = readJson('accounts.json', {});
  delete all[String(accountId)];
  writeJson('accounts.json', all);
}
export function generateAccountId() {
  return `acc_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
}

// ==================== ERROR LOG ====================
export function logError(userId, surveyUrl, error, type = 'survey') {
  const logs = readJson('error_log.json', []);
  logs.unshift({ userId: String(userId), surveyUrl: surveyUrl || '', error: String(error).slice(0, 500), type, time: new Date().toISOString() });
  if (logs.length > 1000) logs.splice(1000);
  writeJson('error_log.json', logs);
}
export function getErrorLog(userId = null, type = null, limit = 30) {
  let logs = readJson('error_log.json', []);
  if (userId) logs = logs.filter(l => l.userId === String(userId));
  if (type) logs = logs.filter(l => l.type === type);
  return logs.slice(0, limit);
}
export function clearErrorLog(userId = null) {
  if (!userId) { writeJson('error_log.json', []); return; }
  const logs = readJson('error_log.json', []).filter(l => l.userId !== String(userId));
  writeJson('error_log.json', logs);
}

// ==================== SURVEY SITES ====================
export function getSurveySites() {
  const saved = readJson('survey_sites.json', null);
  if (saved) return saved;
  const defaults = [
    { id:'1', name:'SurveyMonkey', url:'surveymonkey.com', notes:'Popular survey platform' },
    { id:'2', name:'Google Forms', url:'forms.google.com', notes:'Google forms' },
    { id:'3', name:'Typeform', url:'typeform.com', notes:'Interactive surveys' },
    { id:'4', name:'Dynata / SSI', url:'online.ssisurveys.com', notes:'Paid survey panels' },
    { id:'5', name:'Toluna', url:'toluna.com', notes:'Toluna opinion panel' },
    { id:'6', name:'YouGov', url:'yougov.com', notes:'Public opinion polls' },
    { id:'7', name:'Swagbucks', url:'swagbucks.com', notes:'Rewards for surveys' },
    { id:'8', name:'Survey Junkie', url:'surveyjunkie.com', notes:'Reward panel' },
    { id:'9', name:'Prolific', url:'app.prolific.com', notes:'Academic surveys' },
    { id:'10', name:'Qualtrics', url:'qualtrics.com', notes:'Research platform' },
    { id:'11', name:'PanelPlace', url:'panelplace.com', notes:'Multiple panels' },
    { id:'12', name:'ClearVoice', url:'clearvoicesurveys.com', notes:'Paid surveys' },
    { id:'13', name:'OneOpinion', url:'oneopinion.com', notes:'Opinion panel' },
    { id:'14', name:'InboxDollars', url:'inboxdollars.com', notes:'Cash rewards' },
    { id:'15', name:'Valued Opinions', url:'valuedopinions.com', notes:'Opinion rewards' },
    { id:'16', name:'LifePoints', url:'lifepointspanel.com', notes:'Points for surveys' },
    { id:'17', name:'Opinion Outpost', url:'opinionoutpost.com', notes:'Points/cash' },
    { id:'18', name:'Pinecone Research', url:'pineconeresearch.com', notes:'Exclusive panel' },
    { id:'19', name:'Harris Poll Online', url:'harrispollonline.com', notes:'Harris panel' },
    { id:'20', name:'Nielsen', url:'nielsen.com/panels', notes:'Nielsen consumer panels' },
  ];
  writeJson('survey_sites.json', defaults);
  return defaults;
}
export function addSurveySite(site) {
  const sites = getSurveySites();
  sites.push({ ...site, id: Date.now().toString() });
  writeJson('survey_sites.json', sites);
}
export function removeSurveySite(id) {
  writeJson('survey_sites.json', getSurveySites().filter(s => s.id !== String(id)));
}

// ==================== SURVEY HISTORY ====================
export function logSurveyResult(userId, accountId, url, result) {
  const hist = readJson('survey_history.json', []);
  hist.unshift({ userId: String(userId), accountId: String(accountId || ''), url, result, time: new Date().toISOString() });
  if (hist.length > 500) hist.splice(500);
  writeJson('survey_history.json', hist);
}
export function getSurveyHistory(userId = null, limit = 20) {
  let h = readJson('survey_history.json', []);
  if (userId) h = h.filter(r => r.userId === String(userId));
  return h.slice(0, limit);
}
