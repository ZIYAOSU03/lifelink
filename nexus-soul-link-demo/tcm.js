/* TCM Digital Brain (demo): clinical-like layout with chat agent + local pipeline + matching + deal. */
const $ = (sel) => document.querySelector(sel);

function rand(a, b) {
  return Math.floor(Math.random() * (b - a + 1)) + a;
}
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
function fakeHex(n) {
  const chars = "0123456789abcdef";
  let s = "";
  for (let i = 0; i < n; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}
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
  toast._t = setTimeout(() => (el.hidden = true), 2200);
}

function initWallet() {
  const btn = $("#btnWallet3");
  if (!btn) return;
  let connected = false;
  btn.addEventListener("click", () => {
    connected = !connected;
    btn.textContent = connected ? `已连接：0x${fakeHex(4)}…${fakeHex(3)}` : "连接钱包（演示）";
    toast(connected ? "钱包已连接（演示）" : "钱包已断开（演示）");
  });
}
function initBuildStamp() {
  const el = $("#buildStamp3");
  if (!el) return;
  el.textContent = `demo-build · ${new Date().toLocaleString("zh-CN")}`;
}

/* ---------------------------- Agent + files ---------------------------- */
const tcmState = {
  symptoms: "",
  duration: "",
  hasPhotos: false,
  hasReport: false,
  hasPulse: true,
  files: /** @type {File[]} */ ([]),
  analyzed: false,
  proofDid: "",
  onchain: false,
  eight: { yinYang: 52, exteriorInterior: 48, coldHeat: 55, deficiencyExcess: 46 },
  algo: [],
  sim: null,
};

function updateHud() {
  $("#hudYY") && ($("#hudYY").textContent = `${tcmState.eight.yinYang}`);
  $("#hudBI") && ($("#hudBI").textContent = `${tcmState.eight.exteriorInterior}`);
  $("#hudCH") && ($("#hudCH").textContent = `${tcmState.eight.coldHeat}`);
  $("#hudDX") && ($("#hudDX").textContent = `${tcmState.eight.deficiencyExcess}`);
}

function setStep(id, val) {
  const el = document.getElementById(id);
  if (el) {
    if (val === "ok" || val === "done") {
      el.textContent = "完成 ✅";
      el.style.color = "var(--tcmGold)";
    } else if (val === "running") {
      el.textContent = "进行中…";
      el.style.color = "var(--stone-green)";
    } else {
      el.textContent = "等待";
      el.style.color = "";
    }
  }
}

function addMsg(role, html) {
  const thread = $("#tcmAgentThread");
  if (!thread) return;
  const row = document.createElement("div");
  row.className = `msg ${role === "me" ? "msg--me" : "msg--bot"}`;
  const avatar = role === "me" ? "" : `<div class="msg__avatar">AI</div>`;
  row.innerHTML = `${avatar}<div class="msg__bubble">${html}</div>`;
  thread.appendChild(row);
  thread.scrollTop = thread.scrollHeight;
}

function agentAskNext() {
  if (!tcmState.symptoms) {
    return `我们先从<strong>主诉</strong>开始：你现在最困扰的症状是什么？<br><span class="msg__meta">例如：胃胀、口苦、失眠、咽痛、乏力、怕冷、怕热…</span>`;
  }
  if (!tcmState.hasPhotos) {
    return `谢谢。我需要你补齐“望诊”材料：可以上传<strong>面色照片</strong>与<strong>舌象照片</strong>吗？<br><span class="msg__meta">提示：只在本地读取，不上传云端。</span>`;
  }
  if (!tcmState.duration) {
    return `了解。这个情况大概持续了多久？有没有明显诱因（饮食/熬夜/情绪/受凉等）？`;
  }
  if (!tcmState.hasReport) {
    return `如果你有检查报告（PDF）或影像（DICOM），也可以上传。我会做脱敏摘要，用于提升匹配精度（演示）。`;
  }
  return `信息基本齐了。我会开始本地研判并生成“八纲量化 + 方剂推演 + ZK 证明”。你也可以随时补充任何细节。`;
}

