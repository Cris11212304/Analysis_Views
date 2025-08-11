
import React, { useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  LineChart,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer,
  ReferenceLine,
  ReferenceArea,
} from "recharts";

// ---- Palette (texto/bordes desde el PPT + prompt) ----
const COLORS = {
  headerDeepBlue: "#3047B0",
  buttonBlue: "#0485FC",
  midBlue: "#4498F2",
  bodyDarkBlue: "#004984",
  violet: "#A02B93",
  orange: "#E97132",
  cyan: "#0F9ED5",
  green: "#196B24",
  boxBeige: "#D4D2CA",
  grayLight: "#F2F2F2",
  white: "#FFFFFF",
  black: "#000000",
};

const KPI_DEFS = {
  AHT: { label: "AHT", unit: "mins/ticket", goal: 9.5, better: "down" },
  CHT: { label: "CHT", unit: "mins/ticket", better: "down" },
  Concurrency: { label: "Concurrency", unit: "ratio", better: "up" },
  CPH: { label: "CPH", unit: "cases/hour", goal: 5.56, better: "up" },
};

// ---- Helpers ----
const parseLocal = (iso) => { const [y,m,d] = iso.split('-').map(Number); return new Date(y, (m||1)-1, d||1); };
const toYMD = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const fmtDate = (iso) => { const d = parseLocal(iso); return d.toLocaleDateString('es-CO', { month: 'short', day: '2-digit' }); };
const fmtFullDate = (iso) => toYMD(parseLocal(iso));

const fmtValue = (kpiKey, v) => {
  if (v == null || Number.isNaN(+v)) return "-";
  const n = Number(v);
  const p = 2;
  return n.toFixed(p);
};
const fmtInt = (n) => (n == null || Number.isNaN(+n) ? '-' : Math.round(Number(n)).toLocaleString('en-US'));

const yDomain = (values, goal) => {
  if (!values.length) return [0, 1];
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (goal != null) {
    min = Math.min(min, goal);
    max = Math.max(max, goal);
  }
  const span = max - min;
  const pad = Math.max(0.01, span * 0.08);
  if (span < 0.001) return [min - 0.5, max + 0.5];
  return [min - pad, max + pad];
};

function linearRegression(points) {
  const n = points.length;
  if (n < 2) return { a: 0, b: 0, r2: 0, fit: [] };
  const xs = points.map((_, i) => i);
  const ys = points.map(p => p.value);
  const meanX = xs.reduce((s, x) => s + x, 0) / n;
  const meanY = ys.reduce((s, y) => s + y, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - meanX) * (ys[i] - meanY); den += (xs[i] - meanX) ** 2; }
  const b = den === 0 ? 0 : num / den; // slope
  const a = meanY - b * meanX;         // intercept
  const fit = xs.map(x => a + b * x);
  const ssRes = ys.reduce((s, y, i) => s + (y - fit[i]) ** 2, 0);
  const ssTot = ys.reduce((s, y) => s + (y - meanY) ** 2, 0);
  const r2 = ssTot === 0 ? 0 : 1 - ssRes / ssTot;
  return { a, b, r2, fit };
}
const yDomainInt = (values) => {
  if (!values.length) return [0, 1];
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) { if (max === 0) max = 1; else { min = Math.floor(min*0.9); max = Math.ceil(max*1.1); } }
  const pad = Math.max(1, (max - min) * 0.08);
  return [Math.max(0, Math.floor(min - pad)), Math.ceil(max + pad)];
};

const indexOfMax = (arr) => {
  let m = -Infinity, idx = 0;
  arr.forEach((d, i) => { if (d.value > m) { m = d.value; idx = i; } });
  return idx;
};

function kpiValue(kpiKey, num, den) {
  if (!den) return 0;
  switch (kpiKey) {
    case "AHT": return num / den;
    case "CHT": return num / den;
    case "Concurrency": return num / den;
    case "CPH": return den ? num / (den / 60) : 0;
    default: return num / den;
  }
}
function solvedForWeek(kpiKey, w, ahtDen) {
  if (!w) return null;
  if (kpiKey === 'AHT' || kpiKey === 'CHT') return w.den;
  if (kpiKey === 'CPH') return w.num;
  if (kpiKey === 'Concurrency') return ahtDen ?? null;
  return null;
}

