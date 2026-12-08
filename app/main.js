// Electron 主进程：BTC 悬浮窗 + K线图窗口
// 价格与实时K线：前端直连 Hyperliquid WebSocket（无需后端）
// 历史K线 / 涨跌 / 24h高低价：主进程用 Node https 直连 Hyperliquid REST（绕过 CORS），经 IPC 交给渲染进程
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const https = require('https');

const HL_API = 'api.hyperliquid.xyz';

// 热门币对列表（Hyperliquid 币名，注意带 k 前缀的为 HL 命名）
const HOT_COINS = [
  { coin: 'BTC', name: 'Bitcoin', icon: '₿' },
  { coin: 'ETH', name: 'Ethereum', icon: 'Ξ' },
  { coin: 'SOL', name: 'Solana', icon: '◎' },
  { coin: 'XRP', name: 'XRP', icon: '✕' },
  { coin: 'DOGE', name: 'Dogecoin', icon: 'Ð' },
  { coin: 'ADA', name: 'Cardano', icon: '₳' },
  { coin: 'BNB', name: 'BNB', icon: 'B' },
  { coin: 'AVAX', name: 'Avalanche', icon: 'A' },
  { coin: 'LINK', name: 'Chainlink', icon: '⬡' },
  { coin: 'SUI', name: 'Sui', icon: 'S' },
  { coin: 'TRX', name: 'TRON', icon: 'T' },
  { coin: 'kPEPE', name: 'Pepe', icon: 'P' },
  { coin: 'WIF', name: 'dogwifhat', icon: 'W' },
  { coin: 'ARB', name: 'Arbitrum', icon: 'A' },
  { coin: 'OP', name: 'Optimism', icon: 'O' },
  { coin: 'DOT', name: 'Polkadot', icon: '●' },
];

function coinInfo(coin) {
  const c = (coin || '').toUpperCase();
  return HOT_COINS.find((x) => x.coin === c) || { coin: c, name: c, icon: c.charAt(0) };
}

// ---------- 主进程数据代理（Node 环境无 CORS 限制） ----------

function hlPost(body) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const req = https.request({
      host: HL_API,
      path: '/info',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
      },
    }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { reject(new Error('解析响应失败: ' + data.slice(0, 100))); }
      });
    });
    req.on('error', reject);
    req.setTimeout(15000, () => { req.destroy(new Error('请求超时')); });
    req.write(payload);
    req.end();
  });
}

// K 线周期映射：分钟 -> Hyperliquid interval 字符串
function intervalStr(minutes) {
  if (minutes <= 1) return '1m';
  if (minutes <= 3) return '3m';
  if (minutes <= 5) return '5m';
  if (minutes <= 15) return '15m';
  if (minutes <= 30) return '30m';
  if (minutes <= 60) return '1h';
  if (minutes <= 120) return '2h';
  if (minutes <= 240) return '4h';
  if (minutes <= 480) return '8h';
  if (minutes <= 720) return '12h';
  return '1d';
}

// 历史 K 线（candleSnapshot）
// beforeTime：指定则从该时间之前加载更早的 bars 根（用于向前翻页查看历史）
async function fetchKline(intervalMinutes, bars, beforeTime, coin) {
  const sym = (coin || 'BTC').toUpperCase();
  const iv = intervalStr(intervalMinutes);
  const end = beforeTime || Date.now();
  // 多拉 20% 缓冲，确保覆盖 bars 根
  const spanMs = Math.max(intervalMinutes * bars * 1.2, intervalMinutes * 5) * 60 * 1000;
  const start = end - spanMs;
  const candles = await hlPost({
    type: 'candleSnapshot',
    req: { coin: sym, interval: iv, startTime: start, endTime: end },
  });
  const list = (candles || []).map((c) => ({
    t: c.t, o: parseFloat(c.o), h: parseFloat(c.h), l: parseFloat(c.l), c: parseFloat(c.c), v: parseFloat(c.v), n: c.n,
  }));
  // 排除 end 那根（beforeTime 场景下避免与已加载的重复）
  const filtered = beforeTime ? list.filter((c) => c.t < end) : list;
  return { symbol: sym, interval: iv, candles: filtered.slice(-bars), ts: Date.now() };
}

