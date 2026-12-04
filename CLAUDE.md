# Astart — Plataforma interna

Plataforma de operação da Astart Studio (agência de social media). Equipe e clientes
usam, cada lado com o seu acesso. Tudo em português, inclusive nomes de arquivos,
funções, colunas, testes e mensagens de commit. Leia `README.md` para o panorama e
`docs/decisoes.md` para o que a dona já decidiu — decisão de lá não se reabre.

## Onde as coisas estão

- `plataforma/` — front React + Vite + TypeScript + Tailwind. Build estático em `dist/`,
  publicado no Cloudflare Pages pela `site.yml`. Páginas em `src/paginas/`, dados em
  `src/dados/`, permissões em `src/permissao.ts`.
- `supabase/migrations/` — uma migration por módulo, numerada (`..._modulo_0093_...sql`).
  O próximo módulo é o número seguinte ao último arquivo da pasta. Toda tabela nasce
  com RLS. O cabeçalho da migration conta o problema real que a motivou, com a fala da
  dona quando houver — siga esse estilo.
- `supabase/functions/` — Edge Functions (Deno). `_shared/` tem o adaptador da Meta.
  Segredos vêm do Vault ou de `supabase secrets`, nunca do front nem de `.env` versionado.
- `supabase/tests/` — smoke tests SQL numerados (`NN_smoke_*.sql`), um por módulo, cada
  um assumindo banco limpo. `08_auditoria_rls.sql` varre o catálogo inteiro.
- `supabase/reversao/` — scripts de rollback, de propósito FORA de `migrations/`, porque
  a esteira aplica aquela pasta inteira no merge.
- `scripts/` — `aplicar-migrations.mjs` (o que a CI roda), `gerar-blocos.mjs`,
  `provar-canais.mjs`.
- `docs/` — arquitetura, decisões, homologação da Meta, UX.

## Como verificar (rode antes de commitar)

Postgres local para a suíte SQL (uma vez por sessão):

```bash
initdb -D /tmp/pgdata -A trust -U postgres
pg_ctl -D /tmp/pgdata -o "-k /tmp -p 5444" start
```

Depois:

```bash
PGHOST=/tmp PGPORT=5444 PGUSER=postgres supabase/tests/rodar.sh   # suíte SQL inteira
cd plataforma && npm run typecheck                                  # tsc -b --noEmit
cd plataforma && npm run roteiros        # TODOS os roteiros de tela (Playwright, headless)
cd plataforma && npm run acessibilidade && npm run contraste && npm run tipografia
cd supabase/functions && deno check */index.ts && deno test --allow-env
```

Durante o trabalho, rode só o teste do módulo (`psql ... -f supabase/tests/NN_*.sql`
num banco já migrado, ou `node plataforma/<roteiro>.mjs`). A suíte completa e os
roteiros todos rodam uma vez, no fim. Não existe `npm run lint`; typecheck mais os
medidores fazem esse papel.

Teste novo tem de morder: depois de passar, sabote a migration (desligue o RLS, tire o
`check`, troque a condição) e confirme que o teste cai. Teste que não cai na sabotagem
não entra.

## O que a esteira faz no merge na `main`

- `migrations.yml`: roda `rodar.sh` e, se verde, aplica as migrations em produção pela
  API de gerenciamento. Nada é aplicado à mão.
- `funcoes.yml`: `deno check`, `deno test`, publica todas as Edge Functions.
- `site.yml`: build do front e publica no Cloudflare Pages.

Logo: merge na `main` É deploy. Trabalhe na branch indicada pela sessão, não faça
merge nem push para a `main` sem o pedido explícito da dona, e não aplique nada em
produção por fora da esteira. Rotina nova (pg_cron, envio, publicação) nasce desligada
e em simulação; ligar é decisão da dona, documentada num `LEIAME.md` ao lado da function.

## Princípios que o código carrega

- Idempotência acima de tudo: publicar duas vezes na conta de um cliente é o pior bug.
- Sem espera dentro de uma invocação: Edge Function é tick stateless, pg_cron chama.
- Operação não alcança o dinheiro: `lancamentos` e tudo que deriva dele só para
  Direção, garantido por RLS e `usuario_financeiro()`, não só pela tela.
- Datas comerciais usam `hoje_br()`; o banco roda em UTC e `current_date` erra o dia
  das 21h à meia-noite em São Paulo.
- Pink só para marca e interação; cores de estado são separadas. Contraste mínimo 4,5:1.
- Mensagem de erro para a dona em português, dizendo o que aconteceu e o que fazer.

## Commits

Uma linha, em português, sem prefixo técnico quando for módulo: `0093: o video que nao
subiu, e a mensagem que nao explicava`. Ajuste fora de módulo descreve o efeito para quem
usa, não o arquivo mexido. Migration, teste e function do mesmo módulo vão num commit só.