// ---- Box plot (single) for selected week using agentStats90 ----
function BoxPlotSingle({ kpiKey, weekISO, payload }){
  const map = payload.agentStats90?.[kpiKey] || {};
  let agents = (map[weekISO] || []);
  const arr = agents.map(a => kpiValue(kpiKey, a.num, a.den)).filter(v => Number.isFinite(v));
  if (!arr.length) return (
    <div className="h-[180px] grid place-items-center text-sm" style={{ color: COLORS.bodyDarkBlue }}>Sin datos por agente para box plot.</div>
  );
  const sorted = arr.slice().sort((a,b)=>a-b);
  const q = (p) => { const idx = (sorted.length-1)*p; const lo = Math.floor(idx); const hi = Math.ceil(idx); if (lo===hi) return sorted[lo]; return sorted[lo] + (sorted[hi]-sorted[lo])*(idx-lo); };
  const q1=q(0.25), med=q(0.5), q3=q(0.75);
  const min = sorted[0], max = sorted[sorted.length-1];
  const mean = sorted.reduce((s,v)=>s+v,0)/sorted.length;
  const [yMin,yMax] = yDomain(sorted, KPI_DEFS[kpiKey].goal);
  const base = [{x:0.5, y:mean}];
  return (
    <ResponsiveContainer width="100%" height={180}>
      <LineChart data={base} margin={{ top: 8, right: 12, bottom: 26, left: 8 }}>
        <CartesianGrid stroke="rgba(0,0,0,0.08)" />
        <XAxis type="number" dataKey="x" domain={[0,1]} tick={false} axisLine={false} label={{ value: "Week", position: "insideBottom", dy: 12, fill: COLORS.bodyDarkBlue }} />
        <YAxis domain={[yMin, yMax]} allowDecimals tick={{ fill: COLORS.bodyDarkBlue, fontSize: 11 }} tickFormatter={(v) => fmtValue(kpiKey, v)} tickLine={false} width={46}
          label={{ value: `${KPI_DEFS[kpiKey].label} (${KPI_DEFS[kpiKey].unit})`, position: "insideLeft", angle: -90, dx: -6, fill: COLORS.bodyDarkBlue }} />
        <ReferenceArea x1={0.4} x2={0.6} y1={q1} y2={q3} fill={COLORS.boxBeige} fillOpacity={0.5} stroke={COLORS.bodyDarkBlue} />
        <ReferenceLine y={min} stroke={COLORS.boxBeige} />
        <ReferenceLine y={max} stroke={COLORS.boxBeige} />
        <ReferenceLine y={med} stroke={COLORS.black} />
        <ReferenceLine y={mean} stroke={COLORS.orange} strokeDasharray="4 4" />
      </LineChart>
    </ResponsiveContainer>
  );
}

