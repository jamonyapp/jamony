// 1203: 退出确认品牌弹窗专用 preload——只暴露一枚 respond,别的不给
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('quitDialog', {
  respond: (choice) => ipcRenderer.send('quit-dialog-response', choice)
})
