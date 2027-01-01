# Painel Grand Chase Classic

Painel de controle para Grand Chase Classic: missões semanais/diárias, personagens (equipamentos do Vazio, atributos, totais) e blacklist de jogadores.

HTML + CSS + JS puro, sem build. Abra `index.html` ou publique a pasta (GitHub Pages).

Os dados ficam no navegador (`localStorage`, chave `gcpanel.v1`). Em Configurações › Backup dá para exportar/importar um arquivo.

## Sincronização (Supabase)

- `cloud.js` faz login por link de e-mail e guarda um documento JSON por pessoa na tabela `paineis` (RLS: cada um só acessa o próprio).
- Banco: rode `supabase/schema.sql` e, depois, `supabase/aprovacao.sql` no SQL Editor do projeto.
- **Acesso restrito:** o painel só aparece depois do login e da aprovação. Contas novas ficam "pendentes"; o administrador (a conta mais antiga, definida por `aprovacao.sql`) aprova ou recusa em Conta › Solicitações de acesso. A regra vale no banco (RLS), não só na tela.
- Mantenha **Authentication › Sign In / Providers › Email** ligado e "Allow new users to sign up" ligado, senão ninguém consegue pedir acesso.
- No Supabase › Authentication › URL Configuration: coloque o endereço publicado do painel em **Site URL** e em **Redirect URLs**.
- Só a chave pública (publishable) está no código. Nunca coloque `secret`/`service_role` aqui.
- Regras: na primeira vez que um navegador entra numa conta, o que já está na nuvem vence (o local vai para `gcpanel.v1.bak`); depois vale o mais recente.

## Antes de publicar

```bash
node scripts/verifica.js
```

Confere a sintaxe dos `.js`, se as chaves do CSS estão balanceadas (uma chave aberta engole as regras seguintes), lista classes de CSS sem uso e, se o Playwright estiver instalado, testa o layout de Missões, Personagens e Blacklist em 4 tamanhos de tela.

## Versão 2 (`/v2/`)

Painel refeito para uso com teclado no PC: seleção de personagem, quadro geral, blacklist e mini janela por cima do jogo (Chrome/Edge). Usa o mesmo login e os mesmos dados do painel clássico, que continua sendo o lugar de equipamentos e configurações.
Teclas: `1`–`9` marcam missões, `0` marca tudo, `Enter` vai ao próximo pendente, setas ou o começo do nome escolhem o personagem, `Backspace`/`Ctrl+Z` desfazem, `/` abre a blacklist.
Fontes Lilita One e Nunito em `v2/fonts/` (licença OFL).
