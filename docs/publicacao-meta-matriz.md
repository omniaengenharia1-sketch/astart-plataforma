# Recursos de publicação Meta — matriz de cobertura
Revisão: 29/12/2026. Referência principal: [IG User Media](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media), [Content Publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing), [Page Feed](https://developers.facebook.com/docs/graph-api/reference/page/feed/), [Page Videos](https://developers.facebook.com/docs/graph-api/reference/page/videos), [Video thumbnails](https://developers.facebook.com/docs/graph-api/reference/video/thumbnails/). Comparação de experiência: [mLabs: capa](https://ajuda.mlabs.com.br/pt-BR/articles/5299868-como-inserir-capa-de-video-nos-posts-agendados-pela-mlabs). Não há dependência da mLabs.

## Instagram
| Recurso | Foto | Carrossel | Reel | Story | Estado |
|---|---|---|---|---|---|
| Legenda, hashtags, agendamento, publicar agora | sim | sim | sim | mídia apenas | existente |
| Capa JPEG separada (não conta como mídia), prévia 9:16 e quadrada | — | — | sim | — | nesta prévia |
| Quadro de capa por timestamp | — | — | sim | — | nesta prévia |
| Mostrar também no feed | — | — | sim | — | nesta prévia |
| Nome do áudio original | — | — | sim | — | nesta prévia |
| Colaboração (até 3 perfis) | sim | sim | sim | — | nesta prévia; aceite do convidado |
| Localização (ID de localização) | sim | sim | sim | — | nesta prévia; busca amigável a validar |
| Marcações de pessoas | sim | por item | sim | sim, sem figurinha | nova para foto/Reel/Story; carrossel por item pendente |
| Texto alternativo | sim | por imagem | não | não | nova para foto; por item pendente |
| Produtos do catálogo | elegível | elegível | elegível | — | requer catálogo e permissões específicas |
| Parceria paga e patrocinadores | elegível | elegível | elegível | confirmar formato | mapeada; habilitação depende da integração |
| Reel de teste e estratégia de graduação | — | — | elegível | — | mapeado; validar conta/versão |
| Declaração de IA | conforme API | pai | conforme API | confirmar formato | mapeada; validar versão |
| Enquete na legenda / duração / incentivo a comentário | elegível | pai | elegível | não | documentados para Facebook Login; validar versão e conta. Nunca confundir com figurinha de Story |
| Vídeo em carrossel | — | sim | — | — | máquina de estados por filho implementada em revisão; validar produção antes de ligar |
| Música licenciada incorporada ao arquivo | — | — | sim | sim | existente |
| Música do catálogo, figurinha de link, enquete ou localização do Story | — | — | nativo conforme formato | nativo | API não publica essas figurinhas; fluxo assistido existente |

Não presumir que todos os clientes têm os mesmos acessos. Validar a versão em uso e as permissões com conta de teste antes de ligar cada capacidade. Não enviar convite, tag de produto ou parceria sem escolha explícita da equipe. Nada deve ser habilitado silenciosamente quando o recurso é opcional. Se a Meta recusar uma opção, mostrar o erro sem publicar versão diferente.

## Facebook (Página)
Foto e álbum de fotos já funcionam. Texto/link de feed, CTA, localização/tags quando suportados, vídeo, Reels, Stories de foto/vídeo e miniatura dependem de endpoints próprios. Não enviar parâmetros Instagram à Página. A capacidade não é comprovada até testar o protocolo de criação/processamento/publicação e a recuperação de timeout sem duplicar.
- Feed: /{page-id}/feed, texto/link/attached_media (confira requisitos de cada opção), inclusive o caminho sem mídia.
- Vídeos/Reels: endpoints distintos e upload retomável; thumbnail de vídeo por endpoint específico, não cover_url de Instagram.
- Stories: endpoints da Página distintos dos Stories do Instagram.
- Reels da Página: protótipo do protocolo em três fases atrás de `META_FB_REELS_HOMOLOGADO`, desligado também no catálogo de canais até homologação real. Não habilitar por configuração isolada.

## Requisitos de aceite para liberar a atualização completa
1. Capa armazenada separadamente no bucket privado, URL assinada somente na criação do container. Validação no banco, substituição/remoção segura.
2. Prévia em formatos distintos e escolha de quadro real; impedir agendar com opções não salvas. Persistência ao editar antes da publicação e trava de publicação em processamento.
3. Testar as combinações de modelo de acesso, tipo, escopo, versão. A interface deve oferecer somente ações homologadas na conta e explicar as bloqueadas.
4. Regras e tipos por mídia (carrossel misto requer estado por filho, tags por slide, capa sem segundo anexo). Publicações agendadas já existentes continuam com comportamento anterior.
5. Em teste, capturar o request externo com token fictício e confirmar as chaves por formato; teste com conta interna autorizada, sem publicar nos clientes. Validar RLS, horários, repetição de chamada, erros e rollback.
6. Publicação em produção só após revisão e validação. Não republicar posts anteriores e não usar APIs privadas.

### Estado constatado da conexão Astart
Em 29/12, o diagnóstico do sistema aceitou o token System User sem expiração. As chamadas confirmadas do worker usam Graph **v26.0**, enquanto a documentação atual contém v27.0. O token mostrou instagram_basic, instagram_content_publish, pages_read_engagement, pages_manage_posts, business_management e outros; NÃO mostrou catalog_management nem instagram_shopping_tag_products. Por isso, a marcação de produtos não deve ser oferecida como operacional sem revisar permissões e vínculo de catálogo. Não foi gerado ou rotacionado token e nenhum acesso foi ampliado. A homologação dos recursos condicionais deve usar uma conta própria explicitamente autorizada. Não foi feito deploy.

### Testes da prévia
Build de exemplo e typecheck passaram; roteiro do compositor existente e roteiro de capa nova passaram no Chromium local. Seis testes de mapeamento/adapter com fetch fictício passaram. A migração foi exercitada em Postgres embutido descartável com fixture mínima (oito verificações); a suíte SQL integral deve rodar com as migrations completas. O worker passou no Deno check com tipos locais equivalentes do SDK porque o registro JSR estava indisponível; confirmar a resolução original/CI na revisão. Não houve chamada externa de publicação nos testes.

### Revisão complementar (29/12)
Carrossel misto Instagram: estados de processamento por filho e verificação antes de criar o pai; até dez mídias. Facebook e ausência de destino explícito recusam vídeos. Cenário local de navegador confirmou vídeo + foto, contador, agendamento de exemplo e acessibilidade sem violação grave. O SQL foi exercitado em Postgres embutido com dados fictícios, inclusive mudança de destino e autorização; o worker passou no Deno check com o mapeamento local do SDK. O protocolo experimental de Reels da Página foi ensaiado com respostas simuladas e continua desligado; nenhuma conta real foi usada nos testes. O catálogo não é prioritário para a agência atualmente (clientela de serviços), sem autorização de teste ou habilitação real. Permanecem em revisão: recursos específicos por slide, descoberta de localização, novos formatos e opções Facebook, e recursos Instagram condicionados à versão/escopo/conta. A suíte integral de banco e uma homologação real controlada ainda são requisitos para produção.
