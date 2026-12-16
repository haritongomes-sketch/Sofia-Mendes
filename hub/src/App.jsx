import { useEffect, useState } from "react";
import CRM from "./CRM";
import PainelSofia from "./PainelSofia";
import { getToken, setToken, login } from "./api";

function Login({ onEntrar }) {
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);

  const entrar = async (e) => {
    e.preventDefault();
    if (!senha) return;
    setCarregando(true); setErro("");
    try { await login(senha); onEntrar(); }
    catch (err) { setErro(err.message); }
    finally { setCarregando(false); }
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#0b0f1a", fontFamily: "system-ui, sans-serif" }}>
      <form onSubmit={entrar} style={{ width: 320, padding: 28, borderRadius: 14, background: "#121829", border: "1px solid #232c45", color: "#e6e9f2" }}>
        <div style={{ fontSize: 13, letterSpacing: 2, color: "#8a93ad", textTransform: "uppercase" }}>HUB Sofia</div>
        <div style={{ fontSize: 20, fontWeight: 600, margin: "6px 0 20px" }}>Acesso restrito</div>
        <input
          type="password" autoFocus value={senha} onChange={(e) => setSenha(e.target.value)}
          placeholder="Senha" autoComplete="current-password"
          style={{ width: "100%", boxSizing: "border-box", padding: "11px 12px", borderRadius: 8, border: "1px solid #2c3654", background: "#0b0f1a", color: "#e6e9f2", fontSize: 15 }}
        />
        {erro && <div style={{ color: "#f87171", fontSize: 13, marginTop: 10 }}>{erro}</div>}
        <button type="submit" disabled={carregando}
          style={{ width: "100%", marginTop: 16, padding: "11px 12px", borderRadius: 8, border: "none", background: "#5b8df5", color: "#fff", fontWeight: 600, fontSize: 15, cursor: "pointer", opacity: carregando ? 0.6 : 1 }}>
          {carregando ? "Entrando…" : "Entrar"}
        </button>
      </form>
    </div>
  );
}

export default function App() {
  const [logado, setLogado] = useState(Boolean(getToken()));

  useEffect(() => {
    const sair = () => setLogado(false);
    window.addEventListener("sofia-logout", sair);
    return () => window.removeEventListener("sofia-logout", sair);
  }, []);

  if (!logado) return <Login onEntrar={() => setLogado(true)} />;
  return (
    <>
      <CRM />
      <PainelSofia />
      <button
        onClick={() => { setToken(""); setLogado(false); }}
        style={{ position: "fixed", bottom: 12, left: 12, zIndex: 9999, padding: "6px 10px", borderRadius: 6, border: "1px solid #2c3654", background: "#121829", color: "#8a93ad", fontSize: 12, cursor: "pointer" }}>
        Sair
      </button>
    </>
  );
}
