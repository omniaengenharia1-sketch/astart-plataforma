# Publicação assistida e áudio local

## O que mudou
- Publicação normal continua usando as funções e a fila Meta existentes.
- Recursos nativos do Instagram que a API não publica (link, enquete, localização, música do catálogo e menções planejadas) são instruções e um lembrete da equipe, não uma postagem automática. O banco bloqueia status de envio e criação de alvos para as peças assistidas. A confirmação manual não simula ID da Meta.
- A fila e o calendário identificam preparação assistida. A tarefa e o aviso por e-mail para o usuário que a programou nascem juntos na transação. O aviso utiliza o worker existente, com `tentar_em` no horário convertido no fuso do cliente. Se o email falhar, a pendência continua na fila.
- Vídeo com música licenciada: processamento no navegador com FFmpeg WASM (single-thread, sem CDN ou envio do áudio original), até 150 MiB e 3 min; áudio até 30 MiB. MP4 H.264/AAC validado, cópia do vídeo quando compatível, senão H.264 até 1920px. A prévia precisa ser aprovada antes de anexar e agendar. Apenas o final vai ao Storage. A licença do conversor e fonte ficam em /audio-core/NOTICE.txt.
- Não altera galeria nem tokens. Não usa automação em sessão do Instagram.
- Para reverter o frontend, voltar ao deploy anterior; não remover tabela nem os lembretes de peças existentes. O bloqueio no banco protege as peças assistidas até no frontend antigo. Desativar/encerrar pendências pela interface antes de qualquer manutenção.
- Testes locais: tipo/build, compositor anterior e novo fluxo, SQL em banco descartável e mix sintético com verificação do áudio. A CI de PR valida PostgreSQL real, navegador e arquivos sintéticos sem usar acesso de produção.
