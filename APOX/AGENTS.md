# Project notes

freecode reads this file before every change. Add anything it should always remember about this project.

## APOX — Associação Apodiense de Xadrez (Apodi/RN)

- Site estático (`index.html`, `styles.css`, `app.js`, `pgn.js`) servido pelo Cloudflare Worker (`worker.js` + D1, `wrangler.jsonc`), com espelho Node em `server.js` e links públicos `https://apox.freecode.page/`. O espelho GitHub é `emanuelgdvf/Site-APOX` (subpasta `APOX`).
- Responder sempre em pt-BR. Paleta oficial em `styles.css` (`--wine`, `--gold`, etc.). Descrição do clube é fixa: "Promovendo o xadrez em Apodi/RN desde 30/09/2024." Nada de instruções de admin no site público; estados vazios neutros.
- Admins com 2FA por e-mail (Resend): `emanuelpc1top@gmail.com` → `RESEND_API_KEY`, `carlosliver237@gmail.com` → `RESEND_API_KEY_2`, `mytalo33@gmail.com` → `RESEND_API_KEY_3` (slot 3). Segredos ficam em Project Secrets / cartão seguro, nunca no chat nem em arquivos.
- O agente não tem sessão de admin e não grava no D1 de produção: conteúdo real (torneios, partidas, chaves) entra pelo painel admin.
- Torneios suíços: importar/exportar TRF16 (`.trf`/`.trf16`/`.txt`) pelo botão de importação no admin; partidas vinculadas por `tournament.games["rodada-menorStart-maiorStart"]`, URL só do `chess.com` (subdomínio permitido).
- Vários PGNs no mesmo confronto: `game.pgn` guarda o texto completo (PGNs concatenados com linha em branco; `parsePgn` separa cada partida). O admin acumula PGNs colados ou de vários arquivos `.pgn`, mostra a contagem (`PGN (N)` nas listas) e o tabuleiro (inline e modal `gameViewerGameSelect`) exibe um seletor "Partida do arquivo/confronto" quando há mais de um PGN.
- Torneios eliminatórios (mata-mata): o mesmo botão de importação detecta textos com `FORMATO: ELIMINATORIO` + linhas `RODADA n - ...` / `FASE PRELIMINAR` (`looksLikeKnockoutText` → `parseKnockoutText`) e salva `tournament.knockout = { champion, rounds: [{ label, stage, preliminary?, qualified[], matches: [{ white, black, whiteScore, blackScore, result, winner }] }], updatedAt }`.
  - Chave de partidas: `chave = "<rodada>-m<n>"` (ex.: `2-m16`), com rodada 1 = fase preliminar quando existir. `buildRoundPairings` delega para `buildKnockoutPairings`.
  - Vencedor derivado: nome na rodada seguinte → `Classificado: X` → campeão (última rodada) → placar numérico → `✓`/`-`.
  - Abas do torneio eliminatório: Mata-mata (padrão), Rodadas, Classificação (coluna "Vitórias"); sem Ranking inicial/Quadro cruzado.
  - Estilos da chave: `.knockout-*` em `styles.css` (colunas alinhadas com `space-around`, rolagem horizontal interna, sem overflow da página em 390px).
- Rating Elo: `K = 30`, reversível via `ratingChanges`; no mata-mata só contam partidas com placar numérico (W.O., `-`, `✓`, `s/ placar` ficam de fora).
- Para validar visualmente sem login, usar seed temporário numa cópia e sempre removê-lo antes de terminar; `node --check` em `app.js`, `pgn.js`, `worker.js`, `server.js`.
