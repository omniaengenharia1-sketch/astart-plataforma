import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { abrirPesquisaNps, listaClientes, mesAtualNps } from '../dados/api';
import type { ClienteNaLista } from '../dados/tipos';
import { Botao } from './Botao';
import { Campo, Entrada, Escolha } from './Campo';

export function NovaPesquisaNps({ aoAbrir }: { aoAbrir: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [clientes, setClientes] = useState<ClienteNaLista[] | null>(null);
  const [clienteId, setClienteId] = useState('');
  const [mes, setMes] = useState(mesAtualNps);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');
  const enviando = useRef(false);

  async function carregarClientes() {
    setAberto(true);
    setSucesso('');
    setErro('');
    setBusy(true);
    setClientes(null);
    try {
      setClientes((await listaClientes()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')));
    } catch {
      setErro('Não consegui carregar a lista de clientes.');
    } finally {
      setBusy(false);
    }
  }

  async function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!clienteId || !mes || enviando.current) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      await abrirPesquisaNps(clienteId, mes);
      const nome = clientes?.find((c) => c.id === clienteId)?.nome;
      setSucesso(nome ? `Pesquisa aberta no portal de ${nome}.` : 'Pesquisa aberta no portal do cliente.');
      setClienteId('');
      setAberto(false);
      aoAbrir();
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Não consegui abrir a pesquisa.');
    } finally {
      setBusy(false);
      enviando.current = false;
    }
  }

  return (
    <section className="mt-5" aria-label="Abrir pesquisa de feedback">
      {!aberto && (
        <Botao type="button" variante="primario" onClick={() => void carregarClientes()}>
          Nova pesquisa
        </Botao>
      )}
      {sucesso && <p role="status" className="aviso mt-3">{sucesso}</p>}
      {aberto && (
        <form className="bloco max-w-xl p-5" onSubmit={(e) => void salvar(e)}>
          <p className="mb-4 text-tinta-2">A pesquisa fica disponível no portal do cliente. Não envia e-mail nem WhatsApp.</p>
          <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
            <Campo id="nps-cliente" rotulo="Cliente">
              <Escolha
                id="nps-cliente" value={clienteId} required disabled={busy || !clientes}
                onChange={(e) => setClienteId(e.target.value)}
              >
                <option value="">{clientes ? 'Selecione um cliente' : 'Carregando clientes…'}</option>
                {clientes?.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </Escolha>
            </Campo>
            <Campo id="nps-mes" rotulo="Mês da pesquisa">
              <Entrada
                id="nps-mes" type="month" placeholder="AAAA-MM" required value={mes} max={mesAtualNps()}
                disabled={busy} onChange={(e) => setMes(e.target.value)}
              />
            </Campo>
          </div>
          {erro && <p role="alert" className="aviso mt-4">{erro}</p>}
          {clientes?.length === 0 && <p className="mt-4">Nenhum cliente cadastrado.</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            {!clientes && erro ? (
              <Botao type="button" onClick={() => void carregarClientes()}>Tentar de novo</Botao>
            ) : (
              <Botao type="submit" variante="primario" disabled={busy || !clienteId || !mes}>
                Abrir no portal
              </Botao>
            )}
            <Botao type="button" disabled={busy} onClick={() => setAberto(false)}>Cancelar</Botao>
          </div>
        </form>
      )}
    </section>
  );
}
