/* Nexus Soul-Link demo: real open-source LLM API + local world model heuristics */
const $ = (sel) => document.querySelector(sel);

const DEFAULT_CONFIG = {
  baseUrl: "https://openrouter.ai/api/v1/chat/completions",
  model: "qwen/qwen2.5-vl-7b-instruct",
};

const WORLD_MODEL = {
  yinYang: "偏阳",
  qiFlow: "稍滞",
  emotionTension: 72,
  heartFire: "中高",
};

const chatState = {
  messages: [],
  model: { ...WORLD_MODEL },
  explain: ["等待你的描述，以生成当前状态模型。"],
};

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function toast(msg) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => {
    el.hidden = true;
  }, 2200);
}

function clamp(n, a, b) {
  return Math.max(a, Math.min(b, n));
}

function base64UrlEncode(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function randomString(len = 64) {
  const charset = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
  let out = "";
  const arr = new Uint8Array(len);
  crypto.getRandomValues(arr);
  for (let i = 0; i < arr.length; i += 1) {
    out += charset[arr[i] % charset.length];
  }
  return out;
}

async function sha256Base64Url(input) {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return base64UrlEncode(new Uint8Array(hash));
}

function renderWorldModel() {
  $("#slYinYang").textContent = chatState.model.yinYang;
  $("#slQiFlow").textContent = chatState.model.qiFlow;
  $("#slEmotion").textContent = `${chatState.model.emotionTension}%`;
  $("#slEmotionBar").style.width = `${chatState.model.emotionTension}%`;
  $("#slHeartFire").textContent = chatState.model.heartFire;

  const list = $("#slExplain");
  list.innerHTML = "";
  for (const item of chatState.explain) {
    const li = document.createElement("li");
    li.textContent = item;
    list.appendChild(li);
  }
}

function addMessage(role, text, meta = "", kind = "normal") {
  const thread = $("#slThread");
  if (!thread) return;
  const row = document.createElement("div");
  const isMe = role === "me";
  const isSystem = kind === "system";
  row.className = `sl-msg ${isMe ? "sl-msg--me" : ""} ${isSystem ? "sl-msg--system" : ""}`;
  const avatar = isMe ? "" : `<div class="sl-msg__avatar">AI</div>`;
  row.innerHTML = `${avatar}<div class="sl-msg__bubble">${text}${meta ? `<div class="sl-msg__meta">${meta}</div>` : ""}</div>`;
  thread.appendChild(row);
  thread.scrollTop = thread.scrollHeight;
}

function normalizeText(s) {
  return String(s || "").trim().toLowerCase();
}

function analyzeWorldModel(input) {
  const t = normalizeText(input);
  const explain = [];
  let emotion = chatState.model.emotionTension;
  let yinYang = chatState.model.yinYang;
  let qiFlow = chatState.model.qiFlow;
  let heartFire = chatState.model.heartFire;

  if (/(燥|躁|火|热|上火|烦|焦虑)/.test(t)) {
    emotion += 10;
    yinYang = "偏阳";
    heartFire = "中高";
    explain.push("出现“燥/火/烦”相关词汇");
  }
  if (/(攰|累|困|唔够|唔得|疲|乏)/.test(t)) {
    emotion += 8;
    qiFlow = "稍滞";
    explain.push("疲劳词与情绪词并存");
  }
  if (/(冷|寒|畏寒)/.test(t)) {
    yinYang = "偏阴";
    explain.push("出现“寒/冷”相关词汇");
  }
  if (/(紧张|压|stress|焦急)/.test(t)) {
    emotion += 6;
    explain.push("情绪张力词汇出现");
  }
  if (!explain.length) {
    explain.push("对话语气稳定，未触发强烈情绪词");
  }

  emotion = clamp(emotion, 28, 92);
  return {
    model: { yinYang, qiFlow, emotionTension: emotion, heartFire },
    explain,
  };
}

function updateWorldModel(input) {
  const result = analyzeWorldModel(input);
  chatState.model = result.model;
  chatState.explain = result.explain;
  renderWorldModel();
}

function getSystemPrompt() {
  return `
你是 Nexus Soul-Link 的对话式 Agent。
目标：理解用户状态与情绪负荷，语气温和、专业、克制。
要求：
1) 不是医疗问诊，不给出诊断结论；不夸大疗效。
2) 支持粤语口语。若用户用粤语，请用粤语回复；否则以简体中文为主。
3) 不要制造权威恐吓，强调自我照护、节奏与可执行的小建议。
4) 回复简洁、温柔、可继续对话，避免过度说教。
`.trim();
}

function getMetaLine() {
  return "此建议基于当前世界模型状态推演，而非随机生成。";
}

function getConfig() {
  const baseUrl = localStorage.getItem("sl_api_base") || DEFAULT_CONFIG.baseUrl;
  const model = localStorage.getItem("sl_model") || DEFAULT_CONFIG.model;
  const apiKey = localStorage.getItem("sl_api_key") || "";
  return { baseUrl, model, apiKey };
}

function sanitizeBaseUrl(input) {
  const raw = String(input || "").trim();
  if (!raw) return DEFAULT_CONFIG.baseUrl;
  if (raw.includes("openrouter.ai/settings")) return DEFAULT_CONFIG.baseUrl;
  if (raw === "https://openrouter.ai" || raw === "http://openrouter.ai") {
    return DEFAULT_CONFIG.baseUrl;
  }
  if (raw.endsWith("/api")) return `${raw}/v1/chat/completions`;
  if (raw.endsWith("/v1")) return `${raw}/chat/completions`;
  return raw;
}

function isVisionModel(model) {
  const m = String(model || "").toLowerCase();
  return m.includes("vl") || m.includes("vision") || m.includes("llava");
}

async function callOpenSourceModel(input, imageDataUrl = "") {
  const { baseUrl, model, apiKey } = getConfig();
  if (!apiKey) {
    return "我收到你的描述，但当前还未配置开源大模型 API。你可以先在左侧配置后再继续。";
  }

  const userContent = imageDataUrl
    ? [
        { type: "text", text: input || "请结合图片进行分析与情绪调理建议。" },
        { type: "image_url", image_url: { url: imageDataUrl } },
      ]
    : input;

  const payload = {
    model,
    temperature: 0.55,
    max_tokens: 280,
    messages: [
      { role: "system", content: getSystemPrompt() },
      ...chatState.messages,
      { role: "user", content: userContent },
    ],
  };

  const resp = await fetch(baseUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": window.location.origin,
      "X-Title": "Nexus Soul-Link Demo",
    },
    body: JSON.stringify(payload),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(errText || "API 请求失败");
  }
  const data = await resp.json();
  const content = data?.choices?.[0]?.message?.content;
  return content || "我在理解你的状态，但暂时没有生成内容。";
}