function initAgentChat() {
  const input = $("#tcmAgentInput");
  const btn = $("#btnTcmSend");
  if (!input || !btn) return;

  addMsg(
    "bot",
    `你好，我是你的<strong>中医数字大脑 Agent</strong>（演示）。<br>请描述你的不适，或直接上传检查报告/面色照片。`
  );
  addMsg("bot", agentAskNext());

  function handleSend(text) {
    const raw = String(text || "").trim();
    if (!raw) return;
    addMsg("me", escapeHtml(raw));
    if (!tcmState.symptoms) tcmState.symptoms = raw;
    else if (!tcmState.duration) tcmState.duration = raw;
    if (tcmState.symptoms) setStep("stWen", "ok");
    addMsg("bot", agentAskNext());
    // Ensure analyze button is ready
    $("#btnTcmAnalyze") && ($("#btnTcmAnalyze").disabled = false);
  }

  btn.addEventListener("click", () => {
    handleSend(input.value);
    input.value = "";
    input.focus();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      btn.click();
    }
  });

  $("#btnTcmAskGuide")?.addEventListener("click", () => {
    addMsg(
      "bot",
      `没问题。我来反问引导你：<br>
      1) 你最不舒服的是哪一块（胃/头/胸/咽/睡眠/情绪/皮肤…）？<br>
      2) 是“痛/胀/热/冷/酸/麻/闷/痒”哪一种？程度 1-10？<br>
      3) 什么时候更明显（早晨/饭后/夜间/运动后）？`
    );
  });
}

function renderFileList() {
  const list = $("#tcmFileList");
  if (!list) return;
  list.innerHTML = "";
  if (!tcmState.files.length) {
    list.innerHTML = `<div class="uploader__empty">尚未选择文件</div>`;
    return;
  }
  for (const f of tcmState.files) {
    const row = document.createElement("div");
    row.className = "fileitem";
    row.innerHTML = `<div class="fileitem__name">${escapeHtml(f.name)}</div><div class="fileitem__meta">${escapeHtml(
      f.type || "unknown"
    )}</div>`;
    list.appendChild(row);
  }
}

function initUploads() {
  const dz = $("#tcmDropzone");
  const inp = $("#tcmFiles");
  if (!dz || !inp) return;

  function apply(files) {
    const arr = Array.from(files || []);
    if (!arr.length) return;
    tcmState.files = [...tcmState.files, ...arr].slice(0, 12);
    tcmState.hasPhotos ||= tcmState.files.some((f) => (f.type || "").startsWith("image/"));
    tcmState.hasReport ||= tcmState.files.some((f) => (f.name || "").toLowerCase().endsWith(".pdf") || (f.name || "").toLowerCase().endsWith(".dcm"));
    if (tcmState.hasPhotos) setStep("stWang", "ok");
    if (tcmState.hasReport) setStep("stWen", "ok");
    renderFileList();
    addMsg("bot", `已收到材料（仅本地）：共 ${tcmState.files.length} 个文件。`);
    addMsg("bot", agentAskNext());
    $("#btnTcmAnalyze") && ($("#btnTcmAnalyze").disabled = false);
  }

  dz.addEventListener("click", () => inp.click());
  inp.addEventListener("change", () => apply(inp.files));

  dz.addEventListener("dragover", (e) => {
    e.preventDefault();
    dz.classList.add("dropzone--over");
  });
  dz.addEventListener("dragleave", () => dz.classList.remove("dropzone--over"));
  dz.addEventListener("drop", (e) => {
    e.preventDefault();
    dz.classList.remove("dropzone--over");
    const dt = e.dataTransfer;
    if (!dt) return;
    apply(dt.files);
  });

  $("#btnTcmPickFiles")?.addEventListener("click", () => inp.click());
}

