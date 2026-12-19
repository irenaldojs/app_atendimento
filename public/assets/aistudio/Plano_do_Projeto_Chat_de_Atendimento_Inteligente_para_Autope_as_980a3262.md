# Plano do Projeto: Chat de Atendimento Inteligente para Autopeças

Versão 0.2 – base para iniciar o projeto

## 1. Visão geral

Um chat privado de atendimento, em formato PWA, que o cliente acessa por um link divulgado nas redes sociais ou enviado pelo WhatsApp da empresa. O chat combina um bot de pré-atendimento com atendentes humanos, organiza as conversas em um dashboard por filial e leva o cliente do pedido de orçamento até o pagamento (Pix ou cartão), tudo dentro do nosso próprio canal.

**Princípios**

- **Canal próprio**: tudo o que for possível acontece no nosso chat privado, não no WhatsApp. A API oficial do WhatsApp fica só para avisos pontuais (acompanhamento de pedido e link de pagamento).
- **Orçamento é feito por humano**: o cliente nunca consulta a nossa tabela de preços. Ele pede por texto, foto ou áudio e um atendente responde.
- **O chat não acessa o ERP**: o ERP nativo continua separado. O orçamento montado lá é exportado como texto e formatado para o chat.
- **Pedido nasce no PDV local**: o chat só carrega o código do pedido e cuida do pagamento.
- **Alta simultaneidade**: backend em Rust para atender muitos clientes ao mesmo tempo.

**Fora do escopo da v1**: integração automática com o ERP, catálogo ou consulta de estoque pelo cliente, consulta de placa em API paga (a placa é só guardada), app nativo (o PWA cobre).

## 2. Perfis de usuário

| Perfil | Acesso | Características |
| --- | --- | --- |
| Anônimo | Sem login, via link | Atendimento rápido; informa nome e telefone para retorno; sem histórico persistente (ligado a um token de sessão) |
| B2C | Login | Garagem de veículos, histórico de orçamentos e pedidos, bot de preparação |
| B2B | Login | Oficinas, autocenters e empresas; vários veículos, histórico de orçamentos por veículo, prioridade de atendimento, vários usuários por empresa |
| Atendente | Login interno | Fila de chats da sua filial, respostas rápidas, envio de orçamento e de link de pagamento |
| Supervisor/Admin | Login interno | Dashboard geral ou por filial, regras de prioridade e de região, relatórios, equipe e bot |

## 3. Fluxo principal do cliente

1. O cliente toca no link (rede social ou WhatsApp) e abre o PWA.
2. Escolhe **entrar** ou **continuar sem login**.
3. O menu inicial de múltipla escolha aparece: **Orçamento**, **Pedido**, **Cancelar**, **Informações**.
4. O bot conduz o fluxo escolhido e coleta os dados necessários.
5. O chat é encaminhado ao atendente da filial responsável, já com o resumo pronto.
6. O atendente monta o orçamento no ERP, exporta como texto e envia formatado no chat.
7. O cliente aprova; o pedido é feito no PDV local e um link de pagamento com o código do pedido é enviado ao cliente.
8. O cliente paga no chat (ou na função de pagamento do app) e recebe a confirmação.

### 3.1 B2C – bot de preparação

- Pergunta se o orçamento é para um veículo salvo, um novo veículo ou “sem veículo”.
- **Novo veículo**: o cliente informa a placa e complementa os dados (marca, modelo, ano, motorização, versão, chassi/VIN, observações). O sistema guarda a placa e os dados informados; não há consulta automática de placa na v1.
- **Sem veículo**: o cliente descreve a peça e, se quiser, marca/modelo/ano. O bot avisa que a compatibilidade será confirmada pelo atendente.
- Recebe a solicitação em **texto, foto ou áudio** (peça quebrada, etiqueta da peça, documento do veículo).
- Gera um **resumo estruturado** para o atendente (veículo, peças pedidas, urgência, observações) e encaminha a um humano.