function seedDemo() {
  addMessage(
    "bot",
    "你好，我是 Nexus Soul-Link。<br>我会以温和、专业、克制的方式，帮你理解当前的情绪与身心状态。<br>你可以用粤语或普通话描述最近的感受，我会基于世界模型给出可执行的小建议。",
    getMetaLine()
  );
}

function initConfig() {
  const baseInput = $("#slApiBase");
  const modelInput = $("#slModel");
  const keyInput = $("#slApiKey");
  const btn = $("#slSaveConfig");
  const status = $("#slConfigStatus");
  if (!baseInput || !modelInput || !keyInput || !btn || !status) return;

  const cfg = getConfig();
  baseInput.value = cfg.baseUrl;
  modelInput.value = cfg.model;
  keyInput.value = cfg.apiKey;
  status.textContent = cfg.apiKey ? "已连接（本地保存）" : "未连接";

  btn.addEventListener("click", () => {
    const rawBase = baseInput.value.trim();
    const nextBase = sanitizeBaseUrl(rawBase);
    const nextModel = modelInput.value.trim() || DEFAULT_CONFIG.model;
    const nextKey = keyInput.value.trim();
    localStorage.setItem("sl_api_base", nextBase);
    localStorage.setItem("sl_model", nextModel);
    localStorage.setItem("sl_api_key", nextKey);
    baseInput.value = nextBase;
    modelInput.value = nextModel;
    const connected = Boolean(nextKey);
    status.textContent = connected ? "已连接（本地保存）" : "未连接";
    if (!nextKey) {
      toast("请填写 API Key");
      return;
    }
    if (rawBase.includes("openrouter.ai/settings")) {
      toast("已纠正为正确的 API Base URL");
      return;
    }
    toast("API 配置已保存");
  });
}

