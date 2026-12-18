// 雙螢幕架構契約 v1：純函式，尚未接入正式頁面、Firebase 或 Apps Script。
// 配對網址解析成功只代表格式正確；必須再由後端驗證期限、持有人與一次性使用。
export const TV_PROTOCOL = Object.freeze({
  version: 1,
  enabled: false,
  projectId: 'golden-7pk-vincenttuan',
  displayAppName: 'golden-poker-7pk-tv-device-v1',
  playerAppName: 'golden-poker-7pk',
  origin: 'https://vincenttuan.github.io',
  displayPath: '/golden-poker-7pk/tv.html',
  controllerPath: '/golden-poker-7pk/tv_control.html',
  pairingTtlMs: 180000,
  idleTtlMs: 1800000,
  maximumSessionMs: 14400000,
  maxControllers: 1,
  maxDisplaysPerPlayer: 1
});

const pairingIdPattern = /^[a-f0-9]{32}$/;
const pairingTokenPattern = /^[A-Za-z0-9_-]{43}$/;
const verificationCodePattern = /^\d{6}$/;
const invalid = () => { throw new Error('不是有效的 7PK 電視配對碼。'); };

export function validatePairingTicket(ticket) {
  if (!ticket || typeof ticket !== 'object' || Array.isArray(ticket) ||
      Object.keys(ticket).sort().join(',') !== 'pairingId,pairingToken,version' ||
      ticket.version !== TV_PROTOCOL.version ||
      typeof ticket.pairingId !== 'string' || !pairingIdPattern.test(ticket.pairingId) ||
      typeof ticket.pairingToken !== 'string' || !pairingTokenPattern.test(ticket.pairingToken)) invalid();
  return {version: ticket.version, pairingId: ticket.pairingId, pairingToken: ticket.pairingToken};
}

export function createPairingUrl(ticket) {
  const clean = validatePairingTicket(ticket);
  const url = new URL(TV_PROTOCOL.controllerPath, TV_PROTOCOL.origin);
  // 暫時配對憑證放 fragment，避免出現在 Pages HTTP 路徑／查詢字串。
  // 掃碼頁取得後須立即 replaceState 清除；不可當作 Google token 或裝置登入憑證。
  url.hash = new URLSearchParams({v: String(clean.version), pair: clean.pairingId, key: clean.pairingToken}).toString();
  return url.href;
}

export function parsePairingUrl(text) {
  if (typeof text !== 'string' || text.length > 1024 || text.trim() !== text) invalid();
  let url;
  try { url = new URL(text); } catch { invalid(); }
  if (url.origin !== TV_PROTOCOL.origin || url.pathname !== TV_PROTOCOL.controllerPath ||
      url.username || url.password || url.search) invalid();
  const params = new URLSearchParams(url.hash.slice(1));
  // 拒絕重複參數、任意跳轉與 token 欄位，掃描器不可自動開啟陌生網址。
  if ([...params.keys()].sort().join(',') !== 'key,pair,v' || params.get('v') !== '1') invalid();
  return validatePairingTicket({version: 1, pairingId: params.get('pair'), pairingToken: params.get('key')});
}

export function normalizeManualCode(text) {
  if (typeof text !== 'string') invalid();
  const code = text.trim();
  if (!verificationCodePattern.test(code)) invalid();
  return code; // 保留前導 0；人工碼查找與限流只能在後端完成。
}
