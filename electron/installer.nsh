; jamony 1201 B方案(欢哥拍板): 安装末尾静默安装 VC++ 运行库
; 背景: jamsoul.exe(MSVC/Qt6)导入表依赖 MSVCP140/VCRUNTIME140/VCRUNTIME140_1,
; 包内只躺 vc_redist.x64.exe(windeployqt Qt6 默认丢入)而无人执行 → 干净机器 jamsoul 秒退
; (朋友3.2.3首装案,1201验尸定案)。
; 弹药来源: windeployqt 从构建机 VS Redist 目录现取——升 VS/Qt 自动跟随,无需人工维护。
; 失败策略: 非致命(仅记录),不阻断 jamony 安装;退出码 0=成功 / 1638=已有更新版 / 3010=成功建议重启(非必需)。
!include "LogicLib.nsh"

!macro customInstall
  DetailPrint "安装 Microsoft Visual C++ 运行库(静默)..."
  nsExec::ExecToLog '"$INSTDIR\resources\jamsoul-bin\vc_redist.x64.exe" /install /quiet /norestart'
  Pop $0
  ${If} $0 == 0
    DetailPrint "vc_redist: 安装成功"
  ${ElseIf} $0 == 1638
    DetailPrint "vc_redist: 已存在更新版本,跳过"
  ${ElseIf} $0 == 3010
    DetailPrint "vc_redist: 安装成功(建议稍后重启,非必需)"
  ${Else}
    DetailPrint "vc_redist: 退出码 $0(非致命,继续)"
  ${EndIf}
!macroend
