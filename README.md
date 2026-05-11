# New2API Relay Page

一个轻量的 New API / new2api 中转站页面服务。

## 功能

- 配置 New API 地址和 API Key
- 加载 OpenAI 兼容的 `/v1/models`
- 使用 `/v1/chat/completions` 做流式聊天测试
- 后端代理转发，避免浏览器直接请求上游造成跨域问题

## 启动

```bash
npm start
```

默认访问：

```text
http://127.0.0.1:8787
```

也可以指定端口：

```bash
PORT=3000 npm start
```