### 3.2 B2B – oficinas, autocenters e empresas

- Mesma experiência de conversa, com atalhos para quem faz muitos orçamentos.
- **Histórico de orçamentos por veículo**: cada veículo (placa) tem sua linha do tempo de orçamentos, pedidos e pagamentos.
- Pedido de **orçamento em lote** (várias peças e vários veículos na mesma conversa) e opção de repetir um orçamento anterior.
- **Prioridade de atendimento** maior na fila (ver seção 7).
- Contas com **vários usuários** (dono, mecânico, comprador).

### 3.3 Menu de múltipla escolha

| Opção | O que acontece |
| --- | --- |
| Orçamento | Bot coleta veículo (opcional) e peças por texto, foto ou áudio; um humano responde com o orçamento formatado |
| Pedido | O cliente informa ou escolhe o código do pedido; vê o orçamento aprovado, o status do pagamento e as mensagens do atendente; pode pagar por aqui |
| Cancelar | Seleciona o pedido ou orçamento, informa o motivo; o atendente aplica as regras de cancelamento e estorno |
| Informações | Horário, endereço da filial, formas de pagamento, entrega, garantia, troca e FAQ; fallback para humano |

## 4. Orçamento, pedido e pagamento

### 4.1 Orçamento (ERP → chat por texto)

- O atendente monta o orçamento no ERP e exporta em texto.
- O atendente cola o texto no chat e o sistema o transforma em um **cartão de orçamento** (itens, quantidades, valores, total, validade, observações).
- Cada orçamento tem um número no chat, o número do ERP (campo opcional) e fica ligado à conversa, ao cliente e, se houver, ao veículo.
- O cliente responde com botões: **Aprovar**, **Pedir alteração**, **Recusar**.
- Não há integração automática com o ERP na v1; o formato de texto exportado precisa ser definido para o sistema interpretar os itens (ver pontos em aberto).

### 4.2 Pedido e link de pagamento

- O pedido é feito no **PDV local**. O código do pedido gera um **link de pagamento** vinculado a ele.
- Na v1 o atendente gera o link no dashboard informando o código do pedido, o valor e a filial. Em uma fase posterior o PDV pode chamar uma API do chat para gerar o link sozinho.
- O link chega ao cliente no chat e, se ele permitir, por Web Push. A API oficial do WhatsApp pode reenviar o link e avisos de acompanhamento.
- O link tem validade, é de uso único por pagamento e fica ligado ao código do pedido.

### 4.3 Pagamento

- Métodos: **Pix** (QR code e copia-e-cola) e **cartão** (crédito e débito).
- Pagamento por um **gateway de pagamento** com tela de cartão hospedada por ele: o nosso sistema nunca recebe nem guarda número de cartão, o que reduz o escopo de PCI.
- O gateway avisa a confirmação por **webhook**; o chat atualiza o status (aguardando, pago, falhou, expirado, estornado) e mostra o comprovante ao cliente.
- Estorno e cancelamento passam pelo atendente e pelo gateway; tudo fica registrado.
- A escolha do gateway fica em aberto (ver seção 13).

## 5. Dashboard de atendimento

- **Filtro por filial**: o app é centralizado, mas cada filial vê e atende os seus chats. O supervisor vê tudo ou escolhe uma filial.
- **Atribuição por região** (opcional e configurável): o cliente é direcionado à filial por região (escolha dele, CEP ou regra do supervisor). Quando a regra não se aplica, o chat vai para uma fila geral.
- **Fila de chats** por categoria (Orçamento, Pedido, Cancelamento, Informações), prioridade (B2B, B2C, anônimo), status (bot, aguardando, em atendimento, aguardando pagamento, resolvido) e tempo de espera.
- Painel lateral do cliente: dados, veículos, histórico, observações internas.
- Transferência entre atendentes e entre filiais, notas internas, etiquetas e respostas rápidas.
- Ações do atendente: colar orçamento, gerar link de pagamento, reenviar link, marcar pedido como cancelado.
- Indicadores: tempo de primeira resposta, tempo de resolução, conversão orçamento → pedido pago, volume por categoria e por filial, carga por atendente.

