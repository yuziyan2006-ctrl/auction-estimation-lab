"use strict";

const $ = id => document.getElementById(id);
const element = (tag, text) => Object.assign(document.createElement(tag), {textContent:text ?? ""});
const fmt = n => n == null ? "—" : Math.round(n).toLocaleString("zh-CN");
const displayRange = (a,b) => `${fmt(a)} – ${fmt(b)}`;
const status = {
  partial:"仅估算已录入部分。补充外部整箱区间或确认线索齐全后再评估整箱。",
  complete:"使用已确认完整的藏品线索。候选基准为等权均值，不代表实际概率。",
  intersection:"目录区间与外部区间取交集；基准限制在交集内。",
  external:"只有外部整箱区间可作参考，暂不计算基准价。",
  conflict:"已知线索与外部区间矛盾。暂停给出报价，请复核上下限、数量和重复记录。",
};
let catalog = AuctionEstimator.SAMPLE;
let rows = [];

function field(parent, label, key, type, def, options) {
  const shell = element("label", label);
  const input = element(type === "select" ? "select" : "input");
  if (type === "select") {
    for (const value of ["", ...options]) {
      const opt = element("option", value || "任意");
      opt.value = value;
      input.append(opt);
    }
    if (def && !options.includes(def)) {
      const opt = element("option", def + "（当前目录无此项）");
      opt.value = def;
      input.append(opt);
    }
  } else {
    input.type = type;
    if (type === "number") { input.min = "0"; input.step = "1"; }
    else input.maxLength = 80;
  }
  input.dataset.key = key;
  input.value = def ?? "";
  shell.append(input);
  parent.append(shell);
  return input;
}

function renderRows(focusLast=false) {
  const dest = $("lines");
  dest.replaceChildren();
  if (!rows.length) dest.append(Object.assign(element("p","添加一条线索，或先载入示例。"),{className:"micro"}));
  rows.forEach((row,i) => {
    const wrap = Object.assign(element("article"),{className:"line"});
    const top = Object.assign(element("div"),{className:"line-head"});
    const remove = element("button","移除");
    remove.type = "button";
    remove.setAttribute("aria-label",`移除线索 ${i+1}`);
    remove.addEventListener("click", () => {
      rows.splice(i,1);
      renderRows();
      ($("lines").querySelector("button") || $("filter")).focus();
    });
    top.append(element("strong",`线索 ${i+1} · ${row.type==="manual"?"手动范围":"目录筛选"}`),remove);
    const inputs = Object.assign(element("div"),{className:"fields"});
    const f = (label,key,type,opts) => field(inputs,label,key,type,row[key],opts);
    if (row.type === "manual") {
      f("单件最低","low","number"); f("单件最高","high","number");
    } else {
      const choices = fn => [...new Set(catalog.map(fn))].sort();
      f("品质","grade","select",choices(x=>x.grade));
      f("分类","group","select",choices(x=>x.group));
      f("轮廓（宽×高）","shape","select",choices(x=>`${x.w}×${x.h}`));
      f("占用格数","cells","number"); f("名称关键词","name","text");
    }
    f("件数","count","number");
    inputs.querySelectorAll("input,select").forEach(input => input.addEventListener("input", () => {
      row[input.dataset.key] = input.type === "number" ? readNumber(input) : input.value;
      compute();
    }));
    wrap.append(top,inputs,Object.assign(element("div"),{className:"line-result",id:`result-${i}`}));
    dest.append(wrap);
  });
  compute();
  if (focusLast) dest.lastElementChild?.querySelector("input,select")?.focus();
}

