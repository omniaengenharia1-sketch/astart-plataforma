import { useId, useState } from 'react';
import { Botao } from './Botao';
import { Campo } from './Campo';

const NOTAS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** O que a nota quer dizer, para a pessoa não ficar adivinhando a escala. */
function legenda(nota: number | null): string {
  if (nota === null) return 'de 0 a 10';
  if (nota >= 9) return 'indicaria com certeza';
  if (nota >= 7) return 'indicaria, com ressalva';
  if (nota >= 5) return 'não indicaria agora';
  return 'não indicaria';
}

interface Props {
  mes: string;
  nota: number | null;
  comentario: string;
  enviando?: boolean;
  rotuloEnvio?: string;
  aoMudarNota: (nota: number) => void;
  aoMudarComentario: (comentario: string) => void;
  aoEnviar: () => void;
}

export function FormularioNps({
  mes, nota, comentario, enviando = false, rotuloEnvio = 'Enviar nota',
  aoMudarNota, aoMudarComentario, aoEnviar,
}: Props) {
  const comentarioId = useId();
  return (
    <div className="bloco brilho mt-7 overflow-hidden">
      <div className="aurora h-16" />
      <div className="p-5 sm:p-7">
        <div className="rotulo">
          {mes} · quanto você nos indicaria
        </div>

        <div
          role="group"
          aria-label="Nota de 0 a 10"
          className="mt-4 flex flex-wrap gap-2"
        >
          {NOTAS.map((n) => {
            const ativo = nota === n;
            return (
              <button
                key={n}
                type="button"
                aria-pressed={ativo}
                onClick={() => aoMudarNota(n)}
                className={
                  'numeros min-h-12 w-12 rounded-[var(--raio-p)] border text-[15px] font-bold ' +
                  'transition-[transform,background-color,box-shadow] duration-150 hover:-translate-y-px ' +
                  (ativo
                    ? 'border-transparent bg-[linear-gradient(180deg,var(--pink-topo),var(--pink-base))] text-sobre-pink shadow-[0_10px_26px_-12px_rgb(255_61_154/0.95)]'
                    : 'border-linha bg-superficie text-tinta hover:bg-superficie-2')
                }
              >
                {n}
              </button>
            );
          })}
        </div>
        <p className="rotulo mt-3">{legenda(nota)}</p>

        <Campo
          id={comentarioId}
          rotulo="Quer escrever algo?"
          dica="opcional"
          className="mt-6"
        >
          <textarea
            id={comentarioId}
            rows={3}
            value={comentario}
            onChange={(e) => aoMudarComentario(e.target.value)}
            placeholder="o que foi bom, o que incomodou…"
            className="w-full rounded-[var(--raio-p)] border border-linha bg-superficie px-3.5 py-3 text-[14px] backdrop-blur-xl placeholder:text-tinta-3 focus:outline-none"
          />
        </Campo>

        <Botao
          variante="primario"
          className="mt-5"
          disabled={nota === null || enviando}
          onClick={() => aoEnviar()}
        >
          {enviando ? 'Enviando…' : rotuloEnvio}
        </Botao>
      </div>
    </div>
  );
}

/** Simulação em memória: não cria pesquisa, não registra nota e não envia nada. */
export function TesteNps() {
  const [aberto, setAberto] = useState(false);
  const [concluido, setConcluido] = useState(false);
  const [nota, setNota] = useState<number | null>(null);
  const [comentario, setComentario] = useState('');

  function abrir() {
    setNota(null);
    setComentario('');
    setConcluido(false);
    setAberto(true);
  }

  return (
    <section className="mt-5 max-w-xl" aria-label="Teste da pesquisa de feedback">
      {!aberto ? (
        <Botao type="button" onClick={abrir}>Testar pesquisa</Botao>
      ) : (
        <>
          <p className="aviso">Modo teste. Nada é enviado e a nota não entra no NPS.</p>
          {!concluido ? (
            <FormularioNps
              mes="teste" nota={nota} comentario={comentario}
              rotuloEnvio="Simular envio da nota"
              aoMudarNota={setNota} aoMudarComentario={setComentario}
              aoEnviar={() => { if (nota !== null) setConcluido(true); }}
            />
          ) : (
            <p role="status" className="aviso mt-4">Teste concluído. Nenhuma resposta foi registrada.</p>
          )}
          <Botao type="button" className="mt-4" onClick={() => setAberto(false)}>Fechar teste</Botao>
        </>
      )}
    </section>
  );
}
