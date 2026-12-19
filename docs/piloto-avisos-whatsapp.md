# Astart: piloto de avisos de tarefa por WhatsApp

Este PR não ativa nem agenda envios. O e-mail existente continua igual. A primeira ativação real requer aceite da colaboradora e confirmação do cadastro oficial do número de envio final 4550. O 4550 é o número comercial ativo no app. Usar somente Coexistência oficial já confirmada ou validar esse fluxo antes de qualquer ativação. Não migrar, excluir, desregistrar, desconectar o app nem importar histórico de conversas.

## Modelo no WhatsApp Manager

Sugestão de categoria: utilidade, a confirmar na aprovação da Meta. Nome: astart_nova_tarefa. Idioma: português (Brasil).

> Nova tarefa na Astart: {{1}}. Prazo: {{2}}.

Botão de URL dinâmica **Abrir tarefa**: `https://app.astartstudio.com.br/tarefas?tarefa={{1}}`.
Exemplos fictícios: “Preparar carrossel”, “21/12/2026”, sufixo `aabbccdd-0000-4000-8000-000000000001`. Usar apenas modelo efetivamente aprovado. O link exige login e só abre cartões retornados ao usuário pelo quadro autorizado, sem ampliar acesso.

## Ativação separada

1. Confirmar no WhatsApp Manager que o Phone Number ID pertence ao 4550, que o token do sistema pode ler esse número e enviar pelo mesmo ativo, e que o modelo está aprovado. Confirmar consentimento da Raquel, telefone e vínculo com exatamente um perfil ativo. Não colocar credenciais no Git ou em chat.
2. Em Supabase Edge Functions → Secrets, cadastrar:
   - **Name** `WHATSAPP_TAREFAS_TICK_SECRET`; **Value** segredo aleatório exclusivo, também salvo no Vault como `whatsapp_tarefas_tick_secret`.
   - **Name** `WHATSAPP_TAREFAS_PERFIL_ID`; **Value** UUID verificado do perfil da Raquel.
   - **Name** `WHATSAPP_TAREFAS_DESTINO`; **Value** WhatsApp consentido da Raquel em E.164, só dígitos.
   - **Name** `WHATSAPP_TAREFAS_REMETENTE`; **Value** número completo de envio, final 4550, só dígitos.
   - **Name** `WHATSAPP_TAREFAS_PHONE_ID`; **Value** Phone Number ID do mesmo número.
   - **Name** `WHATSAPP_TAREFAS_MODELO`; **Value** nome aprovado do modelo.
   - **Name** `WHATSAPP_TAREFAS_GRAPH_VERSAO`; **Value** versão suportada pela configuração da Meta, no formato `vN.0`.
   - **Name** `WHATSAPP_TAREFAS_TOKEN`; **Value** token autorizado.
   - **Name** `WHATSAPP_TAREFAS_ATIVADO_EM`; **Value** instante UTC de início do piloto, em ISO 8601 com Z.
   - **Name** `WHATSAPP_TAREFAS_MODO`; **Value** deixar desligado (ausente) até autorizar o teste real.
3. Depois de validar o deploy e obter autorização de envio, cadastrar uma URL HTTPS para a função autorizada no Vault como `whatsapp_tarefas_url`. Agendar novo job independente, por minuto, com o SQL abaixo. Só então colocar modo `piloto`, com instante de ativação atualizado para não enfileirar tarefas anteriores.
4. Criar uma tarefa fictícia só após a ativação; conferir o botão no aparelho da destinatária e confirmar a entrega com ela. `aceito` no banco significa que a API devolveu um identificador, não que chegou ao aparelho. `reservado` antigo, `incerto` ou `rejeitado` não dispara de novo automaticamente; investigar antes de qualquer reenvio.

```sql
select cron.schedule('avisar-tarefa-whatsapp', '* * * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'whatsapp_tarefas_url'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-tick-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'whatsapp_tarefas_tick_secret')),
    body := '{}'::jsonb
  );
$job$);
```

Para pausar, tirar o modo `piloto` e desagendar somente `avisar-tarefa-whatsapp`. Não alterar `avisar-tarefa`. Só entram tarefas novas atribuídas à pessoa configurada; nenhuma retroativa ou menção; após 15 minutos o aviso deixa de ser elegível. Não há envio a grupos ou a clientes.
