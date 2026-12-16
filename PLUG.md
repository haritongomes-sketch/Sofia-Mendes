# Plug da Sofia — conectar outros CRMs e sistemas

O Plug deixa qualquer sistema (HubSpot, RD Station, Pipedrive, Make, Zapier, n8n,
planilhas) mandar contatos para a Sofia e receber os avisos dela.

## Ligar

Na Vercel (projeto do backend `private-crm`) → Settings → Environment Variables:

| Variável | Para quê |
|---|---|
| `PLUG_KEY` | Chave que o outro sistema manda no header `x-plug-key`. Sem ela o Plug fica desligado. |
| `PLUG_WEBHOOK_URL` | (opcional) URL(s) que recebem os avisos da Sofia. Várias: separe por vírgula. |
| `PLUG_SECRET` | (opcional) Segredo para assinar os avisos (header `x-sofia-assinatura`). |

Use valores longos e aleatórios. Depois, faça um novo deploy.

## Entrada: o outro sistema chama a Sofia

Base: `https://private-crm-nine.vercel.app/api/plug` — header `x-plug-key: <PLUG_KEY>`.

### Criar ou atualizar um contato
`POST /leads`
```json
{ "nome": "Maria Souza", "whatsapp": "15999999999", "email": "maria@exemplo.com",
  "profissao": "Médica", "cidade": "Sorocaba", "origem": "HubSpot",
  "cliente": false, "tags": ["evento-macro-2027"] }
```
- Contato novo e **não cliente** entra na **fila**: a Sofia começa a conversa na
  liberação diária (respeita o limite de leads por dia).
- `"cliente": true` marca como cliente: **não** recebe prospecção, só relacionamento.
- Se o WhatsApp já existe, só atualiza os dados.

### Consultar um contato
`GET /leads/15999999999` → estágio, se é cliente, se a Sofia está pausada, próxima
reunião e a última conversa.

### Pausar ou reativar a Sofia num contato
`POST /leads/15999999999/pausar` com `{ "pausar": true }` (ou `false` para reativar).

### Próximas reuniões
`GET /reunioes`

## Saída: a Sofia avisa o outro sistema

Com `PLUG_WEBHOOK_URL` definida, a Sofia faz `POST` (JSON) nestes eventos:

| Evento | Quando |
|---|---|
| `lead_respondeu` | o contato respondeu e a Sofia respondeu de volta |
| `reuniao_confirmada` | reunião marcada (traz `reuniao.data`) |
| `chamar_hariton` | o contato pediu o Hariton; a Sofia pausou nesse contato |
| `opt_out` | o contato pediu para não receber mais mensagens |

Corpo: `{ "evento", "em", "contato": { id, nome, whatsapp, email, estagio, cliente, sofiaPausada, ... }, ... }`.
Headers: `x-sofia-evento` e `x-sofia-assinatura` (HMAC-SHA256 do corpo com `PLUG_SECRET`).
