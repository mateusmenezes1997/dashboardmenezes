# WhatsApp Business Platform — Gestão Menezes

A automação do Pipeline usa exclusivamente a API oficial do WhatsApp Business Platform (Cloud API).

## Variáveis necessárias no Cloudflare Worker

Cadastre como secrets/variables no Worker `dashboardmenezes`:

- `WHATSAPP_ACCESS_TOKEN` — token permanente/system user da Meta
- `WHATSAPP_PHONE_NUMBER_ID` — ID do número do WhatsApp Business
- `WHATSAPP_VERIFY_TOKEN` — token escolhido por você para validar o webhook
- `WHATSAPP_APP_SECRET` — App Secret do app Meta
- `WHATSAPP_DEFAULT_TEMPLATE` — nome do template aprovado para a primeira mensagem
- `WHATSAPP_DEFAULT_TEMPLATE_LANG` — opcional; padrão `pt_BR`
- `WHATSAPP_AUTOMATION_BATCH` — opcional; padrão 5 e máximo 10 por ciclo

Nunca salve os valores secretos neste repositório.

## Webhook

URL:
`https://dashboardmenezes.mateusademicon7.workers.dev/api/whatsapp/webhook`

Use o mesmo valor de `WHATSAPP_VERIFY_TOKEN` na configuração do webhook da Meta.
Assine o campo `messages`.

O Worker valida a assinatura `x-hub-signature-256` com `WHATSAPP_APP_SECRET`.

## Template recomendado

Crie e aprove na Meta um template estático, sem variáveis, por exemplo:

Nome: `prospeccao_gestao_menezes_v1`
Idioma: Português (Brasil)

Texto sugerido:
`Olá! Aqui é o Mateus Menezes, da Ademicon. Você autorizou receber informações pelo WhatsApp. Tenho uma oportunidade de planejamento que pode fazer sentido para você. Posso te explicar de forma rápida por aqui? Se não quiser receber mensagens, responda SAIR.`

Depois da aprovação, use exatamente o nome do template em `WHATSAPP_DEFAULT_TEMPLATE`.

## Como funciona no CRM

1. Abra o lead no Pipeline.
2. Marque “Este lead autorizou contato pelo WhatsApp”.
3. Registre a origem do consentimento.
4. Marque “Incluir na fila automática”.
5. O Worker processa a fila a cada 5 minutos, em lotes pequenos.
6. A primeira mensagem usa o template aprovado.
7. Após envio, o lead avança de Novo Lead para Contato feito.
8. Respostas recebidas pelo webhook entram no histórico e atualizam o status.
9. “SAIR”, “PARAR”, “STOP”, “CANCELAR”, “REMOVER” e equivalentes desativam a automação.
10. O CRM permite envio manual pela API apenas para contatos com autorização ativa.

## Segurança comercial

- Um lead recebe no máximo uma primeira mensagem automática por entrada na fila.
- Falhas não ficam repetindo automaticamente; o gestor pode revisar e reenviar manualmente.
- O CRM não envia automaticamente para leads sem opt-in.
- Opt-out desliga a fila do contato.
- O status da integração aparece no topo do Pipeline.
