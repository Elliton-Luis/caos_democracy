# MÁ IDEIA — Tiro, plataformas e caos democrático

**Controles simples. Consequências absurdas. Decisões questionáveis. Diversão imediata.**

Jogo multiplayer P2P estático no navegador (HTML5, CSS, JavaScript, Canvas 2D, PeerJS/WebRTC e Web Audio API). No Complexo Industrial, dispute um mata-mata de 5 minutos ou 25 eliminações, com vida, armas, respawn e votação democrática. As arenas originais de sobrevivência continuam disponíveis.

No mapa industrial, use **A/D** para mover, **W** para saltar, **Espaço** para dash, mouse para mirar e disparar, **E** para pegar armas e **R** para recarregar. Use **S** junto das entradas sinalizadas para atravessar passagens; segure direita para selecionar a segunda saída. O renascimento leva dois segundos e oferece proteção temporária até o jogador disparar.

---

## Estrutura do Projeto

- `index.html` / `style.css` — Interface minimalista de alto contraste (menu, lobby, HUD, votação, treinamento e resultados)
- `js/config.js` — Constantes, física base, cores, teclas padrão e persistência de configurações
- `js/maps.js` — Complexo Industrial e as cinco arenas originais
- `js/player.js` — Movimentação responsiva (coyote time, jump buffer, salto duplo, dash, empurrão e agarrão)
- `js/weapons.js` — Arsenal de tiro e equipamentos físicos originais
- `js/events.js` — Catálogo modular com 33 catástrofes (Física, Ambiental, Sabotagem, Absurdo) e recálculo limpo de modificadores
- `js/voting.js` — Sistema autoritativo de votação democrática em tempo real
- `js/physics.js` — Simulação autoritativa em passo fixo de 60 Hz, morte súbita, vingança póstuma e bots de treinamento
- `js/narrator.js` — Narrador sarcástico e estatísticas engraçadas pós-partida
- `js/online.js` — Módulo P2P reutilizável em topologia estrela (`PREFIX = 'ma-ideia-v1-'`, PeerJS 1.5.4 sob demanda, ping 1,5s)
- `js/netcode.js` — Snapshots 30 Hz, predição local, reconciliação independente de FPS, interpolação e reconexão
- `js/input.js` / `js/audio.js` / `js/renderer.js` / `js/main.js` — Controles remapeáveis, áudio sintetizado, renderização Canvas 2D e loop principal
- `tests/` — Testes automatizados de regras, física, votação, netcode e simulação com 2, 4 e 8 jogadores

---

## 1. Como executar localmente

Como o projeto utiliza módulos ES (`type="module"`), sirva a pasta com qualquer servidor HTTP estático:

```bash
# Opção A (Python 3)
python -m http.server 8080

# Opção B (Node.js)
npx serve . -l 8080
```

Depois abra `http://localhost:8080` no navegador.

## 2. Como testar em várias abas

1. Inicie o servidor HTTP local (`http://localhost:8080`).
2. Na **Aba 1**, digite um apelido e clique em **CRIAR SALA**.
3. Clique em **COPIAR LINK** (formato `http://localhost:8080/?sala=ABCD`).
4. Abra o link na **Aba 2** (e quantas abas desejar, até 8 jogadores).
5. Mantenha a aba do **anfitrião (Aba 1)** ativa durante a partida para que o navegador não reduza a taxa de execução da simulação.
6. Para testar mecânicas sozinho, clique em **TREINAMENTO LOCAL** no menu principal (permite adicionar até 3 bots, testar qualquer arma, arena e catástrofe).

## 3. Como enviar o projeto para o GitHub

```bash
git init
git add .
git commit -m "Versao inicial do MA IDEIA"
git branch -M main
git remote add origin https://github.com/SEU_USUARIO/ma-ideia.git
git push -u origin main
```

## 4. Como importar o repositório na Vercel

1. Acesse [vercel.com](https://vercel.com) e faça login com sua conta do GitHub.
2. Clique em **Add New... → Project**.
3. Selecione o repositório `ma-ideia` e clique em **Import**.

## 5. Como configurar a publicação estática na Vercel

Na tela de configuração do projeto na Vercel:

- **Framework Preset:** `Other`
- **Root Directory:** `./` (raiz do projeto)
- **Build Command:** *(vazio)*
- **Output Directory:** *(vazio / raiz do projeto)*
- **Environment Variables:** nenhuma obrigatória

Clique em **Deploy**. A Vercel servirá apenas os arquivos estáticos; toda a simulação roda no navegador do anfitrião e a comunicação acontece via WebRTC P2P.

## 6. Como criar uma sala

1. Abra a URL publicada na Vercel.
2. Informe seu apelido e clique em **CRIAR SALA**.
3. Escolha a arena, número de rodadas (1, 3 ou 5) e intensidade do caos (*Normal* ou *Completamente irresponsável*).

## 7. Como compartilhar o link

1. No lobby, clique em **COPIAR LINK**.
2. Envie o link (`https://seu-dominio.vercel.app/?sala=ABCD`) para seus amigos.
3. Ao abrir o link, o código já vem preenchido (e entra automaticamente caso o navegador já tenha um apelido salvo).

## 8. Como realizar atualizações por push

Sempre que editar arquivos do projeto:

```bash
git add .
git commit -m "Descreva a melhoria"
git push
```

A Vercel detecta automaticamente o `push` na branch `main` e publica a nova versão estática em poucos segundos.

## 9. Diagnóstico de STUN, sinalização e necessidade de TURN

- **Erro de sinalização (`signaling-error`):** o servidor público gratuito do PeerJS pode estar temporariamente lento ou bloqueado pelo firewall do laboratório. Recarregue a página ou teste em outra rede.
- **Erro `room-not-found`:** o código foi digitado incorretamente ou o anfitrião fechou a aba.
- **Erro `ice-timeout` ou `ice-failed`:** o jogo usa servidores STUN públicos gratuitos (Google/Twilio). Em redes de faculdade ou corporativas com **NAT simétrico** ou bloqueio de UDP, conexões P2P diretas podem falhar. Nesse caso, jogar na mesma rede local costuma funcionar; entre redes diferentes muito restritivas, seria necessário configurar um servidor **TURN** próprio em `DEFAULT_ICE_SERVERS` no arquivo `js/online.js`.

---

## Executando os testes automatizados

Requer Node.js 18+:

```bash
node --test tests/core.test.mjs tests/netcode_integration.test.mjs
```