function MainTooltip({ active, label, payload, kpiKey, aggrPayload }){
  if (!active || !payload || !payload.length) return null;
  const weekISO = label;
  const val = payload[0]?.value;
  const agents = aggrPayload.agentStats90?.[kpiKey]?.[weekISO] || [];
  // compute 90% stats
  const totalVol = agents.reduce((s, a) => s + (a.den || 0), 0);
  const target = totalVol * 0.9;
  const sorted = agents.slice().sort((a, b) => (b.den || 0) - (a.den || 0));
  let acc = 0; const take = [];
  for (const a of sorted) { if (acc >= target) break; take.push(a); acc += (a.den || 0); }
  const values = take.map(a => kpiValue(kpiKey, a.num, a.den));
  const mean = values.length ? values.reduce((s, v) => s + v, 0) / values.length : 0;
  const variance = values.length ? values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length : 0;
  const std = Math.sqrt(variance);
  const cv = mean === 0 ? 0 : std / mean;
  const vsf = 6 * cv;
  const max = values.length ? Math.max(...values) : 0;
  const min = values.length ? Math.min(...values) : 0;
  const goal = KPI_DEFS[kpiKey].goal;
  let meet = 0, notMeet = 0;
  if (goal != null) {
    const better = KPI_DEFS[kpiKey].better;
    for (const v of values) {
      const ok = better === "down" ? (v <= goal) : (v >= goal);
      ok ? meet++ : notMeet++;
    }
  }
  return (
    <div style={{ background: COLORS.white, border: `1px solid ${COLORS.boxBeige}`, color: COLORS.bodyDarkBlue, borderRadius: 10, padding: 10, minWidth: 220 }}>
      <div className="font-bold" style={{ color: COLORS.headerDeepBlue }}>{fmtFullDate(weekISO)}</div>
      <div className="text-sm mb-2">{KPI_DEFS[kpiKey].label}: <b>{fmtValue(kpiKey, val)}</b> {KPI_DEFS[kpiKey].unit}</div>
      <div className="text-xs grid grid-cols-2 gap-x-3 gap-y-1">
        <div>HC: <b>{agents.length}</b></div>
        <div>VSF (6×CV): <b>{vsf.toFixed(2)}</b></div>
        <div>Max / Min: <b>{fmtValue(kpiKey, max)} / {fmtValue(kpiKey, min)}</b></div>
        {KPI_DEFS[kpiKey].goal != null && (
          <div className="col-span-2"># meet / # not: <b>{meet} / {notMeet}</b></div>
        )}
      </div>
    </div>
  );
}

// ---- Secondary chart (daily detail) with toggle ----
function Secondary({ kpiKey, weekISO, payload, showBars }) {
  const [mode, setMode] = React.useState('detail');
  const map = payload.dailyDetail?.[kpiKey] || {};
  let data = map[weekISO] || map[weekISO?.slice(0,10)] || null;
  const vals = data ? data.map(d => d.value) : [];
  const [yMin, yMax] = yDomain(vals, KPI_DEFS[kpiKey].goal);
  // solved bars per day (distribución uniforme sobre la semana)
  const weeklyW = (payload.weeklySeries[kpiKey]||[]).find(w=> w.week.slice(0,10) === (weekISO||'').slice(0,10));
  const weeklySolved = (kpiKey==='CPH') ? weeklyW?.num : (kpiKey==='Concurrency' ? (payload.weeklySeries.AHT||[]).find(x=>x.week===weeklyW?.week)?.den : weeklyW?.den);
  const perDay = data && data.length ? (weeklySolved||0) / data.length : 0;
  const dataBars = data ? data.map(d => ({ ...d, solved: perDay })) : null;
  const [yRMin, yRMax] = yDomainInt(dataBars ? dataBars.map(d=>d.solved) : []);

  return (
    <div className="w-full">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-sm font-bold" style={{ color: COLORS.headerDeepBlue }}>Drilldown — {KPI_DEFS[kpiKey].label}</span>
        <div className="ml-auto flex gap-2">
          <button className="px-2 py-1 rounded-lg text-xs" style={{ background: mode==='detail'?COLORS.buttonBlue:COLORS.grayLight, color: mode==='detail'?COLORS.white:COLORS.bodyDarkBlue, border:`1px solid ${COLORS.boxBeige}` }} onClick={()=>setMode('detail')}>Desglose</button>
          <button className="px-2 py-1 rounded-lg text-xs" style={{ background: mode==='box'?COLORS.buttonBlue:COLORS.grayLight, color: mode==='box'?COLORS.white:COLORS.bodyDarkBlue, border:`1px solid ${COLORS.boxBeige}` }} onClick={()=>setMode('box')}>Box plot</button>
        </div>
      </div>
      <div className="rounded-xl" style={{ background: COLORS.white, border: `1px solid ${COLORS.boxBeige}` }}>
        {mode==='detail' ? (
          data ? (
            <ResponsiveContainer width="100%" height={180}>
              <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 26, left: 8 }}>
                <CartesianGrid stroke="rgba(0,0,0,0.08)" />
                <XAxis dataKey="date" tickFormatter={fmtDate} tick={{ fill: COLORS.bodyDarkBlue, fontSize: 11 }} angle={-35} height={36} tickLine={false}
                  label={{ value: "Day", position: "insideBottom", dy: 12, fill: COLORS.bodyDarkBlue }} />
                <YAxis yAxisId="left" domain={[yMin, yMax]} allowDecimals tick={{ fill: COLORS.bodyDarkBlue, fontSize: 11 }} tickFormatter={(v) => fmtValue(kpiKey, v)} tickLine={false} width={46}
                  label={{ value: `${KPI_DEFS[kpiKey].label} (${KPI_DEFS[kpiKey].unit})`, position: "insideLeft", angle: -90, dx: -6, fill: COLORS.bodyDarkBlue }} />
                <YAxis yAxisId="right" orientation="right" domain={[yRMin, yRMax]} tick={{ fill: COLORS.bodyDarkBlue, fontSize: 11 }} tickFormatter={(v)=>fmtInt(v)} tickLine={false} width={38}
                  label={{ value: "Solved", position: "insideRight", angle: -90, dx: 8, fill: COLORS.bodyDarkBlue }} />
                <Tooltip contentStyle={{ backgroundColor: COLORS.white, border: `1px solid ${COLORS.boxBeige}`, borderRadius: 10 }} labelStyle={{ color: COLORS.bodyDarkBlue }}
                  formatter={(v) => [fmtValue(kpiKey, v), KPI_DEFS[kpiKey].unit]} labelFormatter={(l) => fmtFullDate(l)} />
                <defs>
                  <linearGradient id="gradMini" x1="0" x2="1" y1="0" y2="0"><stop offset="0%" stopColor={COLORS.cyan} /><stop offset="100%" stopColor={COLORS.violet} /></linearGradient>
                </defs>
                {showBars && <Bar yAxisId="right" dataKey="solved" fill={COLORS.boxBeige} barSize={10} radius={[4,4,0,0]} opacity={0.8} />}
                <Line yAxisId="left" type="monotone" dataKey="value" stroke="url(#gradMini)" strokeWidth={2} dot={{ r: 2 }} activeDot={{ r: 4 }} />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[180px] grid place-items-center text-sm" style={{ color: COLORS.bodyDarkBlue }}>Daily data not available.</div>
          )
        ) : (
          <BoxPlotSingle kpiKey={kpiKey} weekISO={weekISO} payload={payload} />
        )}
      </div>
    </div>
  );
}

