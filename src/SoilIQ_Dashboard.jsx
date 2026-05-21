import React, { useState, useEffect, useMemo } from "react";
import { LineChart, Line, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

// ─────────────────────────────────────────────────────────────────────────────
// PART 1: DYNAMIC MODEL DATA IMPORT
// ─────────────────────────────────────────────────────────────────────────────
import modelData from './rf_model_updated.json';

const RF_TREES_UCS = modelData.models.UCS.trees;
const RF_TREES_CP  = modelData.models.Collapse_Potential.trees;
const RF_TREES_COH = modelData.models.Cohesion.trees;
const RF_TREES_PHI = modelData.models.Phi.trees;

const MODEL_STATS = {
  UCS: { 
    r2: modelData.models.UCS.r2, 
    color: "#2563EB", unit: "kPa", label: "UCS Strength" 
  },
  Collapse_Potential: { 
    r2: modelData.models.Collapse_Potential.r2, 
    color: "#DC2626", unit: "%", label: "Collapse Potential" 
  },
  Cohesion: { 
    r2: modelData.models.Cohesion.r2, 
    color: "#16A34A", unit: "kPa", label: "Cohesion (c)" 
  },
  Phi: { 
    r2: modelData.models.Phi.r2, 
    color: "#D97706", unit: "°", label: "Friction Angle (φ)" 
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// PART 2: CORE ML ENGINE
// ─────────────────────────────────────────────────────────────────────────────
function traverseTree(node, features) {
  if (node.leaf) return node.value;
  return features[node.feature] <= node.threshold
    ? traverseTree(node.left, features)
    : traverseTree(node.right, features);
}

function predictTarget(treeSet, nanoValue) {
  if (!treeSet || treeSet.length === 0) return 0;
  const features = [nanoValue]; 
  const preds = treeSet.map(tree => traverseTree(tree, features));
  return preds.reduce((a, b) => a + b, 0) / preds.length;
}

// ─────────────────────────────────────────────────────────────────────────────
// PART 3: UI COMPONENTS
// ─────────────────────────────────────────────────────────────────────────────
const STORAGE_KEY = "soiliq_nano_history";

const NavIcon = ({ d }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d={d}/>
  </svg>
);

function Slider({ label, unit, min, max, step, value, onChange, color }) {
  // Local text state so user can type freely without being interrupted
  const [inputText, setInputText] = useState(value.toFixed(2));

  // Keep text in sync when slider drags change the value externally
  useEffect(() => {
    setInputText(value.toFixed(2));
  }, [value]);

  const handleTextChange = (e) => {
    setInputText(e.target.value); // let user type freely
  };

  const commitValue = () => {
    const parsed = parseFloat(inputText);
    if (!isNaN(parsed)) {
      // Clamp to [min, max]
      const clamped = Math.min(max, Math.max(min, parsed));
      onChange(clamped);
      setInputText(clamped.toFixed(2));
    } else {
      // Reset to last valid value if input is invalid
      setInputText(value.toFixed(2));
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      e.target.blur();
      commitValue();
    }
  };

  return (
    <div style={{ marginBottom: 25 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <span style={{ fontSize: 13, fontWeight: "600", color: "#374151" }}>{label}</span>

        {/* Keyboard input box */}
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={inputText}
            onChange={handleTextChange}
            onBlur={commitValue}
            onKeyDown={handleKeyDown}
            style={{
              width: 70,
              padding: "4px 8px",
              fontSize: 14,
              fontWeight: "800",
              color: color,
              border: `2px solid ${color}`,
              borderRadius: 6,
              textAlign: "center",
              outline: "none",
              background: "#f8fafc",
              // Remove number spinner arrows for a cleaner look
              MozAppearance: "textfield",
            }}
          />
          <span style={{ fontSize: 13, fontWeight: "600", color: color }}>{unit}</span>
        </div>
      </div>

      <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
        <input 
          type="range" min={min} max={max} step={step} value={value} 
          onChange={e => onChange(parseFloat(e.target.value))}
          style={{ width: "100%", accentColor: color, cursor: "pointer" }}
        />
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4 }}>
        <span style={{ fontSize: 10, color: "#9ca3af" }}>{min}%</span>
        <span style={{ fontSize: 10, color: "#9ca3af" }}>Type a value or drag the slider</span>
        <span style={{ fontSize: 10, color: "#9ca3af" }}>{max}%</span>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// PART 4: MAIN APPLICATION DASHBOARD
// ─────────────────────────────────────────────────────────────────────────────
export default function SoilIQDashboard() {
  const [activeNav, setActiveNav] = useState("predict");
  const [nanoSilica, setNanoSilica] = useState(1.0);
  const [predictions, setPredictions] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : [];
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(predictions));
  }, [predictions]);

  // Compute predictions on the fly
  const currentResults = useMemo(() => ({
    nano: nanoSilica,
    outputs: {
      UCS: predictTarget(RF_TREES_UCS, nanoSilica),
      Collapse_Potential: predictTarget(RF_TREES_CP, nanoSilica),
      Cohesion: predictTarget(RF_TREES_COH, nanoSilica),
      Phi: predictTarget(RF_TREES_PHI, nanoSilica)
    }
  }), [nanoSilica]);

  // Generate data for the predictive curve (0% to 3% Nano Silica)
  const predictiveCurveData = useMemo(() => {
    const data = [];
    for (let i = 0; i <= 3.0; i += 0.1) {
      data.push({
        nano: i.toFixed(1),
        UCS: predictTarget(RF_TREES_UCS, i)
      });
    }
    return data;
  }, []);

  const saveToHistory = () => {
    const entry = { ...currentResults, id: Date.now(), ts: new Date().toLocaleTimeString() };
    setPredictions(prev => [entry, ...prev].slice(0, 50));
  };

  const clearHistory = () => {
    if(window.confirm("Clear all history?")) {
      setPredictions([]);
      localStorage.removeItem(STORAGE_KEY);
    }
  };

  // Styles object
  const S = {
    app: { display: "flex", minHeight: "100vh", fontFamily: "system-ui, sans-serif", background: "#f3f4f6" },
    sidebar: { width: 240, background: "#111827", color: "white", padding: "20px" },
    main: { flex: 1, padding: "30px", overflowY: "auto" },
    card: { background: "white", borderRadius: "12px", padding: "24px", boxShadow: "0 1px 3px rgba(0,0,0,0.1)", marginBottom: "20px" },
    cardTitle: { fontSize: "14px", fontWeight: "700", color: "#6b7280", textTransform: "uppercase", marginBottom: "20px", letterSpacing: "0.5px" },
    btn: { background: "#2563eb", color: "white", border: "none", padding: "12px 24px", borderRadius: "8px", fontWeight: "600", cursor: "pointer", width: "100%" }
  };

  return (
    <div style={S.app}>
      {/* Sidebar Nav */}
      <div style={S.sidebar}>
        <h2 style={{ fontSize: "20px", fontWeight: "800", marginBottom: "30px" }}>SoilIQ <span style={{color: "#3b82f6"}}>v3.0</span></h2>
        <nav>
          {[
            { id: "predict", label: "Calculator", icon: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.7a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.7z" },
            { id: "history", label: "History", icon: "M12 8v4l3 3m6-3a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" },
            { id: "about", label: "FYP Info", icon: "M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" }
          ].map(item => (
            <button key={item.id} onClick={() => setActiveNav(item.id)} 
              style={{ width: "100%", textAlign: "left", background: activeNav === item.id ? "#1f2937" : "transparent", color: "white", border: "none", padding: "12px", borderRadius: "8px", cursor: "pointer", display: "flex", alignItems: "center", gap: "10px", marginBottom: "5px" }}>
              <NavIcon d={item.icon} /> {item.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Main Content */}
      <div style={S.main}>
        
        {/* PREDICT TAB */}
        {activeNav === "predict" && (
          <div style={{ display: "grid", gridTemplateColumns: "350px 1fr", gap: "25px" }}>
            
            {/* Input Side */}
            <div>
              <div style={S.card}>
                <div style={S.cardTitle}>Soil Additives</div>
                <Slider 
                  label="Nano Silica Content" unit="%" 
                  min={0} max={3} step={0.05} 
                  value={nanoSilica} onChange={setNanoSilica} color="#2563eb" 
                />
                <button style={S.btn} onClick={saveToHistory}>Save to History Log</button>
              </div>

              <div style={S.card}>
                <div style={S.cardTitle}>Model Confidence</div>
                {Object.entries(MODEL_STATS).map(([key, val]) => (
                  <div key={key} style={{ marginBottom: "12px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", marginBottom: "4px" }}>
                      <span>{val.label}</span>
                      <span style={{ fontWeight: "bold" }}>{val.r2}% R²</span>
                    </div>
                    <div style={{ height: "4px", background: "#e5e7eb", borderRadius: "2px" }}>
                      <div style={{ height: "100%", width: `${val.r2}%`, background: val.color, borderRadius: "2px", transition: "width 0.5s ease" }} />
                    </div>
                  </div>
                ))}
              </div>

              <div style={S.card}>
                <div style={S.cardTitle}>UCS Predictive Curve</div>
                <p style={{ fontSize: "12px", color: "#64748b", marginTop: "-15px", marginBottom: "15px" }}>
                  Model forecast across all dosage levels (0% - 3%)
                </p>
                <div style={{ height: 200, width: "100%" }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={predictiveCurveData} margin={{ top: 5, right: 10, bottom: 20, left: -20 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                      <XAxis 
                        dataKey="nano" 
                        tick={{fontSize: 10}} 
                        label={{ value: 'Nano Silica (%)', position: 'bottom', fontSize: 11, fill: '#64748b' }} 
                      />
                      <YAxis tick={{fontSize: 10}} domain={['auto', 'auto']} />
                      <Tooltip 
                        contentStyle={{ borderRadius: "8px", border: "none", boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.1)" }}
                        labelStyle={{ fontWeight: "bold", color: "#0f172a" }}
                      />
                      <Line 
                        type="monotone" 
                        dataKey="UCS" 
                        stroke="#2563EB" 
                        strokeWidth={3} 
                        dot={false}
                        activeDot={{ r: 6, fill: "#2563EB", stroke: "white", strokeWidth: 2 }}
                        name="UCS (kPa)"
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

            </div>

            {/* Results Side */}
            <div>
              <div style={{ ...S.card, borderLeft: "6px solid #2563eb" }}>
                <div style={S.cardTitle}>Instant Predictions (Nano Silica: {nanoSilica.toFixed(2)}%)</div>
                
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px" }}>
                  {Object.entries(MODEL_STATS).map(([key, info]) => (
                    <div key={key} style={{ padding: "20px", borderRadius: "12px", background: "#f8fafc", border: `1px solid ${info.color}40` }}>
                      <p style={{ margin: 0, fontSize: "12px", color: "#64748b", fontWeight: "bold", textTransform: "uppercase" }}>{info.label}</p>
                      <h3 style={{ margin: "10px 0 0 0", fontSize: "36px", fontWeight: "800", color: info.color }}>
                        {currentResults.outputs[key] === 0 ? "—" : currentResults.outputs[key].toFixed(2)}
                        <span style={{ fontSize: "16px", fontWeight: "500", marginLeft: "6px", color: "#94a3b8" }}>{info.unit}</span>
                      </h3>
                    </div>
                  ))}
                </div>
              </div>
              
              <div style={S.card}>
                <div style={S.cardTitle}>Geotechnical Interpretation</div>
                <p style={{ fontSize: "14px", color: "#475569", lineHeight: "1.6" }}>
                  Current simulation shows that a Nano-Silica dosage of <strong>{nanoSilica.toFixed(2)}%</strong> results in a UCS of <strong>{currentResults.outputs.UCS.toFixed(1)} kPa</strong>. 
                  {currentResults.outputs.Collapse_Potential < 2 ? " This dosage effectively mitigates hydro-collapse." : " Further stabilization may be required to reduce collapse potential below the 2% safety threshold."}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* HISTORY TAB */}
        {activeNav === "history" && (
          <div style={S.card}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
              <div style={S.cardTitle}>Prediction History Log</div>
              {predictions.length > 0 && (
                <button onClick={clearHistory} style={{ background: "#fef2f2", color: "#dc2626", border: "1px solid #fecaca", padding: "6px 12px", borderRadius: "6px", cursor: "pointer", fontWeight: "bold", fontSize: "12px" }}>Clear All</button>
              )}
            </div>

            {predictions.length > 1 && (
              <div style={{ height: 200, width: "100%", marginBottom: "30px" }}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={[...predictions].reverse()} margin={{ top: 5, right: 0, bottom: 0, left: -20 }}>
                    <defs>
                      <linearGradient id="colorUcs" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2563EB" stopOpacity={0.3}/>
                        <stop offset="95%" stopColor="#2563EB" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="ts" tick={{fontSize: 10}} hide={true} />
                    <YAxis domain={['auto', 'auto']} tick={{fontSize: 10}} />
                    <Tooltip />
                    <Area type="monotone" dataKey="outputs.UCS" stroke="#2563EB" fillOpacity={1} fill="url(#colorUcs)" name="UCS History" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
            
            {predictions.length === 0 ? (
              <p style={{ color: "#64748b", textAlign: "center", padding: "30px" }}>No predictions saved yet.</p>
            ) : (
              <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
                <thead>
                  <tr style={{ borderBottom: "2px solid #e2e8f0", color: "#64748b", fontSize: "12px", textTransform: "uppercase" }}>
                    <th style={{ padding: "12px" }}>Time</th>
                    <th style={{ padding: "12px" }}>Nano %</th>
                    <th style={{ padding: "12px" }}>UCS</th>
                    <th style={{ padding: "12px" }}>Collapse</th>
                    <th style={{ padding: "12px" }}>Cohesion</th>
                    <th style={{ padding: "12px" }}>Phi</th>
                  </tr>
                </thead>
                <tbody>
                  {predictions.map(p => (
                    <tr key={p.id} style={{ borderBottom: "1px solid #f1f5f9", fontSize: "14px" }}>
                      <td style={{ padding: "12px", color: "#94a3b8" }}>{p.ts}</td>
                      <td style={{ padding: "12px", fontWeight: "700" }}>{p.nano}%</td>
                      <td style={{ padding: "12px", color: MODEL_STATS.UCS.color, fontWeight: "600" }}>{p.outputs.UCS.toFixed(2)}</td>
                      <td style={{ padding: "12px", color: MODEL_STATS.Collapse_Potential.color, fontWeight: "600" }}>{p.outputs.Collapse_Potential.toFixed(2)}</td>
                      <td style={{ padding: "12px", color: MODEL_STATS.Cohesion.color, fontWeight: "600" }}>{p.outputs.Cohesion.toFixed(2)}</td>
                      <td style={{ padding: "12px", color: MODEL_STATS.Phi.color, fontWeight: "600" }}>{p.outputs.Phi.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* ABOUT TAB */}
        {activeNav === "about" && (
          <div style={{ maxWidth: "800px" }}>
            <div style={S.card}>
              <div style={S.cardTitle}>Final Year Project Summary</div>
              <h2 style={{ fontSize: "20px", color: "#111827", marginBottom: "15px" }}>Machine Learning for Geotechnical Soil Stabilization</h2>
              <p style={{ color: "#4b5563", lineHeight: "1.7", fontSize: "15px" }}>
                This dashboard uses an <strong>Ensemble Random Forest</strong> architecture to predict the engineering behavior 
                of collapsible soils treated with <strong>Nano-Silica</strong>. The underlying models were trained using 
                Leave-One-Out (LOO) Cross-Validation to ensure reliability on small geotechnical datasets.
              </p>
              
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px", marginTop: "30px" }}>
                <div style={{ padding: "20px", background: "#eff6ff", borderRadius: "10px" }}>
                  <p style={{ margin: "0 0 5px 0", fontWeight: "bold", color: "#1e40af" }}>Input Parameter</p>
                  <p style={{ fontSize: "14px", color: "#1e40af", margin: 0 }}>Nano-Silica Pct (0.0 - 3.0%)</p>
                </div>
                <div style={{ padding: "20px", background: "#f0fdf4", borderRadius: "10px" }}>
                  <p style={{ margin: "0 0 5px 0", fontWeight: "bold", color: "#166534" }}>Outputs</p>
                  <p style={{ fontSize: "14px", color: "#166534", margin: 0 }}>UCS, Collapse Potential, Cohesion, Friction Angle</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}