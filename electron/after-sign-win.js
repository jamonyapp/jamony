// jamony 打包收尾修正（Windows）——挂在 package.json 的 build.afterSign 上。
// electron-builder 写完图标和版本信息之后运行，改完自检；任何一处没改对就让打包直接失败，不出带病的安装包。
//
// 背景：electron-builder 25.1.8 内置的 rcedit 有三个固定行为——
// 1. jamony.exe 版本信息的语言固定写成“英语(美国)”，没有配置项可改 → 这里改成简体中文。
//    「原始文件名」也被它写成空串（文件属性里不显示这一行）→ 这里补成 jamony.exe。（安装包的版本信息不经过这里，其语言由 nsis.language 管。）
// 2. 图标组里“这张图标共多少字节”的字段只保留低 16 位：图标达到 65536 字节（64KB）及以上时数字就错了
//    （现在的图标 67723 字节会被记成 2187）。桌面快捷方式、任务栏读图标不看这个数字，显示正常；
//    但窗口标题栏左上角的 logo 看它，结果只画出最上面一条线 → 这里改回真实字节数。
const fs = require('fs')
const path = require('path')
const { NtExecutable, NtExecutableResource, Resource } = require('resedit')

const LANG_ZH_CN = 2052
const CODEPAGE_UNICODE = 1200
const TAG = '[jamony] 打包收尾修正'

