import { useCallback, useEffect, useState } from 'react';
import { Fita, Marca } from '../componentes/Bloco';
import { FormularioNps } from '../componentes/FormularioNps';
import { Carregando, Falhou, Vazio } from '../componentes/Estado';
import { npsDoCliente, responderNps } from '../dados/api';
import { diaMes, haQuanto } from '../formato';
import type { NpsDoCliente } from '../dados/tipos';

/**
 * A nota do cliente. A mesma tela dos dois lados: o cliente responde, a equipe
 * lê o histórico. Quem não é o cliente não vê o formulário — a função do banco
 * recusaria de todo jeito, e botão que não funciona é pior que botão ausente.
 */
export function FeedbackCliente({ clienteId, equipe }: { clienteId: string; equipe: boolean }) {
  const [dados, setDados] = useState<NpsDoCliente | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [nota, setNota] = useState<number | null>(null);
  const [comentario, setComentario] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [obrigado, setObrigado] = useState(false);

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      setDados(await npsDoCliente(clienteId));
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Não consegui abrir o feedback.');
    }
  }, [clienteId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function enviar() {
    if (nota === null || !dados?.pendente || enviando) return;
    setEnviando(true);
    setErro(null);
    try {
      await responderNps(dados.pendente.id, nota, comentario);
      setObrigado(true);
      setNota(null);
      setComentario('');
      await carregar();
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Não consegui registrar a sua nota.');
    } finally {
      setEnviando(false);
    }
  }

  if (erro && !dados) return <Falhou mensagem={erro} tentar={() => void carregar()} />;
  if (!dados) return <Carregando oQue={equipe ? 'o feedback' : 'o seu feedback'} />;

  const podeResponder = !equipe && dados.pendente !== null;

  return (
    <div className="mt-7">
      <div>
        <h2 className="titulao text-[clamp(1.3rem,3.5vw,1.8rem)]">
          {equipe
            ? dados.pendente
              ? `Esperando a nota de ${dados.pendente.competencia.slice(0, 7)}.`
              : dados.respondidas.length > 0 ? 'Nenhuma pesquisa pendente.' : 'Nenhuma pesquisa aberta ainda.'
            : dados.pendente
              ? 'Como fomos este mês?'
              : dados.respondidas.length > 0 ? 'Obrigado pela sua nota.' : 'Nenhuma pesquisa aberta ainda.'}
        </h2>
        <p className="mt-3 max-w-xl text-tinta-2">
          {equipe
            ? 'Abra uma pesquisa pelo painel de Feedbacks para ela aparecer no portal deste cliente.'
            : dados.pendente
              ? 'Uma pergunta só, e some. A nota vai direto para quem cuida da sua conta.'
              : 'Quando a agência abrir uma nova pesquisa, ela aparece aqui.'}
        </p>
      </div>

      {obrigado && (
        <p role="status" className="aviso mt-6 text-pink-texto">
          nota registrada · obrigado
        </p>
      )}

      {erro && (
        <div role="alert" className="bloco mt-6 bg-alerta-fundo p-3.5">
          <span className="rotulo-forte text-pink-texto">não deu certo</span>
          <p className="mt-1 text-[13.5px] font-medium">{erro}</p>
        </div>
      )}

      {podeResponder && dados.pendente && (
        <FormularioNps
          mes={dados.pendente.competencia.slice(0, 7)}
          nota={nota} comentario={comentario} enviando={enviando}
          aoMudarNota={setNota} aoMudarComentario={setComentario} aoEnviar={() => void enviar()}
        />
      )}

      <div className="mt-10">
        <Fita>{equipe ? 'As notas deste cliente' : 'O que você já respondeu'}</Fita>
        {dados.respondidas.length === 0 ? (
          <Vazio titulo="Nenhuma nota ainda." explica="As suas pesquisas respondidas ficam neste histórico." />
        ) : (
          <ul className="border-t border-linha-fraca">
            {dados.respondidas.map((r) => (
              <li
                key={r.competencia}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-linha-fraca px-3 py-3.5"
              >
                <span className="numeros w-10 shrink-0 text-[20px] font-extrabold">{r.nota}</span>
                <Marca>{r.competencia.slice(0, 7)}</Marca>
                <span className="min-w-48 flex-1">{r.comentario ? `“${r.comentario}”` : '—'}</span>
                <span className="rotulo shrink-0">
                  {r.quando ? haQuanto(r.quando) : diaMes(r.competencia)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
