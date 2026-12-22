# Fluxo de Atendimento — RotaPeças Chat

Este documento define a separação de filas, o ciclo de vida dos atendimentos, a matriz de status com regras de SLA e as regras de negócio para conversão de Orçamento em Pedido e abertura de Reclamação/Garantia.

---

## 1. Separação de Fluxos (Filas / Assuntos)

Cada interação deve nascer (via triagem do bot) ou ser convertida em um tipo específico, pois cada um possui **SLA (prazo de resposta)** e **prioridade** diferentes no painel dos atendentes:

| Fluxo | Categoria (`ChatCategory`) | Prioridade | Descrição |
| --- | --- | --- | --- |
| **Orçamento / Cotação** | `orcamento` | Normal | Pesquisa de peça, aplicação/placa e preço. |
| **Pedido (Fechamento)** | `fechar_pedido` | **Máxima (Alta)** | Cliente já aprovou o orçamento e precisa faturar, definir pagamento e rota de entrega. |
| **Status de Pedido / Entrega** | `pedido` | Baixa / Rápida | Consulta rápida (pode ser automatizada via integração com ERP/rotas). |
| **Reclamação / Garantia / Devolução** | `reclamacao` (ou `cancelamento`) | Sensível (Alta) | Fluxo direcionado para supervisão ou setor específico de garantia/trocas. |
| **Ajuda / Dúvida Técnica** | `informacoes` | Padrão (Normal) | Dúvidas de aplicação, cadastro, financeiro ou uso da plataforma. |

---

## 2. Ciclo de Vida do Orçamento e "Virada" para Pedido

1. **Entrada:** Orçamento entra (**Novo / Na Fila**) → Um vendedor puxa o atendimento (**Aberto / Em cotação**).
2. **Cotação enviada:** Vendedor envia os preços e opções → O status muda para **Aguardando Cliente**. O relógio de SLA do vendedor **pausa**, pois depende da aprovação do cliente ou oficina.
3. **Cliente aprova (fechou):**
   - O chamado de **Orçamento** é encerrado como **Resolvido (Convertido em Pedido)** e travado como **Fechado (somente leitura)** — preservando métricas reais de conversão (`convertido` vs. `perdido` vs. `expirado`).
   - O sistema abre automaticamente uma **nova chamada** do tipo **Pedido (`fechar_pedido`)** vinculada ao orçamento anterior (`originChatId` e `originQuoteNumber`), herdando cliente, oficina, placa/veículo, endereço e itens cotados, e a posiciona no topo da fila com prioridade **alta**.
4. **Cliente não fecha ou some:**
   - **Recusa** (achou caro, desistiu): encerra como **Resolvido (`perdido`)**, registrando o motivo.
   - **Inatividade**: regra de timeout (ex.: lembrete no fim do dia; sem resposta em 24h–48h, encerra como **Resolvido (`expirado`)**).

---

## 3. Matriz de Status por Fluxo

| Fluxo | Status Recomendados | Regra de SLA (Relógio) |
| --- | --- | --- |
| **Orçamento** | `Novo` → `Aberto (Cotando)` → `Aguardando Cliente` → `Resolvido (Convertido / Perdido / Expirado)` → `Fechado` | Roda em `Novo` e `Aberto`. **Pausa** em `Aguardando Cliente`. |
| **Pedido** | `Novo (Aguardando faturamento)` → `Aberto (Em atendimento)` → `Aguardando Pagamento/Cliente` → `Em Separação / Rota` → `Resolvido (Concluído)` | **Prioridade alta** enquanto estiver em `Novo` ou `Aberto`. Pausa em `Aguardando Pagamento/Cliente`. |
| **Status de Pedido** | `Aberto` → `Resolvido` | Curto. Pode ser resolvido em segundos via integração. |
| **Reclamação / Garantia** | `Novo` → `Aberto (Em análise)` → `Aguardando Cliente (foto/peça)` → `Aguardando Fornecedor/Interno` → `Resolvido` | **Pausa** quando aguarda peça/foto do cliente ou laudo do fabricante. |
| **Ajuda** | `Novo` → `Aberto` → `Aguardando Cliente` → `Resolvido` | SLA padrão. |

---

## 4. Regras de Ouro

1. **Diferencie `Fechado` de `Resolvido`:**
   Quando um orçamento é convertido em pedido, ele é encerrado como `Resolvido (Convertido)` e travado como **`Fechado` (somente leitura)** (`isLocked: true`). Se o cliente enviar nova mensagem logo depois (ex.: *"pode acrescentar mais um filtro?"*), a mensagem é redirecionada automaticamente para a **nova chamada de Pedido** (`convertedToChatId`), sem reabrir o orçamento antigo.
2. **Mantenha o contexto da Placa / Cliente:**
   Toda chamada nascida de outra guarda `originChatId` (`origem_id` / `orcamento_id`), `originQuoteNumber` e `linkedOrderCode`, além de herdar `vehicleId`, `vehicleLabel`, `customerName`, `customerPhone` e `companyName`.
3. **Regra de Retorno do Cliente:**
   Se um atendimento está em **`Aguardando Cliente`** e o cliente responde (ex.: *"faz mais barato?"* ou *"só tem dessa marca?"*), o status volta automaticamente para **`Aberto` (`em_atendimento`)**, retomando o relógio de SLA e mantendo o mesmo vendedor (`assignedAttendant`).
4. **Não misture Reclamação com Pedido:**
   Se um cliente quiser reclamar de uma peça errada ou com defeito após a entrega, o pedido permanece como **`Resolvido / Entregue`** e uma nova chamada no fluxo **`Reclamação / Garantia`** é aberta vinculada àquele pedido (`originChatId` e `linkedOrderCode`).

---

## 5. Mapeamento Técnico

- **Tipos compartilhados:** `src/types/chat.ts` (`ChatCategory`, `ChatStatus`, `ResolutionReason`, `FlowPriority`, campos de vínculo e SLA em `ChatConversation`).
- **Matriz central:** `src/services/flowMatrix.ts` (prioridade, rótulos de status, regras de pausa de SLA).
- **Endpoints no servidor (`server.ts`):**
  - `POST /api/chats/:chatId/messages` — aplica redirecionamento automático quando `isLocked && convertedToChatId` e retorno automático de `aguardando_cliente` → `em_atendimento`.
  - `POST /api/chats/:chatId/convert-to-order` — trava o orçamento como `fechado`/`convertido` e cria a nova chamada `fechar_pedido` no topo da fila.
  - `POST /api/chats/:chatId/open-complaint` — mantém o pedido intacto e abre nova chamada `reclamacao` vinculada.
  - `POST /api/chats/:chatId/resolve` — encerra com motivo (`convertido`, `perdido`, `expirado`, `concluido`).
- **Painel do atendente:** `src/components/AttendantDashboard.tsx` (ordenação por prioridade, badges de SLA/origem, banner de somente leitura e ações de conversão/reclamação).
