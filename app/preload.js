// 预加载脚本：暴露安全 API 给渲染进程
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('btcWidget', {
  openChart: (coin) => ipcRenderer.send('open-chart', coin),
  quit: () => ipcRenderer.send('quit-app'),
  // 数据代理：历史K线 / 涨跌高低价（主进程 Node 直连 Hyperliquid，绕过 CORS）
  getKline: (intervalMinutes, bars, beforeTime, coin) => ipcRenderer.invoke('get-kline', intervalMinutes, bars, beforeTime, coin),
  getPrice: (coin) => ipcRenderer.invoke('get-price', coin),
  getCoins: () => ipcRenderer.invoke('get-coins'),
  // 监听主进程推送的「切换币对」事件
  onChartCoin: (cb) => ipcRenderer.on('chart-coin', (_e, coin) => cb(coin)),
});
