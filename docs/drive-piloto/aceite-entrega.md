# Critérios de aceite: galerias no Drive

Aprovar o uso em produção só após registrar evidência de todos os itens.
Não usar foto de cliente no teste inicial, nem usar o token temporário do piloto.

## Autorização durável
- Verificar e anotar o tipo de público e status de publicação da credencial OAuth usada no servidor, sem registrar valores secretos. External/Testing é apenas laboratório: o refresh token do escopo Drive expira em sete dias.
- Validar escopo restrito `drive.file`, conta da agência, pasta principal exata e acesso restrito. A conta do visitante não precisa ser Google.
- Com a credencial de produção autorizada, testar a renovação do access token após a expiração, sem novo consentimento; repetir acesso e ida e volta sintética na mesma pasta. Um teste unitário ou a primeira troca de código não vale como evidência. Um token limitado ou revogado deve desativar novas gravações sem corromper a galeria, e apontar para recuperação.
- Fonte: https://developers.google.com/identity/protocols/oauth2#expiration

## Entrega ao cliente
- Criar um único álbum fictício com duas seções: um retrato e uma paisagem novos e um item legado do Storage. Registrar o inventário por ID, seção, nome, tamanho e SHA-256 antes do download.
- Conferir grade leve sem carregar o original, e prévia em boa resolução na lupa dos dois formatos sem cortar/esticar. Usar derivada privada própria para a lupa na integração Drive, não caminho virtual do original; sem URL do Drive no navegador do cliente.
- Abrir o mesmo link sem sessão, baixar cada item e verificar bytes e nomes. Em Chrome/Edge, conferir ZIP: exatamente os nomes, contagens e hashes esperados nas duas seções. No modo um a um, testar disparo de todos os nomes e arquivo recebidos; a interface deve informar solicitação, não prometer gravação confirmada.
- Simular URL faltante e transferência recusada ou truncada em um item. O ZIP não pode ser confirmado, e lote sem URL não pode iniciar. Repetir com um favorito e a opção de baixar desligada; olhar não registra download.
- Rascunho da proteção do ZIP: `cd plataforma && node --test galeria-pacote.test.mjs`. Esse teste não substitui o fluxo com OAuth e armazenamento reais.

## Única inclusão antiga: Mistura Boa
Só após os testes acima, confirmar inequivocamente o álbum. Guardar manifesto e cópia anterior intocada; copiar bytes e validar hash e contagem antes de alterar referência. Conferir o mesmo link, seções, capa, favoritos, permissões, prévias e arquivos baixados. Não tocar nas demais galerias antigas.

Para ligar a proteção na interface, após conciliar este ramo com o `main` que já tem a correção de prévias, aplique `docs/drive-piloto/ligar-pacote.patch` a partir da raiz do repositório e rode o typecheck. O patch foi testado localmente sobre a versão de produção `cc64ce2` e fica fora da aplicação até a conciliação.

### Prévia ampliada: codificação local
`cd plataforma && node --test src/dados/galeria-previa-drive.test.mjs` verifica regras de tamanho, proporção, formato e falha com canvas simulado. O módulo gera a prévia ampliada a partir do original, sem mexer no original nem mudar a miniatura da grade. A geração precisa ocorrer no envio das fotos do Drive; gravar em caminho privado determinado pelo servidor, registrar separadamente da miniatura e entregar apenas pela ação de prévia com as permissões da galeria. Até ligar esse caminho e testar com canvas real, a integração não está pronta para publicar.