## 6. Arquitetura sugerida

### 6.1 Backend (Rust)

- **Linguagem/framework**: Rust com **Axum** (sobre Tokio), maduro e com suporte nativo a WebSocket.
- **Tempo real**: WebSocket para o chat; fallback para SSE/long-polling se necessário.
- **Banco de dados**: PostgreSQL com **SQLx**. Índices para busca por placa, telefone, CPF/CNPJ e código do pedido.
- **Cache, presença e filas**: Redis (presença online, rate limit, fila de prioridade, pub/sub entre instâncias).
- **Arquivos**: armazenamento compatível com S3 para fotos e áudios, com URLs assinadas.
- **Autenticação**: JWT de curta duração + refresh token; sessão anônima por token; login por telefone com código (OTP) e/ou e-mail e senha; convite de usuários por empresa no B2B.
- **Módulos**: `auth`, `chat` (conexões e mensagens), `bot` (máquina de estados), `veiculos` (garagem), `orcamentos` (importação do texto do ERP), `pedidos`, `pagamentos` (gateway e webhooks), `fila` (prioridade e roteamento por filial), `notificacoes`, `integracoes` (gateway, WhatsApp oficial, provedor de placa no futuro), `admin`.
- **Provedor de placa como interface**: um contrato `ProvedorPlaca` com implementação “manual” na v1, para plugar uma API paga depois sem mexer no resto.
- **Escala**: aplicação sem estado, várias instâncias atrás de um balanceador, Redis pub/sub para distribuir mensagens.

### 6.2 Frontend

**Recomendação: React + Vite + TypeScript**, e não HTML vanilla puro.

- O chat e o dashboard têm muito estado compartilhado (conversas, mensagens em tempo real, filas, presença). Em vanilla isso vira uma biblioteca caseira difícil de manter.
- O desempenho de React com listas virtualizadas é suficiente para o caso.
- Alternativa mais leve, se o tamanho do bundle for prioridade máxima: **Preact** (mesma API do React) ou **Svelte**.
- O PWA do cliente e o dashboard dos atendentes podem ser dois aplicativos no mesmo repositório, compartilhando tipos e componentes.
- **PWA**: Service Worker (cache do app shell e histórico offline), manifest instalável e **Web Push** para avisar respostas e pagamentos.
- **Gravação de áudio** pelo navegador (MediaRecorder) e envio de fotos com compressão no cliente.

### 6.3 Infraestrutura

- Docker + docker-compose no início; CI com testes e lint; ambientes de homologação e produção.
- Observabilidade desde o começo: logs estruturados (`tracing`), métricas (Prometheus/Grafana) e alertas.
- Testes de carga (k6 ou similar) para validar a meta de simultaneidade antes do lançamento.

## 7. Prioridade e roteamento da fila

Pontuação por chat, recalculada continuamente:

- **Peso base por tipo**: B2B > B2C logado > anônimo.
- **Envelhecimento**: o peso aumenta com o tempo de espera, para ninguém ficar esquecido (inclusive anônimos).
- **Urgência e andamento**: pedido já aprovado, pagamento pendente, veículo parado na oficina.
- **Roteamento**: primeiro por filial/região, depois por especialidade (linha leve, pesados, elétrica, lataria) e carga do atendente.
- Regras configuráveis pelo supervisor, sem mexer em código.

## 8. Modelo de dados (resumo)

