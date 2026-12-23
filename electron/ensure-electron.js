#!/usr/bin/env node
/* 1224 定稿(npm ci 雷九犯根治,欢哥令「写进出包流程」):
 * 1209/1214/1222/1223Win/1223Mac/1224Win×3 —— npm ci 装完依赖后 electron 真身
 * (node_modules/electron/dist/)十次里缺了九次(镜像源 postinstall 下载失败且静默),
 * 缺真身出的包=装机秒死。本脚本=出包前强制体检:真身在→过;不在→自动补装。
 * 用法:node ensure-electron.js (出包前必跑;也可 npm run prebuild 调用)
 */
const { execFileSync } = require('child_process')
const fs = require('fs')
const path = require('path')

const electronDir = path.join(__dirname, 'node_modules', 'electron')
const distDir = path.join(electronDir, 'dist')
// Win 真身=dist/electron.exe;mac 真身=dist/Electron.app(双平台判据按平台各取其一)
const platform = process.platform
const probe = platform === 'win32'
  ? path.join(distDir, 'electron.exe')
  : path.join(distDir, 'Electron.app', 'Contents', 'MacOS', 'Electron')

function fail(msg) {
  console.error('[ensure-electron] ❌ ' + msg)
  process.exit(1)
}

console.log('[ensure-electron] 体检 electron 真身…')
if (!fs.existsSync(electronDir)) {
  fail('node_modules/electron 不存在——先跑 npm ci 再来出包')
}

if (fs.existsSync(probe)) {
  console.log('[ensure-electron] ✅ 真身在位: ' + path.relative(__dirname, probe))
  process.exit(0)
}

console.log('[ensure-electron] ⚠️ 真身缺席(雷在案)——自动补装(镜像源 install.js)…')
try {
  // 与历次手动补救同源:官方 install.js + npmmirror;ELECTRON_MIRROR 可被外层环境覆盖
  const env = Object.assign({}, process.env, {
    ELECTRON_MIRROR: process.env.ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/',
  })
  execFileSync(process.executable || process.argv[0], [path.join(electronDir, 'install.js')], {
    cwd: electronDir, env, stdio: 'inherit',
  })
} catch (e) {
  fail('install.js 补装失败: ' + e.message)
}

if (!fs.existsSync(probe)) {
  fail('补装后真身仍缺席——手动排查(npm ci / ELECTRON_MIRROR 网络)后再出包')
}
console.log('[ensure-electron] ✅ 补装成功,真身在位')
