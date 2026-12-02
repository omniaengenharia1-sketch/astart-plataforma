-- =============================================================================
-- 0093 — o balde das mídias passa a carregar o limite REAL da Meta
--
-- A dona: "tentei postar ontem, não foi. Falou que o vídeo era muito grande.
-- Mas no Insta e nem no Meta dá esse problema, não."
--
-- Ela estava certa. O log do armazenamento, de 01/12:
--
--   21:17:41  POST 128,5 MB  ->  413 EntityTooLarge
--   21:19:39  POST  60,2 MB  ->  413 EntityTooLarge   (ela comprimiu e tentou de novo)
--
-- Duas subidas longas, duas recusas, e a frase que chegou na tela foi "The
-- object exceeded the maximum allowed size" — sem o tamanho do arquivo, sem o
-- limite, e sem dizer de quem era o limite. A conclusão natural dela foi que o
-- vídeo estava fora do padrão do Instagram. Não estava.
--
-- ONDE ESTAVA O TETO, e por que esta migration sozinha não resolve
--
-- O balde `midias-posts` declarava 1 GiB desde a 0008. O que barrou foi o teto
-- do PROJETO (Supabase: Settings -> Storage -> "Upload file size limit"), que
-- vale por cima do balde e estava no padrão de fábrica. Isso é configuração de
-- projeto, não schema: nenhuma migration alcança, e quem muda é uma pessoa no
-- painel. Fica escrito aqui para a próxima pessoa que procurar no lugar errado,
-- como eu procurei.
--
-- POR QUE 300 MB, E POR QUE DIMINUIR
--
-- 300 MB é o limite da Meta para Reels do Instagram (IG User Media: 300 MB,
-- 15 min). O 1 GiB da 0008 era "folga para vídeo na fase de Reels", escrito
-- antes de alguém ter conferido o número — e folga aqui é armadilha: um
-- arquivo de 800 MB seria aceito no anexo e recusado pela Meta DEPOIS, na hora
-- de publicar. Falhar ao anexar custa um aviso na tela; falhar ao publicar
-- custa o post não sair no horário, e o aviso chega tarde.
--
-- Diminuir não quebra nada que hoje funcione: com o teto do projeto no padrão,
-- nada acima dele jamais subiu.
-- =============================================================================

update storage.buckets
   set file_size_limit = 314572800  -- 300 MB, o limite da Meta para Reels
 where id = 'midias-posts';

-- As galerias NÃO mudam: vídeo de galeria é entrega para o cliente, não vai
-- para a Meta, e o limite de lá (5 GB) não tem nada a ver com este.
