/** @type {import('next').NextConfig} */
const nextConfig = {
  // 2026-09-30 demo 1.0.0: 关闭 ignoreBuildErrors，类型系统重新生效
  //（07-17 修净 6 处后开关一直开着，现 tsc 零错误，CI 守门接棒）
  images: {
    unoptimized: true,
  },
  // 1110 assetPrefix 已否决(双案并破: JS绝对化坏 app 域详情页水合·凌晨同款并案;CSS link 不覆盖=官网域落地页样式404)
  // 落地页引用绝对化改由 nginx 官网块 /share 代理的 sub_filter 现场改写承担,app 域构建零特殊配置
  // 10-09 GP工作站音源自分发：sonivox 版本化文件名 → immutable 一年缓存（升级=文件名变=缓存自动失效）
  // manifest.json 是指针，短缓存；规则自上而下后者覆盖前者，故 manifest 放最后
  async headers() {
    return [
      { source: '/soundfont/:file*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
      { source: '/soundfont/manifest.json', headers: [{ key: 'Cache-Control', value: 'public, max-age=3600' }] },
    ]
  },
  // 1207 本地全栈开发(付费工程起): dev 模式下 /api 反代到本地 api(3001)——
  // 生产架构=nginx 同域分流, 本地缺此环节致 web dev 连不上 api(此前模式=改完直接部署验收)。
  // NODE_ENV 守卫: next build / next start 零影响, 仅 npm run dev 生效
  ...(process.env.NODE_ENV === 'development'
    ? {
        async rewrites() {
          return [{ source: '/api/:path*', destination: 'http://127.0.0.1:3001/api/:path*' }]
        },
      }
    : {}),
}

export default nextConfig
