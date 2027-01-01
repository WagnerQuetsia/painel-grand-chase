# Instruções para o Claude

Painel web do jogo Grand Chase Classic (missões, set dos personagens, cadastro de itens, blacklist). O uso principal é no PC, com alt+tab a partir do jogo.
Descrição e arquivos: `README.md`. Publicado pelo GitHub Pages a partir da `main`.

## Como conversar

- Responder em português do Brasil, curto: o que foi feito e o que foi testado.
- Quando o pedido for uma pergunta ou "o que você sugere?", explicar primeiro e só aplicar depois da aprovação.

## Como trabalhar

- JavaScript puro, sem etapa de build. Textos da interface em pt-BR.
- Rodar `node scripts/verifica.js` antes de publicar e testar a mudança no navegador (Playwright).
- Publicar direto na `main` (sem PR).
- Ao mudar `app.js`, `style.css` ou `set-data.js`, aumentar o `?v=` em `index.html`, para o navegador não usar a versão antiga.

## Dados

- Tudo fica em `localStorage` (`gcpanel.v1`) e sincroniza pelo `cloud.js`. O app altera o objeto salvo sem normalizar: preservar campos antigos e desconhecidos.
- Set: `chars[id].gear[espaço] = { n, l, v, off }` (item, refino, atributos rolados, fixos não adquiridos).
- Cadastro: `catalog[espaço][item] = { only, list: [{k, v, p}], max }`. Armas, armaduras e acessórios repetem o item em todos os espaços do grupo.
- Padrão que rola editado na aba Itens: `rec[tipo] = [{k, lo, hi, p}]` (tipo: arma, armadura, acessorio, ring, necklace, anklet, earring).
- Ordem dos atributos escolhida na edição do set: `attrOrder[tipo] = [nomes]`.
- Armas: até 4 por personagem (`weapon`, `weapon2`…`weapon4`, quantidade em `chars[id].weapons`); o cadastro das extras é o de `weapon`.
- Vazio rotativo: avança uma opção a cada reset semanal (`rotAt`).

## Segurança

- Só a chave publicável (publishable) do Supabase entra no código. Nunca pedir, receber ou gravar a chave `secret`/`service_role`.
- Nada de segredos em variáveis de ambiente ou scripts.
- O painel exige login e aprovação do administrador (`supabase/aprovacao.sql`, com RLS); não enfraquecer isso.
- O ambiente de nuvem não alcança o Supabase: testar login e sincronização com rotas simuladas.

## Visual

Tema grafite suave (sem azul forte), pouco ruído visual, atributos em lista (um por linha).