function MainChart({ kpiKey, selectedIndex, onPointClick, showTrend, showBars, payload }) {
  const raw = payload.weeklySeries?.[kpiKey] || [];
  const aht = payload.weeklySeries?.AHT || [];
  const data = raw.map((d, i) => {
    const ahtDen = aht.find(x => x.week === d.week)?.den;
    return { date: d.week, value: +d.value, solved: solvedForWeek(kpiKey, d, ahtDen) };
  });
  const vals = data.map(d => d.value);
  const solvedVals = data.map(d => d.solved || 0);
  const [yMin, yMax] = yDomain(vals, KPI_DEFS[kpiKey].goal);
  const [yRMin, yRMax] = yDomainInt(solvedVals);
  const goal = KPI_DEFS[kpiKey].goal;

  const { fit, r2 } = React.useMemo(() => linearRegression(data), [kpiKey, payload]);
  const trend = data.map((d, i) => ({ date: d.date, value: fit[i] }));
  const selectedDate = data[selectedIndex]?.date;

  return (
    <div className="relative h-full w-full rounded-2xl" style={{ background: COLORS.white, border: `1px solid ${COLORS.boxBeige}` }}>
      <div className="h-[440px] p-4">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 12, right: 16, bottom: 34, left: 8 }} onClick={(state) => { if (state && state.activeTooltipIndex != null) { onPointClick(state.activeTooltipIndex); } }}>
            <CartesianGrid stroke="rgba(0,0,0,0.08)" />
            <XAxis dataKey="date" tickFormatter={fmtDate} tick={{ fill: COLORS.bodyDarkBlue, fontSize: 12 }} tickLine={false} angle={-35} height={44} minTickGap={14} label={{ value: "Week beginning", position: "insideBottom", dy: 18, fill: COLORS.bodyDarkBlue }} />
            <YAxis yAxisId="left" domain={[yMin, yMax]} allowDecimals tick={{ fill: COLORS.bodyDarkBlue, fontSize: 12 }} tickFormatter={(v) => fmtValue(kpiKey, v)} tickLine={false} width={54} label={{ value: `${KPI_DEFS[kpiKey].label} (${KPI_DEFS[kpiKey].unit})`, position: "insideLeft", angle: -90, dx: -8, fill: COLORS.bodyDarkBlue }} />
            <YAxis yAxisId="right" orientation="right" domain={[yRMin, yRMax]} tick={{ fill: COLORS.bodyDarkBlue, fontSize: 12 }} tickFormatter={fmtInt} tickLine={false} width={46} label={{ value: "Solved (count)", position: "insideRight", angle: -90, dx: 8, fill: COLORS.bodyDarkBlue }} />
            <Tooltip content={<MainTooltip kpiKey={kpiKey} aggrPayload={payload} />} />
            {goal != null && <ReferenceLine y={goal} yAxisId="left" stroke={COLORS.black} strokeDasharray="4 4" label={{ value: `Goal ${goal}`, fill: COLORS.bodyDarkBlue, position: "right" }} />}
            {selectedDate && <ReferenceLine x={selectedDate} stroke={COLORS.midBlue} strokeOpacity={0.25} />}
            <defs>
              <linearGradient id="gradMain" x1="0" x2="1" y1="0" y2="0"><stop offset="0%" stopColor={COLORS.cyan} /><stop offset="100%" stopColor={COLORS.violet} /></linearGradient>
            </defs>
            {showBars && <Bar yAxisId="right" dataKey="solved" fill={COLORS.boxBeige} barSize={14} radius={[4,4,0,0]} opacity={0.8} />}
            <Line yAxisId="left" type="monotone" dataKey="value" stroke="url(#gradMain)" strokeWidth={3} dot={{ r: 3 }} activeDot={{ r: 5 }} />
            {showTrend && <Line yAxisId="left" type="linear" data={trend} dataKey="value" stroke={COLORS.midBlue} strokeDasharray="6 6" dot={false} strokeWidth={2} />}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {showTrend && (
        <div className="absolute right-3 top-3 text-xs px-2 py-1 rounded-lg" style={{ background: COLORS.grayLight, color: COLORS.bodyDarkBlue, border: `1px solid ${COLORS.boxBeige}` }}>
          Trend R² = {r2.toFixed(3)}
        </div>
      )}
      <div className="absolute left-4 top-2 text-sm font-bold" style={{ color: COLORS.headerDeepBlue }}>
        {KPI_DEFS[kpiKey].label} ({KPI_DEFS[kpiKey].unit})
      </div>
    </div>
  );
}

