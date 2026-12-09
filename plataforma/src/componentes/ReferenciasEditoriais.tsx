import { useEffect, useRef, useState } from 'react';
import { Botao } from './Botao';
import {
  ACEITA_REFERENCIA, anexarReferencia, baixarReferencia, listarReferencias, removerReferencia,
} from '../dados/referenciasEditoriais';
import type { ReferenciaEditorial } from '../dados/referenciasEditoriais';

export function ReferenciasEditoriais({ cliente, cartao, desativado }: { cliente: string; cartao: string | null; desativado: boolean }) {
  const [lista, setLista] = useState<ReferenciaEditorial[] | null>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [remover, setRemover] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [mensagem, setMensagem] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!cartao) return;
    let ativo = true;
    void listarReferencias(cliente, cartao).then(
      (r) => { if (ativo) setLista(r); },
      (e: unknown) => { if (ativo) setErro(e instanceof Error ? e.message : 'Não consegui carregar as referências.'); },
    );
    return () => { ativo = false; };
  }, [cliente, cartao]);

  async function executar(fn: () => Promise<void>, sucesso?: string) {
    setOcupado(true); setErro(''); setMensagem('');
    try { await fn(); if (sucesso) setMensagem(sucesso); }
    catch (e) { setErro(e instanceof Error ? e.message : 'Não deu certo. Tente novamente.'); }
    finally { setOcupado(false); }
  }

  const travado = desativado || ocupado;
  return <section aria-label="Anexos de referência" className="grid gap-3 rounded-[var(--raio-p)] border border-linha p-4">
    <h4 className="font-bold">Anexos de referência</h4>
    {!cartao ? <p className="text-sm text-tinta-2">Salve o cartão para anexar imagens, PDFs ou vídeos de referência.</p> : <>
      <div className="flex flex-wrap items-center gap-2">
        <input id="editorial-referencia" className="peer sr-only" ref={input} type="file" accept={ACEITA_REFERENCIA}
          disabled={travado} onChange={(e) => setArquivo(e.currentTarget.files?.[0] ?? null)} />
        <label htmlFor="editorial-referencia" className={'inline-flex min-h-11 items-center rounded-full border border-linha bg-superficie px-4 text-sm font-semibold text-tinta peer-focus-visible:outline peer-focus-visible:outline-2 ' + (travado ? 'opacity-50' : 'cursor-pointer hover:bg-superficie-2')}>
          Escolher arquivo de referência
        </label>
        <Botao type="button" disabled={travado || !arquivo} onClick={() => {
          if (!arquivo) return;
          void executar(async () => {
            await anexarReferencia(cliente, cartao, arquivo);
            if (input.current) input.current.value = '';
            setArquivo(null);
            setMensagem('Referência anexada.');
            setLista(await listarReferencias(cliente, cartao));
          });
        }}>Anexar arquivo</Botao>
        <span className="min-w-0 break-all text-sm text-tinta-2">{arquivo ? arquivo.name : 'Nenhum arquivo selecionado'}</span>
      </div>
      <p className="text-sm text-tinta-2">Imagens, PDF, MP4 ou MOV, até 25 MB por arquivo. Visível só para a equipe.</p>
      {erro && <p role="alert" className="aviso">{erro}</p>}
      {mensagem && <p role="status" className="aviso">{mensagem}</p>}
      {lista === null && !erro && <p className="text-sm text-tinta-2">Carregando anexos…</p>}
      {lista?.length === 0 && <p className="text-sm text-tinta-2">Nenhum arquivo anexado.</p>}
      {!!lista?.length && <ul className="grid gap-2">{lista.map((r) => <li key={r.chave} className="flex flex-wrap items-center justify-between gap-2 rounded border border-linha p-2">
        <span className="min-w-0 break-all text-sm">{r.nome}{r.tamanho === null ? '' : ' · ' + Math.max(1, Math.round(r.tamanho / 1024)) + ' KB'}</span>
        <div className="flex flex-wrap gap-2">
          <Botao type="button" aria-label={'Baixar ' + r.nome} disabled={travado} onClick={() => void executar(() => baixarReferencia(cliente, cartao, r))}>Baixar</Botao>
          {remover === r.chave ? <>
            <Botao type="button" disabled={travado} onClick={() => void executar(async () => {
              await removerReferencia(cliente, cartao, r);
              setRemover(null);
              setLista(await listarReferencias(cliente, cartao));
            }, 'Referência removida.')}>Confirmar remoção</Botao>
            <Botao type="button" disabled={travado} onClick={() => setRemover(null)}>Cancelar</Botao>
          </> : <Botao type="button" aria-label={'Remover ' + r.nome} disabled={travado} onClick={() => setRemover(r.chave)}>Remover</Botao>}
        </div>
      </li>)}</ul>}
    </>}
  </section>;
}
