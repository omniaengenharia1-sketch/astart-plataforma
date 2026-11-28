# O lead do anúncio cai sozinho no comercial

> "Eu queria conectar o CRM do sistema nas campanhas do Meta e do Google. Tipo
> assim, aí chega um lead pra mim no WhatsApp, daí ele vai direto pro sistema,
> o sistema registra esse lead."

São **três portas diferentes**, e elas não custam o mesmo. Esta página é sobre
a primeira, que é a única que não depende de aprovação de ninguém.

| Porta | O que entrega | O que custa |
|---|---|---|
| **Formulário de anúncio do Google** (feito — 0092) | quem preenche o formulário do anúncio cai no funil em segundos | nada: só colar um endereço e uma chave no painel do Google |
| Formulário instantâneo do Meta | idem, no Instagram e no Facebook | App Review da Meta na permissão `leads_retrieval` |
| WhatsApp Cloud API (Coexistence) | a conversa do WhatsApp vira lead sozinha | Tech Provider + App Review em duas permissões; ver `homologacao-meta.md`, Fase 2 |

---

## O que ligar, passo a passo

### 1. Escolher uma chave e guardá-la no cofre

A chave é só um texto comprido que o Google vai mandar junto com cada lead,
para a plataforma saber que o lead veio mesmo dele. **Ela não passa por e-mail,
nem por conversa, nem por este arquivo.**

No Supabase, em **SQL Editor**, rode uma vez — trocando `<CHAVE>` por um texto
longo e aleatório que só você veja (umas 40 letras e números; pode ser o que o
gerenciador de senhas sugerir):

```sql
select vault.create_secret('<CHAVE>', 'lead_google_key');
```

Guarde a mesma chave no gerenciador de senhas: você vai colá-la no Google no
passo 3, e **ela não dá para ser lida de volta** depois.

Para conferir depois que está lá (isto mostra só o nome, nunca o valor):

```sql
select name, created_at from vault.secrets where name = 'lead_google_key';
```

### 2. O endereço do webhook

```
https://tcgffzkvhyrvttshyhty.supabase.co/functions/v1/lead-google
```

A function sobe sozinha quando o código vai para o `main` — a esteira
`funcoes.yml` publica. Ela está na lista `SEM_JWT` de propósito: quem chama é o
Google, que não tem conta aqui. Quem autoriza é a chave do passo 1.

### 3. No painel do Google Ads

No **formulário de lead** do anúncio (em "Recursos" → "Formulário de lead", ou
dentro da própria campanha, dependendo do tipo):

1. abra **"Fornecer dados de lead"** / "Webhook de integração";
2. **URL do webhook**: o endereço do passo 2;
3. **Chave**: a mesma chave do passo 1, colada exatamente igual;
4. clique em **"Enviar dados de teste"**.

O teste tem de responder com sucesso. Se responder erro, veja a tabela de
respostas no fim desta página — cada uma diz o que está faltando.

### 4. Conferir

Abra **Comercial** na plataforma. Logo acima do botão "+ Novo lead" aparece o
bloco **"chegou do anúncio"**, com as últimas chegadas.

O envio de teste aparece ali com a nota *"envio de teste do painel — de
propósito não virou lead"*.

> **Um aviso honesto.** A documentação do Google diz que o envio de teste vem
> marcado com `is_test`, mas **não garante** que o botão "Enviar dados de teste"
> preenche esse campo. Se o teste chegar sem a marca, ele vira um cartão com
> nome de mentira ("Test Lead") no funil. É só apagar o cartão: o registro de
> que o teste chegou continua no bloco "chegou do anúncio", porque é assim que
> a tabela foi feita.

---

## O bloco "chegou do anúncio", e para que ele serve

Ele não é o funil. O lead já cai no funil sozinho — o bloco existe para
responder **uma pergunta que, sem ele, não tem resposta**:

> "O Google está mandando lead e não está aparecendo no funil, ou não está
> mandando?"

Três linhas possíveis:

| O que você vê | O que aconteceu | O que fazer |
|---|---|---|
| o nome da pessoa | chegou e virou cartão no funil | nada, está certo |
| *envio de teste do painel* | o Google mandou o teste; de propósito não virou lead | nada |
| **não entrou no funil** + o motivo | chegou e a plataforma não conseguiu criar o cartão | me avisar com o motivo que está escrito — o lead **não se perdeu**, está guardado |

Essa terceira linha é a razão de a tabela `leads_recebidos` existir. Ela guarda
a **carga crua** de tudo que chega, antes de virar lead. Se um dia o Google
mudar um campo e o nosso código não souber lê-lo, o lead fica guardado com o
erro escrito, em vez de desaparecer. Lead perdido é dinheiro perdido, e um lead
que sumiu não reclama.

---

## O que o lead traz, e por que isso importa

Além de nome, telefone, e-mail e empresa, cada lead guarda:

- **campanha** (`campanha_id`)
- **formulário** (`formulario_id`)
- **anúncio** (`anuncio_id` — o criativo, ou o grupo quando não vier o criativo)
- **clique** (`clique_id`, o `gclid` do Google)

Isso não é enfeite. Sem esses quatro campos, daqui a três meses a pergunta
*"qual anúncio me trouxe cliente que fechou"* não tem resposta — e é essa
pergunta que decide onde pôr dinheiro no mês seguinte. O `gclid` em especial
**não dá para guardar depois**: ou ele entra na hora em que o lead chega, ou
está perdido.

---

## As respostas da function, e o motivo de cada uma

A documentação do Google é explícita: **200** = recebido, não reenvia; **4XX** =
não reenvia; **5XX** = reenvia. Então a escolha de cada resposta decide se um
lead se perde.

| Resposta | Quando | Por quê |
|---|---|---|
| `200` | lead aceito, lead repetido, ou lead que chegou e falhou ao virar cartão | nos três casos o registro está guardado. Mandar o Google reenviar bateria no mesmo problema até ele desistir — e aí o lead sumiria sem rastro |
| `400` "Corpo não é JSON" | o corpo não é JSON válido | reenviar o mesmo corpo daria no mesmo |
| `400` "Lead sem `lead_id`" | o Google não mandou o id | sem o id, cada reenvio criaria um cartão novo |
| `401` "Lead não autenticado" | a chave do corpo não bate com a do cofre | **a chave do passo 1 está diferente da do passo 3** |
| `500` "Falta `lead_google_key` no Vault" | o passo 1 não foi feito | o Google reenvia, e o lead não se perde enquanto você cadastra |
| `500` com mensagem do banco | problema nosso, passageiro | o Google reenvia, que é o certo |

A chave é comparada em **tempo constante**. Comparar segredo com `===` vaza por
quanto tempo a comparação demora e por onde ela começa a divergir — adivinhar
byte a byte é ataque conhecido, não teoria.

## O mesmo lead chegando duas vezes

O Google escreve, com estas palavras, que *"a single lead is not guaranteed to
be delivered exactly once"*. Duplicata não é hipótese, é o caso normal.

Quem resolve é o banco: `leads_recebidos (origem, externo_id)` é único, e o
reenvio vira no-op dentro da mesma transação. Sem isso, a pessoa receberia duas
mensagens de boas-vindas e o funil mentiria o número de leads do mês.

---

## O que ainda não está ligado

- **Meta Lead Ads** — mesmo desenho, mas precisa de App Review na permissão
  `leads_retrieval`. A tabela já aceita `origem = 'meta'`.
- **WhatsApp** — a conversa que começa pelo anúncio (*click-to-WhatsApp*) traz
  o id do anúncio no campo `referral`, então dá para fechar o círculo. Mas
  depende da Coexistence, que está descrita na Fase 2 do `homologacao-meta.md`.
- **Devolver a venda ao Google** — com o `gclid` guardado, no dia em que o lead
  fechar dá para dizer ao Google qual clique deu venda, e ele passa a otimizar
  por venda em vez de por lead. É a continuação natural, e ainda não está feita.
