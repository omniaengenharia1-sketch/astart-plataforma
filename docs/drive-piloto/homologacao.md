# Homologação da Astart — Drive privado

Estado inicial: nenhuma galeria existente é reclassificada. A migração não copia nem apaga arquivos e inicia com `novas_galerias=false`. O botão de conexão é da Direção e só é exibido com `VITE_GALERIA_DRIVE_OAUTH=1`. Vídeos mantêm a rota anterior; fotos elegíveis aceitam até 30 MiB nesta implementação.

## Teste local sem serviços reais
1. `npm ci --prefix plataforma`.
2. `npm --prefix plataforma run build`.
3. `node --test scripts/galeria-drive-*.test.mjs plataforma/galeria-pacote.test.mjs plataforma/src/dados/galeria-previa-drive.test.mjs`. O teste de integração chama as rotas reais com Google e Supabase simulados: abre a galeria, confere a URL da prévia, compara os bytes do original e do ZIP, testa download desligado e link revogado.
4. Em banco descartável, executar o fixture, a migração `*_galeria_drive_privado.sql` e depois `drive-galeria-test.sql`, `drive-galeria-oauth-test.sql` e `drive-galeria-fluxo-test.sql`. **Nunca executar fixture ou testes em produção.**

## Validação antes de ligar em produção
1. Confirmar acesso a Google Auth Platform → Audience no projeto do piloto e inspecionar o status real. Um projeto External/Testing não é apto para produção. Se for alterar o status, verificar o conjunto completo de escopos, o domínio e os demais usos do projeto antes de publicar o app OAuth.
2. Configurar ambiente de homologação isolado, mesma origem cadastrada no Google Auth Platform e callback `/google-drive/retorno`; configurar os segredos de `autorizar-drive.md` e `DRIVE_MEDIA_SIGNING_KEY` (32 bytes aleatórios em base64url, exclusiva). Não habilitar variáveis com segredos no build do site. Preferir conta/pasta de teste para gravações que não sejam a prova autorizada explicitamente.
3. Inspecionar permissão efetiva da pasta principal, vinculá-la pelo Picker com escopo `drive.file`, autorizar no app com a sessão de Direção e conferir que a gravação da autorização não altera o destino de galerias. Conferir a renovação com a credencial final em operação de teste; não reutilizar o token temporário do piloto.
4. Apenas em homologação, ativar o flag e seguir `aceite-entrega.md` com dois arquivos fictícios e um legado. Conferir o fluxo pelo link sem login, pelo menos num desktop e num celular, upload de 30 MiB, duração do ZIP e recuperação de falhas; revisar o processamento de grandes lotes em conexão lenta, em especial a validade de 15 min dos bilhetes.
5. Definir a política de retenção antes de ativar. O diário privado guarda referência de transferências incompletas e de itens removidos; a remoção no álbum corta o acesso pela Astart, mas ainda não joga o original na lixeira do Drive. Nenhum descarte remoto é automático.
6. Só após essas verificações: publicar funções/migração/sites, conferir dependências e origens, ligar apenas para criação de novas galerias, com possibilidade de parar inscrições futuras. Não desinstalar funções ou derrubar tabelas se já houver originais no Drive.
7. Mistura Boa é a única galeria anterior que pode entrar no escopo. Exige manifesto separado, cópia com comparação de hash, mesmo link e autorização de acesso preservados e validação antes de qualquer troca de ponteiro. Não apagar os originais anteriores.
