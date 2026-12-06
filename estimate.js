"use strict";

// Amounts use whole demo credits; a budget includes all fixed costs.
const AuctionEstimator = (() => {
  const MAX = 1_000_000_000;
  const integer = (x, min, max, label) => {
    if (!Number.isSafeInteger(x) || x < min || x > max) throw new RangeError(label);
    return x;
  };
  const SAMPLE = Object.freeze([
    { name: "雾港铜针", grade: "普通", group: "仪器", w: 1, h: 1, value: 1000 },
    { name: "回声罗盘", grade: "精良", group: "仪器", w: 2, h: 1, value: 4000 },
    { name: "北辰棱镜", grade: "精良", group: "仪器", w: 2, h: 1, value: 7000 },
    { name: "潮汐刻度盘", grade: "精良", group: "仪器", w: 1, h: 2, value: 5000 },
    { name: "锈月船票", grade: "普通", group: "档案", w: 1, h: 2, value: 2300 },
    { name: "碎冰抄本", grade: "精良", group: "档案", w: 2, h: 1, value: 3100 },
    { name: "星雨底片", grade: "稀有", group: "档案", w: 2, h: 2, value: 12000 },
    { name: "白潮标本", grade: "稀有", group: "标本", w: 2, h: 2, value: 20000 },
    { name: "蓝岩标本", grade: "精良", group: "标本", w: 2, h: 2, value: 8600 },
    { name: "碎晶轮", grade: "普通", group: "标本", w: 1, h: 1, value: 900 },
  ].map(Object.freeze));

  function normalizeCatalog(rows) {
    if (!Array.isArray(rows) || !rows.length || rows.length > 5000) throw new RangeError("目录需要 1–5000 条记录");
    return rows.map((row, i) => {
      const label = `目录第 ${i + 1} 条`;
      if (!row || typeof row !== "object") throw new TypeError(label + "必须是对象");
      const take = key => {
        if (typeof row[key] !== "string" || !row[key].trim() || row[key].trim().length > 80) throw new TypeError(label + "的 " + key + " 需要 1–80 字符");
        return row[key].trim();
      };
      return {name: take("name"), grade: take("grade"), group: take("group"),
        w: integer(row.w, 1, 30, label + "的宽无效"), h: integer(row.h, 1, 30, label + "的高无效"),
        value: integer(row.value, 0, MAX, label + "的估值无效")};
    });
  }

  function range(v, label) {
    if (!Array.isArray(v) || v.length !== 2) throw new RangeError(label);
    return [integer(v[0], 0, MAX, label), integer(v[1], v[0], MAX, label)];
  }

  function evaluate(rows, catalog, opts) {
    if (rows.length > 100) throw new RangeError("最多录入 100 条线索");
    const fees = integer(opts.fees ?? 0, 0, MAX, "固定费用无效");
    const margin = integer(opts.margin ?? 20, 0, 100, "安全余量需为 0–100 的整数");
    const budget = opts.budget == null ? null : integer(opts.budget, 0, MAX, "总预算无效");
    const bid = opts.bid == null ? null : integer(opts.bid, 0, MAX, "成交候选价无效");
    const step = integer(opts.step ?? 1, 1, MAX, "出价档位无效");
    const box = opts.box == null ? null : range(opts.box, "外部区间需要有效的上下限");
    const costs = fees;
    const lines = rows.map(row => {
      try {
        const count = integer(row.count, 1, 100, "数量需为 1–100 的整数");
        let values, matches;
        if (row.type === "manual") {
          values = range([row.low, row.high], "手动区间需要有效的上下限");
          matches = null;
        } else {
          if (row.cells != null) integer(row.cells, 1, 900, "占格无效");
          const name = String(row.name ?? "").trim().toLowerCase();
          matches = catalog.filter(x => (!row.grade || x.grade === row.grade)
            && (!row.group || x.group === row.group) && (!row.shape || `${x.w}×${x.h}` === row.shape)
            && (row.cells == null || x.w * x.h === row.cells) && (!name || x.name.toLowerCase().includes(name)));
          if (!matches.length) return {error:"目录无匹配；请核对筛选或改填手动区间"};
          values = matches.map(x => x.value);
        }
        return {low: Math.min(...values) * count,
          baseline: values.reduce((a,b) => a + b, 0) / values.length * count,
          high: Math.max(...values) * count, matches};
      } catch (e) {
        return {error: e.message};
      }
    });
    const valid = lines.filter(x => !x.error);
    const sum = valid.reduce((a,b) => ({low:a.low+b.low, baseline:a.baseline+b.baseline, high:a.high+b.high}),
      {low: 0, baseline: 0, high: 0});
    const full = Boolean(opts.complete && lines.length && valid.length === lines.length);
    let estimate, status;
    if (box && valid.length && sum.low > box[1]) status = "conflict";
    else if (full && box && sum.high < box[0]) status = "conflict";
    else if (full) {
      const low = box ? Math.max(sum.low, box[0]) : sum.low;
      const high = box ? Math.min(sum.high, box[1]) : sum.high;
      estimate = {low, baseline: Math.min(high, Math.max(low, sum.baseline)), high};
      status = box ? "intersection" : "complete";
    } else if (box) {
      estimate = {low: Math.max(box[0], sum.low), baseline:null, high:box[1]};
      status = "external";
    } else status = "partial";
    const cap = limit => {
      const available = Math.min(limit, budget == null ? Infinity : budget - costs);
      return available < step ? null : Math.floor(available / step) * step;
    };
    const rawCap = value => Math.floor(value * (100 - margin) / 100) - costs;
    return {lines, sum, status, estimate, full, invalid: lines.length - valid.length,
      conservative:estimate ? cap(rawCap(estimate.low)) : null,
      reference:estimate?.baseline != null ? cap(rawCap(estimate.baseline)) : null,
      breakEven:estimate?.baseline != null ? cap(estimate.baseline - costs) : null,
      profit:estimate && bid != null ? [estimate.low, estimate.baseline, estimate.high].map(x => x == null ? null : x - costs - bid) : null,
      overBudget:bid != null && budget != null && bid + costs > budget,
      offGrid:bid != null && bid % step !== 0};
  }
  return {SAMPLE, normalizeCatalog, evaluate};
})();
if (typeof module !== "undefined") module.exports = AuctionEstimator;