const readNumber = el => el.validity.badInput ? NaN : (el.value === "" ? null : el.valueAsNumber);
function compute() {
  const n = id => readNumber($(id));
  const box = [n("box-low"),n("box-high")];
  try {
    const out = AuctionEstimator.evaluate(rows,catalog,{fees:n("fees"),margin:n("margin"),budget:n("budget"),
      bid:n("bid"),step:n("step"),box:box.every(x=>x==null)?null:box,complete:$("complete").checked});
    $("state").textContent = status[out.status] + (out.invalid ? ` 有 ${out.invalid} 条线索待修正。` : "");
    out.lines.forEach((line,i) => {
      const row=$(`result-${i}`);
      row.replaceChildren();
      if (line.error) { row.textContent=line.error;return; }
      row.append(element("div",`${displayRange(line.low,line.high)} · 基准 ${fmt(line.baseline)}`));
      if (line.matches) {
        const more=element("details");
        more.append(element("summary",`${line.matches.length} 条候选`));
        const names=element("ul");
        line.matches.slice(0,10).forEach(x=>names.append(element("li",`${x.name}｜${fmt(x.value)}`)));
        if (line.matches.length>10) names.append(element("li","仅展示前 10 条，估值仍用全部候选。"));
        more.append(names);row.append(more);
      }
    });
    const metrics = [
      ["已录入估值",rows.length>out.invalid?displayRange(out.sum.low,out.sum.high):"—"],
      ["整箱估值",out.estimate?displayRange(out.estimate.low,out.estimate.high):"—"],
      ["整箱基准",fmt(out.estimate?.baseline)],
      ["保守出价上限",fmt(out.conservative)],
      ["基准出价上限",fmt(out.reference)],
      ["基准盈亏平衡价（受预算与档位约束）",fmt(out.breakEven)],
    ];
    $("metrics").replaceChildren(...metrics.map(([label,value])=> {
      const pair=element("div");pair.append(element("dt",label),element("dd",value));return pair;
    }));
    $("profit").textContent = out.profit ?
      `净收益（低 / 基准 / 高）：${out.profit.map(fmt).join(" / ")}${out.overBudget?" · 成交价加费用超预算":""}${out.offGrid?" · 成交价不在输入档位上":""}`:"";
  } catch (e) {
    $("state").textContent=e.message;
    $("metrics").replaceChildren();$("profit").textContent="";
    $("lines").querySelectorAll(".line-result").forEach(x=>x.replaceChildren());
  }
}

function renderCatalog(name) {
  $("catalog-name").textContent=`${name} · ${catalog.length} 条`;
  const entries=catalog.slice(0,30).map(x=>element("li",`${x.name}｜${x.grade}｜${x.group}｜${x.w}×${x.h}｜${fmt(x.value)}`));
  if(catalog.length>30)entries.push(element("li","仅展示前 30 条。"));
  $("catalog").replaceChildren(...entries);
}
$("import").addEventListener("change",async e=>{
  const file=e.target.files[0]; if (!file) return;
  try {
    if (file.size>1_048_576) throw new RangeError("目录文件不能超过 1 MiB");
    const next=AuctionEstimator.normalizeCatalog(JSON.parse((await file.text()).replace(/^\uFEFF/,"")));
    catalog=next;
    renderCatalog("自定义目录");
    renderRows();
    $("import-msg").textContent="目录已替换；原线索保留，请复核匹配结果。";
  } catch (error) { $("import-msg").textContent=`未替换原目录：${error.message}`; }
  finally { e.target.value=""; }
});
for (const type of ["filter","manual"]) $(type).addEventListener("click",()=>{
  if (rows.length>=100) { $("state").textContent="最多录入 100 条线索";return; }
  rows.push({type,count:1});renderRows(true);
});
$("sample").addEventListener("click",()=>{
  catalog=AuctionEstimator.SAMPLE;
  rows=[{type:"filter",grade:"精良",group:"仪器",shape:"2×1",count:1},
    {type:"manual",low:2500,high:3500,count:2}];
  for (const [id,v] of Object.entries({"box-low":9500,"box-high":14500,fees:500,budget:16000,margin:20,step:100,bid:8700})) $(id).value=v;
  $("complete").checked=true;
  $("import-msg").textContent="";
  renderCatalog("内置虚构目录");renderRows();
});
for (const id of ["complete","box-low","box-high","fees","budget","margin","step","bid"]) $(id).addEventListener("input",compute);
renderCatalog("内置虚构目录");renderRows();