function buildOAuthCallbackUrl() {
  return `${window.location.origin}${window.location.pathname}`;
}

async function initOAuthPKCE() {
  const btn = $("#slOAuthConnect");
  const hint = $("#slOAuthHint");
  const keyInput = $("#slApiKey");
  const status = $("#slConfigStatus");
  if (!btn || !hint || !keyInput || !status) return;

  const params = new URLSearchParams(window.location.search);
  const code = params.get("code");
  if (code) {
    const verifier = sessionStorage.getItem("sl_pkce_verifier") || "";
    const method = sessionStorage.getItem("sl_pkce_method") || "S256";
    try {
      hint.textContent = "正在换取 OpenRouter API Key…";
      const resp = await fetch("https://openrouter.ai/api/v1/auth/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          code_verifier: verifier || undefined,
          code_challenge_method: verifier ? method : undefined,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.key) {
        const msg = data?.error?.message || data?.message || "换取失败";
        throw new Error(msg);
      }
      keyInput.value = data.key;
      localStorage.setItem("sl_api_key", data.key);
      status.textContent = "已连接（OAuth PKCE）";
      hint.textContent = "已完成 OpenRouter 登录，API Key 已保存至本地。";
      toast("OpenRouter 授权成功");
    } catch (err) {
      hint.textContent = "换取失败，请重试或检查授权步骤。";
      toast(`授权失败：${err?.message || "未知错误"}`);
    } finally {
      sessionStorage.removeItem("sl_pkce_verifier");
      sessionStorage.removeItem("sl_pkce_method");
      params.delete("code");
      const next = `${window.location.pathname}${params.toString() ? `?${params}` : ""}`;
      window.history.replaceState({}, "", next);
    }
  }

  btn.addEventListener("click", async () => {
    if (window.location.protocol === "file:") {
      toast("请使用本地服务器打开页面（例如 http://localhost:3000）");
      hint.textContent = "当前为 file:// 无法完成 OAuth，建议使用本地服务器。";
      return;
    }
    const verifier = randomString(64);
    const challenge = await sha256Base64Url(verifier);
    const callback = buildOAuthCallbackUrl();
    sessionStorage.setItem("sl_pkce_verifier", verifier);
    sessionStorage.setItem("sl_pkce_method", "S256");
    const url = new URL("https://openrouter.ai/auth");
    url.searchParams.set("callback_url", callback);
    url.searchParams.set("code_challenge", challenge);
    url.searchParams.set("code_challenge_method", "S256");
    window.location.href = url.toString();
  });
}

const mediaState = {
  imageDataUrl: "",
  imageName: "",
  recording: false,
  recognition: null,
};

function initSimulation() {
  const buttons = document.querySelectorAll("[data-sim]");
  const status = $("#slSimStatus");
  const trend = $("#slTrendLine");
  if (!buttons.length || !status || !trend) return;

  const mapText = {
    soothe: "情绪安抚",
    diet: "饮食调整",
    sleep: "作息建议",
  };

  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const type = btn.getAttribute("data-sim");
      status.textContent = `正在模拟「${mapText[type] || "干预"}」在未来 3-5 天内的状态变化…`;
      trend.style.width = "30%";
      trend.style.transform = "translateX(0)";

      setTimeout(() => {
        chatState.model.emotionTension = clamp(chatState.model.emotionTension - 8, 20, 90);
        trend.style.width = "70%";
        trend.style.transform = "translateX(10px)";
        status.textContent = "模拟完成：情绪张力有下降趋势，建议循序渐进执行。";
        renderWorldModel();
      }, 900);
    });
  });
}