// 涨跌 / 24h高低价（metaAndAssetCtxs + candleSnapshot）
async function fetchPriceMeta(coin) {
  const sym = (coin || 'BTC').toUpperCase();
  const [meta, ctxs] = await hlPost({ type: 'metaAndAssetCtxs' });
  const idx = (meta.universe || []).findIndex((a) => a.name === sym);
  if (idx < 0 || !ctxs || idx >= ctxs.length) throw new Error(sym + ' not found');
  const ctx = ctxs[idx];
  const price = parseFloat(ctx.markPx || ctx.midPx || 0);
  const prevDayPx = parseFloat(ctx.prevDayPx || 0);
  const change = prevDayPx ? (price - prevDayPx) / prevDayPx * 100 : null;

  // 24h 高低价：拉 24 根 1h K 线近似
  let high = price, low = price;
  try {
    const k = await fetchKline(60, 24, null, sym);
    if (k.candles.length) {
      high = Math.max(...k.candles.map((c) => c.h));
      low = Math.min(...k.candles.map((c) => c.l));
    }
  } catch (e) { /* 高低价失败不影响价格 */ }

  return {
    symbol: sym,
    price,
    change_percent: change != null ? Math.round(change * 1000) / 1000 : null,
    high_24h: high,
    low_24h: low,
    ts: Date.now(),
  };
}

// ---------- 窗口 ----------

let floatWin = null;
let chartWin = null;

function createFloatWindow() {
  floatWin = new BrowserWindow({
    width: 300,
    height: 168,
    x: 40,
    y: 40,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: false,
    hasShadow: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  floatWin.setAlwaysOnTop(true, 'screen-saver');
  floatWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  floatWin.loadFile(path.join(__dirname, 'float.html'));
  floatWin.on('closed', () => { floatWin = null; });
}

function createChartWindow(coin) {
  if (chartWin) {
    // 已打开：通知切换币对
    chartWin.focus();
    chartWin.webContents.send('chart-coin', coin || 'BTC');
    return;
  }
  chartWin = new BrowserWindow({
    width: 720,
    height: 580,
    minWidth: 520,
    minHeight: 440,
    frame: true,
    autoHideMenuBar: true,
    backgroundColor: '#0f141c',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  chartWin.loadFile(path.join(__dirname, 'chart.html'));
  // 页面加载后，把初始币对传给渲染进程
  chartWin.webContents.once('did-finish-load', () => {
    chartWin.webContents.send('chart-coin', coin || 'BTC');
  });
  chartWin.on('closed', () => { chartWin = null; });
}

app.whenReady().then(() => {
  createFloatWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createFloatWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ---------- IPC ----------

// 悬浮窗按钮 -> 打开 K 线窗口（可带初始币对）
ipcMain.on('open-chart', (_e, coin) => { createChartWindow(coin); });
// 右键 -> 退出
ipcMain.on('quit-app', () => app.quit());

// 数据代理：渲染进程通过 IPC 拿历史K线 / 涨跌高低价（主进程 Node 直连，绕过 CORS）
ipcMain.handle('get-kline', async (_e, intervalMinutes, bars, beforeTime, coin) => {
  try { return { ok: true, ...(await fetchKline(intervalMinutes, bars, beforeTime, coin)) }; }
  catch (err) { return { ok: false, error: String(err.message || err) }; }
});

ipcMain.handle('get-price', async (_e, coin) => {
  try { return { ok: true, ...(await fetchPriceMeta(coin)) }; }
  catch (err) { return { ok: false, error: String(err.message || err) }; }
});

// 热门币对列表
ipcMain.handle('get-coins', async () => {
  return { ok: true, coins: HOT_COINS };
});
