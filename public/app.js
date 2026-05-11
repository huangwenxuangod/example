const form = document.querySelector("#configForm");
const baseUrlInput = document.querySelector("#baseUrl");
const apiKeyInput = document.querySelector("#apiKey");
const modelInput = document.querySelector("#model");
const temperatureInput = document.querySelector("#temperature");
const loadModelsButton = document.querySelector("#loadModels");
const modelList = document.querySelector("#modelList");
const modelCount = document.querySelector("#modelCount");
const status = document.querySelector("#status");
const chatForm = document.querySelector("#chatForm");
const promptInput = document.querySelector("#prompt");
const messages = document.querySelector("#messages");
const clearChatButton = document.querySelector("#clearChat");

const storageKey = "new2api-relay-config";

function getConfig() {
  return {
    baseUrl: baseUrlInput.value.trim().replace(/\/+$/, ""),
    apiKey: apiKeyInput.value.trim(),
    model: modelInput.value.trim(),
    temperature: Number(temperatureInput.value || 0.7)
  };
}

function setStatus(text, kind = "") {
  status.textContent = text;
  status.className = `status ${kind}`.trim();
}

function saveConfig() {
  localStorage.setItem(storageKey, JSON.stringify(getConfig()));
  setStatus("已保存", "ok");
}

function loadConfig() {
  const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
  baseUrlInput.value = saved.baseUrl || "";
  apiKeyInput.value = saved.apiKey || "";
  modelInput.value = saved.model || "gpt-4o-mini";
  temperatureInput.value = saved.temperature ?? 0.7;
}

function proxyHeaders() {
  const config = getConfig();
  return {
    "content-type": "application/json",
    "x-new-api-base-url": config.baseUrl,
    "x-new-api-key": config.apiKey
  };
}

function addMessage(role, text) {
  const node = document.createElement("div");
  node.className = `message ${role}`;
  node.textContent = text;
  messages.append(node);
  messages.scrollTop = messages.scrollHeight;
  return node;
}

async function loadModels() {
  const config = getConfig();
  if (!config.baseUrl) {
    setStatus("缺少地址", "bad");
    return;
  }

  loadModelsButton.disabled = true;
  setStatus("连接中");
  modelList.replaceChildren();

  try {
    const response = await fetch("/api/proxy/v1/models", {
      headers: proxyHeaders()
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error?.message || data.error || response.statusText);

    const models = Array.isArray(data.data) ? data.data.map((item) => item.id).filter(Boolean) : [];
    modelCount.textContent = String(models.length);
    for (const id of models) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "modelChip";
      chip.textContent = id;
      chip.addEventListener("click", () => {
        modelInput.value = id;
        saveConfig();
      });
      modelList.append(chip);
    }
    setStatus("已连接", "ok");
  } catch (error) {
    setStatus("连接失败", "bad");
    addMessage("error", error instanceof Error ? error.message : String(error));
  } finally {
    loadModelsButton.disabled = false;
  }
}

async function sendChat(message) {
  const config = getConfig();
  if (!config.baseUrl || !config.model) {
    setStatus("配置不完整", "bad");
    return;
  }

  addMessage("user", message);
  const replyNode = addMessage("assistant", "");
  setStatus("生成中");

  const response = await fetch("/api/proxy/v1/chat/completions", {
    method: "POST",
    headers: proxyHeaders(),
    body: JSON.stringify({
      model: config.model,
      temperature: config.temperature,
      stream: true,
      messages: [{ role: "user", content: message }]
    })
  });

  if (!response.ok || !response.body) {
    const data = await response.text();
    throw new Error(data || response.statusText);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (payload === "[DONE]") continue;

      try {
        const json = JSON.parse(payload);
        const token = json.choices?.[0]?.delta?.content || "";
        replyNode.textContent += token;
        messages.scrollTop = messages.scrollHeight;
      } catch {
        replyNode.textContent += payload;
      }
    }
  }

  if (!replyNode.textContent.trim()) replyNode.textContent = "请求完成，但没有收到文本内容。";
  setStatus("已完成", "ok");
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  saveConfig();
});

loadModelsButton.addEventListener("click", () => {
  saveConfig();
  loadModels();
});

chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const prompt = promptInput.value.trim();
  if (!prompt) return;
  promptInput.value = "";

  try {
    await sendChat(prompt);
  } catch (error) {
    setStatus("请求失败", "bad");
    addMessage("error", error instanceof Error ? error.message : String(error));
  }
});

clearChatButton.addEventListener("click", () => {
  messages.replaceChildren();
});

loadConfig();
