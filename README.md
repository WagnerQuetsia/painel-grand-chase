# Painel Grand Chase Classic

Painel de controle para Grand Chase Classic: missões semanais/diárias, personagens (equipamentos do Vazio, atributos, totais) e materiais (fragmentos do Vazio).

HTML + CSS + JS puro, sem build. Abra `index.html` ou publique a pasta (GitHub Pages).

Os dados ficam no navegador (`localStorage`, chave `gcpanel.v1`). Em Configurações › Backup dá para exportar/importar um arquivo.

## Sincronização (Supabase)

- `cloud.js` faz login por link de e-mail e guarda um documento JSON por pessoa na tabela `paineis` (RLS: cada um só acessa o próprio).
- Banco: rode `supabase/schema.sql` no SQL Editor do projeto.
- No Supabase › Authentication › URL Configuration: coloque o endereço publicado do painel em **Site URL** e em **Redirect URLs**.
- Só a chave pública (publishable) está no código. Nunca coloque `secret`/`service_role` aqui.
- Regras: na primeira vez que um navegador entra numa conta, o que já está na nuvem vence (o local vai para `gcpanel.v1.bak`); depois vale o mais recente.