/* ------------------------ Voice-to-text (demo) ------------------------- */
function initVoice() {
  const btn = $("#btnTcmVoice");
  const input = $("#tcmAgentInput");
  if (!btn || !input) return;
  const Rec = window.webkitSpeechRecognition || window.SpeechRecognition;
  if (!Rec) {
    btn.disabled = true;
    btn.title = "当前浏览器不支持语音识别（演示）";
    return;
  }
  const rec = new Rec();
  rec.lang = "zh-CN";
  rec.interimResults = false;

  let running = false;
  btn.addEventListener("click", () => {
    if (running) {
      rec.stop();
      return;
    }
    running = true;
    btn.textContent = "录音中…点击停止";
    rec.start();
  });
  rec.onresult = (e) => {
    const t = e.results?.[0]?.[0]?.transcript || "";
    input.value = t;
    toast("语音已转文字（演示）");
  };
  rec.onend = () => {
    running = false;
    btn.textContent = "语音转文字（演示）";
  };
}

/* ---------------------------- Pipeline log ----------------------------- */
function initPipelineLog() {
  const box = $("#tcmLog");
  const btn = $("#btnTcmPauseLog");
  if (!box || !btn) return;
  let paused = false;
  btn.addEventListener("click", () => {
    paused = !paused;
    btn.setAttribute("aria-pressed", String(paused));
    btn.textContent = paused ? "继续" : "暂停";
  });

  const maxLines = 80;
  function push(msg, cls = "info") {
    if (paused) return;
    const line = document.createElement("div");
    line.className = "logline";
    line.innerHTML = `<span class="logtime">${new Date().toLocaleTimeString("zh-CN")}</span><span class="logmsg"><span class="${cls}">${escapeHtml(
      msg
    )}</span></span>`;
    box.appendChild(line);
    while (box.children.length > maxLines) box.removeChild(box.firstChild);
    box.scrollTop = box.scrollHeight;
  }

  // seed
  ["LOCAL-ONLY=true", "cloudUpload=false", "retention=0"].forEach((s) => push(s, "ok"));
  initPipelineLog._push = push;
}

