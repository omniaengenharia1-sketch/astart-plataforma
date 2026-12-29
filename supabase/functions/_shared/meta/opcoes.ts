// Opções do endpoint IG User /media, estritamente por formato.
// Nenhuma destas chaves concede permissões; Meta continua validando a conta.
export type FormatoMeta = 'imagem' | 'carrossel' | 'reel' | 'story';
export type MarcacaoPessoa = { username: string; x?: number; y?: number };
export type OpcoesMeta = {
  capa_caminho?: string;
  quadro_ms?: number;
  feed?: boolean;
  audio_nome?: string;
  alt_text?: string;
  local_id?: string;
  colaboradores?: string[];
  pessoas?: MarcacaoPessoa[];
  teste?: 'MANUAL' | 'SS_PERFORMANCE';
  parceria_paga?: boolean;
  patrocinadores?: string[];
  gerado_ia?: boolean;
  enquete?: { option_a:string;option_b:string;option_c?:string;option_d?:string };
  enquete_aberta?: boolean;
  incentivo_comentario?: boolean;
  produtos?: {product_id:string;x?:number;y?:number}[];

};
const permitidas: Record<string, FormatoMeta[]> = {
  capa_caminho: ['reel'], quadro_ms: ['reel'], feed: ['reel'],
  audio_nome: ['reel'], alt_text: ['imagem'], local_id: ['imagem','reel','carrossel'],
  colaboradores: ['imagem','reel','carrossel'], pessoas: ['imagem','reel','story'],
  teste:['reel'], parceria_paga:['imagem','reel','carrossel','story'],
  patrocinadores:['imagem','reel','carrossel','story'], gerado_ia:['imagem','reel','carrossel','story'],
  enquete:['imagem','reel','carrossel'], enquete_aberta:['imagem','reel','carrossel'],
  incentivo_comentario:['imagem','reel','carrossel'], produtos:['imagem','reel','carrossel'],

};
const nome = (s: unknown): s is string => typeof s === 'string' && /^[a-zA-Z0-9._]{1,30}$/.test(s);
export function validarOpcoesMeta(tipo: FormatoMeta, o: OpcoesMeta): void {
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw Error('Opções inválidas.');
  for (const k of Object.keys(o)) {
    if (!permitidas[k]?.includes(tipo)) throw Error('Opção incompatível com o formato: '+k);
  }
  if (o.capa_caminho !== undefined && (typeof o.capa_caminho !== 'string' || !o.capa_caminho)) throw Error('Capa inválida.');
  if (o.quadro_ms !== undefined && (!Number.isSafeInteger(o.quadro_ms) || o.quadro_ms < 0)) throw Error('Escolha um quadro válido.');
  if (o.capa_caminho && o.quadro_ms !== undefined) throw Error('Escolha uma imagem ou um quadro do vídeo.');
  if (o.feed !== undefined && typeof o.feed !== 'boolean') throw Error('Escolha onde o Reel aparece.');
  if (o.alt_text !== undefined && (typeof o.alt_text !== 'string' || o.alt_text.length > 1000)) throw Error('Texto alternativo: até 1000 caracteres.');
  if (o.audio_nome !== undefined && (typeof o.audio_nome !== 'string' || !o.audio_nome.trim() || o.audio_nome.length > 100)) throw Error('Nome do áudio inválido.');
  if (o.local_id !== undefined && (typeof o.local_id !== 'string' || !/^\d+$/.test(o.local_id))) throw Error('Informe o ID numérico do local.');
  if (o.colaboradores !== undefined && (!Array.isArray(o.colaboradores) || o.colaboradores.length > 3 || !o.colaboradores.every(nome) || new Set(o.colaboradores).size !== o.colaboradores.length)) throw Error('Informe até 3 perfis públicos diferentes.');
  for(const b of [o.parceria_paga,o.gerado_ia,o.enquete_aberta,o.incentivo_comentario]) if(b!==undefined && typeof b!=='boolean') throw Error('Opção booleana inválida.');
  if(o.teste!==undefined && !['MANUAL','SS_PERFORMANCE'].includes(o.teste)) throw Error('Modo de Reel de teste inválido.');
  if(o.patrocinadores!==undefined&&(!Array.isArray(o.patrocinadores)||o.patrocinadores.length>2||!o.patrocinadores.every(x=>typeof x==='string'&&/^\d{1,30}$/.test(x))))throw Error('Informe até 2 IDs de patrocinadores.');
  if(o.enquete!==undefined) {
    const e=o.enquete;
    if(!e||typeof e!=='object'||Object.keys(e).some(k=>!['option_a','option_b','option_c','option_d'].includes(k))||!e.option_a||!e.option_b||(e.option_d&&!e.option_c)||Object.values(e).some(x=>typeof x!=='string'||x.length<1||x.length>25)||JSON.stringify(e).length>200||o.incentivo_comentario) throw Error('Confira as opções da enquete. Não combine com incentivo a comentários.');
  }
  if(o.enquete_aberta&&!o.enquete) throw Error('A duração da enquete precisa de uma enquete.');
  if(o.produtos!==undefined&&(!Array.isArray(o.produtos)||o.produtos.length>5||!o.produtos.every(p=>p&&typeof p.product_id==='string'&&/^\d{1,30}$/.test(p.product_id)&&Object.keys(p).every(k=>['product_id','x','y'].includes(k))&&(tipo==='imagem'?typeof p.x==='number'&&typeof p.y==='number'&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1:p.x===undefined&&p.y===undefined)))) throw Error('Produtos inválidos; informe IDs do catálogo.');
  if (o.pessoas !== undefined && (!Array.isArray(o.pessoas) || o.pessoas.length > 20 || !o.pessoas.every(p => {
    if (!p || typeof p !== 'object' || !nome(p.username) || Object.keys(p).some(k=>!['username','x','y'].includes(k))) return false;
    if (tipo === 'reel') return p.x === undefined && p.y === undefined;
    if (p.x === undefined && p.y === undefined) return tipo === 'story';
    return typeof p.x === 'number' && typeof p.y === 'number' && p.x>=0 && p.x<=1 && p.y>=0 && p.y<=1;
  }))) throw Error('Confira os perfis e as posições das marcações.');
}
export function parametrosInstagram(tipo: FormatoMeta, opcoes: OpcoesMeta = {}, capaUrl?: string): Record<string,string> {
  validarOpcoesMeta(tipo, opcoes);
  const out: Record<string,string> = {};
  if (opcoes.capa_caminho) {
    if (!capaUrl) throw Error('Não foi possível acessar a imagem de capa.');
    out.cover_url=capaUrl;
  }
  if (opcoes.quadro_ms !== undefined) out.thumb_offset=String(opcoes.quadro_ms);
  if (opcoes.feed !== undefined) out.share_to_feed=String(opcoes.feed);
  if (opcoes.audio_nome) out.audio_name=opcoes.audio_nome;
  if (opcoes.alt_text) out.alt_text=opcoes.alt_text;
  if (opcoes.local_id) out.location_id=opcoes.local_id;
  if (opcoes.colaboradores?.length) out.collaborators=JSON.stringify(opcoes.colaboradores);
  if (opcoes.pessoas?.length) out.user_tags=JSON.stringify(opcoes.pessoas);
  const o=opcoes;
  if(o.teste)out.trial_params=JSON.stringify({graduation_strategy:o.teste});
  if(o.parceria_paga!==undefined)out.is_paid_partnership=String(o.parceria_paga);
  if(o.patrocinadores?.length){out.branded_content_sponsor_ids=JSON.stringify(o.patrocinadores);out.is_paid_partnership='true';}
  if(o.gerado_ia!==undefined)out.is_ai_generated=String(o.gerado_ia);
  if(o.enquete)out.poll_attachment=JSON.stringify(o.enquete);
  if(o.enquete_aberta!==undefined)out.is_poll_duration_extended=String(o.enquete_aberta);
  if(o.incentivo_comentario!==undefined)out.is_comment_prompt_used=String(o.incentivo_comentario);
  if(o.produtos?.length)out.product_tags=JSON.stringify(o.produtos);
  return out;
}
