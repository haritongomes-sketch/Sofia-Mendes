import { useEffect, useState } from "react";
import { API, apiFetch } from "./api";

// Painel discreto no canto superior direito (acima da janela do agente).
// Fechado: só os números do mês. Aberto: BI completo + Arquivo de leads.

const cor = { fundo: "#ffffff", borda: "#e3e7ef", texto: "#1d2433", suave: "#6b7385", destaque: "#2f6bed", ok: "#1f9d61", alerta: "#c27c0e" };
const pct = (x) => `${x || 0}%`;
const mesBR = (m) => { const [a, b] = m.split("-"); return `${["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"][+b - 1]}/${a.slice(2)}`; };

async function json(url, opts) {
  const r = await apiFetch(url, opts);
  if (!r.ok) throw new Error(`Erro ${r.status}`);
  return r.json();
}

function Numero({ v, rotulo }) {
  return (
    <div style={{ textAlign: "center", minWidth: 44 }}>
      <div style={{ fontWeight: 700, fontSize: 14, color: cor.texto }}>{v ?? "–"}</div>
      <div style={{ fontSize: 10, color: cor.suave }}>{rotulo}</div>
    </div>
  );
}

const th = { textAlign: "left", fontWeight: 600, color: cor.suave, fontSize: 12, padding: "6px 8px", borderBottom: `1px solid ${cor.borda}` };
const td = { padding: "6px 8px", fontSize: 13, borderBottom: `1px solid ${cor.borda}`, color: cor.texto };
const botao = (primario) => ({ padding: "7px 12px", borderRadius: 7, border: primario ? "none" : `1px solid ${cor.borda}`, background: primario ? cor.destaque : "#fff", color: primario ? "#fff" : cor.texto, fontSize: 13, cursor: "pointer" });

function AbaBI({ bi }) {
  if (!bi) return <div style={{ color: cor.suave }}>Carregando…</div>;
  const r = bi.resumo;
  const destaque = bi.personas.find((p) => p.persona === bi.personaDestaque);
  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, marginBottom: 16 }}>
        {[["Leads do mês", r.leadsDoMes], ["Interações do mês", r.interacoesDoMes], ["Respostas do mês", r.respostasDoMes], ["Conversões do mês", r.conversoesDoMes]].map(([k, v]) => (
          <div key={k} style={{ border: `1px solid ${cor.borda}`, borderRadius: 10, padding: 12 }}>
            <div style={{ fontSize: 22, fontWeight: 700, color: cor.texto }}>{v}</div>
            <div style={{ fontSize: 12, color: cor.suave }}>{k}</div>
          </div>
        ))}
      </div>

      {destaque && (
        <div style={{ background: "#f3f7ff", border: `1px solid #d6e2fb`, borderRadius: 10, padding: 12, marginBottom: 16, fontSize: 13, color: cor.texto }}>
          A persona que mais conversa com a Sofia hoje é <b>{destaque.persona}</b>: {destaque.respostasPorLead} respostas por lead, {pct(destaque.taxaResposta)} responderam.
        </div>
      )}

      <div style={{ fontWeight: 600, fontSize: 14, margin: "4px 0 6px", color: cor.texto }}>Personas formadas pelas conversas</div>
      <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 18 }}>
        <thead><tr><th style={th}>Persona</th><th style={th}>Leads</th><th style={th}>Responderam</th><th style={th}>Respostas/lead</th><th style={th}>Reuniões</th><th style={th}>Conversões</th></tr></thead>
        <tbody>
          {bi.personas.map((p) => (
            <tr key={p.persona}><td style={td}>{p.persona}</td><td style={td}>{p.leads}</td><td style={td}>{pct(p.taxaResposta)}</td><td style={td}>{p.respostasPorLead}</td><td style={td}>{p.reunioes}</td><td style={td}>{p.conversoes}</td></tr>
          ))}
        </tbody>
      </table>

      <div style={{ fontWeight: 600, fontSize: 14, margin: "4px 0 6px", color: cor.texto }}>Mês a mês</div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr><th style={th}>Mês</th><th style={th}>Leads</th><th style={th}>Interações</th><th style={th}>Respostas</th><th style={th}>Reuniões</th><th style={th}>Conversões</th></tr></thead>
        <tbody>
          {bi.porMes.map((m) => (
            <tr key={m.mes}><td style={td}>{mesBR(m.mes)}</td><td style={td}>{m.leads}</td><td style={td}>{m.interacoes}</td><td style={td}>{m.respostas}</td><td style={td}>{m.reunioes}</td><td style={td}>{m.conversoes}</td></tr>
          ))}
        </tbody>
      </table>
      <div style={{ fontSize: 11, color: cor.suave, marginTop: 10 }}>
        Conta todos os leads, inclusive os do Arquivo. No HUB: {r.noHub} · No Arquivo: {r.noArquivo} · Conversão = virou cliente.
      </div>
    </div>
  );
}