- **Cliente**: id, tipo (anônimo/B2C/B2B), nome, telefone, e-mail, **CPF (opcional)**, canal de origem, aceite de LGPD.
- **Empresa (B2B)**: id, razão social, nome fantasia, **CNPJ (opcional)**, usuários, nível de prioridade.
- **Filial**: id, nome, região/CEP atendidos, horário de atendimento, atendentes.
- **Veículo**: placa, marca, modelo, ano, motorização, chassi/VIN, observações; ligado a cliente ou empresa.
- **Conversa**: cliente, filial, categoria, status, prioridade, atendente, origem (link/campanha), timestamps.
- **Mensagem**: conversa, autor (cliente/bot/atendente/sistema), tipo (texto, imagem, áudio, opções, orçamento, pagamento), conteúdo, status de leitura.
- **Orçamento**: número, número no ERP (opcional), conversa, veículo (opcional), texto original exportado, itens interpretados, total, validade, status.
- **Pedido**: código do pedido (do PDV), orçamento de origem, filial, valor, status.
- **Pagamento**: pedido, link, método (Pix/cartão), status, id no gateway, datas, estorno.

CPF e CNPJ são opcionais, mas quando informados ficam protegidos (criptografia em repouso, acesso restrito e registro de auditoria).

## 9. Sugestões de features que faltam

**Essenciais (v1)**

1. **LGPD**: consentimento no primeiro acesso, política de privacidade, retenção definida e exclusão sob pedido (CPF, CNPJ, placa e fotos são dados pessoais).
2. **Anexos**: fotos, áudios e documentos no chat, com limite de tamanho e validação do tipo de arquivo.
3. **Transferência para humano** a qualquer momento, com o resumo do bot anexado.
4. **Horário de atendimento por filial** e mensagem fora do expediente, com retorno quando abrir.
5. **Web Push** para respostas do atendente, orçamento pronto e pagamento confirmado.
6. **Rastreamento do link** (UTM e origem): Instagram, Facebook, WhatsApp, cartaz etc.
7. **Anti-spam no acesso anônimo**: limite de mensagens, captcha leve, bloqueio de abuso.
8. **Perfis, permissões e auditoria** de atendentes, supervisores e filiais.
9. **Segurança do link de pagamento**: expiração, uso único, conferência do valor no servidor e proteção contra reenvio de webhook (idempotência).
10. **Comprovante e recibo** do pagamento dentro do chat.

**Alto valor (v2)**

11. **PDV gera o link sozinho** por API (hoje o atendente informa o código do pedido).
12. **Status do pedido enviado pelo PDV/ERP** (separado, faturado, pronto para retirada) com notificação ao cliente.
13. **Avisos pela API oficial do WhatsApp** (modelos aprovados) só para link de pagamento e acompanhamento do pedido.
14. **Integração com API paga de placa**, usando a placa já guardada.
15. **Importação estruturada do orçamento** (JSON ou arquivo do ERP) no lugar do texto.
16. **Respostas rápidas e base de conhecimento** para atendentes e bot.
17. **Pesquisa de satisfação (CSAT/NPS)** ao encerrar.
18. **Pós-venda**: garantia, troca e devolução abertas a partir do pedido.
19. **Relatórios**: peças mais pedidas, motivos de cancelamento, horários de pico, conversão por filial e por origem do link.
20. **Entrega e retirada**: agendamento de retirada na filial e cálculo de frete.

**Inteligência (v3)**

21. **IA no pré-atendimento**: entender o texto livre (“pastilha de freio dianteira do Gol 2015”), extrair peça e veículo, transcrever áudio e resumir a conversa para o atendente.
22. **Leitura de foto**: placa, etiqueta ou código da peça e documento do veículo (OCR).
23. **Lembretes de manutenção** a partir do histórico do veículo, com consentimento.
24. **Campanhas segmentadas** para B2B e B2C, com consentimento.
25. **Cadastro B2B com aprovação** e condições comerciais por empresa.
26. **Outros canais** (Instagram, Messenger) alimentando a mesma fila, se forem viáveis.

## 10. Requisitos não funcionais

