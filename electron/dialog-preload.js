const { contextBridge, ipcRenderer } = require('electron')

// 1229 体检②根治(欢哥令:怎么安全怎么做):
// 更新弹窗/信息弹窗的按钮不再 require('electron')(nodeIntegration 关死),
// 走标准 contextBridge 桥——1031「按钮点不动」的正解=配桥,而非开 Node。
// 两个弹窗共用本文件,各用各的入口;channel 与原 require 版一字不差,主进程零改动。
contextBridge.exposeInMainWorld('jamonyDialog', {
  updateGo: () => ipcRenderer.send('update-go'),
  updateLater: () => ipcRenderer.send('update-later'),
  infoOk: () => ipcRenderer.send('update-info-ok'),
})
