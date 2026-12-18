import {safeView} from '../../server/game.js';

// 未接正式寫入流程的伺服器投影原型。只接受後端權威 record，不接受手機上傳牌面。
// 權限仍須由 Firebase Rules 檢查 canonical tvControl；這個函式本身不授權任何讀取。
export function createTvDisplay(record, now) {
  const lease = record.tvControl;
  if (!Number.isSafeInteger(now) || now < 0) throw new Error('Invalid server time');
  if (!lease || lease.status !== 'active') return null;
  if (!Number.isSafeInteger(lease.version) || lease.version < 1 ||
      typeof lease.sessionId !== 'string' || !/^[a-f0-9]{32}$/.test(lease.sessionId) ||
      !Number.isSafeInteger(lease.expiresAt) || !Number.isSafeInteger(lease.hardExpiresAt)) throw new Error('Invalid TV lease');
  if (now >= Math.min(lease.expiresAt, lease.hardExpiresAt)) return null;
  const view = safeView(record);
  // 使用白名單，未來 accounts.public 增加欄位時不會自動擴張電視權限。
  return {
    schemaVersion: 1, game: '7pk', verified: true,
    sessionId: lease.sessionId, controlVersion: lease.version,
    revision: view.revision, updatedAt: view.updatedAt,
    expiresAt: Math.min(lease.expiresAt, lease.hardExpiresAt),
    phase: view.phase, mode: view.mode,
    credits: view.credits, bet: view.bet, totalBet: view.totalBet, win: view.win,
    rounds: view.rounds, doubles: view.doubles,
    hand: [...view.hand],
    result: view.result ? {
      id: view.result.id, name: view.result.name, multiplier: view.result.multiplier,
      indices: [...view.result.indices]
    } : null,
    doubleCard: view.doubleCard, doubleOutcome: view.doubleOutcome
  };
}