- **Desempenho**: meta inicial de 5.000 conexões simultâneas por instância, com latência de mensagem abaixo de 200 ms (a validar em teste de carga).
- **Disponibilidade**: reconexão automática do WebSocket, fila de mensagens pendentes e deduplicação por id de mensagem.
- **Segurança**: HTTPS, rate limit, validação de uploads, proteção contra XSS e CSRF, criptografia de dados sensíveis, backups, assinatura de webhooks.
- **Pagamentos**: nenhum dado de cartão trafega ou é guardado por nós.
- **LGPD**: consentimento, minimização de dados, retenção definida, exportação e exclusão sob pedido.
- **Mobile primeiro**: a maioria dos clientes virá de celular, pelo WhatsApp e redes sociais.

## 11. Roadmap sugerido

| Fase | Entrega | Resultado |
| --- | --- | --- |
| 0 | Definir fluxos do bot, formato do texto de orçamento exportado pelo ERP, regras de prioridade e de filial; escolher o gateway | Especificação aprovada |
| 1 – MVP | PWA com chat em tempo real, acesso anônimo e login B2C/B2B, menu de múltipla escolha, bot de coleta (texto, foto, áudio), dashboard por filial com fila, cartão de orçamento a partir de texto | Atendimento e orçamento funcionando em um grupo piloto |
| 2 | Link de pagamento ligado ao código do pedido (Pix e cartão), webhook, comprovante, Web Push | Do orçamento ao pagamento no chat |
| 3 | Garagem de veículos e histórico B2B completo, prioridade configurável, relatórios, avisos pela API oficial do WhatsApp | Diferenciação B2B/B2C completa |
| 4 | PDV gera o link por API, status do pedido vindo do PDV, API paga de placa, IA de pré-atendimento | Menos trabalho manual e atendimento inteligente |

## 12. Riscos

- **Dependência de trabalho manual no orçamento**: o atendente cola texto do ERP; o formato precisa ser estável para o sistema interpretar os itens.
- **Divergência entre chat e PDV**: sem integração, o código ou o valor do pedido podem ser digitados errado ao gerar o link; o link deve exibir o valor para conferência do atendente.
- **Canal fora do WhatsApp**: parte dos clientes prefere conversar no WhatsApp; o link precisa ser fácil de abrir e o app precisa avisar por Web Push e pela API oficial.
- **Acesso anônimo**: risco de abuso e de perder o histórico se o cliente trocar de aparelho.
- **Pagamentos**: chargebacks, Pix sem confirmação e links reutilizados; tratar com expiração, idempotência e conciliação.
- **Rust no backend**: exige familiaridade da equipe; avaliar curva de aprendizado e prazo.

## 13. Pontos em aberto

- Qual **gateway de pagamento** (taxas, Pix, cartão, link de pagamento, webhook e suporte a estorno).
- **Formato do texto de orçamento** exportado pelo ERP e quem o cola no chat.
- **Quem gera o link de pagamento** na v1: atendente no dashboard ou PDV por API.
- **Regra de região**: o cliente escolhe a filial, é detectada por CEP ou o supervisor distribui; e quando as filiais compartilham a fila.
- **Retenção** de conversas anônimas e de fotos e áudios.
- **Provedor da API de placa** para a fase 4 (custo por consulta e limites).
- Se o login será por telefone com código, e-mail e senha, ou os dois.
- Escolha final do frontend (React recomendado) depois de um protótipo.

## 14. Próximos passos

1. Validar este plano e fechar os pontos em aberto da seção 13.
2. Desenhar o fluxo de conversa do bot (B2C e B2B) em diagrama.
3. Definir o formato do texto de orçamento com a equipe do ERP.
4. Montar o protótipo de telas (cliente e dashboard por filial).
5. Criar o repositório com Axum, PostgreSQL e Redis e um chat WebSocket mínimo para validar a performance.
