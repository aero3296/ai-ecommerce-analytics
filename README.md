# AI 电商运营分析平台

用订单数据回答三个问题。净销售额为什么变了？哪些商品影响最大？能不能查到对应的订单？

本地单店看板支持中文查数、经营诊断和报告导出。浏览器负责明细计算，模型用于解析问题、选择分析工具和生成核查建议。内置模拟店铺和独立的 Olist 公开数据案例。

**[59 秒字幕演示](previews/walkthrough.mp4) · [手机预览](previews/overview-mobile.png) · [示例 PDF](previews/report.pdf) · [使用与验证指南](docs/guide.md)**

![经营总览与品类排行](previews/overview.png)

## 三步复现

使用 Node.js 24 和 npm。在项目根目录执行以下命令。

```sh
npm ci
npm run build
npm start
```

打开 [本机看板](http://127.0.0.1:3000)。以下演示使用预设和本地数据，无需模型密钥。

1. 选择 **14 天**，点击「退款订单率」，切换上期对比。点击「数码电子」查看对应商品。
2. 进入 **经营诊断**。实付减少 5,763 元、退款增加 2,171 元，共使净销售额减少 7,934 元。点击「舒缓精华乳」核对两期订单。
3. 打开 **智能查数**，点击退款率前五的预设题，查看查询过程、SQL 和关联明细。需要模型时，在本机将 `.env.example` 复制为 `.env.local`，填写服务端配置并启动。详见[数据传输与计费说明](docs/guide.md#配置-deepseek)。

## 查数如何核验

```mermaid
flowchart LR
  Q[中文问题与日期] --> M[DeepSeek 工具调用] --> V[受限计划与 Zod 校验]
  P[本地预设] --> V
  V --> S[固定 SQL 编译]
  C[CSV 明细] --> B[浏览器数值列]
  B --> D[DuckDB-WASM Worker]
  S --> D
  B --> J[JavaScript 独立汇总]
  V --> J
  J --> T[核对结果与排序]
  D --> T --> R[图表与订单追溯]
```

- **查数**　Next.js 接口返回结构化计划，模型不能直接提交任意 SQL。两套计算核对同一份数值列，结果不一致时停止展示。核对通过仍需检查日期、指标和排序是否符合提问。
- **诊断**　程序计算指标和异常。经营助手通过 Vercel AI SDK 调用工具，并以 SSE 返回进度与建议。模型不可用时保留本地分析。
- **存储**　默认刷新恢复示例。可手动将订单保存在当前浏览器的 IndexedDB，或把报告摘要存入本机 SQLite。当前版本仅供本机单用户使用，没有公网身份认证。

| [诊断与归因](previews/diagnosis.png) | [智能查数](previews/query.png) |
| --- | --- |
| ![诊断](previews/diagnosis.png) | ![查数](previews/query.png) |

## 验证范围

| 检查 | 结果 | 说明 |
| --- | --- | --- |
| 自动化回归 | 29 项应用测试、3 项数据测试通过 | 另有桌面和移动端浏览器回归 |
| 离线执行 | 46/46 条标准计划通过 | 验证 SQL 执行与汇总一致性 |
| DeepSeek 抽测 | 查询 8/8 匹配，拒答 3/3 正确 | 2026-12-13 使用模拟店铺，覆盖 8 个指标 |
| 单题耗时 | 平均 1.05 秒，P95 2.09 秒 | 仅上述 11 次串行请求，含本机计算 |

完整题库有 56 道。抽测未覆盖全量，不能外推线上准确率或并发性能。[评测方法与限制](docs/guide.md#deepseek-真实抽测) · [模型监控示例（模拟接口）](previews/monitor.png)

```sh
npm run typecheck
npm test
python -B scripts/test_olist.py
npm run eval
npm run test:browser
```

浏览器测试需要已完成生产构建，并安装 Chrome 或 Edge。上述测试不调用付费模型。

## 独立履约案例

[Olist 公开数据](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce)经 Python 关联订单、客户、支付与评价表，96,469 笔已送达订单汇总为 555 个月份与收货州组合。金额单位为巴西雷亚尔。数据缺少等价的退款明细，未与人民币店铺或查数模块合并。衍生数据遵循 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)，使用前请阅读[第三方声明](THIRD_PARTY_NOTICES.md)。

![巴西各州履约与评分](previews/fulfillment.png)

## 容器验证

需要 Docker 引擎和支持可选环境文件的 Compose。宿主机运行验收脚本需要 Node.js、本地依赖以及 Chrome 或 Edge。

```sh
docker compose config --quiet
docker compose up --build --wait
npm run check:container
docker compose down
```

容器端口仅映射到 [本机 3001](http://127.0.0.1:3001)。模型配置只在运行时注入，SQLite 使用独立数据卷。Compose 配置解析已通过。另在 Windows 干净副本中移除开发依赖，验证了生产启动和验收脚本。尚未在 Linux 容器中运行。