function AbaArquivo({ aoMudar }) {
  const [revisao, setRevisao] = useState(null);
  const [arquivo, setArquivo] = useState([]);
  const [manter, setManter] = useState({});
  const [baixou, setBaixou] = useState(false);
  const [msg, setMsg] = useState("");

  const carregar = async () => {
    try {
      const [rv, arq] = await Promise.all([json(`${API}/api/arquivo/revisao`), json(`${API}/api/leads?arquivo=1`)]);
      setRevisao(rv); setArquivo(arq);
    } catch (e) { setMsg(e.message); }
  };
  useEffect(() => { carregar(); }, []);

  const baixar = async (de) => {
    const r = await apiFetch(`${API}/api/arquivo/exportar?de=${de}`);
    if (!r.ok) return setMsg(`Não consegui gerar a planilha (erro ${r.status}).`);
    const blob = await r.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `sofia-leads-${de}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click(); URL.revokeObjectURL(a.href);
    if (de === "todos") setBaixou(true);
    setMsg(`Planilha baixada com ${r.headers.get("X-Total-Leads") || "os"} leads. Abra no Excel e confira antes de limpar.`);
  };

  const decidir = async () => {
    const ids = Object.keys(manter).filter((k) => manter[k]);
    const r = await json(`${API}/api/arquivo/decidir`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ manter: ids }) });
    setMsg(`${r.mantidos} ficam até 60 dias. ${r.arquivados} foram para o Arquivo.`); setManter({}); carregar(); aoMudar();
  };

  const restaurar = async (id) => { await json(`${API}/api/arquivo/${id}/restaurar`, { method: "POST" }); carregar(); aoMudar(); };

  const limpar = async () => {
    const t = window.prompt("Todos os leads saem do HUB e vão para o Arquivo. A Sofia para de falar com eles. Nada é apagado.\n\nDigite LIMPAR para confirmar:");
    if (t !== "LIMPAR") return;
    const r = await json(`${API}/api/arquivo/limpar-hub`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmar: "LIMPAR" }) });
    setMsg(`${r.arquivados} leads foram para o Arquivo.`); carregar(); aoMudar();
  };

  return (
    <div>
      {msg && <div style={{ background: "#f6f8fb", border: `1px solid ${cor.borda}`, borderRadius: 8, padding: 10, fontSize: 13, marginBottom: 12, color: cor.texto }}>{msg}</div>}

      <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 6, color: cor.texto }}>
        Leads com {revisao?.prazo ?? 30} dias no HUB: marque quem fica até {revisao?.prazoMax ?? 60}
      </div>
      {!revisao ? <div style={{ color: cor.suave }}>Carregando…</div> : revisao.leads.length === 0 ? (
        <div style={{ color: cor.suave, fontSize: 13, marginBottom: 16 }}>Nenhum lead esperando decisão.</div>
      ) : (
        <div style={{ marginBottom: 16 }}>
          {revisao.leads.map((l) => (
            <label key={l.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "5px 0", fontSize: 13, color: cor.texto }}>
              <input type="checkbox" checked={!!manter[l.id]} onChange={(e) => setManter({ ...manter, [l.id]: e.target.checked })} />
              <span style={{ flex: 1 }}>{l.nome} <span style={{ color: cor.suave }}>· {l.profissao || "sem profissão"} · {l.respostas} respostas · {l.dias} dias</span></span>
            </label>
          ))}
          <button style={botao(true)} onClick={decidir}>Confirmar: marcados ficam, o resto vai para o Arquivo</button>
        </div>
      )}

      <div style={{ fontWeight: 600, fontSize: 14, margin: "10px 0 6px", color: cor.texto }}>Planilhas</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        <button style={botao(false)} onClick={() => baixar("todos")}>Baixar todos os leads</button>
        <button style={botao(false)} onClick={() => baixar("hub")}>Só os do HUB</button>
        <button style={botao(false)} onClick={() => baixar("arquivo")}>Só os do Arquivo</button>
      </div>

      <div style={{ fontWeight: 600, fontSize: 14, margin: "10px 0 6px", color: cor.texto }}>Arquivo ({arquivo.length})</div>
      <div style={{ maxHeight: 220, overflow: "auto", border: `1px solid ${cor.borda}`, borderRadius: 8, marginBottom: 16 }}>
        {arquivo.length === 0 ? <div style={{ padding: 10, fontSize: 13, color: cor.suave }}>Arquivo vazio.</div> : arquivo.map((l) => (
          <div key={l.id} style={{ display: "flex", alignItems: "center", padding: "6px 10px", borderBottom: `1px solid ${cor.borda}`, fontSize: 13, color: cor.texto }}>
            <span style={{ flex: 1 }}>{l.nome} <span style={{ color: cor.suave }}>· {l.profissao || "sem profissão"}</span></span>
            <button style={{ ...botao(false), padding: "4px 8px", fontSize: 12 }} onClick={() => restaurar(l.id)}>Voltar ao HUB</button>
          </div>
        ))}
      </div>

      <div style={{ borderTop: `1px solid ${cor.borda}`, paddingTop: 12 }}>
        <button style={{ ...botao(false), color: baixou ? "#b42318" : cor.suave, borderColor: baixou ? "#f1b5ae" : cor.borda, cursor: baixou ? "pointer" : "not-allowed" }}
          disabled={!baixou} onClick={limpar}>Limpar o HUB (tudo para o Arquivo)</button>
        {!baixou && <div style={{ fontSize: 11, color: cor.suave, marginTop: 6 }}>Libera depois de baixar a planilha com todos os leads.</div>}
      </div>
    </div>
  );
}

export default function PainelSofia() {
  const [bi, setBi] = useState(null);
  const [aberto, setAberto] = useState(false);
  const [aba, setAba] = useState("bi");
  const [pendentes, setPendentes] = useState(0);

  const carregar = async () => {
    try { setBi(await json(`${API}/api/bi`)); } catch { /* fica com "–" */ }
    try { setPendentes((await json(`${API}/api/arquivo/revisao`)).leads.length); } catch { /* ignora */ }
  };
  useEffect(() => { carregar(); const t = setInterval(carregar, 5 * 60 * 1000); return () => clearInterval(t); }, []);

  const r = bi?.resumo;
  return (
    <>
      <button onClick={() => setAberto(true)} title="Abrir o BI da Sofia"
        style={{ position: "fixed", top: 12, right: 16, zIndex: 9998, display: "flex", gap: 6, alignItems: "center", padding: "6px 10px", borderRadius: 10, border: `1px solid ${cor.borda}`, background: "rgba(255,255,255,0.95)", boxShadow: "0 1px 4px rgba(20,30,60,0.08)", cursor: "pointer", fontFamily: "inherit" }}>
        <Numero v={r?.leadsDoMes} rotulo="leads/mês" />
        <Numero v={r?.interacoesDoMes} rotulo="interações" />
        <Numero v={r?.conversoesDoMes} rotulo="conversões" />
        {pendentes > 0 && <span title="Leads com 30 dias esperando sua decisão" style={{ background: cor.alerta, color: "#fff", borderRadius: 10, fontSize: 10, padding: "1px 6px" }}>{pendentes}</span>}
      </button>

      {aberto && (
        <div onClick={() => setAberto(false)} style={{ position: "fixed", inset: 0, zIndex: 10000, background: "rgba(15,20,35,0.35)", display: "flex", justifyContent: "flex-end" }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: "min(760px, 100%)", height: "100%", overflow: "auto", background: cor.fundo, padding: 22, boxSizing: "border-box", fontFamily: "system-ui, sans-serif" }}>
            <div style={{ display: "flex", alignItems: "center", marginBottom: 14 }}>
              <div style={{ display: "flex", gap: 6, flex: 1 }}>
                <button style={botao(aba === "bi")} onClick={() => setAba("bi")}>BI da Sofia</button>
                <button style={botao(aba === "arquivo")} onClick={() => setAba("arquivo")}>Arquivo{pendentes ? ` (${pendentes})` : ""}</button>
              </div>
              <button onClick={() => setAberto(false)} style={{ ...botao(false), border: "none", fontSize: 18 }}>×</button>
            </div>
            {aba === "bi" ? <AbaBI bi={bi} /> : <AbaArquivo aoMudar={carregar} />}
          </div>
        </div>
      )}
    </>
  );
}
