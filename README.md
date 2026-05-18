# AI Wardrobe / AI 衣橱

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Prisma](https://img.shields.io/badge/Prisma-SQLite-2D3748?logo=prisma)](https://www.prisma.io/)
[![Gemini](https://img.shields.io/badge/Gemini-API-8E75B2)](https://ai.google.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

A local-first wardrobe assistant built with Next.js, TypeScript, Prisma, SQLite, and Gemini. Upload garments, normalize product photos, analyze style metadata, generate weather-aware outfits, and save favorite looks.

一个本地优先的 AI 衣橱助手，基于 Next.js、TypeScript、Prisma、SQLite 和 Gemini。它可以上传衣物、统一化处理图片、分析风格属性、根据天气生成搭配，并收藏喜欢的造型。

## Features / 功能

- Garment upload from user or merchant photos.
- Gemini-based structured recognition: category, color, season, thickness, style, and tags.
- Image normalization and mannequin-style outfit rendering.
- Weather-aware outfit generation with AI scoring.
- Favorites and outfit history.
- Inspiration upload: analyze creator outfits and map them back to your wardrobe.
- Local job queue with polling status.

- 支持自拍图、商家图上传。
- Gemini 结构化识别：类别、颜色、季节、厚薄、风格、标签。
- 衣物统一化重绘与假人搭配图生成。
- 结合天气生成搭配，并由 AI 评分。
- 搭配收藏与历史记录。
- 博主穿搭上传分析，并匹配到自己的衣橱。
- 本地任务队列与状态轮询。

## Quick Start / 快速开始

```bash
npm install
copy .env.example .env.local
npm run prisma:generate
npm run db:init
npm run dev
```

Then open `http://127.0.0.1:3000`.

然后访问 `http://127.0.0.1:3000`。

Fill `GEMINI_API_KEY` in `.env.local`, or start the app and save it from `/settings`.

在 `.env.local` 中填写 `GEMINI_API_KEY`，也可以启动后到 `/settings` 页面保存。

## Pages / 页面

- `/settings`: model configuration and Gemini connectivity test.
- `/wardrobe`: upload garments, review extracted metadata, and confirm items.
- `/outfit`: generate outfits, score them, and favorite them.
- `/favorites`: browse saved outfits.
- `/inspiration`: upload reference outfits and analyze style/color matching.

- `/settings`：模型配置与 Gemini 连通测试。
- `/wardrobe`：上传衣物、审核识别字段、确认入库。
- `/outfit`：生成搭配、AI 评分、收藏。
- `/favorites`：查看收藏搭配。
- `/inspiration`：上传参考穿搭并分析风格与配色。

## Storage / 本地存储

Runtime data is local and ignored by Git:

运行时数据保存在本地，并已被 Git 忽略：

```text
storage/garments/       # original garment images / 原始衣物图
storage/normalized/     # normalized garment images / 统一化衣物图
storage/outfits/        # generated outfit renders / 搭配生成图
storage/inspirations/   # inspiration uploads / 参考穿搭图
prisma/dev.db           # local SQLite database / 本地数据库
```

The repository keeps only source code, schema, seed helpers, sample test assets, and the mannequin base image.

仓库只保留源码、数据库 schema、种子脚本、测试素材和基础假人图。

## Security / 安全说明

- `.env`, `.env.local`, `storage/`, `.next/`, `node_modules/`, logs, and `prisma/dev.db` are ignored.
- The public repository does not include personal wardrobe photos or a local SQLite database.
- Keep your Gemini key in `.env.local` or the in-app settings page only.

- `.env`、`.env.local`、`storage/`、`.next/`、`node_modules/`、日志和 `prisma/dev.db` 均已忽略。
- 公开仓库不包含个人衣物照片或本地 SQLite 数据库。
- Gemini key 只应保存在 `.env.local` 或应用内设置页。

## License / 开源协议

MIT License. See [LICENSE](LICENSE).