function initComposer() {
  const input = $("#slInput");
  const btn = $("#slSend");
  if (!input || !btn) return;

  async function handleSend() {
    const text = input.value.trim();
    if (!text && !mediaState.imageDataUrl) return;
    input.value = "";
    addMessage("me", escapeHtml(text || "（已发送图片）"));
    updateWorldModel(text);

    try {
      addMessage("bot", "正在理解你的状态…", "", "system");
      if (mediaState.imageDataUrl && !isVisionModel(getConfig().model)) {
        throw new Error("当前模型不支持图片输入，请切换到支持多模态的模型。");
      }
      const reply = await callOpenSourceModel(text, mediaState.imageDataUrl);
      const thread = $("#slThread");
      thread.lastElementChild?.remove();
      addMessage("bot", escapeHtml(reply).replaceAll("\n", "<br>"), getMetaLine());
      chatState.messages.push({ role: "user", content: text });
      chatState.messages.push({ role: "assistant", content: reply });
      mediaState.imageDataUrl = "";
      mediaState.imageName = "";
    } catch (err) {
      const thread = $("#slThread");
      thread.lastElementChild?.remove();
      const msg = String(err?.message || "未知错误");
      const hint = msg.includes("Failed to fetch")
        ? "请检查 API Base URL 是否为 /api/v1/chat/completions，网络是否可访问。"
        : "请检查 API 配置。";
      addMessage("bot", `请求失败：${escapeHtml(msg)}`, hint);
    }
  }

  btn.addEventListener("click", handleSend);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  });
}

function initUploads() {
  const foodBtn = $("#slUploadFood");
  const audioBtn = $("#slUploadAudio");
  const imageInput = $("#slImageInput");
  const input = $("#slInput");

  foodBtn?.addEventListener("click", () => {
    imageInput?.click();
  });

  imageInput?.addEventListener("change", () => {
    const file = imageInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      mediaState.imageDataUrl = dataUrl;
      mediaState.imageName = file.name || "image";
      addMessage(
        "bot",
        `已接收图片：${escapeHtml(mediaState.imageName)}，准备结合当前状态进行分析。`,
        "",
        "system"
      );
    };
    reader.readAsDataURL(file);
  });

  audioBtn?.addEventListener("click", () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      addMessage("bot", "当前浏览器不支持语音识别，请使用 Chrome 或 Edge。", "", "system");
      return;
    }
    if (!mediaState.recognition) {
      const rec = new SpeechRecognition();
      rec.lang = "zh-CN";
      rec.interimResults = false;
      rec.continuous = false;
      rec.onresult = (e) => {
        const text = e.results?.[0]?.[0]?.transcript || "";
        if (input) input.value = text;
        addMessage("bot", "已接收语音并转写到输入框。", "", "system");
      };
      rec.onerror = () => {
        addMessage("bot", "语音识别失败，请重试。", "", "system");
      };
      rec.onend = () => {
        mediaState.recording = false;
        if (audioBtn) audioBtn.textContent = "🎧";
      };
      mediaState.recognition = rec;
    }
    if (mediaState.recording) {
      mediaState.recognition.stop();
      return;
    }
    mediaState.recording = true;
    if (audioBtn) audioBtn.textContent = "🎧…";
    mediaState.recognition.start();
  });
}

window.addEventListener("DOMContentLoaded", () => {
  renderWorldModel();
  seedDemo();
  initConfig();
  initOAuthPKCE();
  initSimulation();
  initComposer();
  initUploads();
});

