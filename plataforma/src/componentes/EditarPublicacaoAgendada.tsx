import { useId, useState } from 'react';
import { useSessao } from '../sessao';
import { editarPublicacaoAgendada, publicacao } from '../dados/api';
import type { Publicacao } from '../dados/tipos';
import { Botao } from './Botao';
import { Campo, Entrada } from './Campo';
import { OpcoesMeta } from './OpcoesMeta';
import { contasDoCliente } from '../dados/api';

function horarioLocal(iso: string, fuso: string) {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const p = Object.fromEntries(partes.map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

export function EditarPublicacaoAgendada({ id, aoSalvar }: { id: string; aoSalvar: () => void }) {
  const { sessao } = useSessao();
  const campos = useId();
  const [post, setPost] = useState<Publicacao | null>(null);
  const [quando, setQuando] = useState('');
  const [original, setOriginal] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [salvo, setSalvo] = useState(false);
  const [temInstagram,setTemInstagram]=useState(false);
  const [metaPendente,setMetaPendente]=useState(false);

  if (sessao.tipo !== 'equipe' || !['admin', 'operacao'].includes(sessao.perfil.papel)) return null;

  async function abrir() {
    setOcupado(true);
    setErro('');
    setSalvo(false);
    try {
      const atual = await publicacao(id);
      if (!atual || atual.status !== 'agendado' || !atual.quando) {
        throw new Error('Esta publicação não está mais programada.');
      }
      const local = horarioLocal(atual.quando, atual.fusoHorario ?? 'America/Sao_Paulo');
      setOriginal(local);
      setQuando(local);
      setTemInstagram((await contasDoCliente(atual.clienteId)).some(c=>c.plataforma==='instagram'&&atual.contas.includes(c.id)));
      setPost(atual);
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Não consegui abrir a publicação.');
    } finally {
      setOcupado(false);
    }
  }

  async function salvar() {
    if (!post || ocupado) return;
    setOcupado(true);
    setErro('');
    try {
      await editarPublicacaoAgendada(id, post, quando === original ? null : quando);
      setPost(null);
      setSalvo(true);
      aoSalvar();
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Não consegui salvar as alterações.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="mt-3 border-t border-linha-fraca pt-3">
      {post ? (
        <form onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
          <fieldset className="grid gap-3" disabled={ocupado}>
            <Campo id={`${campos}-titulo`} rotulo="Nome interno">
              <Entrada id={`${campos}-titulo`} required value={post.titulo}
                onChange={(e) => setPost({ ...post, titulo: e.target.value })} />
            </Campo>
            <Campo id={`${campos}-legenda`} rotulo="Legenda">
              <textarea id={`${campos}-legenda`} rows={4}
                className="w-full rounded-[var(--raio-p)] border border-linha bg-superficie px-3 py-2 text-sm"
                value={post.legenda} onChange={(e) => setPost({ ...post, legenda: e.target.value })} />
            </Campo>
            <Campo id={`${campos}-tags`} rotulo="Hashtags">
              <Entrada id={`${campos}-tags`} value={post.hashtags}
                onChange={(e) => setPost({ ...post, hashtags: e.target.value })} />
            </Campo>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={post.noComentario}
                onChange={(e) => setPost({ ...post, noComentario: e.target.checked })} />
              Hashtags no primeiro comentário
            </label>
            <Campo id={`${campos}-quando`} rotulo="Data e hora de publicação"
              dica={`Horário do cliente (${post.fusoHorario ?? 'America/Sao_Paulo'}).`}>
              <Entrada id={`${campos}-quando`} type="datetime-local" required value={quando}
                onChange={(e) => setQuando(e.target.value)} />
            </Campo>
            {temInstagram&&<OpcoesMeta postId={post.id} clienteId={post.clienteId} tipo={post.tipo} travado={ocupado} aoPendente={setMetaPendente}/>}
            <div className="flex flex-wrap items-center gap-2">
              <Botao type="submit" variante="primario" tamanho="pequeno" disabled={!post.titulo.trim()||metaPendente}>
                {ocupado ? 'Salvando…' : 'Salvar alterações'}
              </Botao>
              <Botao type="button" variante="texto" tamanho="pequeno"
                onClick={() => { setPost(null); setErro(''); setMetaPendente(false); }}>
                Descartar alterações
              </Botao>
            </div>
          </fieldset>
        </form>
      ) : (
        <Botao type="button" tamanho="pequeno" disabled={ocupado} onClick={() => void abrir()}>
          {ocupado ? 'Abrindo…' : 'Editar publicação'}
        </Botao>
      )}
      {erro && <p role="alert" className="mt-2 text-sm text-pink-texto">{erro}</p>}
      {salvo && <p role="status" className="mt-2 text-sm">Alterações salvas. A publicação continua programada.</p>}
    </div>
  );
}
