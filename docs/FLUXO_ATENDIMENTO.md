# Fluxo de Atendimento — RotaPeças Chat

Este documento descreve o funil operacional de 4 etapas adotado pelo painel de atendimento e pelo servidor do RotaPeças Chat, incluindo a regra de encerramento automático após 15 minutos em espera e a retomada com prioridade para compras de orçamentos já elaborados.

---

## 1. As 4 Etapas do Atendimento (`QueueBucket`)

| Aba no Painel | Status internos (`ChatStatus`) | Regra operacional | Ordenação na fila |
| --- | --- | --- | --- |
| **Fila** (`fila`) | `bot`, `aguardando` (ou qualquer conversa sem primeiro contato humano ainda) | Mensagens ainda não atendidas no turno — somente os bots responderam até o momento. | Ordem de chegada (FIFO) por `createdAt`, priorizando `alta`. |
| **Abertas** (`abertas`) | `em_atendimento`, `aguardando_interno` | Mensagens onde já foi feito o primeiro contato humano (`humanContactStartedAt` preenchido). | **Retornos de orçamento encerrado** (`returnedFromClosedQuote: true`) sempre no topo, seguidos de prioridade `alta` e mais recentes. |
| **Aguardando** (`aguardando`) | `aguardando_cliente`, `aguardando_pagamento` | Mensagens onde as respostas/orçamentos já foram enviados e aguardam decisão do cliente. | Menor tempo restante até o encerramento automático de 15 min (`autoCloseAt` crescente). |
| **Encerradas** (`encerradas`) | `resolvido`, `fechado` | Conversas finalizadas manualmente ou encerradas automaticamente pelo bot após 15 min em espera. | Mais recentemente encerradas primeiro (`closedAt` / `updatedAt`). |

---

## 2. Transições Automáticas de Estado

1. **Entrada (`Fila`):**
   - O cliente inicia o contato e interage com o bot de pré-atendimento. Enquanto nenhum atendente humano responder ou assumir o chamado, a conversa permanece em **Fila**.
2. **Primeiro contato humano (`Fila` → `Abertas`):**
   - Assim que um atendente clica em **Iniciar atendimento** ou envia a primeira mensagem, o servidor grava `humanContactStartedAt`, define `assignedAttendant` e move o atendimento para **Abertas** (`em_atendimento`).
3. **Envio de resposta / orçamento (`Abertas` → `Aguardando`):**
   - Quando o atendente envia um orçamento (ou move manualmente para `Aguardando`), o status passa para `aguardando_cliente`, o relógio de SLA pausa e o servidor define `waitingSince = now` e `autoCloseAt = now + 15 min`.
   - O painel exibe a contagem regressiva ao vivo (`Fecha em mm:ss`) tanto na lista quanto na barra superior da conversa.
4. **Encerramento automático após 15 min (`Aguardando` → `Encerradas`):**
   - Um verificador periódico no servidor (e em cada leitura/escrita de conversa) identifica atendimentos em `aguardando_cliente` ou `aguardando_pagamento` cujo `autoCloseAt <= now`.
   - O bot envia automaticamente uma mensagem informando o encerramento após 15 minutos sem retorno, muda o status para `resolvido` (`resolutionReason: 'expirado'`, `closedAt: now`) e, se houver orçamento na conversa, inclui o botão rápido **"Continuar e comprar orçamento"**.
   - Para validação imediata no painel, o atendente também dispõe do botão **Simular 15 min** em conversas na aba **Aguardando**.
5. **Retorno do cliente após encerramento (`Encerradas` → `Fila` ou `Abertas` com prioridade):**
   - **Novo contato / assunto geral:** Se o cliente enviar uma nova mensagem genérica em uma conversa encerrada, o atendimento é reaberto na **Fila** (`aguardando`), limpando `assignedAttendant` e `humanContactStartedAt` até novo contato humano.
   - **Continuar / comprar orçamento já feito:** Se o cliente clicar em **"Continuar e comprar orçamento"**, aprovar o cartão do orçamento anterior ou enviar uma mensagem indicando intenção de compra/fechamento do orçamento, o atendimento entra **direto na aba `Abertas`** (`em_atendimento`, categoria `fechar_pedido`) com **prioridade alta** (`priority: 'alta'`, `returnedFromClosedQuote: true`, `priorityReason`) no topo da fila.

---

## 3. Retorno do Cliente durante `Aguardando`

- Se o cliente responder **antes** de completar os 15 minutos (enquanto o chamado está em **Aguardando**), o atendimento volta automaticamente para **Abertas** (`em_atendimento`) mantendo o mesmo atendente e limpando `waitingSince` / `autoCloseAt`.

---

## 4. Regras de Vínculo e Pedidos

- **Conversão em Pedido (`fechado` / `isLocked: true`):** Ao converter um orçamento em chamado de Pedido, o orçamento original permanece travado em **Encerradas** (somente leitura) e mensagens subsequentes são redirecionadas ao chamado de pedido vinculado (`convertedToChatId`).
- **Reclamação / Garantia:** Mantém o pedido entregue intacto em **Encerradas** e abre uma nova chamada `reclamacao` vinculada (`originChatId` e `linkedOrderCode`).

---

## 5. Mapeamento Técnico

- **Tipos compartilhados:** `src/types/chat.ts` (`QueueBucket`, `priorityReason`, `returnedFromClosedQuote`, `humanContactStartedAt`, `waitingSince`, `autoCloseAt`, `closedAt`).
- **Regras de fila e contagem regressiva:** `src/services/flowMatrix.ts` (`WAITING_TIMEOUT_MS`, `QUEUE_BUCKETS`, `getQueueBucket`, `getRemainingWaitingMs`, `formatCountdownMmSs`, `compareChatsForBucket`).
- **Endpoints no servidor (`server.ts`):**
  - `POST /api/chats/:chatId/messages` — aplica transição `Fila → Abertas`, `Abertas → Aguardando (15 min)` ao enviar orçamento, retorno `Aguardando → Abertas`, e reabertura de `Encerradas` para `Fila` ou `Abertas (Prioridade)`.
  - `POST /api/chats/:chatId/expire-timeout` — dispara imediatamente a rotina de encerramento de 15 minutos do bot.
  - `POST /api/chats/:chatId/reopen` — reabre uma conversa encerrada com `intent: 'resume_quote'` (Prioridade em `Abertas`) ou `intent: 'new_contact'` (`Fila`).
  - `POST /api/chats/:chatId/convert-to-order`, `POST /api/chats/:chatId/open-complaint`, `POST /api/chats/:chatId/resolve`.
- **Interfaces:**
  - `src/components/AttendantDashboard.tsx` — abas `Fila`, `Abertas`, `Aguardando` e `Encerradas` com contadores, cronômetro de 15 min, destaque de prioridade para retornos de orçamento e botão `Simular 15 min`.
  - `src/components/ClientChatScreen.tsx` — aviso inline para conversas encerradas com atalho direto **"Continuar e comprar orçamento"** e integração com o botão rápido `__RESUME_CLOSED_QUOTE__`.