function setStatus(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

/* -------------------------- Algo + Simulation -------------------------- */
const ALGOS = [
  { id: "shanghan", name: "伤寒派算法", bias: [0.65, 0.45, 0.35, 0.55] },
  { id: "wenbing", name: "温病派算法", bias: [0.45, 0.40, 0.70, 0.55] },
  { id: "jingfang", name: "经方映射算法", bias: [0.55, 0.55, 0.45, 0.60] },
  { id: "modern", name: "现代融合算法", bias: [0.55, 0.50, 0.55, 0.50] },
];
function scoreAlgo(a) {
  const v = [
    tcmState.eight.yinYang / 100,
    tcmState.eight.exteriorInterior / 100,
    tcmState.eight.coldHeat / 100,
    tcmState.eight.deficiencyExcess / 100,
  ];
  let s = 0;
  for (let i = 0; i < 4; i++) s += 1 - Math.abs(v[i] - a.bias[i]);
  return Math.round((s / 4) * 100);
}
function renderAlgo() {
  const box = $("#algoBars");
  if (!box) return;
  const rows = ALGOS.map((a) => ({ ...a, pct: scoreAlgo(a) })).sort((x, y) => y.pct - x.pct);
  tcmState.algo = rows;
  box.innerHTML = "";
  for (const r of rows) {
    const el = document.createElement("div");
    el.className = "bar";
    el.innerHTML = `
      <div class="bar__top"><span>${escapeHtml(r.name)}</span><span class="bar__pct">${r.pct}%</span></div>
      <div class="bar__track"><div class="bar__fill" style="width:${r.pct}%"></div></div>
    `;
    box.appendChild(el);
  }
}

function simulate() {
  const goal = $("#simGoal")?.value || "regulate";
  const base = {
    regulate: ["甘草", "大枣", "生姜", "白芍"],
    warm: ["附子", "干姜", "肉桂", "党参"],
    clear: ["黄连", "黄芩", "栀子", "茯苓"],
    soothe: ["柴胡", "香附", "白芍", "陈皮"],
  }[goal];
  return { jun: base[0], chen: base[1], zuo: base[2], shi: base[3], goal };
}

function initSim() {
  const btn = $("#btnSimulate");
  const btn2 = $("#btnResimulate");
  const out = $("#simOut");
  if (!btn || !out || !btn2) return;

  async function run() {
    btn.disabled = true;
    btn2.disabled = true;
    out.hidden = true;
    await sleep(650);
    tcmState.sim = simulate();
    out.hidden = false;
    const reasonMap = {
      regulate: "未检测到明显寒热偏向，建议整体调和。",
      warm: "检测到寒凉/虚损语义，建议温阳补气。",
      clear: "检测到热毒/火热语义，建议清热泻火。",
      soothe: "检测到气滞/郁结语义，建议疏肝理气。",
    };
    const reason = reasonMap[tcmState.sim.goal] || "";

    out.innerHTML = `
      <strong>推演结果（演示）</strong><br>
      <div style="font-size:12px; color:rgba(32,227,194,0.8); margin-bottom:6px">AI 判读：${reason}</div>
      - 君：<span class="mono">${escapeHtml(tcmState.sim.jun)}</span><br>
      - 臣：<span class="mono">${escapeHtml(tcmState.sim.chen)}</span><br>
      - 佐：<span class="mono">${escapeHtml(tcmState.sim.zuo)}</span><br>
      - 使：<span class="mono">${escapeHtml(tcmState.sim.shi)}</span><br>
      <span class="msg__meta">提示：这里只是交互原型，不构成医疗建议。</span>
    `;
    toast("方剂推演完成（演示）");
    btn.disabled = false;
    btn2.disabled = false;
  }

  btn.addEventListener("click", run);
  btn2.addEventListener("click", run);
}

/* ---------------------------- Analysis flow ---------------------------- */
function initPipelineActions() {
  const btnAnalyze = $("#btnTcmAnalyze");
  const btnExport = $("#btnTcmExport");
  const btnZk = $("#btnTcmGenZk");
  const zkStatus = $("#tcmZkStatus");
  const didBox = $("#tcmDidBox");
  // const didOut = $("#tcmDidOut"); // Removed non-existent element
  const btnCopy = $("#btnTcmCopyDid");
  const btnBroadcast = $("#btnTcmBroadcast");
  const note = $("#tcmBroadcastNote");
  if (!btnAnalyze || !btnExport || !btnZk || !zkStatus || !didBox || !btnCopy || !btnBroadcast || !note) return;

  // btnAnalyze.disabled = true; // Removed: Allow click to guide user

  async function analyze() {
    if (tcmState.analyzed) return;

    // Check if we have any input
    if (!tcmState.symptoms && tcmState.files.length === 0) {
      toast("请先向 Agent 描述症状或上传资料（演示）");
      $("#tcmAgentInput")?.focus();
      return;
    }

    tcmState.analyzed = true;
    btnAnalyze.disabled = true;
    setStatus("stMask", "running");
    initPipelineLog._push?.("本地脱敏中… PII mask ✅", "ok");
    await sleep(700);
    initPipelineLog._push?.("望诊特征提取中… face/tongue embeddings@local", "info");
    await sleep(700);
    initPipelineLog._push?.("闻/问语义归一… symptom normalization ✅", "info");
    await sleep(650);
    initPipelineLog._push?.("切诊硬件锚定… device=TCM‑Pulse‑88x ✅", "ok");
    setStep("stShield", "running");
    await sleep(650);
    initPipelineLog._push?.("八纲量化中… scoring ✅", "info");

    // Semantic Analysis (Simple Keyword Match) to determine goal & bias
    const text = (tcmState.symptoms || "").toLowerCase();
    let goal = "regulate";
    let bias = { yy: 50, ei: 50, ch: 50, de: 50 };

    if (/冷|寒|凉|怕风|冻|虚/.test(text)) {
      goal = "warm";
      bias = { yy: 40, ei: 40, ch: 25, de: 35 }; // Yin/Int/Cold/Def
    } else if (/热|火|干|渴|痘|苦|炎/.test(text)) {
      goal = "clear";
      bias = { yy: 60, ei: 60, ch: 75, de: 60 }; // Yang/Ext/Heat/Exc
    } else if (/痛|胀|闷|郁|气|堵|烦/.test(text)) {
      goal = "soothe";
      bias = { yy: 55, ei: 50, ch: 50, de: 65 }; // Slight Yang/Exc
    }

    // Auto-set the simulation dropdown to match the inferred goal
    const simSelect = $("#simGoal");
    if (simSelect) simSelect.value = goal;

    // Apply bias with some randomness
    tcmState.eight = {
      yinYang: rand(bias.yy - 10, bias.yy + 10),
      exteriorInterior: rand(bias.ei - 10, bias.ei + 10),
      coldHeat: rand(bias.ch - 10, bias.ch + 10),
      deficiencyExcess: rand(bias.de - 10, bias.de + 10),
    };

    updateHud();
    renderAlgo();
    $("#btnSimulate")?.click();
    setStatus("stMask", "done");
    setStep("stShield", "done");
    zkStatus.textContent = "研判完成：可生成 ZK 证明（演示）";
    btnZk.disabled = false;
    toast("本地研判完成（演示）");
  }

  btnAnalyze.addEventListener("click", analyze);

  btnExport.addEventListener("click", () => {
    const payload = {
      symptoms: tcmState.symptoms,
      duration: tcmState.duration,
      files: tcmState.files.map((f) => ({ name: f.name, type: f.type, size: f.size })),
      eight: tcmState.eight,
      algo: tcmState.algo,
      sim: tcmState.sim,
      exportedAt: new Date().toISOString(),
      localOnly: true,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `tcm-digital-brain-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast("已导出计算摘要（本地）");
  });

  btnZk.addEventListener("click", async () => {
    btnZk.disabled = true;
    setStep("stProof", "running");
    setStatus("stZk", "running");
    zkStatus.textContent = "正在生成 ZK‑SNARKs 证明…（演示）";
    initPipelineLog._push?.("ZK 证明生成中（ZK‑EVM Alpha）…", "info");
    await sleep(900);
    tcmState.proofDid = `did:tcm:zk:${fakeHex(8)}:${fakeHex(10)}:${fakeHex(6)}`;
    didBox.textContent = tcmState.proofDid;
    // didOut.textContent = tcmState.proofDid; // Removed
    zkStatus.textContent = "证明已生成：可广播并进入名医匹配（演示）";
    setStatus("stZk", "done");
    setStep("stProof", "done");
    btnCopy.disabled = false;
    btnBroadcast.disabled = false;
    toast("ZK 证明已生成（演示）");
  });

  btnCopy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(tcmState.proofDid || "");
      toast("已复制 DID");
    } catch {
      toast("复制失败：请手动选择复制");
    }
  });

  btnBroadcast.addEventListener("click", async () => {
    if (!tcmState.proofDid) return;
    btnBroadcast.disabled = true;
    setStep("stCast", "running");
    setStatus("stNet", "broadcasting");
    note.hidden = false;
    note.className = "notice notice--ok";
    note.innerHTML = "节点广播中（PeerDAS）… 正在发布匿名证明并请求名医竞标（演示）";
    initPipelineLog._push?.("节点广播中（PeerDAS）… request queued", "info");
    await sleep(900);
    const req = `tcm_req_${fakeHex(8)}`;
    note.innerHTML = `广播完成 ✅ requestId=<span class="mono">${req}</span> · 已生成匹配列表（演示）`;
    setStatus("stNet", "done");
    setStep("stCast", "done");
    tcmState.onchain = true;
    renderDoctors();
    toast("已完成广播并生成匹配（演示）");
    $("#match")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

/* ----------------------------- Doctors match ---------------------------- */
const DOCS = [
  {
    id: "hk-ye",
    name: "香港 · 叶医师",
    where: "香港",
    spec: "内科/调理",
    rxBase: "温胆汤改良方",
    online: true,
    bio: {
      org: "香港专科中医诊所",
      license: "HK-TCM-LIC-******（演示）",
      years: "15+ 年",
      lang: "中文 / English",
      focus: "脾胃调理、睡眠与亚健康管理",
    },
  },
  {
    id: "cn-chen",
    name: "大陆 · 陈医师",
    where: "上海",
    spec: "脾胃/湿热",
    rxBase: "三仁汤加减",
    online: true,
    bio: {
      org: "上海中医联合门诊",
      license: "CN-TCM-LIC-******（演示）",
      years: "12 年",
      lang: "中文",
      focus: "脾胃病、湿热体质与饮食干预",
    },
  },
  {
    id: "ov-li",
    name: "海外 · Li 医师",
    where: "温哥华",
    spec: "针灸/睡眠",
    rxBase: "安神定志丸合方",
    online: false,
    bio: {
      org: "Vancouver Integrative Clinic",
      license: "CA-TCM-LIC-******（演示）",
      years: "10 年",
      lang: "English / 中文",
      focus: "针灸疼痛、睡眠与压力管理",
    },
  },
  {
    id: "hk-lin",
    name: "香港 · 林医师",
    where: "香港",
    spec: "妇科/经方",
    rxBase: "当归芍药散加味",
    online: true,
    bio: {
      org: "香港经方专科门诊",
      license: "HK-TCM-LIC-******（演示）",
      years: "18 年",
      lang: "中文",
      focus: "妇科调理、经方辨证与随访管理",
    },
  },
  {
    id: "cn-zhang",
    name: "大陆 · 张医师",
    where: "广州",
    spec: "呼吸/过敏",
    rxBase: "小青龙汤化裁",
    online: false,
    bio: {
      org: "广州中医呼吸专科",
      license: "CN-TCM-LIC-******（演示）",
      years: "14 年",
      lang: "中文",
      focus: "咳嗽/鼻炎/过敏体质调理",
    },
  },
  {
    id: "ov-wang",
    name: "海外 · Wang 医师",
    where: "伦敦",
    spec: "疼痛/针灸",
    rxBase: "独活寄生汤",
    online: true,
    bio: {
      org: "London TCM & Acu Center",
      license: "UK-TCM-LIC-******（演示）",
      years: "11 年",
      lang: "English / 中文",
      focus: "疼痛、针灸与运动康复协同",
    },
  },
];

function makePlanSummary(doc) {
  const symptom = tcmState.symptoms ? tcmState.symptoms.slice(0, 8) : "主诉症状";
  
  // Define style templates based on doctor ID/spec to simulate different schools of thought
  const styles = {
    "hk-ye": `【内科调理观】针对${symptom}，本方（温胆汤改良）重在理气化痰，清胆和胃。不仅关注局部症状，更注重平衡中焦气机升降。（摘要）`,
    "cn-chen": `【温病派视角】${symptom}多为湿热蕴结所致。三仁汤意在宣上、畅中、渗下，三焦分消，使湿热从下而去，气机得畅。（摘要）`,
    "ov-li": `【针药结合】${symptom}反映经络气血不和。安神定志丸主治心神不宁，配合后续针灸方案（付款后可见穴位图），可达身心同治之效。（摘要）`,
    "hk-lin": `【经方辨证】此为少阳阳明合病之象。当归芍药散加味，旨在调和肝脾，养血利湿，乃“治病必求于本”之正途。（摘要）`,
    "cn-zhang": `【专科经验】针对呼吸系统敏感性，小青龙汤化裁可温肺化饮。本方案特别针对你的过敏体质进行了药物加减优化。（摘要）`,
    "ov-wang": `【疼痛管理】独活寄生汤主治肝肾两亏、气血不足之痹痛。本方案结合现代运动康复理念，注重标本兼治。（摘要）`
  };

  return styles[doc.id] || `【综合调理】针对${symptom}，建议以调和阴阳、扶正祛邪为主，结合生活方式干预进行综合治理。（摘要）`;
}

function getMintKey(docId) {
  const did = tcmState.proofDid || "no-did";
  return `tcm:mint:${did}:${docId}`;
}

function isMinted(docId) {
  try {
    return sessionStorage.getItem(getMintKey(docId)) === "1";
  } catch {
    return false;
  }
}

function setMinted(docId) {
  try {
    sessionStorage.setItem(getMintKey(docId), "1");
  } catch {
    // ignore
  }
}

function openIntro(doc) {
  const modal = $("#tcmIntroModal");
  const title = $("#tcmIntroTitle");
  const body = $("#tcmIntroBody");
  if (!modal || !title || !body) return;
  title.textContent = doc.name;
  const b = doc.bio || {};
  body.innerHTML = `
    <div class="kv"><div class="kv__k">机构/诊所</div><div class="kv__v">${escapeHtml(b.org || "—")}</div></div>
    <div class="kv"><div class="kv__k">执业信息</div><div class="kv__v mono">${escapeHtml(b.license || "—")}</div></div>
    <div class="kv"><div class="kv__k">从业年限</div><div class="kv__v">${escapeHtml(b.years || "—")}</div></div>
    <div class="kv"><div class="kv__k">语言</div><div class="kv__v">${escapeHtml(b.lang || "—")}</div></div>
    <div class="kv"><div class="kv__k">擅长方向</div><div class="kv__v">${escapeHtml(b.focus || "—")}</div></div>
    <div class="notice" style="margin-top:12px">
      <strong>说明（演示）：</strong>这里只展示简介信息。选择此方案后将进入交易页进行支付与交付。
    </div>
  `;
  modal.hidden = false;
}

function initIntroModal() {
  const modal = $("#tcmIntroModal");
  if (!modal) return;
  modal.addEventListener("click", (e) => {
    const t = e.target;
    if (!(t instanceof HTMLElement)) return;
    if (t.getAttribute("data-modal-close") === "1") modal.hidden = true;
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") modal.hidden = true;
  });
}

function renderDoctors() {
  const grid = $("#tcmDocGrid");
  if (!grid) return;
  grid.innerHTML = "";
  const base = DOCS.map((d) => ({
    ...d,
    online: Math.random() > 0.35,
    score: rand(72, 93),
  })).sort((a, b) => (Number(b.online) - Number(a.online)) || (b.score - a.score));

  for (const d of base) {
    const el = document.createElement("div");
    el.className = "doccard";
    el.dataset.docId = d.id;
    const plan = makePlanSummary(d);
    const minted = isMinted(d.id);
    const canDeal = Boolean(tcmState.proofDid) && minted;
    const nftId = `RXNFT_${fakeHex(4).toUpperCase()}_${d.id.toUpperCase()}`;
    const rxName = d.rxBase || "通用调理方";

    el.innerHTML = `
      <div class="doccard__top">
        <div>
          <div class="doccard__name" style="font-size:16px; margin-bottom:4px; color:rgba(255,223,154,.92)">${escapeHtml(rxName)}</div>
          <div class="doccard__meta" style="font-size:13px; font-weight:700; color:rgba(255,255,255,.9)">持有者：${escapeHtml(d.name)}</div>
          <div class="doccard__meta" style="margin-top:2px; font-size:12px">地区：${escapeHtml(d.where)} · 匹配度 ${d.score}%</div>
        </div>
        <div class="doccard__pill ${d.online ? "doccard__pill--on" : ""}">${d.online ? "在线" : "离线"}</div>
      </div>
      <div class="doccard__plan">
        <strong>辨证思路（售前摘要）：</strong><br>
        ${escapeHtml(plan)}
        <div class="msg__meta" style="margin-top:6px; color:rgba(32,227,194,.8)">
          🔒 付款后解锁：完整处方剂量 + 煎服法 + 饮食禁忌 + 随访计划
        </div>
      </div>
      <div class="doccard__cta">
        <button class="btn btn--small btn--ghost" data-action="intro">查看医师简介</button>
        <button class="btn btn--small" data-action="deal">选择此方案</button>
      </div>
    `;
    el.addEventListener("click", async (e) => {
      const t = e.target;
      if (!(t instanceof HTMLElement)) return;
      const action = t.getAttribute("data-action");
      if (!action) return;
      e.preventDefault();
      e.stopPropagation();

      if (action === "intro") {
        openIntro(d);
        return;
      }
      if (action === "deal") {
        const payload = {
          doctor: d,
          plan,
          did: tcmState.proofDid || "—",
          eight: tcmState.eight,
          sim: tcmState.sim,
          prescriptionNft: { id: nftId, name: rxName },
          createdAt: new Date().toISOString(),
        };
        try {
          sessionStorage.setItem("tcm:selectedDoctor", JSON.stringify(payload));
        } catch {
          // ignore
        }
        window.location.href = `tcm-deal.html?doc=${encodeURIComponent(d.id)}`;
      }
    });
    grid.appendChild(el);
  }
}

/* ------------------------------ Hardware ------------------------------- */
function initHardware() {
  $("#btnTcmVerifyPulse")?.addEventListener("click", async () => {
    const box = $("#tcmPulseStatus");
    if (!box) return;
    box.innerHTML = `正在验证硬件设备… <span class="mono">TCM‑Pulse‑88x</span>（演示）`;
    await sleep(650);
    box.innerHTML = `已连接硬件设备 ID：<span class="mono">TCM‑Pulse‑88x</span>（演示） · <strong>真实性已验证</strong>`;
    setStep("stQie", "ok");
    toast("硬件确权完成（演示）");
  });
}

/* -------------------------- Meridian viz (top) -------------------------- */
function initMeridianViz() {
  const canvas = $("#tcmMeridianCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  // Get container size
  const parent = canvas.parentElement;
  
  const resize = () => {
    const dpr = window.devicePixelRatio || 1;
    const rect = parent.getBoundingClientRect();
    const cssW = rect.width;
    const cssH = rect.height;
    
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    canvas.width = Math.floor(cssW * dpr);
    canvas.height = Math.floor(cssH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { W: cssW, H: cssH };
  };

  let { W, H } = resize();

  const nodes = Array.from({ length: 24 }, () => ({
    x: rand(W * 0.1, W * 0.9),
    y: rand(H * 0.15, H * 0.85),
    r: rand(2, 4),
    phase: Math.random() * Math.PI * 2,
  }));
  const edges = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    edges.push([nodes[i], nodes[rand(i + 1, Math.min(i + 6, nodes.length - 1))], Math.random()]);
  }

  let t0 = performance.now();
  function draw(ts) {
    const t = (ts - t0) / 1000;
    ctx.clearRect(0, 0, W, H);

    // edges + flow
    for (const [A, B, seed] of edges) {
      const flow = (t * 0.55 + seed) % 1;
      const fx = A.x + (B.x - A.x) * flow;
      const fy = A.y + (B.y - A.y) * flow;
      ctx.strokeStyle = "rgba(215,181,109,.22)";
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(A.x, A.y);
      ctx.lineTo(B.x, B.y);
      ctx.stroke();

      const glow = ctx.createRadialGradient(fx, fy, 0, fx, fy, 12);
      glow.addColorStop(0, "rgba(255,223,154,.75)");
      glow.addColorStop(1, "rgba(255,223,154,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(fx, fy, 12, 0, Math.PI * 2);
      ctx.fill();
    }

    // nodes
    for (const n of nodes) {
      const pulse = 0.55 + 0.45 * Math.sin(t * 1.4 + n.phase);
      const r = n.r + pulse * 1.6;
      ctx.fillStyle = "rgba(255,223,154,.80)";
      ctx.beginPath();
      ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);

  let resizeT = null;
  window.addEventListener(
    "resize",
    () => {
      clearTimeout(resizeT);
      resizeT = setTimeout(() => {
        const dim = resize();
        W = dim.W;
        H = dim.H;
        // Re-distribute nodes
        nodes.forEach(n => {
           n.x = rand(W * 0.1, W * 0.9);
           n.y = rand(H * 0.15, H * 0.85);
        });
      }, 120);
    },
    { passive: true }
  );
}

window.addEventListener("DOMContentLoaded", () => {
  initBuildStamp();
  initWallet();
  initPipelineLog();
  initAgentChat();
  initUploads();
  initVoice();
  initHardware();
  renderAlgo();
  updateHud();
  initMeridianViz();
  initSim();
  initPipelineActions();
  initIntroModal();
  renderDoctors(); // initial (pre-broadcast) list
});