// ---- Root slide ----
export default function Slide() {
  const KPIS = ["AHT", "Concurrency", "CHT", "CPH"];
  const [kpiKey, setKpiKey] = useState("AHT");
  const [payload, setPayload] = useState(null);
  const [showTrend, setShowTrend] = useState(true);
  const [showBars, setShowBars] = useState(true);

  React.useEffect(() => {
    fetch("/payload.json").then(r => r.json()).then(setPayload);
  }, []);

  if (!payload) {
    return <div className="p-8" style={{ color: COLORS.bodyDarkBlue }}>Cargando datos…</div>;
  }

  const data = useMemo(() => (payload.weeklySeries[kpiKey] || []).map(d => ({ date: d.week, value: d.value })), [kpiKey, payload]);
  const [selectedIdx, setSelectedIdx] = useState(() => indexOfMax(data));
  React.useEffect(() => {
    const d = (payload.weeklySeries[kpiKey] || []).map(d => ({ date: d.week, value: d.value }));
    setSelectedIdx(indexOfMax(d));
  }, [kpiKey, payload]);

  const selectedWeekISO = (payload.weeklySeries[kpiKey] || [])[selectedIdx]?.week || null;

  const comments = useMemo(() => {
    const v = (payload.weeklySeries[kpiKey] || [])[selectedIdx]?.value ?? null;
    const d = selectedWeekISO ? fmtFullDate(selectedWeekISO) : "—";
    return [
      `${KPI_DEFS[kpiKey].label}: foco en la semana ${d} (valor ${fmtValue(kpiKey, v)}). Usa el panel inferior derecho para revisar el detalle diario y la tarjeta 90%.`,
      `Tendencia lineal ${showTrend ? "activada" : "apagada"} · Metas en AHT (9.5) y CPH (5.56). Botones: KPI, Trend, Solved Bars.`,
    ];
  }, [kpiKey, selectedIdx, selectedWeekISO, showTrend]);

  const SLIDE_NO = 1;

  return (
    <div style={{ background: COLORS.grayLight, minHeight: "100vh", color: COLORS.bodyDarkBlue }}>
      <div style={{ height: 8, background: `linear-gradient(90deg, ${COLORS.violet}, ${COLORS.orange}, ${COLORS.cyan})` }} />
      <div className="mx-auto max-w-7xl p-6">
        <header className="mb-4 flex items-end justify-between">
          <div>
            <h1 className="text-2xl font-bold" style={{ color: COLORS.headerDeepBlue }}>Analysis of KPIs | Rebel | Trend Overview</h1>
            <div className="text-sm" style={{ color: COLORS.bodyDarkBlue }}>Slide Nº <span className="font-bold">{SLIDE_NO}</span> · Base: weekly (StartOfWeek)</div>
          </div>
          <div className="flex items-center gap-2">
            {KPIS.map((k) => (
              <button key={k} onClick={() => setKpiKey(k)} className="px-3 py-2 rounded-xl text-sm border" style={{ background: kpiKey === k ? COLORS.buttonBlue : COLORS.grayLight, color: kpiKey===k? COLORS.white: COLORS.bodyDarkBlue, borderColor: COLORS.boxBeige }}>{k}</button>
            ))}
            <button onClick={() => setShowTrend(v => !v)} className="px-3 py-2 rounded-xl text-sm border" style={{ background: showTrend ? COLORS.midBlue : COLORS.grayLight, color: showTrend? COLORS.white : COLORS.bodyDarkBlue, borderColor: COLORS.boxBeige }}>Trend {showTrend ? "ON" : "OFF"}</button>
            <button onClick={() => setShowBars(v => !v)} className="px-3 py-2 rounded-xl text-sm border" style={{ background: showBars ? COLORS.midBlue : COLORS.grayLight, color: showBars? COLORS.white : COLORS.bodyDarkBlue, borderColor: COLORS.boxBeige }}>Solved Bars {showBars ? "ON" : "OFF"}</button>
          </div>
        </header>

        <div className="grid grid-cols-4 gap-4">
          <div className="col-span-2">
            <MainChart kpiKey={kpiKey} selectedIndex={selectedIdx} onPointClick={setSelectedIdx} showTrend={showTrend} showBars={showBars} payload={payload} />
          </div>
          <div className="col-span-2">
            <div className="grid grid-rows-2 gap-4">
              <div className="rounded-2xl p-4" style={{ background: COLORS.white, border: `1px solid ${COLORS.boxBeige}` }}>
                <h3 className="text-lg font-bold" style={{ color: COLORS.headerDeepBlue }}>Insights</h3>
                <div className="mt-3 space-y-3 text-[18px]">{comments.slice(0,2).map((c,i)=>(<p key={i} className="leading-tight">{c}</p>))}</div>
              </div>
              <div className="rounded-2xl p-3" style={{ background: COLORS.white, border: `1px solid ${COLORS.boxBeige}` }}>
                <Secondary kpiKey={kpiKey} weekISO={selectedWeekISO} payload={payload} showBars={showBars} />
              </div>
            </div>
          </div>
        </div>
        <footer className="mt-6 text-xs" style={{ color: COLORS.bodyDarkBlue }}>• Click en un punto para fijar la selección y ver el detalle diario. • Tarjeta 90% se calcula a nivel agente (volumen = denominador del KPI). • X: StartOfWeek (lunes).</footer>
      </div>
      <div style={{ height: 8, background: `linear-gradient(90deg, ${COLORS.violet}, ${COLORS.orange}, ${COLORS.cyan})` }} />
    </div>
  );
}
