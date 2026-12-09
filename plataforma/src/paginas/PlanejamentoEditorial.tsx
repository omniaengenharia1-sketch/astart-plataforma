import { useCallback, useEffect, useState } from 'react';
import { ReferenciasEditoriais } from '../componentes/ReferenciasEditoriais';
import { Botao } from '../componentes/Botao';
import { Campo, Entrada, Escolha } from '../componentes/Campo';
import {
  ETAPAS, FORMATOS, importarEditorial, lerImportacaoEditorial, listarEditorial, salvarEditorial,
} from '../dados/editorial';
import type { CartaoEditorial, EntradaEditorial } from '../dados/editorial';

const INICIAL: EntradaEditorial = { titulo: '', data_prevista: null, formato: 'Estático', etapa: 'rascunho', copy: '', legenda: '', notas: '' };
const area = 'w-full rounded-[var(--raio-p)] border border-linha bg-superficie px-3 py-2 text-tinta';
type Lote = ReturnType<typeof lerImportacaoEditorial>;
const diaDaSemana = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' });

function rotuloDaData(data: string) {
  const [, mes, dia] = data.split('-');
  return dia + '/' + mes + ', ' + diaDaSemana.format(new Date(data + 'T12:00:00Z'));
}

export function PlanejamentoEditorial({ clienteId, nome }: { clienteId: string; nome: string }) {
  const [cartoes, setCartoes] = useState<CartaoEditorial[] | null>(null);
  const [editor, setEditor] = useState<{ id: string | null; v: EntradaEditorial } | null>(null);
  const [recado, setRecado] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [mes, setMes] = useState('');
  const [importando, setImportando] = useState(false);
  const [lote, setLote] = useState<Lote | null>(null);
  const carregar = useCallback(async () => setCartoes(await listarEditorial(clienteId)), [clienteId]);
  useEffect(() => {
    let ativo = true;
    void listarEditorial(clienteId).then(
      (r) => { if (ativo) setCartoes(r); },
      (e: unknown) => { if (ativo) setErro(e instanceof Error ? e.message : 'Não consegui ler o planejamento.'); },
    );
    return () => { ativo = false; };
  }, [clienteId]);

  async function executar(fn: () => Promise<string>) {
    if (ocupado) return;
    setOcupado(true); setErro(''); setRecado('');
    try { setRecado(await fn()); } catch (e) { setErro(e instanceof Error ? e.message : 'Não deu certo.'); }
    finally { setOcupado(false); }
  }
  function campo<K extends keyof EntradaEditorial>(k: K, value: EntradaEditorial[K]) {
    setEditor((atual) => atual && { ...atual, v: { ...atual.v, [k]: value } });
  }
  const visiveis = (cartoes ?? []).filter((c) => !mes || c.data_prevista?.startsWith(mes));
  const porDia = new Map<string, CartaoEditorial[]>();
  const semData: CartaoEditorial[] = [];
  const emEspera: CartaoEditorial[] = [];
  for (const c of visiveis) {
    if (c.data_prevista) {
      const grupo = porDia.get(c.data_prevista) ?? [];
      grupo.push(c);
      porDia.set(c.data_prevista, grupo);
    } else {
      (c.etapa === 'pausado' ? emEspera : semData).push(c);
    }
  }
  const dias = [...porDia.entries()].sort(([a], [b]) => a.localeCompare(b));
  const meses = [...new Set((cartoes ?? []).flatMap((c) => c.data_prevista ? [c.data_prevista.slice(0, 7)] : []))].sort();

  const renderCartoes = (lista: CartaoEditorial[]) => <ul className="space-y-2">{lista.map((c) => <li key={c.id}>
    <button type="button" disabled={ocupado} className="w-full break-words rounded-[var(--raio-p)] border border-linha bg-superficie p-3 text-left hover:bg-superficie-2" onClick={() => { setImportando(false); setEditor({ id: c.id, v: c }); }}>
      <span className="block text-xs text-tinta-2">{c.formato} · {ETAPAS.find(([key]) => key === c.etapa)?.[1]}</span>
      <span className="mt-1 block font-medium">{c.titulo}</span>
    </button>
  </li>)}</ul>;

  return <section className="mt-6" aria-label="Planejamento editorial">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h2 className="titulao text-2xl">Planejamento de conteúdo</h2>
        <p className="mt-2 text-tinta-2">Cartões da equipe para {nome}. Salvar aqui não agenda nem publica nas redes.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Botao type="button" variante="primario" disabled={ocupado} onClick={() => { setImportando(false); setEditor({ id: null, v: INICIAL }); }}>Novo cartão</Botao>
        <Botao type="button" disabled={ocupado} onClick={() => { setEditor(null); setLote(null); setImportando((v) => !v); }}>Importar programação</Botao>
      </div>
    </div>
    {erro && <p role="alert" className="aviso mt-3">{erro} {cartoes === null && <button className="underline" onClick={() => void executar(async () => { await carregar(); return 'Quadro carregado.'; })}>Tentar de novo</button>}</p>}
    {recado && <p role="status" className="aviso mt-3">{recado}</p>}
    {importando && <div className="bloco mt-4 max-w-2xl p-4">
      <Campo id="editorial-arquivo" rotulo="Arquivo da programação (JSON)">
        <Entrada id="editorial-arquivo" type="file" accept=".json,application/json" disabled={ocupado} onChange={(e) => {
          const f = e.currentTarget.files?.[0]; setLote(null);
          if (!f) return;
          void executar(async () => {
            if (f.size > 2500000) throw new Error('Use um arquivo de até 2,5 MB.');
            const l = lerImportacaoEditorial(await f.text()); setLote(l);
            return l.length + ' cartões prontos para importar em ' + nome + '.';
          });
        }} />
      </Campo>
      {lote && <div className="mt-3">
        <p className="text-tinta-2">Os cartões já importados não serão substituídos.</p>
        <Botao type="button" className="mt-2" variante="primario" disabled={ocupado} onClick={() => void executar(async () => {
          const n = await importarEditorial(clienteId, lote); setLote(null); setImportando(false);
          await carregar(); return n + ' cartões novos no planejamento.';
        })}>Importar {lote.length} cartões</Botao>
      </div>}
    </div>}
    {editor && <form className="bloco mt-5 grid max-w-4xl gap-4 p-5" onSubmit={(e) => {
      e.preventDefault();
      void executar(async () => {
        const salvo = await salvarEditorial(clienteId, editor.v, editor.id);
        setEditor(editor.id ? null : { id: salvo.id, v: salvo });
        await carregar();
        return 'Cartão salvo.';
      });
    }}>
      <h3 className="font-bold">{editor.id ? 'Editar cartão' : 'Novo cartão'}</h3>
      <Campo id="editorial-titulo" rotulo="Título"><Entrada id="editorial-titulo" required maxLength={240} value={editor.v.titulo} onChange={(e) => campo('titulo', e.target.value)} /></Campo>
      <div className="grid gap-3 sm:grid-cols-3">
        <Campo id="editorial-data" rotulo="Data prevista"><Entrada id="editorial-data" type="date" value={editor.v.data_prevista ?? ''} onChange={(e) => campo('data_prevista', e.target.value || null)} /></Campo>
        <Campo id="editorial-formato" rotulo="Formato"><Escolha id="editorial-formato" value={editor.v.formato} onChange={(e) => campo('formato', e.target.value as EntradaEditorial['formato'])}>{FORMATOS.map((f) => <option key={f}>{f}</option>)}</Escolha></Campo>
        <Campo id="editorial-etapa" rotulo="Etapa"><Escolha id="editorial-etapa" value={editor.v.etapa} onChange={(e) => campo('etapa', e.target.value as EntradaEditorial['etapa'])}>{ETAPAS.map(([key, label]) => <option value={key} key={key}>{label}</option>)}</Escolha></Campo>
      </div>
      <Campo id="editorial-copy" rotulo="Copy da arte, slides ou roteiro"><textarea id="editorial-copy" className={area} rows={7} maxLength={18000} value={editor.v.copy} onChange={(e) => campo('copy', e.target.value)} /></Campo>
      <Campo id="editorial-legenda" rotulo="Legenda e hashtags"><textarea id="editorial-legenda" className={area} rows={7} maxLength={12000} value={editor.v.legenda} onChange={(e) => campo('legenda', e.target.value)} /></Campo>
      <Campo id="editorial-notas" rotulo="Observações, referências e links de arquivos"><textarea id="editorial-notas" className={area} rows={4} maxLength={10000} value={editor.v.notas} onChange={(e) => campo('notas', e.target.value)} /></Campo>
      <ReferenciasEditoriais key={clienteId + '/' + (editor.id ?? 'novo')} cliente={clienteId} cartao={editor.id} desativado={ocupado} />
      <div className="flex flex-wrap gap-2">
        <Botao type="submit" variante="primario" disabled={ocupado}>Salvar cartão</Botao>
        <Botao type="button" disabled={ocupado} onClick={() => setEditor(null)}>Fechar cartão</Botao>
      </div>
    </form>}
    <div className="mt-5 max-w-xs"><Campo id="editorial-mes" rotulo="Filtrar por mês"><Escolha id="editorial-mes" value={mes} onChange={(e) => setMes(e.target.value)}>
      <option value="">Todos os meses</option>{meses.map((m) => <option key={m} value={m}>{m.slice(5)}/{m.slice(0, 4)}</option>)}
    </Escolha></Campo></div>
    {cartoes === null && !erro ? <p className="mt-4">Carregando cartões…</p> : <>
      {dias.length === 0 && semData.length === 0 && !erro && <p className="mt-4 text-tinta-2">Nenhum conteúdo previsto neste período.</p>}
      {(dias.length > 0 || semData.length > 0) && <div className="mt-4 grid min-w-0 gap-3 md:grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))]">
        {dias.map(([dia, lista]) => <section aria-label={rotuloDaData(dia)} key={dia} className="bloco min-w-0 p-3">
          <h3 className="mb-3 font-bold"><time dateTime={dia}>{rotuloDaData(dia)}</time></h3>
          {renderCartoes(lista)}
        </section>)}
        {semData.length > 0 && <section aria-label="Sem data" className="bloco min-w-0 p-3">
          <h3 className="mb-3 font-bold">Sem data</h3>
          {renderCartoes(semData)}
        </section>}
      </div>}
      {emEspera.length > 0 && <details className="bloco mt-4 p-3">
        <summary className="cursor-pointer font-bold">Fora da programação ({emEspera.length})</summary>
        <div className="mt-3 max-w-lg">{renderCartoes(emEspera)}</div>
      </details>}
    </>}
  </section>;
}
