# 课程表（Course Timetable）

一个零依赖的周视图课程表 Web 应用（Web App）：按周次显示课程、多设备同步、手机端适配，可添加到主屏幕当作独立应用使用。

**在线使用**：https://course-timetable-91199.app.workbuddy.host/?sharecode=6FOBXUGG53

> 说明：该链接为演示环境，打开后即可直接使用，无需注册登录。

## 功能特性（Features）

- **周视图课表**：周一至周日，每天节数可在 8–14 节间调整；顶部 `‹ ›` 或下拉框切换周次，今天所在的星期自动高亮。
- **课程管理**：点右下角 `+` 添加，或直接点表格空白处（星期与节次自动带入）；点课程块即可编辑、删除。可填课程名、教室、老师、星期、开始节次、连上几节、上课周次与颜色。
- **按周显示**：周次支持区间、枚举与单双周后缀，如 `1-16`、`1-8,10-16`、`1-16单周`、`2-16双周`；后缀只作用于所在段（`1-8,10-16单周` 表示 1–8 全周加 10–16 单周）。切换周次时自动显示或隐藏对应课程。
- **外观**：跟随系统、浅色、深色三种主题。
- **数据备份**：设置中可导出 / 导入 JSON 备份文件，也可一键清空。
- **多设备同步（Sync）**：在一台设备创建 6 位房间号，另一台设备输入房间号加入后，课表自动保持一致（约 0.6 秒防抖上传，4 秒轮询）。
- **手机适配（Mobile）**：输入框 16px 字号避免 iOS 自动缩放，弹层适配底部安全区，小屏（≤370px）压缩排版，支持「添加到主屏幕」。

## 技术栈（Tech Stack）

- 前端：原生 HTML / CSS / JavaScript，无构建步骤、无框架。
- 服务端：Node.js 内置模块（`http`、`fs`、`crypto` 等），**零第三方依赖**。
- 数据存储：课程数据保存在浏览器 `localStorage`；同步房间保存在服务端 `data/rooms.json`。

## 快速开始（Getting Started）

环境要求：Node.js 18 及以上。

```bash
# 1. 克隆仓库
git clone https://github.com/zhanghu1985/course-timetable.git
cd course-timetable

# 2. 启动服务（无需 npm install）
node server.js
```

启动后访问 `http://localhost:8787`；手机连接同一 Wi-Fi，打开终端里打印的局域网地址即可。自定义端口：`PORT=8788 node server.js`。

## 多设备同步怎么用

1. 手机和电脑分别打开同一个页面链接。
2. 电脑：右上角设置图标（滑杆）→「创建同步房间」→ 得到 6 位房间号。
3. 手机：设置 →「输入房间号」→ 填入房间号 → 加入（若本机已有课程，会先确认是否覆盖）。
4. 之后任意设备修改课表，另一台数秒内自动更新。设置里另有「立即同步」「断开」按钮。

房间号相当于读写凭证，请勿公开发布。同步房间 90 天未更新会自动清理。

## 接口（API）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 健康检查，返回房间数量 |
| POST | `/api/rooms` | 创建房间，请求体 `{ "data": {...}, "writer": "设备标识" }`，返回 6 位房间号 |
| GET | `/api/rooms/:code` | 读取房间数据 |
| PUT | `/api/rooms/:code` | 更新房间数据 |

## 目录结构（Project Structure）

```
course-timetable/
├── index.html            # 页面结构
├── styles.css            # 样式与主题
├── app.js                # 课程表逻辑、本地存储、同步客户端
├── server.js             # 静态资源托管 + 同步接口
├── tests/                # 单元测试（parseWeeks 周次解析）
├── manifest.webmanifest  # PWA 清单
├── icon.svg              # 应用图标
├── package.json
└── data/                 # 运行时生成，存同步房间（不入库）
```

## 开发约定（Development）

```bash
node --check app.js
node --check server.js
npm test
```

- 修改后刷新页面即可生效，无需构建。
- 提交前请先执行 `git pull --rebase`，保持提交信息清晰（推荐 `feat:` / `fix:` / `docs:` 前缀）。

## 路线图（Roadmap）

- [x] 支持单双周写法（如 `1-16单周`、`2-16双周`）
- [ ] 按真实作息显示每节课的上课时间
- [ ] 多学期 / 多套课表切换
- [ ] 支持离线使用（Service Worker 缓存）
- [ ] 更稳定的云端同步方案（当前同步依赖服务端本地文件，环境重置后需重新上传）

## 许可证（License）

[MIT](./LICENSE)