module.exports = async (context) => {
  if (context.electronPlatformName !== 'win32') return
  const exePath = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`)
  if (!fs.existsSync(exePath)) throw new Error(`${TAG}：找不到 ${exePath}`)
  fixVersionInfo(exePath)
  fixIconGroupSizes(exePath)
}

// ---------- 1. 版本信息：语言 英语(美国) → 简体中文，原始文件名 补成 jamony.exe（其余文字、版本号原样保留） ----------
function readVersionInfos(exePath) {
  return Resource.VersionInfo.fromEntries(NtExecutableResource.from(NtExecutable.from(fs.readFileSync(exePath))).entries)
}

function sortedKeys(obj) {
  return JSON.stringify(Object.keys(obj).sort().map((k) => [k, obj[k]]))
}

function fixVersionInfo(exePath) {
  const before = readVersionInfos(exePath)
  if (before.length !== 1) throw new Error(`${TAG}：jamony.exe 的版本信息应有 1 份，实际 ${before.length} 份`)
  const old = before[0]
  const oldLangs = old.getAllLanguagesForStringValues()
  if (oldLangs.length !== 1) throw new Error(`${TAG}：版本信息的语言应有 1 种，实际 ${oldLangs.length} 种`)
  const strings = { ...old.getStringValues(oldLangs[0]), OriginalFilename: path.basename(exePath) } // 原始文件名：打包工具写的是空串
  const fixedInfo = { ...old.fixedInfo }

  const exe = NtExecutable.from(fs.readFileSync(exePath))
  const res = NtExecutableResource.from(exe)
  // 先移除旧的那份，否则新旧两份并存，系统仍按旧语言显示
  for (const entry of res.entries.filter((e) => e.type === 16)) res.removeResourceEntry(16, entry.id, entry.lang)
  Resource.VersionInfo.create({
    lang: LANG_ZH_CN,
    fixedInfo,
    strings: [{ lang: LANG_ZH_CN, codepage: CODEPAGE_UNICODE, values: strings }],
  }).outputToResourceEntries(res.entries)
  res.outputResource(exe)
  fs.writeFileSync(exePath, Buffer.from(exe.generate()))

  // 自检：语言已是简体中文，文字（含补上的原始文件名）和版本号与预期逐项一致
  const after = readVersionInfos(exePath)
  const now = after.length === 1 ? after[0] : null
  const expectedLangs = [{ lang: LANG_ZH_CN, codepage: CODEPAGE_UNICODE }]
  const sameLangs = (list) => list.length === expectedLangs.length && list.every((x, i) => x.lang === expectedLangs[i].lang && x.codepage === expectedLangs[i].codepage)
  const problems = []
  if (!now) problems.push(`版本信息应有 1 份，实际 ${after.length} 份`)
  else {
    if (!sameLangs(now.getAllLanguagesForStringValues())) problems.push('文字信息的语言不是简体中文')
    if (!sameLangs(now.getAvailableLanguages())) problems.push('翻译表的语言不是简体中文')
    if (sortedKeys(now.getStringValues({ lang: LANG_ZH_CN, codepage: CODEPAGE_UNICODE })) !== sortedKeys(strings)) problems.push('文字信息与预期不一致')
    for (const key of Object.keys(fixedInfo)) if (now.fixedInfo[key] !== fixedInfo[key]) problems.push(`版本号字段 ${key} 与修改前不一致`)
  }
  if (problems.length > 0) throw new Error(`${TAG}：版本信息语言修改失败——${problems.join('；')}`)
  console.log(`${TAG}：版本信息语言已改为简体中文、原始文件名已补上（${Object.keys(strings).length} 项文字、版本号未变）`)
}

// ---------- 2. 图标组字节数：改回真实字节数（只动这几处 4 字节，文件其它内容不动） ----------
const RT_ICON = 3
const RT_GROUP_ICON = 14

// 读出 PE 文件里每一条资源：{ type, id, offset(文件偏移), size }
function readResources(buf) {
  const pe = buf.readUInt32LE(0x3c)
  if (buf.toString('ascii', pe, pe + 4) !== 'PE\0\0') throw new Error('不是 PE 文件')
  const numSections = buf.readUInt16LE(pe + 6)
  const optSize = buf.readUInt16LE(pe + 20)
  const opt = pe + 24
  const dirBase = opt + (buf.readUInt16LE(opt) === 0x20b ? 112 : 96)
  const resRva = buf.readUInt32LE(dirBase + 2 * 8)
  if (resRva === 0) throw new Error('没有资源段')
  const sections = []
  for (let i = 0; i < numSections; i++) {
    const o = opt + optSize + i * 40
    sections.push({ va: buf.readUInt32LE(o + 12), size: buf.readUInt32LE(o + 16), raw: buf.readUInt32LE(o + 20) })
  }
  const rvaToOffset = (rva) => {
    const s = sections.find((x) => rva >= x.va && rva < x.va + Math.max(x.size, 1))
    if (!s) throw new Error(`资源地址 ${rva} 不在任何段里`)
    return rva - s.va + s.raw
  }
  const resOffset = rvaToOffset(resRva)
  const list = []
  const walk = (rel, type, id, depth) => {
    const dir = resOffset + rel
    const count = buf.readUInt16LE(dir + 12) + buf.readUInt16LE(dir + 14)
    if (dir + 16 + count * 8 > buf.length) throw new Error('资源目录越界')
    for (let i = 0; i < count; i++) {
      const entry = dir + 16 + i * 8
      const name = buf.readUInt32LE(entry)
      const next = buf.readUInt32LE(entry + 4)
      const t = depth === 0 ? name : type
      const k = depth === 1 ? name : id
      if (next & 0x80000000) walk(next & 0x7fffffff, t, k, depth + 1)
      else list.push({ type: t, id: k, offset: rvaToOffset(buf.readUInt32LE(resOffset + next)), size: buf.readUInt32LE(resOffset + next + 4) })
    }
  }
  walk(0, 0, 0, 0)
  return list
}

// 图标组：2 字节保留 + 2 字节类型 + 2 字节条目数，之后每条 14 字节，其中第 9–12 字节是“这张图标共多少字节”
const GROUP_ENTRY_SIZE = 14
const BYTES_IN_RES_OFFSET = 8

function fixIconGroupSizes(exePath) {
  const buf = fs.readFileSync(exePath)
  const resources = readResources(buf)
  const iconSizes = new Map(resources.filter((r) => r.type === RT_ICON).map((r) => [r.id, r.size]))
  const groups = resources.filter((r) => r.type === RT_GROUP_ICON)
  if (groups.length === 0) throw new Error(`${TAG}：jamony.exe 里没有图标组`)

  let fixed = 0
  for (const group of groups) {
    const count = buf.readUInt16LE(group.offset + 4)
    for (let i = 0; i < count; i++) {
      const entry = group.offset + 6 + i * GROUP_ENTRY_SIZE
      const real = iconSizes.get(buf.readUInt16LE(entry + 12))
      if (real === undefined) throw new Error(`${TAG}：图标组 ${group.id} 引用了不存在的图标`)
      if (buf.readUInt32LE(entry + BYTES_IN_RES_OFFSET) !== real) {
        buf.writeUInt32LE(real, entry + BYTES_IN_RES_OFFSET)
        fixed++
      }
    }
  }
  if (fixed > 0) fs.writeFileSync(exePath, buf)

  // 自检：重新从磁盘读一遍，图标组里每个条目记的字节数必须等于真实字节数
  const bad = listIconGroupSizeErrors(fs.readFileSync(exePath))
  if (bad.length > 0) throw new Error(`${TAG}：图标组字节数修正失败——${bad.join('；')}`)
  console.log(`${TAG}：图标组字节数已核对（${groups.length} 个图标组，修正 ${fixed} 处）`)
}

function listIconGroupSizeErrors(buf) {
  const resources = readResources(buf)
  const iconSizes = new Map(resources.filter((r) => r.type === RT_ICON).map((r) => [r.id, r.size]))
  const errors = []
  for (const group of resources.filter((r) => r.type === RT_GROUP_ICON)) {
    const count = buf.readUInt16LE(group.offset + 4)
    for (let i = 0; i < count; i++) {
      const entry = group.offset + 6 + i * GROUP_ENTRY_SIZE
      const real = iconSizes.get(buf.readUInt16LE(entry + 12))
      const stated = buf.readUInt32LE(entry + BYTES_IN_RES_OFFSET)
      if (stated !== real) errors.push(`图标组 ${group.id} 第 ${i + 1} 条：记录 ${stated} 字节，实际 ${real} 字节`)
    }
  }
  return errors
}
