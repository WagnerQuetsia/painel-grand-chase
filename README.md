# Painel Grand Chase Classic

Painel pessoal para acompanhar as missões semanais e diárias dos personagens, consultar e editar o set de cada um e manter uma blacklist de jogadores.
Publicado no GitHub Pages: https://wagnerquetsia.github.io/painel-grand-chase/

## Uso

Teclas: `1`–`9` marcam missões, `0` marca tudo, `Enter` vai ao próximo pendente, setas ou o começo do nome escolhem o personagem,
`.` alterna entre Missões e Set, `Backspace`/`Ctrl+Z` desfazem, `/` abre a blacklist.
**Mini janela** (Chrome/Edge) fica por cima do jogo em modo janela ou janela sem bordas.

Em **Editar set**, `+ Novo item…` cadastra um item (atributos fixos, roletáveis ou os dois); o cadastro vale para todos os personagens. Nos atributos fixos, marque em cada personagem os que já foram adquiridos.

No celular o painel abre na tela compacta; o botão **Painel completo** mostra o resto.

## Arquivos

- `index.html`, `app.js`, `style.css`: o painel.
- `cloud.js`: login, aprovação de acesso e sincronização (Supabase; SQL em `supabase/`).
- `set-data.js`, `chars-data.js`, `portraits.js`: dados dos personagens e equipamentos.
- `fonts/`: Lilita One e Nunito (licença OFL).
- `v2/`: só redireciona o endereço antigo.

## Conferir antes de publicar

    node scripts/verifica.js

O painel anterior (com configurações) continua no histórico do git, no commit `2ad1918`.
