// Endereço da API da Sofia (backend). Na Vercel: VITE_API_URL=https://private-crm-nine.vercel.app
export const API = import.meta.env?.VITE_API_URL || "http://localhost:3000";

const CHAVE = "sofia_hub_token";
export const getToken = () => localStorage.getItem(CHAVE) || "";
export const setToken = (t) => (t ? localStorage.setItem(CHAVE, t) : localStorage.removeItem(CHAVE));

// fetch com a senha do HUB. Se a sessão expirar, volta para a tela de senha.
export async function apiFetch(url, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  const t = getToken();
  if (t) headers.Authorization = `Bearer ${t}`;
  const res = await fetch(url, { ...opts, headers });
  if (res.status === 401) {
    setToken("");
    window.dispatchEvent(new Event("sofia-logout"));
  }
  return res;
}

export async function login(senha) {
  const res = await fetch(`${API}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ senha }),
  });
  if (!res.ok) throw new Error(res.status === 401 ? "Senha incorreta" : "Não consegui falar com a Sofia agora");
  const { token } = await res.json();
  setToken(token);
  return token;
}
