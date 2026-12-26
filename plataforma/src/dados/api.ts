import { chamarDriveItens, caminhoDoDrive } from './galeria-drive';
// =============================================================================
// A unica porta entre o front e os dados.
//
// Quando ha Supabase configurado, cada painel e UMA chamada RPC: a agregacao
// mora no banco, onde o RLS ja decide o que cada papel ve. O navegador nao
// monta painel juntando oito consultas que podem discordar entre si.
//
// Sem Supabase configurado, devolve os dados de exemplo. A tela diz que esta
// em modo exemplo; nada finge estar ligado.
// =============================================================================
import { enderecoDeChegada, ligado, sb } from './supabase';
import { esquemaDeSecoesIndisponivel, listarSecoesGaleria } from './secoesGaleria';
import {
  SESSAO_CLIENTE, SESSAO_DONO, SESSAO_EQUIPE,
  abrirChamadoExemplo, agendaExemplo, ambientesExemplo, definirPapelExemplo,
  painelEquipeExemplo,
  calendarioExemplo, campanhasExemplo, catalogoExemplo, convidarExemplo, criarClienteExemplo,
  criarGaleriaExemplo, criarLinkAprovacaoExemplo, criarLinkExemplo, criarPecaExemplo,
  canaisDoClienteExemplo,
  conectoresExemplo, contasDoClienteExemplo, descobrirContasExemplo, salvarContaSocialExemplo,
  conferirTokenExemplo,
  apagarPublicacaoExemplo, cancelarPublicacaoExemplo,
  editarLeadExemplo, converterLeadExemplo, apagarLeadExemplo,
  servicosParaAdicionarExemplo, alterarServicoExemplo, adicionarServicoExemplo,
  mudarEstadoDoServicoExemplo, encerrarServicoExemplo, removerServicoExemplo,
  criarPublicacaoExemplo, atualizarPublicacaoExemplo, agendarPublicacaoExemplo, publicacaoExemplo,
  desativarClienteExemplo, enviosExemplo, revogarLinkAprovacaoExemplo,
  financeiroDoClienteExemplo, mudarPapelExemplo, reativarClienteExemplo, removerClienteExemplo,
  agendaComercialExemplo, criarLeadExemplo, leadsRecebidosExemplo, registrarInteracaoExemplo,
  filaPublicacaoExemplo, funilExemplo, galeriasExemplo, gridExemplo, moverLeadExemplo,
  apagarCompromissoExemplo, apagarLancamentoExemplo, cancelarLancamentoExemplo,
  categoriasFinanceirasExemplo, compromissoExemplo, criarCompromissoExemplo,
  desligarAgendaGoogleExemplo, editarCompromissoExemplo, ligarAgendaGoogleExemplo,
  minhaAgendaGoogleExemplo,
  contratosACobrarExemplo, criarLancamentoExemplo, editarLancamentoExemplo,
  estornarLancamentoExemplo, gerarCobrancasDoMesExemplo, liquidarLancamentoExemplo,
  abrirPesquisaNpsExemplo, npsDoClienteExemplo, npsResumoExemplo, painelFinanceiroExemplo, responderNpsExemplo,
  revogarLinkExemplo,
  enviarExemplo, equipeEConvitesExemplo, fichaExemplo, filaExemplo, itemDoEntregavelExemplo,
  listaClientesExemplo, moverPecaExemplo, mudarAcessoExemplo, painelClienteExemplo,
  projetoExemplo, responderExemplo, revogarConviteExemplo, tirarAcessoDoClienteExemplo,
  dadosDeCobrancaExemplo, salvarDadosDeCobrancaExemplo,
} from './mock';
import type {
  ServicoDisponivel,
  ContratoEditado,
  AgendaComercial,
  Album, AmbientesDoCliente, Canal, Catalogo, Cliente, ClienteNaLista, ClienteNovo, Conector,
  ContaDescoberta, ContaSocial, DadosDeCobranca, Decisao,
  Publicacao, PublicacaoNova,
  EnvioNaFicha, EquipeEConvites, EtapaLead, EventoNaAgenda, FichaCliente,
  FinanceiroDoCliente, Funil,
  GaleriaNaLista, ItemDoGrid, ItemGaleria, ItemNaFila, LeadRecebido, MesDeConteudo, NpsDoCliente,
  PainelCliente, PainelEquipe, PainelFinanceiro, PapelEquipe, PecaNaFila, PedidoDeConvite, Perfil,
  AgendaGoogle, CategoriaFinanceira, CompromissoNaFicha, CompromissoNovo, ContatoDeAgenda,
  LancamentoNovo,
  RodadaDeCobranca,
  QuadroDeTarefas, RelatorioDeCampanha, ResumoDaRemocao, ResumoNps, SaudeDoToken, ServicoEscolhido, ServicoNoProjeto, Sessao,
  TarefaNova, TipoPeca,
} from './tipos';

export { ligado };

export class FalhaDados extends Error {}

/**
 * Falha que veio com diagnóstico do token (0048).
 *
 * Separada de `FalhaDados` porque a tela faz algo diferente com ela: além da
 * mensagem, mostra o que está errado com o token e o que fazer. "Expirou ou foi
 * revogado" cobre três casos com três consertos diferentes, e mandar a pessoa
 * adivinhar qual é foi o que aconteceu hoje.
 */
export class FalhaDaMeta extends FalhaDados {
  constructor(mensagem: string, readonly saude: SaudeDoToken | null) {
    super(mensagem);
    this.name = 'FalhaDaMeta';
  }
}

/**
 * Traduz o erro de uma Edge Function para algo que a tela pode mostrar.
 *
 * Duas coisas que o supabase-js esconde:
 *
 * 1. A funcao responde `{ erro: "mensagem em portugues" }` com status 4xx, e o
 *    supabase-js embrulha num erro generico. Sem abrir o corpo, a tela mostra
 *    "Edge Function returned a non-2xx status code" para a pessoa.
 *
 * 2. Quando a chamada nem CHEGA na funcao, ele diz "Failed to send a request to
 *    the Edge Function" — em ingles, sem dizer o que fazer. Foi o que a dona leu
 *    quando faltava CORS: ela nao tinha como saber que o navegador bloqueou o
 *    pedido antes de sair.
 *
 * Virou funcao porque tres telas precisam do mesmo cuidado. Estava enterrado
 * dentro do `convidar`, e a segunda chamada teria copiado — ou, pior, esquecido.
 */
async function corpoDaFuncao(
  error: { message: string; context?: unknown },
  seNaoChegar: string,
): Promise<{ mensagem: string; saude: SaudeDoToken | null }> {
  let mensagem = error.message;
  let saude: SaudeDoToken | null = null;

  const contexto = error.context;
  if (contexto instanceof Response) {
    try {
      const corpo = (await contexto.json()) as { erro?: unknown; saude?: unknown } | null;
      if (corpo && typeof corpo === 'object') {
        // O diagnostico do token (0048) vem no MESMO corpo do erro, e nao numa
        // segunda chamada: quem precisa dele esta lendo a falha agora.
        if (corpo.saude && typeof corpo.saude === 'object') saude = corpo.saude as SaudeDoToken;
        if (typeof corpo.erro === 'string') return { mensagem: corpo.erro, saude };
      }
    } catch {
      /* fica a mensagem bruta, que e melhor que nada */
    }
  }

  if (/failed to send a request/i.test(mensagem) || /fetch/i.test(mensagem)) {
    mensagem =
      `${seNaoChegar} O navegador nao conseguiu falar com o servidor. ` +
      'Confira a internet e tente de novo. Se insistir, me avise — pode ser a funcao fora do ar.';
  }

  return { mensagem, saude };
}

async function mensagemDaFuncao(
  error: { message: string; context?: unknown },
  seNaoChegar: string,
): Promise<string> {
  return (await corpoDaFuncao(error, seNaoChegar)).mensagem;
}

/**
 * Em modo exemplo, qual persona esta aberta. Comeca nula de proposito: a tela
 * de entrada tem de aparecer igual, senao a primeira tela da plataforma nunca
 * e exercitada por quem esta avaliando.
 *
 * Fica no sessionStorage porque recarregar a pagina nao pode derrubar a sessao:
 * em modo exemplo isso jogava de volta para o login a cada F5, e quem estava
 * avaliando lia como "a plataforma me deslogou". Com Supabase ligado quem
 * guarda a sessao e o proprio supabase-js.
 */
type Persona = 'dono' | 'equipe' | 'cliente';
const CHAVE_PERSONA = 'astart.exemplo.persona';

/** Qual papel cada persona de exemplo tem, para o mock cortar o dinheiro igual. */
const PAPEL_DA_PERSONA: Record<Persona, 'admin' | 'operacao' | 'cliente'> = {
  dono: 'admin',
  equipe: 'operacao',
  cliente: 'cliente',
};

function lerPersona(): Persona | null {
  try {
    const v = sessionStorage.getItem(CHAVE_PERSONA);
    return v === 'dono' || v === 'equipe' || v === 'cliente' ? v : null;
  } catch {
    // Navegador com armazenamento bloqueado: a plataforma continua, so nao
    // lembra a persona entre recargas.
    return null;
  }
}

function gravarPersona(v: Persona | null): void {
  try {
    if (v) sessionStorage.setItem(CHAVE_PERSONA, v);
    else sessionStorage.removeItem(CHAVE_PERSONA);
  } catch {
    /* idem */
  }
}

let personaExemplo: Persona | null = lerPersona();
definirPapelExemplo(personaExemplo ? PAPEL_DA_PERSONA[personaExemplo] : null);

function usarPersona(p: Persona | null): void {
  personaExemplo = p;
  gravarPersona(p);
  definirPapelExemplo(p ? PAPEL_DA_PERSONA[p] : null);
}

function exija<T>(valor: T | null | undefined, oQue: string): T {
  if (valor === null || valor === undefined) {
    throw new FalhaDados(`${oQue} não voltou do servidor.`);
  }
  return valor;
}

/** O RPC devolve jsonb. Aqui ele vira um tipo, com os campos conferidos. */
function lerSessao(bruta: unknown): Sessao {
  if (typeof bruta !== 'object' || bruta === null) return { tipo: 'anonimo' };
  const o = bruta as Record<string, unknown>;

  if (o['tipo'] === 'equipe' && typeof o['perfil'] === 'object' && o['perfil'] !== null) {
    const p = o['perfil'] as Record<string, unknown>;
    return {
      tipo: 'equipe',
      perfil: {
        userId: String(p['userId'] ?? ''),
        nome: (p['nome'] as string | null) ?? null,
        email: String(p['email'] ?? ''),
        papel: (p['papel'] as Perfil['papel']) ?? 'leitura',
        cargo: (p['cargo'] as string | null) ?? null,
        ativo: p['ativo'] !== false,
      },
    };
  }

  if (o['tipo'] === 'cliente' && Array.isArray(o['clientes'])) {
    const clientes: Cliente[] = (o['clientes'] as Record<string, unknown>[]).map((c) => ({
      id: String(c['id'] ?? ''),
      nome: String(c['nome'] ?? ''),
      slug: String(c['slug'] ?? ''),
      fusoHorario: String(c['fusoHorario'] ?? 'America/Sao_Paulo'),
      ativo: c['ativo'] !== false,
    }));
    const primeiro = clientes[0];
    // Acesso de cliente sem nenhum cliente ligado nao deveria existir; se
    // acontecer, e melhor cair como anonimo do que montar um portal vazio.
    if (!primeiro) return { tipo: 'anonimo' };
    return {
      tipo: 'cliente',
      nome: String(o['nome'] ?? ''),
      email: String(o['email'] ?? ''),
      clientes,
      clienteAtual: primeiro,
    };
  }

  return { tipo: 'anonimo' };
}

export async function sessaoAtual(): Promise<Sessao> {
  if (!sb) {
    if (personaExemplo === null) return { tipo: 'anonimo' };
    if (personaExemplo === 'dono') return SESSAO_DONO;
    return personaExemplo === 'equipe' ? SESSAO_EQUIPE : SESSAO_CLIENTE;
  }

  const { data: auth } = await sb.auth.getSession();
  if (!auth.session) return { tipo: 'anonimo' };

  const { data, error } = await sb.rpc('minha_sessao');
  if (error) throw new FalhaDados(`Não consegui identificar sua conta: ${error.message}`);
  return lerSessao(data);
}

export async function entrar(email: string, senha: string): Promise<void> {
  if (!sb) {
    // Em exemplo o e-mail escolhe a persona. A Raquel e operacao de proposito:
    // e o unico jeito de a demonstracao mostrar o que ela NAO ve.
    usarPersona(
      !email.includes('@astartstudio')
        ? 'cliente'
        : email.toLowerCase().startsWith('raquel')
          ? 'equipe'
          : 'dono',
    );
    return;
  }
  const { error } = await sb.auth.signInWithPassword({ email, password: senha });
  if (error) {
    throw new FalhaDados(
      /invalid login/i.test(error.message)
        ? 'E-mail ou senha incorretos.'
        : `Não consegui entrar: ${error.message}`,
    );
  }
}

/**
 * Por que a pessoa chegou na tela de senha.
 *
 * Nao e enfeite de interface: cada caso precisa de um texto diferente e de um
 * formulario diferente. Quem veio de um link que expirou nao pode ver um campo
 * de senha que vai falhar ao salvar — precisa ver o pedido de um link novo.
 */
export type MotivoDoLink = 'convite' | 'recuperacao' | 'trocar' | 'expirado' | 'semLink';

export async function motivoDoLink(): Promise<MotivoDoLink> {
  // O Supabase devolve o fracasso no hash, nao em erro de rede: um link velho
  // chega como `#error=access_denied&error_code=otp_expired`. Ler isso e o que
  // separa "escolha uma senha" de "este link nao serve mais".
  // `enderecoDeChegada`, nao `window.location`: o supabase-js ja limpou a barra
  // de endereco quando este codigo roda. Ver o comentario em supabase.ts.
  const hash = new URLSearchParams(enderecoDeChegada.hash.replace(/^#/, ''));
  if (hash.get('error')) return 'expirado';

  const tipo = hash.get('type');

  if (!sb) {
    // Em exemplo nao existe link de verdade. Sem pista no endereco, mostra o
    // caso do convite: e o que precisa ser visto numa demonstracao.
    if (tipo === 'recovery') return 'recuperacao';
    if (personaExemplo !== null) return 'trocar';
    return 'convite';
  }

  // `detectSessionInUrl` consome o endereco ao carregar, entao a sessao pode
  // levar um instante para existir. Sem esta espera a primeira renderizacao
  // diria "este link nao serve" para um link perfeitamente bom.
  let sessao = (await sb.auth.getSession()).data.session;
  if (!sessao && (tipo === 'invite' || tipo === 'recovery' || enderecoDeChegada.busca.includes('code='))) {
    await new Promise((r) => setTimeout(r, 600));
    sessao = (await sb.auth.getSession()).data.session;
  }

  if (!sessao) return 'semLink';
  if (tipo === 'invite') return 'convite';
  if (tipo === 'recovery') return 'recuperacao';
  return 'trocar';
}

export async function pedirLinkDeSenha(email: string): Promise<void> {
  if (!email.includes('@')) throw new FalhaDados('Escreva um e-mail valido.');
  if (!sb) return;

  const { error } = await sb.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/nova-senha`,
  });

  // Conta que nao existe NAO vira erro aqui, e e de proposito: a resposta tem
  // de ser a mesma para e-mail cadastrado e nao cadastrado, senao esta tela
  // vira um conferidor de quem trabalha na agencia para qualquer pessoa da
  // internet. Quem decide isso e a mensagem na tela, que fala no condicional.
  if (error) {
    throw new FalhaDados(
      /rate limit|too many/i.test(error.message)
        ? 'Voce pediu varios links seguidos. Espere alguns minutos e tente de novo.'
        : `Nao consegui enviar o link: ${error.message}`,
    );
  }
}

export async function definirSenha(senha: string): Promise<void> {
  if (!sb) return;

  const { error } = await sb.auth.updateUser({ password: senha });
  if (error) {
    throw new FalhaDados(
      /should be at least|password.*short/i.test(error.message)
        ? 'A senha e curta demais para o que o projeto exige.'
        : /same.*password|different from the old/i.test(error.message)
          ? 'Essa e a senha que voce ja usava. Escolha outra.'
          : /session|jwt|expired/i.test(error.message)
            ? 'O link que te trouxe aqui expirou antes de voce salvar. Peca outro e tente de novo.'
            : `Nao consegui salvar a senha: ${error.message}`,
    );
  }

  // A sessao do link morre aqui. A proxima entrada e com a senha digitada, o
  // que faz a pessoa descobrir HOJE que guardou a senha errada, e nao amanha.
  await sb.auth.signOut();
}

/**
 * Avisa quando a sessao muda por fora da tela: token que venceu e nao renovou,
 * `signOut()` disparado pela guarda, ou outra aba que saiu.
 *
 * Sem este ouvinte o provedor lia a sessao UMA vez, no carregamento, e nunca
 * mais — foi assim que a plataforma ficou afirmando que a pessoa estava dentro
 * enquanto o banco a tratava como visitante.
 */
export function aoMudarSessao(quando: (saiu: boolean) => void): () => void {
  if (!sb) return () => {};
  const { data } = sb.auth.onAuthStateChange((evento) => {
    if (evento === 'SIGNED_OUT' || evento === 'TOKEN_REFRESHED' || evento === 'SIGNED_IN') {
      quando(evento === 'SIGNED_OUT');
    }
  });
  return () => data.subscription.unsubscribe();
}

export async function entrarComoExemplo(persona: Persona): Promise<void> {
  usarPersona(persona);
}

export async function sair(): Promise<void> {
  usarPersona(null);
  if (sb) await sb.auth.signOut();
}

export async function painelEquipe(): Promise<PainelEquipe> {
  if (!sb) return painelEquipeExemplo();
  const { data, error } = await sb.rpc('painel_equipe');
  if (error) throw new FalhaDados(`Não consegui montar o painel: ${error.message}`);
  return exija(data as PainelEquipe | null, 'O painel da equipe');
}

export async function painelCliente(clienteId: string): Promise<PainelCliente> {
  if (!sb) return painelClienteExemplo(clienteId);
  const { data, error } = await sb.rpc('painel_cliente', { p_cliente: clienteId });
  if (error) throw new FalhaDados(`Não consegui montar o painel: ${error.message}`);
  return exija(data as PainelCliente | null, 'O painel deste cliente');
}

export async function listaClientes(): Promise<ClienteNaLista[]> {
  if (!sb) return listaClientesExemplo();
  const { data, error } = await sb.rpc('lista_clientes');
  if (error) throw new FalhaDados(`Não consegui carregar os clientes: ${error.message}`);
  return exija(data as ClienteNaLista[] | null, 'A lista de clientes');
}

export async function filaAprovacoes(): Promise<ItemNaFila[]> {
  if (!sb) return filaExemplo();
  const { data, error } = await sb.rpc('fila_aprovacoes');
  if (error) throw new FalhaDados(`Não consegui carregar a fila: ${error.message}`);
  return exija(data as ItemNaFila[] | null, 'A fila de aprovações');
}

export async function fichaCliente(clienteId: string): Promise<FichaCliente> {
  if (!sb) return exija(fichaExemplo(clienteId), 'A ficha deste cliente');
  const { data, error } = await sb.rpc('ficha_cliente', { p_cliente: clienteId });
  if (error) throw new FalhaDados(`Não consegui abrir o cliente: ${error.message}`);
  return exija(data as FichaCliente | null, 'A ficha deste cliente');
}

/**
 * CPF/CNPJ, e-mail e telefone de cobranca de um cliente que JA existe.
 *
 * Leitura separada da ficha de proposito: a `ficha_cliente` monta a tela
 * inteira e nao vale arriscar ela por tres campos de texto. Quem nao cuida do
 * dinheiro leva recusa do banco — documento de cliente e dado pessoal.
 */
export async function dadosDeCobranca(clienteId: string): Promise<DadosDeCobranca> {
  if (!sb) return dadosDeCobrancaExemplo(clienteId);
  const { data, error } = await sb.rpc('dados_de_cobranca', { p_cliente: clienteId });
  if (error) throw new FalhaDados(error.message);
  return exija(data as DadosDeCobranca | null, 'Os dados de cobrança');
}

/**
 * Grava o que mudou. Campo vazio NAO apaga o que estava lá: a funcao do banco
 * usa `coalesce`, porque abrir o formulario e salvar sem mexer em nada nao pode
 * zerar o CPF de um cliente que ja esta cobrando.
 */
export async function salvarDadosDeCobranca(
  clienteId: string,
  dados: { cnpjCpf?: string; email?: string; telefone?: string },
): Promise<void> {
  if (!sb) {
    try {
      salvarDadosDeCobrancaExemplo(clienteId, dados);
      return;
    } catch (x) {
      throw new FalhaDados(x instanceof Error ? x.message : 'Não consegui salvar.');
    }
  }
  const { error } = await sb.rpc('salvar_dados_de_cobranca', {
    p_cliente: clienteId,
    p_cnpj_cpf: dados.cnpjCpf?.trim() || null,
    p_email: dados.email?.trim() || null,
    p_telefone: dados.telefone?.trim() || null,
  });
  if (error) throw new FalhaDados(error.message);
}

/**
 * Responder e a unica escrita que o cliente faz na plataforma. A regra do
 * comentario obrigatorio esta aqui E na funcao do banco: a tela avisa antes,
 * a funcao recusa de todo jeito.
 */
export async function responderItem(
  itemId: string,
  decisao: Decisao,
  autorNome: string,
  comentario?: string,
): Promise<void> {
  if (decisao === 'com_ajustes' && !comentario?.trim()) {
    throw new FalhaDados('Escreva o que precisa mudar para pedir ajuste.');
  }

  if (!sb) {
    try {
      responderExemplo(itemId, decisao, autorNome, comentario);
    } catch (x) {
      throw new FalhaDados(x instanceof Error ? x.message : 'Não consegui registrar a resposta.');
    }
    return;
  }

  const { error } = await sb.rpc('responder_item', {
    p_item_id: itemId,
    p_decisao: decisao,
    p_autor_nome: autorNome,
    p_autor_tipo: 'cliente',
    p_comentario: comentario?.trim() ?? null,
  });
  if (error) {
    // A mensagem do banco ja vem em portugues e legivel: ela e a mensagem da
    // tela. Falha silenciosa e proibida, e falha traduzida duas vezes mente.
    throw new FalhaDados(error.message);
  }
}

export async function catalogo(): Promise<Catalogo> {
  if (!sb) return catalogoExemplo();
  const { data, error } = await sb.rpc('catalogo');
  if (error) throw new FalhaDados(`Não consegui carregar os serviços: ${error.message}`);
  return exija(data as Catalogo | null, 'O catálogo de serviços');
}

/**
 * Cadastra cliente e contrato de uma vez. A funcao do banco grava os dois na
 * mesma transacao: ou o cliente nasce inteiro, ou nao nasce. O endereco e unico,
 * entao um segundo envio do mesmo formulario volta como "ja existe" em vez de
 * abrir um cliente gemeo.
 */
export async function criarCliente(
  nome: string,
  servicos: ServicoEscolhido[],
  slug?: string,
  fuso = 'America/Sao_Paulo',
  // Cobrança. Vem junto e não depois: sem CPF/CNPJ o cliente não entra na fila
  // da Asaas, e a plataforma não tem como reclamar de um campo que ninguém
  // prometeu preencher.
  cobranca?: { cnpjCpf?: string; email?: string; telefone?: string },
): Promise<ClienteNovo> {
  if (!sb) {
    try {
      return criarClienteExemplo(nome, servicos, slug, cobranca);
    } catch (x) {
      throw new FalhaDados(x instanceof Error ? x.message : 'Não consegui cadastrar.');
    }
  }

  const { data, error } = await sb.rpc('criar_cliente', {
    p_nome: nome,
    p_servicos: servicos,
    p_slug: slug?.trim() || null,
    p_fuso: fuso,
    p_cnpj_cpf: cobranca?.cnpjCpf?.trim() || null,
    p_email_cobranca: cobranca?.email?.trim() || null,
    p_telefone: cobranca?.telefone?.trim() || null,
  });
  if (error) {
    // RLS recusando vira uma mensagem que ninguem entende. As outras mensagens
    // ja vem em portugues da propria funcao.
    throw new FalhaDados(
      /row-level security|permission denied/i.test(error.message)
        ? 'Seu acesso não cadastra clientes. Fale com quem administra a plataforma.'
        : error.message,
    );
  }
  return exija(data as ClienteNovo | null, 'O cliente cadastrado');
}

export async function projetoDoCliente(clienteId: string): Promise<ServicoNoProjeto[]> {
  if (!sb) return projetoExemplo(clienteId);
  const { data, error } = await sb.rpc('projeto_do_cliente', { p_cliente: clienteId });
  if (error) throw new FalhaDados(`Não consegui abrir o projeto: ${error.message}`);
  return exija(data as ServicoNoProjeto[] | null, 'O projeto deste cliente');
}

/** O item de aprovação do entregável, criando se ainda não existir. */
export async function itemDoEntregavel(entregavelId: string): Promise<string> {
  if (!sb) return itemDoEntregavelExemplo(entregavelId);
  const { data, error } = await sb.rpc('item_do_entregavel', { p_entregavel_id: entregavelId });
  if (error) throw new FalhaDados(error.message);
  return exija(data as string | null, 'O item deste entregável');
}

/**
 * Manda o lote para o cliente. A funcao do banco recusa o que ja esta na mao
 * dele em vez de reenviar: reenviar faria o mesmo material aparecer duas vezes
 * na fila do cliente.
 */
export async function enviarParaAprovacao(
  itemIds: string[],
  mensagem?: string,
): Promise<number> {
  if (!sb) {
    try {
      return enviarExemplo(itemIds, mensagem);
    } catch (x) {
      throw new FalhaDados(x instanceof Error ? x.message : 'Não consegui enviar.');
    }
  }
  const { data, error } = await sb.rpc('enviar_para_aprovacao', {
    p_item_ids: itemIds,
    p_mensagem: mensagem?.trim() || null,
  });
  if (error) throw new FalhaDados(error.message);
  const r = data as { enviados?: number } | null;
  return r?.enviados ?? 0;
}

/** O mês de conteúdo. `mes` é qualquer dia do mês, no formato AAAA-MM-DD. */
export async function calendarioDoCliente(
  clienteId: string,
  mes: string,
): Promise<MesDeConteudo> {
  if (!sb) return calendarioExemplo(clienteId, mes);
  const { data, error } = await sb.rpc('calendario_do_cliente', {
    p_cliente: clienteId,
    p_mes: mes,
  });
  if (error) throw new FalhaDados(`Não consegui abrir o mês: ${error.message}`);
  return exija(data as MesDeConteudo | null, 'O calendário deste cliente');
}

export async function criarPeca(
  clienteId: string,
  titulo: string,
  tipo: TipoPeca,
  dia: string,
  hora: string,
  legenda = '',
): Promise<void> {
  if (!sb) {
    try {
      criarPecaExemplo(clienteId, titulo, tipo, dia, hora, legenda);
      return;
    } catch (x) {
      throw new FalhaDados(x instanceof Error ? x.message : 'Não consegui criar a peça.');
    }
  }
  const { error } = await sb.rpc('criar_peca', {
    p_cliente: clienteId,
    p_titulo: titulo,
    p_tipo: tipo,
    p_dia: dia,
    p_hora: hora || '12:00',
    p_legenda: legenda,
  });
  if (error) {
    throw new FalhaDados(
      /row-level security|permission denied/i.test(error.message)
        ? 'Seu acesso não cria peças.'
        : error.message,
    );
  }
}

export async function moverPeca(pecaId: string, dia: string, hora?: string): Promise<void> {
  if (!sb) {
    try {
      moverPecaExemplo(pecaId, dia, hora);
      return;
    } catch (x) {
      throw new FalhaDados(x instanceof Error ? x.message : 'Não consegui mover a peça.');
    }
  }
  const { error } = await sb.rpc('mover_peca', {
    p_post: pecaId,
    p_dia: dia,
    p_hora: hora ?? null,
  });
  if (error) throw new FalhaDados(error.message);
}

export async function equipeEConvites(): Promise<EquipeEConvites> {
  if (!sb) return equipeEConvitesExemplo();
  const { data, error } = await sb.rpc('equipe_e_convites');
  if (error) throw new FalhaDados(`Não consegui carregar a equipe: ${error.message}`);
  return exija(data as EquipeEConvites | null, 'A equipe');
}

/**
 * Convidar passa pela Edge Function, nao por RPC: criar conta no Auth exige a
 * service role, e service role nunca chega ao navegador. A funcao confere pelo
 * JWT que quem pediu e admin — nao por um parametro que o front mandaria.
 */
/**
 * O mapa das chaves. NUNCA traz valor de segredo — a funcao do banco le o nome
 * no `vault.secrets` e a descriptografia nem acontece. O teste 24 cobra isso
 * procurando o valor na resposta.
 *
 * Nulo quando quem pergunta nao e admin: e mapa de onde os segredos ficam, e
 * isso e leitura de direcao.
 */
/** As contas de rede social de um cliente. Nulo quando ele nao tem publicacao. */
/**
 * Cria a publicacao como RASCUNHO, sem hora.
 *
 * A ordem e essa de proposito: o caminho do arquivo no bucket precisa do id do
 * post (0045), entao o post nasce primeiro, o arquivo entra depois, e agendar e
 * o ultimo passo — o unico que cobra se a midia esta completa.
 */
export async function criarPublicacao(p: PublicacaoNova): Promise<string> {
  if (!sb) return criarPublicacaoExemplo(p);
  const { data, error } = await sb.rpc('criar_publicacao', {
    p_cliente: p.clienteId,
    p_titulo: p.titulo,
    p_tipo: p.tipo,
    p_legenda: p.legenda,
    p_hashtags: p.hashtags,
    p_no_comentario: p.noComentario,
    p_contas: p.contas.length > 0 ? p.contas : null,
  });
  if (error) throw new FalhaDados(error.message);
  return (data as { id: string }).id;
}

export async function atualizarPublicacao(
  id: string,
  p: Partial<PublicacaoNova>,
): Promise<void> {
  if (!sb) {
    atualizarPublicacaoExemplo(id, p);
    return;
  }
  const { error } = await sb.rpc('atualizar_publicacao', {
    p_post: id,
    p_titulo: p.titulo ?? null,
    p_legenda: p.legenda ?? null,
    p_hashtags: p.hashtags ?? null,
    p_no_comentario: p.noComentario ?? null,
    p_tipo: p.tipo ?? null,
    p_contas: p.contas ?? null,
  });
  if (error) throw new FalhaDados(error.message);
}

/**
 * Agenda, ou posta agora — que e agendar para agora.
 *
 * `quando` nulo significa agora: o worker varre `agendado and agendado_para <=
 * now()` a cada minuto e pega na proxima rodada. Um caminho paralelo que
 * publicasse na hora teria outra retentativa e outro registro de erro.
 */
export async function agendarPublicacao(
  id: string,
  quando: string | null,
): Promise<{ quando: string; agora: boolean }> {
  if (!sb) return agendarPublicacaoExemplo(id, quando);
  const { data, error } = await sb.rpc('agendar_publicacao', { p_post: id, p_quando: quando });
  if (error) throw new FalhaDados(error.message);
  return data as { quando: string; agora: boolean };
}

/**
 * Apaga a peça e os arquivos dela.
 *
 * O banco devolve os caminhos no Storage e quem apaga os arquivos é ESTA
 * função, com a sessão de quem clicou — o mesmo desenho da exclusão de
 * galeria (0058). E aqui não é só estilo: o varredor de órfãos (0062) olha
 * só o bucket `galerias`, então arquivo de peça que ficasse para trás
 * ficaria para sempre.
 *
 * A remoção dos arquivos vem DEPOIS do banco e não derruba a operação se
 * falhar: a peça já não existe, e um arquivo órfão é um incômodo, não um
 * defeito que valha desfazer um apagar que a pessoa pediu.
 */
export async function apagarPublicacao(id: string): Promise<string> {
  if (!sb) return apagarPublicacaoExemplo(id);
  const { data, error } = await sb.rpc('apagar_publicacao', { p_post: id });
  if (error) throw new FalhaDados(error.message);

  const r = data as { titulo: string; caminhos: string[] };
  if (r.caminhos.length > 0) {
    try {
      await sb.storage.from('midias-posts').remove(r.caminhos);
    } catch {
      /* ver o comentário acima: órfão é incômodo, não motivo de erro na tela */
    }
  }
  return r.titulo;
}

/**
 * Para de tentar publicar, sem apagar nada.
 *
 * É a saída para a peça que já tentou: o log de publicação é permanente por
 * regra do banco (append-only desde a 0004), então ela não pode ser apagada —
 * mas pode sair da fila.
 */
export async function cancelarPublicacao(id: string): Promise<{ parados: number }> {
  if (!sb) return cancelarPublicacaoExemplo(id);
  const { data, error } = await sb.rpc('cancelar_publicacao', { p_post: id });
  if (error) throw new FalhaDados(error.message);
  return data as { parados: number };
}

/** Salva texto e data de um agendamento em uma única operação. */
export async function editarPublicacaoAgendada(
  id: string, p: Pick<Publicacao, 'titulo' | 'legenda' | 'hashtags' | 'noComentario'>,
  quandoLocal: string | null,
): Promise<void> {
  if (!sb) {
    const { editarPublicacaoAgendadaExemplo } = await import('./mock');
    editarPublicacaoAgendadaExemplo(id, p, quandoLocal);
    return;
  }
  const { error } = await sb.rpc('editar_publicacao_agendada', {
    p_post: id, p_titulo: p.titulo, p_legenda: p.legenda, p_hashtags: p.hashtags,
    p_no_comentario: p.noComentario, p_quando_local: quandoLocal,
  });
  if (error) throw new FalhaDados(error.message);
}

export async function publicacao(id: string): Promise<Publicacao | null> {
  if (!sb) return publicacaoExemplo(id);
  const { data, error } = await sb.rpc('publicacao', { p_post: id });
  if (error) throw new FalhaDados(`Nao consegui abrir a publicacao: ${error.message}`);
  return (data as Publicacao | null) ?? null;
}

export async function contasDoCliente(clienteId: string): Promise<ContaSocial[]> {
  if (!sb) return contasDoClienteExemplo(clienteId);
  const { data, error } = await sb.rpc('contas_do_cliente', { p_cliente: clienteId });
  if (error) throw new FalhaDados(`Nao consegui ler as contas: ${error.message}`);
  return (data as ContaSocial[] | null) ?? [];
}

/**
 * Os canais do cliente: uma linha por (conta × formato), com o motivo quando
 * aquele canal nao publica (0055).
 *
 * E UMA pergunta, nao duas. O compositor perguntava "formato?" e "onde
 * publica?" separado, e isso deixava montar Reel numa Pagina do Facebook, que
 * nao tem adaptador. A tela aceitava, o banco aceitava, e a recusa vinha na
 * hora de publicar — de madrugada, com o cliente sem receber nada.
 */
export async function canaisDoCliente(clienteId: string): Promise<Canal[]> {
  if (!sb) return canaisDoClienteExemplo(clienteId);
  const { data, error } = await sb.rpc('canais_do_cliente', { p_cliente: clienteId });
  if (error) throw new FalhaDados(`Nao consegui ler os canais: ${error.message}`);
  return (data as Canal[] | null) ?? [];
}

/**
 * Pergunta a Meta o que o token da agencia alcanca. Nao grava nada: existe para
 * a pessoa CONFERIR antes de salvar. Digitar um ig_user_id na mao e publicar no
 * escuro — o numero esta certo ou o post do cliente vai para a conta de outro.
 */
export async function descobrirContas(clienteId: string): Promise<ContaDescoberta[]> {
  if (!sb) return descobrirContasExemplo();
  const { data, error } = await sb.functions.invoke('conectar-conta', {
    body: { acao: 'descobrir', clienteId },
  });
  if (error) {
    const { mensagem, saude } = await corpoDaFuncao(error, 'Nao consegui falar com a Meta.');
    throw new FalhaDaMeta(mensagem, saude);
  }
  return (data as { contas: ContaDescoberta[] }).contas;
}

/**
 * Pergunta a Meta a saude do token da agencia (0048).
 *
 * Nao e o mesmo que `conectores()`: aquela diz se a chave esta CADASTRADA, esta
 * diz se ela FUNCIONA — tipo, validade e escopos. A diferenca entre as duas foi
 * o que fez a dona clicar em "Conectar conta" e levar um erro sem saber o que
 * consertar, com a chave cadastrada dez horas antes.
 */
export async function conferirTokenDaMeta(): Promise<SaudeDoToken> {
  if (!sb) return conferirTokenExemplo();
  const { data, error } = await sb.functions.invoke('conectar-conta', {
    body: { acao: 'conferir' },
  });
  if (error) {
    const { mensagem, saude } = await corpoDaFuncao(error, 'Nao consegui conferir o token.');
    throw new FalhaDaMeta(mensagem, saude);
  }
  return data as SaudeDoToken;
}

/**
 * Liga UM destino ao cliente.
 *
 * `plataforma` deixou de ser chumbada em 'instagram', e essa palavra chumbada
 * era o motivo de a Página do Facebook nunca ter sido conectável: a Edge
 * Function já aceitava as duas desde a 0055, a tela só nunca pediu a outra.
 * O adaptador da Página existe desde a 0072 e estava inalcançável.
 *
 * Uma Página descoberta vira ATÉ DOIS destinos — o Instagram vinculado a ela
 * e ela própria — e cada um é uma chamada destas.
 */
export async function salvarContaSocial(
  clienteId: string,
  conta: ContaDescoberta,
  plataforma: 'instagram' | 'facebook',
): Promise<void> {
  if (!sb) {
    salvarContaSocialExemplo(clienteId, conta, plataforma);
    return;
  }
  const { error } = await sb.functions.invoke('conectar-conta', {
    body: {
      acao: 'salvar',
      clienteId,
      plataforma,
      // O nome que a equipe vai ler na lista de destinos. No Instagram é o @;
      // na Página é o nome dela, que é como ela aparece no Facebook.
      nome: plataforma === 'instagram' ? (conta.igUsername ?? conta.pageName) : conta.pageName,
      // A Página leva `page_id` nos dois casos: no Instagram ele é o vínculo
      // que a Meta exige para alcançar a conta.
      igUserId: plataforma === 'instagram' ? conta.igUserId : null,
      pageId: conta.pageId,
    },
  });
  if (error) throw new FalhaDados(await mensagemDaFuncao(error, 'Nao consegui salvar a conta.'));
}

// ---------------------------------------------------------------------------
// O CONTRATO DE UM CLIENTE QUE JÁ EXISTE
//
// O banco sabe fazer isto desde a 0052 — "o contrato de um cliente que JÁ
// EXISTE" é o título daquela migration. Nunca houve tela. A dona pediu em voz
// alta ("preciso ficar liberada para alterar o valor e informações de clientes
// cadastrados"), eu construí o banco, escrevi os testes, e parei ali.
//
// Foi por isso que o valor da Publika teve de ser corrigido por SQL.
// ---------------------------------------------------------------------------

export async function servicosParaAdicionar(clienteId: string): Promise<ServicoDisponivel[]> {
  if (!sb) return servicosParaAdicionarExemplo(clienteId);
  const { data, error } = await sb.rpc('servicos_para_adicionar', { p_cliente: clienteId });
  if (error) throw new FalhaDados(`Nao consegui ler os servicos: ${error.message}`);
  return (data as ServicoDisponivel[] | null) ?? [];
}

/**
 * Muda o que já está contratado. Campo ausente = não mexe.
 *
 * `responsaveis` é a lista FINAL, não um acréscimo: mandar `[]` tira todo
 * mundo. É o mesmo contrato da `definir_responsaveis_do_servico` (0070), e a
 * razão é a mesma — a tela manda o que ficou marcado e não precisa saber o
 * que mudou.
 */
export async function alterarServico(id: string, d: ContratoEditado): Promise<void> {
  if (!sb) return alterarServicoExemplo(id, d);
  const { error } = await sb.rpc('alterar_servico_do_cliente', {
    p_cliente_servico: id,
    p_valor_centavos: d.valorCentavos ?? null,
    p_dia_vencimento: d.diaVencimento ?? null,
    p_parcelas: d.parcelas ?? null,
    p_entrega_em: d.entregaEm ?? null,
    p_data_evento: d.dataEvento ?? null,
    p_responsaveis: d.responsaveis ?? null,
    p_observacao: d.observacao ?? null,
    // Nulo e "nao mexe". Para APAGAR o nome, a tela manda um espaco: o
    // `btrim` do banco devolve vazio, e vazio vira nulo la.
    p_apelido: d.apelido === undefined ? null : (d.apelido.trim() || ' '),
  });
  if (error) throw new FalhaDados(error.message);
}

export async function adicionarServico(
  clienteId: string,
  d: ContratoEditado & { servico: string; formato: string; inicio: string },
): Promise<void> {
  if (!sb) return adicionarServicoExemplo(clienteId, d);
  const { error } = await sb.rpc('adicionar_servico_ao_cliente', {
    p_cliente: clienteId,
    p_servico: d.servico,
    p_formato: d.formato,
    p_valor_centavos: d.valorCentavos ?? null,
    p_dia_vencimento: d.diaVencimento ?? null,
    p_parcelas: d.parcelas ?? null,
    p_inicio: d.inicio,
    p_entrega_em: d.entregaEm ?? null,
    p_data_evento: d.dataEvento ?? null,
    p_responsaveis: d.responsaveis ?? null,
    p_observacao: d.observacao ?? null,
    // O nome desta linha (0090). Vazio vira nulo: "sem nome" quer dizer
    // "chame pelo nome do servico".
    p_apelido: d.apelido?.trim() || null,
    p_modulos: null,
  });
  if (error) throw new FalhaDados(error.message);
}

export async function mudarEstadoDoServico(
  id: string,
  estado: 'ativo' | 'pausado',
): Promise<void> {
  if (!sb) return mudarEstadoDoServicoExemplo(id, estado);
  const { error } = await sb.rpc('mudar_estado_do_servico', {
    p_cliente_servico: id,
    p_estado: estado,
  });
  if (error) throw new FalhaDados(error.message);
}

/** Encerrar guarda o histórico. Remover é para engano de cadastro. */
export async function encerrarServico(id: string, fim: string | null): Promise<void> {
  if (!sb) return encerrarServicoExemplo(id, fim);
  const { error } = await sb.rpc('encerrar_servico_do_cliente', {
    p_cliente_servico: id,
    p_fim: fim,
  });
  if (error) throw new FalhaDados(error.message);
}

export async function removerServico(id: string): Promise<void> {
  if (!sb) return removerServicoExemplo(id);
  const { error } = await sb.rpc('remover_servico_do_cliente', { p_cliente_servico: id });
  if (error) throw new FalhaDados(error.message);
}

// ---------------------------------------------------------------------------
// O LEAD DEPOIS DE CRIADO
//
// A 0071 deu ao Comercial um objetivo e três verbos: criar, anotar, mover. O
// que ficou de fora é tudo que vem DEPOIS — corrigir um telefone digitado
// errado, dizer que o lead virou cliente, e apagar o que entrou por engano.
// As três funções existiam no banco desde a 0071, testadas, sem caminho.
// ---------------------------------------------------------------------------

/** Nulo = não mexe. Para APAGAR um campo, o nome dele vai em `limpar`. */
export async function editarLead(id: string, d: {
  nome?: string | null;
  empresa?: string | null;
  whatsapp?: string | null;
  origem?: string | null;
  valorCentavos?: number | null;
  notas?: string | null;
  limpar?: string[];
}): Promise<void> {
  if (!sb) return editarLeadExemplo(id, d);
  const { error } = await sb.rpc('editar_lead', {
    p_lead: id,
    p_nome: d.nome ?? null,
    p_empresa: d.empresa ?? null,
    p_whatsapp: d.whatsapp ?? null,
    p_origem: d.origem ?? null,
    p_valor_centavos: d.valorCentavos ?? null,
    p_notas: d.notas ?? null,
    p_score: null,
    p_reuniao_em: null,
    p_limpar: d.limpar ?? null,
  });
  if (error) throw new FalhaDados(error.message);
}

/**
 * O lead virou cliente.
 *
 * Não cria o cliente — a `criar_cliente` já faz isso, com contrato e módulos.
 * Aqui só amarra os dois, para a história da venda não se perder quando o
 * cliente começa. Por isso a tela pede um cliente que JÁ existe, e manda
 * cadastrar antes quando não existe.
 */
export async function converterLead(id: string, clienteId: string): Promise<void> {
  if (!sb) return converterLeadExemplo(id, clienteId);
  const { error } = await sb.rpc('converter_lead', { p_lead: id, p_cliente: clienteId });
  if (error) throw new FalhaDados(error.message);
}

/** Só a direção, e nunca um lead que virou cliente. O banco recusa os dois. */
export async function apagarLead(id: string): Promise<void> {
  if (!sb) return apagarLeadExemplo(id);
  const { error } = await sb.rpc('apagar_lead', { p_lead: id });
  if (error) throw new FalhaDados(error.message);
}

export async function conectores(): Promise<Conector[] | null> {
  if (!sb) return conectoresExemplo();
  const { data, error } = await sb.rpc('estado_dos_conectores');
  if (error) throw new FalhaDados(`Nao consegui ler as integracoes: ${error.message}`);
  return (data as Conector[] | null) ?? null;
}

export async function convidar(pedido: PedidoDeConvite): Promise<void> {
  if (!sb) {
    try {
      convidarExemplo(pedido);
      return;
    } catch (x) {
      throw new FalhaDados(x instanceof Error ? x.message : 'Não consegui convidar.');
    }
  }

  // Para onde o convidado volta. A Edge Function sempre aceitou este campo — a
  // tela e que nunca mandava, e sem ele o Supabase devolvia a pessoa para a
  // raiz, onde ela caia dentro da plataforma SEM definir senha: entrava hoje e
  // ficava trancada fora amanha. Quem monta o endereco e a plataforma, nao a
  // tela, porque quem convida nao tem de saber disso.
  const { error } = await sb.functions.invoke('convidar', {
    body: { ...pedido, redirecionarPara: `${window.location.origin}/nova-senha` },
  });
  if (!error) return;

  throw new FalhaDados(await mensagemDaFuncao(error, 'Nao consegui convidar.'));
}

export async function revogarConvite(id: string): Promise<void> {
  if (!sb) {
    revogarConviteExemplo(id);
    return;
  }
  const { error } = await sb.rpc('revogar_convite', { p_convite: id });
  if (error) throw new FalhaDados(error.message);
}

export async function mudarAcesso(userId: string, ativo: boolean): Promise<void> {
  if (!sb) {
    try {
      mudarAcessoExemplo(userId, ativo);
      return;
    } catch (x) {
      throw new FalhaDados(x instanceof Error ? x.message : 'Não consegui mudar o acesso.');
    }
  }
  const { error } = await sb.rpc(ativo ? 'reativar_pessoa' : 'desativar_pessoa', {
    p_user_id: userId,
  });
  if (error) {
    throw new FalhaDados(
      /row-level security|permission denied/i.test(error.message)
        ? 'Só quem administra a plataforma muda acesso.'
        : error.message,
    );
  }
}

export async function tirarAcessoDoCliente(
  userId: string,
  clienteId: string,
  email: string,
): Promise<void> {
  if (!sb) {
    tirarAcessoDoClienteExemplo(email, clienteId);
    return;
  }
  const { error } = await sb.rpc('tirar_acesso_do_cliente', {
    p_user_id: userId,
    p_cliente: clienteId,
  });
  if (error) throw new FalhaDados(error.message);
}

// ---------------------------------------------------------------------------
// Galeria
// ---------------------------------------------------------------------------

export async function galeriasDoCliente(clienteId: string): Promise<GaleriaNaLista[]> {
  if (!sb) return galeriasExemplo(clienteId);
  const { data, error } = await sb.rpc('galerias_do_cliente', { p_cliente: clienteId });
  if (error) throw new FalhaDados(`Não consegui carregar as galerias: ${error.message}`);
  const lista = exija(data as GaleriaNaLista[] | null, 'As galerias deste cliente');

  // A `capa` vem como CAMINHO no balde privado (`<galeria>/mini/<id>.webp`),
  // porque funcao SQL nao assina nada. O cartao punha esse caminho direto no
  // `src` da imagem, e o navegador mostrava o icone de imagem quebrada.
  //
  // Esteve assim desde a 0034 e ninguem viu: a capa era uma faixa fina de 16:7
  // no alto do cartao, e faixa escura quebrada parece faixa escura. Quando ela
  // virou uma capa 4:3 de verdade, o defeito apareceu na primeira olhada.
  //
  // Uma assinatura so para todas as capas da tela: uma chamada por galeria
  // seria uma viagem de rede por cartao.
  const caminhos = [...new Set(lista.map((g) => g.capa).filter((c): c is string => !!c))];
  if (caminhos.length === 0) return lista;

  const { data: urls } = await sb.storage.from('galerias').createSignedUrls(caminhos, 3600);
  // Sem predicado de tipo aqui: o tipo do supabase-js traz `path` e `signedUrl`
  // anulaveis (e um `signedURL` legado), e afirmar um formato proprio nao
  // compila. Monta o mapa no laco, que e honesto e nao precisa de asserçao.
  const mapa = new Map<string, string>();
  for (const u of urls ?? []) {
    if (u.path && u.signedUrl) mapa.set(u.path, u.signedUrl);
  }

  // Capa que nao assinou vira `null`, nao caminho cru: o cartao sabe desenhar
  // o lugar vazio, e nao sabe desenhar um endereco que nao existe.
  return lista.map((g) => ({ ...g, capa: g.capa ? (mapa.get(g.capa) ?? null) : null }));
}

/**
 * A galeria nasce de uma captação, não do nada: é o trabalho que justifica o
 * álbum. Sem captação registrada, esta função cria uma na data de hoje.
 */
export async function criarGaleria(
  clienteId: string,
  titulo: string,
  sessaoId?: string,
): Promise<string> {
  if (!sb) return criarGaleriaExemplo(clienteId, titulo);

  let sessao = sessaoId;
  if (!sessao) {
    const { data, error } = await sb
      .from('sessoes_captacao')
      .insert({
        cliente_id: clienteId,
        titulo,
        data: new Date().toISOString().slice(0, 10),
        status: 'realizada',
      })
      .select('id')
      .single();
    if (error) {
      throw new FalhaDados(
        /row-level security|permission denied/i.test(error.message)
          ? 'Seu acesso não cria galeria.'
          : error.message,
      );
    }
    sessao = (data as { id: string }).id;
  }

  const { data, error } = await sb.rpc('criar_galeria', {
    p_sessao: sessao,
    p_titulo: titulo,
    p_recado: null,
  });
  if (error) throw new FalhaDados(error.message);
  return exija(data as string | null, 'A galeria');
}

export async function criarLinkGaleria(galeriaId: string): Promise<{ linkId: string; token: string }> {
  if (!sb) return criarLinkExemplo(galeriaId);
  const { data, error } = await sb.rpc('criar_link_galeria', { p_galeria: galeriaId });
  if (error) throw new FalhaDados(error.message);
  const linha = (data as { link_id: string; token: string }[] | null)?.[0];
  if (!linha) throw new FalhaDados('O link não voltou do servidor.');
  // O token aparece UMA vez, agora. Depois disto só existe o hash no banco.
  return { linkId: linha.link_id, token: linha.token };
}

export async function revogarLinkGaleria(linkId: string): Promise<void> {
  if (!sb) {
    revogarLinkExemplo(linkId);
    return;
  }
  const { error } = await sb.rpc('revogar_link_galeria', { p_link: linkId });
  if (error) throw new FalhaDados(error.message);
}

/**
 * Os itens de uma galeria para a equipe, com miniatura assinada. A equipe lê o
 * bucket direto (política do 0035), então não precisa passar pela Edge
 * Function do link — ela existe para quem NÃO tem conta.
 */
export async function itensDaGaleria(galeriaId: string): Promise<ItemGaleria[]> {
  if (!sb) {
    const { albumExemplo } = await import('./mock');
    return albumExemplo(galeriaId).itens;
  }

  const cliente = sb;
  const base = 'id, tipo, nome, miniatura_caminho, poster_caminho, largura, altura, duracao_s, tamanho_bytes';
  const buscar = (colunas: string) => cliente.from('galeria_itens')
    .select(colunas).eq('galeria_id', galeriaId).eq('pronto', true).order('ordem');
  let { data, error } = await buscar(base + ', secao_id');
  if (esquemaDeSecoesIndisponivel(error)) ({ data, error } = await buscar(base));
  if (error) throw new FalhaDados(`Não consegui abrir a galeria: ${error.message}`);

  const linhas = (data ?? []) as unknown as {
    id: string; tipo: 'foto' | 'video'; nome: string;
    miniatura_caminho: string | null; poster_caminho: string | null;
    largura: number | null; altura: number | null;
    duracao_s: number | null; tamanho_bytes: number | null; secao_id?: string | null;
  }[];

  const caminhos = linhas.map((l) => l.miniatura_caminho).filter((c): c is string => !!c);
  const assinadas = new Map<string, string>();
  if (caminhos.length) {
    const { data: urls } = await sb.storage.from('galerias').createSignedUrls(caminhos, 3600);
    for (const u of urls ?? []) if (u.path && u.signedUrl) assinadas.set(u.path, u.signedUrl);
  }

  return linhas.map((l) => ({
    id: l.id,
    tipo: l.tipo,
    nome: l.nome,
    miniatura: l.miniatura_caminho ? (assinadas.get(l.miniatura_caminho) ?? null) : null,
    poster: l.poster_caminho ? (assinadas.get(l.poster_caminho) ?? null) : null,
    largura: l.largura,
    altura: l.altura,
    duracao: l.duracao_s,
    bytes: l.tamanho_bytes,
    secaoId: l.secao_id ?? null,
  }));
}

/** O álbum que o cliente LOGADO abre, sem token nenhum. */
export async function albumDoCliente(galeriaId: string): Promise<Album> {
  if (!sb) {
    const { albumExemplo } = await import('./mock');
    return albumExemplo(galeriaId);
  }

  const [{ data: cabeca, error: e1 }, itens, secoes] = await Promise.all([
    sb.from('galerias')
      .select('titulo, recado, permite_download, capa_item_id, sessoes_captacao(data, clientes(nome))')
      .eq('id', galeriaId)
      .single(),
    itensDaGaleria(galeriaId),
    listarSecoesGaleria(galeriaId),
  ]);
  if (e1) throw new FalhaDados(`Não consegui abrir a galeria: ${e1.message}`);

  const { data: favs } = await sb
    .from('galeria_favoritos')
    .select('item_id')
    .eq('galeria_id', galeriaId);

  const c = cabeca as unknown as {
    titulo: string | null;
    recado: string | null;
    permite_download: boolean;
    capa_item_id: string | null;
    sessoes_captacao: { data: string; clientes: { nome: string } | null } | null;
  };

  // A capa e a miniatura de um dos itens que ja vieram assinados — nao vale
  // uma segunda assinatura so para ela.
  const capa = c.capa_item_id
    ? (itens.find((i) => i.id === c.capa_item_id)?.miniatura ?? null)
    : null;

  return {
    titulo: c.titulo ?? 'Galeria',
    recado: c.recado,
    cliente: c.sessoes_captacao?.clientes?.nome ?? null,
    quando: c.sessoes_captacao?.data ?? null,
    permiteDownload: c.permite_download,
    capa,
    capaItemId: c.capa_item_id,
    favoritos: ((favs ?? []) as { item_id: string }[]).map((f) => f.item_id),
    secoes: secoes ?? [],
    itens,
  };
}

/**
 * Tira a galeria do ar, ou devolve (0058).
 *
 * Arquivar e gaveta, nao revogacao: o link para de abrir porque
 * `galeria_por_token` recusa galeria arquivada, e desarquivar devolve o MESMO
 * link. Os arquivos ficam no balde.
 */
export async function arquivarGaleria(galeriaId: string, arquivar: boolean): Promise<void> {
  if (!sb) {
    const { arquivarGaleriaExemplo } = await import('./mock');
    arquivarGaleriaExemplo(galeriaId, arquivar);
    return;
  }
  const { error } = await sb.rpc('arquivar_galeria', {
    p_galeria: galeriaId,
    p_arquivar: arquivar,
  });
  if (error) throw new FalhaDados(error.message);
}

/**
 * Apaga a galeria de vez: as linhas E os arquivos (0058). Nao tem volta.
 *
 * A ORDEM importa, e e a mesma do resto do projeto: a linha primeiro, o
 * arquivo depois. Ao contrario, uma falha no meio deixaria a galeria apontando
 * para arquivo que nao existe — miniatura quebrada na cara do cliente. Do jeito
 * certo, uma falha no meio deixa arquivo orfao no balde: desperdicio, nao
 * defeito.
 *
 * Quem tira do balde e este navegador, com o JWT de quem clicou, porque e ele
 * que tem permissao no bucket — funcao SQL nao alcanca o storage.
 */
export async function excluirGaleria(
  galeriaId: string,
): Promise<{ titulo: string; itens: number; arquivosApagados: number; arquivosQueFicaram: number }> {
  if (!sb) {
    const { excluirGaleriaExemplo } = await import('./mock');
    return excluirGaleriaExemplo(galeriaId);
  }

  const { data, error } = await sb.rpc('excluir_galeria', { p_galeria: galeriaId });
  if (error) throw new FalhaDados(error.message);

  const r = data as { titulo: string; itens: number; caminhos: string[] };
  let apagados = 0;
  if (r.caminhos.length > 0) {
    // Em lotes: `remove` com milhares de caminhos de uma vez estoura o pedido.
    for (let i = 0; i < r.caminhos.length; i += 100) {
      const lote = r.caminhos.slice(i, i + 100);
      const { data: saiu, error: e } = await sb.storage.from('galerias').remove(lote);
      // O que o servidor devolveu, nao o que foi pedido: ver `apagarArquivosOrfaos`.
      if (!e) apagados += saiu?.length ?? 0;
    }
  }
  // O que NAO saiu do balde volta junto, contado.
  //
  // Antes esta funcao contava o que saiu e seguia, com um comentario meu
  // dizendo que o resto "e lixo no balde, nao defeito na tela". A primeira
  // metade estava certa — arquivo que nao sai nao desfaz a exclusao, e deixar
  // orfao e melhor que deixar galeria apontando para arquivo que sumiu. A
  // segunda metade era falha silenciosa, que e proibida aqui.
  //
  // O preco: 175 MB parados no balde da Astart, 60% do total, de uma galeria
  // apagada em 28/10 — e ninguem soube ate a dona perguntar onde as fotos
  // ficavam guardadas.
  return {
    titulo: r.titulo,
    itens: r.itens,
    arquivosApagados: apagados,
    arquivosQueFicaram: r.caminhos.length - apagados,
  };
}

/**
 * Arquivos no balde que nenhuma linha do banco referencia (0062).
 *
 * Existe porque 60% do balde da Astart era lixo e ninguem sabia: 369 arquivos,
 * 175 MB, de uma galeria apagada em 28/10 cujos arquivos ficaram. Descobri
 * medindo para responder "onde as fotos ficam guardadas?".
 *
 * `margemMinutos` nao e detalhe: o upload sobe o arquivo ANTES de gravar a
 * linha, entao durante uma subida ha arquivos sem dono que sao identicos a um
 * orfao. Sem a margem, uma faxina apagaria foto de cliente no meio do upload.
 */
export async function arquivosOrfaos(
  margemMinutos = 60,
): Promise<{ arquivos: number; bytes: number; caminhos: string[]; margemMinutos: number }> {
  if (!sb) {
    const { arquivosOrfaosExemplo } = await import('./mock');
    return arquivosOrfaosExemplo();
  }
  const { data, error } = await sb.rpc('arquivos_orfaos', { p_minutos: margemMinutos });
  if (error) throw new FalhaDados(error.message);
  return data as { arquivos: number; bytes: number; caminhos: string[]; margemMinutos: number };
}

/**
 * Tira do balde os arquivos que a funcao acima apontou.
 *
 * Quem apaga e o navegador de quem clicou, com o JWT dele — SQL nao alcanca o
 * storage, e a politica do balde ja diz quem pode. Em lotes de cem, como no
 * apagar galeria: `remove` com milhares de caminhos estoura o pedido.
 *
 * Devolve quantos sairam E quantos ficaram. Nunca so o primeiro: foi engolir o
 * segundo que deixou 175 MB acumularem sem aviso.
 */
export async function apagarArquivosOrfaos(
  caminhos: string[],
): Promise<{ apagados: number; ficaram: number }> {
  if (!sb) return { apagados: caminhos.length, ficaram: 0 };
  let apagados = 0;
  for (let i = 0; i < caminhos.length; i += 100) {
    const lote = caminhos.slice(i, i + 100);
    const { data, error } = await sb.storage.from('galerias').remove(lote);
    // `data.length`, NUNCA `lote.length`.
    //
    // `remove` devolve a lista do que realmente saiu. Quando a politica do
    // balde esconde o arquivo, ele nao acha nada, nao da erro, e devolve lista
    // vazia — e contar o tamanho do lote nesse caso reporta 369 apagados
    // tendo apagado zero. Foi o que aconteceu: a dona apertou apagar, a tela
    // disse que saiu tudo, e os 175 MB continuaram la.
    //
    // Ausencia de erro nao e prova de trabalho feito.
    if (!error) apagados += data?.length ?? 0;
  }
  return { apagados, ficaram: caminhos.length - apagados };
}

/**
 * Troca a capa da galeria (0057).
 *
 * A capa e a primeira coisa que o cliente ve ao abrir o link. A coluna
 * `capa_item_id` existia desde a 0034 e ninguem conseguia mexer nela: a
 * primeira foto entrava sozinha e ficava para sempre.
 */
export async function definirCapaGaleria(galeriaId: string, itemId: string | null): Promise<void> {
  if (!sb) {
    const { definirCapaExemplo } = await import('./mock');
    definirCapaExemplo(galeriaId, itemId);
    return;
  }
  const { error } = await sb.rpc('definir_capa_galeria', {
    p_galeria: galeriaId,
    p_item: itemId,
  });
  if (error) throw new FalhaDados(error.message);
}

/**
 * Tira UMA foto da galeria (0089).
 *
 * A dona: "as vezes mando foto errada". Antes disso a saida era refazer a
 * galeria inteira.
 *
 * O `delete` no banco e metade do trabalho. A outra metade e apagar os
 * ARQUIVOS do balde, e e por isso que a funcao do banco devolve os caminhos
 * em vez de so sumir com a linha: arquivo que ninguem mais referencia continua
 * ocupando espaco e nao aparece em lugar nenhum. Foi assim que 175 MB viraram
 * lixo invisivel em outubro.
 *
 * O que NAO saiu do balde volta contado, como em `excluirGaleria`. Falha
 * silenciosa e proibida aqui, e "o arquivo ficou" e uma falha pequena que vira
 * grande depois de cem vezes.
 */
export async function removerItemGaleria(itemId: string): Promise<{
  nome: string;
  eraCapa: boolean;
  sobram: number;
  arquivosApagados: number;
  arquivosQueFicaram: number;
}> {
  if (!sb) {
    const { removerItemGaleriaExemplo } = await import('./mock');
    return removerItemGaleriaExemplo(itemId);
  }

  const { data, error } = await sb.rpc('remover_item_galeria', { p_item: itemId });
  if (error) throw new FalhaDados(error.message);

  const r = data as {
    nome: string; eraCapa: boolean; sobram: number; caminhos: string[];
  };
  let apagados = 0;
  if (r.caminhos.length > 0) {
    // O `try` nao e decoracao: a LINHA JA FOI APAGADA quando se chega aqui.
    // Se a remocao do balde estourar (rede, sessao vencida), deixar o erro
    // subir faria a tela nao recarregar — e a foto continuaria aparecendo na
    // grade mesmo tendo sumido do banco. A pessoa clicaria de novo e levaria
    // "esta foto nao existe mais", sem entender nada.
    //
    // Arquivo que nao sai e um orfao, e orfao a gente conta e mostra.
    try {
      const { data: saiu, error: e } = await sb.storage.from('galerias').remove(r.caminhos);
      // O que o servidor devolveu, nao o que foi pedido.
      if (!e) apagados += saiu?.length ?? 0;
    } catch {
      apagados = 0;
    }
  }
  return {
    nome: r.nome,
    eraCapa: r.eraCapa,
    sobram: r.sobram,
    arquivosApagados: apagados,
    arquivosQueFicaram: r.caminhos.length - apagados,
  };
}

export async function favoritarItem(itemId: string, ligadoAgora: boolean): Promise<void> {
  if (!sb) {
    const { favoritarExemplo } = await import('./mock');
    favoritarExemplo(itemId, ligadoAgora);
    return;
  }
  const { error } = await sb.rpc('favoritar_item', { p_item: itemId, p_ligado: ligadoAgora });
  if (error) throw new FalhaDados(error.message);
}

/** Prévia de uma única foto do painel, com transformação no token assinado. */
export async function previaDoOriginal(
  galeriaId: string,
  itemId: string,
  transform: { width: number; height: number; quality: number; resize: 'contain' },
): Promise<string | null> {
  if (!sb) return null;
  const { data: item, error } = await sb.from('galeria_itens')
    .select('caminho, poster_caminho').eq('galeria_id', galeriaId).eq('id', itemId).eq('pronto', true).maybeSingle();
  if (error || !item?.caminho) return null;
  const drive = caminhoDoDrive(item.caminho);
  const caminho = drive ? item.poster_caminho : item.caminho;
  if (!caminho) return null;
  const { data } = await sb.storage.from('galerias').createSignedUrl(caminho, 900, drive ? undefined : { transform });
  return data?.signedUrl ?? null;
}

/**
 * URLs dos originais para o cliente logado. Ele lê o bucket por política
 * (0035), então assina direto — sem passar pela função do link.
 */
export async function urlsDosOriginais(
  galeriaId: string,
  itemId?: string,
): Promise<{ id: string; nome: string; bytes: number | null; url: string | null }[]> {
  if (!sb) {
    const { urlsExemplo } = await import('./mock');
    return urlsExemplo(itemId);
  }

  let consulta = sb
    .from('galeria_itens')
    .select('id, nome, caminho, tamanho_bytes')
    .eq('galeria_id', galeriaId)
    .eq('pronto', true)
    .order('ordem');
  if (itemId) consulta = consulta.eq('id', itemId);

  const { data, error } = await consulta;
  if (error) throw new FalhaDados(error.message);
  const linhas = (data ?? []) as { id: string; nome: string; caminho: string; tamanho_bytes: number | null }[];
  if (linhas.length === 0) return [];

  const storage = linhas.filter(l => !caminhoDoDrive(l.caminho)).map(l => l.caminho);
  const [urls, drive] = await Promise.all([
    storage.length ? sb.storage.from('galerias').createSignedUrls(storage, 60 * 60 * 6) : null,
    linhas.some(l => caminhoDoDrive(l.caminho))
      ? chamarDriveItens<{urls: {id:string;url:string}[]}>('baixar', galeriaId) : null,
  ]);
  const mapa = new Map((urls?.data ?? []).map((u) => [u.path, u.signedUrl]));
  const mapaDrive = new Map((drive?.urls ?? []).map(u => [u.id, u.url]));

  return linhas.map((l) => ({
    id: l.id,
    nome: l.nome,
    bytes: l.tamanho_bytes,
    url: (caminhoDoDrive(l.caminho) ? mapaDrive.get(l.id) : mapa.get(l.caminho)) ?? null,
  }));
}

// ---------------------------------------------------------------------------
// Financeiro
// ---------------------------------------------------------------------------

/** `mes` é qualquer dia do mês, AAAA-MM-DD. Omitido, é o mês corrente. */
/** A arvore de categorias, para o formulario de lançamento ter o que oferecer. */
export async function categoriasFinanceiras(): Promise<CategoriaFinanceira[]> {
  if (!sb) return categoriasFinanceirasExemplo();
  const { data, error } = await sb.rpc('categorias_financeiras');
  if (error) throw new FalhaDados(`Não consegui carregar as categorias: ${error.message}`);
  return (data as CategoriaFinanceira[] | null) ?? [];
}

export async function criarLancamento(d: LancamentoNovo): Promise<string> {
  if (!sb) return criarLancamentoExemplo(d);
  const { data, error } = await sb.rpc('criar_lancamento', {
    p_descricao: d.descricao,
    p_subcategoria: d.subcategoriaId,
    p_valor_centavos: d.valorCentavos,
    p_vencimento: d.vencimento,
    p_competencia: d.competencia,
    p_cliente: d.clienteId,
    p_contraparte: d.contraparte,
    p_forma: d.forma,
    p_liquidado_em: d.liquidadoEm,
  });
  if (error) throw new FalhaDados(error.message);
  return exija(data as string | null, 'O lançamento criado');
}

/** O dinheiro andou. Duas vezes e recusado pelo banco, dizendo a data da primeira. */
export async function liquidarLancamento(
  id: string, em?: string | null, forma?: string | null,
): Promise<void> {
  if (!sb) return liquidarLancamentoExemplo(id, em ?? null, forma ?? null);
  const { error } = await sb.rpc('liquidar_lancamento', {
    p_lancamento: id, p_em: em ?? null, p_forma: forma ?? null,
  });
  if (error) throw new FalhaDados(error.message);
}

export async function estornarLancamento(id: string): Promise<void> {
  if (!sb) return estornarLancamentoExemplo(id);
  const { error } = await sb.rpc('estornar_lancamento', { p_lancamento: id });
  if (error) throw new FalhaDados(error.message);
}

export async function cancelarLancamento(id: string): Promise<void> {
  if (!sb) return cancelarLancamentoExemplo(id);
  const { error } = await sb.rpc('cancelar_lancamento', { p_lancamento: id });
  if (error) throw new FalhaDados(error.message);
}

export async function editarLancamento(
  id: string, d: Partial<LancamentoNovo> & { limpar?: string[] },
): Promise<void> {
  if (!sb) return editarLancamentoExemplo(id, d);
  const { error } = await sb.rpc('editar_lancamento', {
    p_lancamento: id,
    p_descricao: d.descricao ?? null,
    p_subcategoria: d.subcategoriaId ?? null,
    p_valor_centavos: d.valorCentavos ?? null,
    p_vencimento: d.vencimento ?? null,
    p_competencia: d.competencia ?? null,
    p_cliente: d.clienteId ?? null,
    p_contraparte: d.contraparte ?? null,
    p_forma: d.forma ?? null,
    p_limpar: d.limpar ?? null,
  });
  if (error) throw new FalhaDados(error.message);
}

/** Só a direção, e nunca linha liquidada: dinheiro que andou é história. */
export async function apagarLancamento(id: string): Promise<void> {
  if (!sb) return apagarLancamentoExemplo(id);
  const { error } = await sb.rpc('apagar_lancamento', { p_lancamento: id });
  if (error) throw new FalhaDados(error.message);
}

/**
 * Quantos contratos entram na rodada do mes. Nulo quando quem le nao cuida
 * do dinheiro — nulo e "nao te mostro", nao "sao zero".
 */
export async function contratosACobrar(mes?: string): Promise<number | null> {
  if (!sb) return contratosACobrarExemplo(mes);
  const { data, error } = await sb.rpc('contratos_a_cobrar', { p_competencia: mes ?? null });
  if (error) throw new FalhaDados(`Não consegui contar os contratos: ${error.message}`);
  return (data as number | null) ?? null;
}

/**
 * Lanca as mensalidades do mes. Idempotente: apertar duas vezes nao cobra
 * duas vezes, e o resultado diz quantas ja existiam.
 */
export async function gerarCobrancasDoMes(mes?: string): Promise<RodadaDeCobranca> {
  if (!sb) return gerarCobrancasDoMesExemplo(mes);
  const { data, error } = await sb.rpc('gerar_cobrancas_do_mes', { p_competencia: mes ?? null });
  if (error) throw new FalhaDados(`Não consegui gerar as cobranças: ${error.message}`);
  return exija(data as RodadaDeCobranca | null, 'O resultado da cobrança');
}

export async function painelFinanceiro(mes?: string): Promise<PainelFinanceiro> {
  if (!sb) return painelFinanceiroExemplo(mes);
  const { data, error } = await sb.rpc('painel_financeiro', { p_mes: mes ?? null });
  if (error) {
    throw new FalhaDados(
      /permission denied|row-level security/i.test(error.message)
        ? 'Seu acesso não abre o financeiro.'
        : `Não consegui abrir o financeiro: ${error.message}`,
    );
  }
  return exija(data as PainelFinanceiro | null, 'O financeiro do mês');
}

/**
 * A conta de UM cliente. A mesma função serve a equipe e o próprio cliente: o
 * RLS é que decide quais lançamentos cada um alcança, então a tela não precisa
 * de dois caminhos.
 */
export async function financeiroDoCliente(clienteId: string): Promise<FinanceiroDoCliente> {
  if (!sb) return financeiroDoClienteExemplo(clienteId);
  const { data, error } = await sb.rpc('financeiro_do_cliente', { p_cliente: clienteId });
  if (error) throw new FalhaDados(`Não consegui abrir as cobranças: ${error.message}`);
  return exija(data as FinanceiroDoCliente | null, 'As cobranças deste cliente');
}

// ---------------------------------------------------------------------------
// Fila de publicação e agenda
// ---------------------------------------------------------------------------

export async function filaPublicacao(): Promise<PecaNaFila[]> {
  if (!sb) return filaPublicacaoExemplo();
  const { data, error } = await sb.rpc('fila_publicacao');
  if (error) throw new FalhaDados(`Não consegui carregar a fila: ${error.message}`);
  return exija(data as PecaNaFila[] | null, 'A fila de publicação');
}

/**
 * Monta o instante a partir do dia + hora LOCAL e do fuso do compromisso.
 *
 * Deixar `new Date('2026-11-20T09:00')` resolver sozinho usa o fuso do
 * NAVEGADOR: a mesma gravação marcada de outro lugar nasceria em outra hora.
 * Aqui o fuso é dito, e é o do compromisso.
 */
function instante(dia: string, hora: string | null, fuso: string): string {
  const [a, m, d] = dia.split('-').map(Number) as [number, number, number];
  const [h, min] = (hora ?? '00:00').split(':').map(Number) as [number, number];
  // Descobre o deslocamento do fuso NAQUELE dia (horário de verão muda).
  const chute = Date.UTC(a, m - 1, d, h, min);
  const comoLa = new Date(
    new Date(chute).toLocaleString('en-US', { timeZone: fuso }),
  ).getTime();
  const comoUtc = new Date(
    new Date(chute).toLocaleString('en-US', { timeZone: 'UTC' }),
  ).getTime();
  return new Date(chute + (comoUtc - comoLa)).toISOString();
}

const FUSO_PADRAO = 'America/Sao_Paulo';

/** O estado da ponte com o Google, para a tela de Ajustes. */
export async function minhaAgendaGoogle(): Promise<AgendaGoogle> {
  if (!sb) return minhaAgendaGoogleExemplo();
  const { data, error } = await sb.rpc('minha_agenda_google');
  if (error) throw new FalhaDados(`Não consegui ver a ligação com o Google: ${error.message}`);
  return (data as AgendaGoogle | null) ?? { ligada: false };
}

export async function ligarAgendaGoogle(calendarId: string): Promise<void> {
  if (!sb) return ligarAgendaGoogleExemplo(calendarId);
  const { error } = await sb.rpc('ligar_agenda_google', { p_calendar_id: calendarId });
  if (error) throw new FalhaDados(error.message);
}

export async function desligarAgendaGoogle(): Promise<void> {
  if (!sb) return desligarAgendaGoogleExemplo();
  const { error } = await sb.rpc('desligar_agenda_google');
  if (error) throw new FalhaDados(error.message);
}

export async function criarCompromisso(c: CompromissoNovo): Promise<string> {
  if (!sb) return criarCompromissoExemplo(c);
  const { data, error } = await sb.rpc('criar_compromisso', {
    p_titulo: c.titulo,
    p_quando: instante(c.dia, c.diaInteiro ? '00:00' : c.hora, FUSO_PADRAO),
    p_termina_em: c.diaInteiro || !c.horaFim ? null : instante(c.dia, c.horaFim, FUSO_PADRAO),
    p_dia_inteiro: c.diaInteiro,
    p_cliente: c.clienteId,
    // `p_responsavel` continua indo: a funcao do banco aceita os dois e usa a
    // lista quando ela vem. Mandar so a lista quebraria qualquer chamada
    // antiga que ainda estivesse no ar.
    p_responsavel: c.pessoasIds[0] ?? null,
    p_pessoas: c.pessoasIds,
    p_convidar_cliente: c.convidarCliente,
    p_local: c.local,
    p_observacao: c.observacao,
    p_fuso: FUSO_PADRAO,
  });
  if (error) throw new FalhaDados(error.message);
  return exija(data as string | null, 'O compromisso criado');
}

export async function compromisso(id: string): Promise<CompromissoNaFicha> {
  if (!sb) return compromissoExemplo(id);
  const { data, error } = await sb.rpc('compromisso', { p_compromisso: id });
  if (error) throw new FalhaDados(error.message);
  return exija(data as CompromissoNaFicha | null, 'O compromisso');
}

export async function editarCompromisso(
  id: string, c: CompromissoNovo & { fuso?: string },
): Promise<void> {
  if (!sb) return editarCompromissoExemplo(id, c);
  const fuso = c.fuso ?? FUSO_PADRAO;
  const limpar: string[] = [];
  if (c.diaInteiro || !c.horaFim) limpar.push('fim');
  if (!c.clienteId) limpar.push('cliente');
  if (c.pessoasIds.length === 0) limpar.push('responsavel');
  if (!c.local) limpar.push('local');
  if (!c.observacao) limpar.push('observacao');
  const { error } = await sb.rpc('editar_compromisso', {
    p_compromisso: id,
    p_titulo: c.titulo,
    p_quando: instante(c.dia, c.diaInteiro ? '00:00' : c.hora, fuso),
    p_termina_em: c.diaInteiro || !c.horaFim ? null : instante(c.dia, c.horaFim, fuso),
    p_dia_inteiro: c.diaInteiro,
    p_cliente: c.clienteId,
    p_responsavel: c.pessoasIds[0] ?? null,
    p_pessoas: c.pessoasIds,
    p_convidar_cliente: c.convidarCliente,
    p_local: c.local,
    p_observacao: c.observacao,
    p_limpar: limpar,
  });
  if (error) throw new FalhaDados(error.message);
}

/**
 * Quem recebe o convite pelo lado do cliente (0091).
 *
 * A tela pergunta ANTES de salvar, e escreve o nome na frente da pessoa:
 * convidar o cliente e uma acao que sai da plataforma e chega na caixa de
 * entrada de outra pessoa. Marcar sem saber para quem vai e o jeito de
 * convidar o cliente errado.
 */
export async function contatoDeAgendaDoCliente(
  clienteId: string,
): Promise<ContatoDeAgenda | null> {
  if (!sb) {
    const { contatoDeAgendaExemplo } = await import('./mock');
    return contatoDeAgendaExemplo(clienteId);
  }
  const { data, error } = await sb.rpc('contato_de_agenda_do_cliente', {
    p_cliente: clienteId,
  });
  if (error) throw new FalhaDados(error.message);
  return (data as ContatoDeAgenda | null) ?? null;
}

export async function apagarCompromisso(id: string): Promise<void> {
  if (!sb) return apagarCompromissoExemplo(id);
  const { error } = await sb.rpc('apagar_compromisso', { p_compromisso: id });
  if (error) throw new FalhaDados(error.message);
}

export async function agenda(de: string, ate: string): Promise<EventoNaAgenda[]> {
  if (!sb) return agendaExemplo(de, ate);
  const { data, error } = await sb.rpc('agenda', { p_de: de, p_ate: ate });
  if (error) throw new FalhaDados(`Não consegui abrir a agenda: ${error.message}`);
  return exija(data as EventoNaAgenda[] | null, 'A agenda');
}

// ---------------------------------------------------------------------------
// Grid
// ---------------------------------------------------------------------------

/**
 * O feed como ele vai ficar. A capa vem como CAMINHO no bucket privado, não
 * como endereço: quem assina é esta função, com validade curta. O cliente lê o
 * bucket pela política da 0038 — a mesma chamada serve aos dois lados.
 */
export async function gridDoCliente(clienteId: string): Promise<ItemDoGrid[]> {
  if (!sb) return gridExemplo(clienteId);
  const { data, error } = await sb.rpc('grid_do_cliente', { p_cliente: clienteId });
  if (error) throw new FalhaDados(`Não consegui abrir o grid: ${error.message}`);
  const itens = exija(data as ItemDoGrid[] | null, 'O grid deste cliente');

  const caminhos = itens.map((i) => i.capa).filter((c): c is string => !!c);
  if (caminhos.length === 0) return itens;

  const { data: urls } = await sb.storage.from('midias-posts').createSignedUrls(caminhos, 3600);
  const mapa = new Map((urls ?? []).map((u) => [u.path, u.signedUrl]));
  // Capa que não assinou vira null, não vira endereço quebrado: a tela mostra o
  // bloco vazio com o título, que é melhor que um ícone de imagem partida.
  return itens.map((i) => ({ ...i, capa: i.capa ? (mapa.get(i.capa) ?? null) : null }));
}

// ---------------------------------------------------------------------------
// Feedbacks (NPS)
// ---------------------------------------------------------------------------

export function mesAtualNps(): string {
  const partes = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit',
  }).formatToParts(new Date());
  const parte = (tipo: string) => partes.find((p) => p.type === tipo)?.value;
  return `${parte('year')}-${parte('month')}`;
}

export type AcessoNps = 'pronto' | 'sem-acesso' | 'indisponivel';

export async function acessoNpsDoCliente(clienteId: string): Promise<AcessoNps> {
  const ficha = await fichaCliente(clienteId);
  if (!ficha.cliente.ativo || !ficha.modulos.includes('nps')) return 'indisponivel';
  return ficha.contatos.some((contato) => contato.ativo) ? 'pronto' : 'sem-acesso';
}

export async function abrirPesquisaNps(clienteId: string, mes: string): Promise<void> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes) || mes > mesAtualNps() || mes.startsWith('0000-')) {
    throw new FalhaDados('Escolha o mês atual ou um mês anterior.');
  }
  const acesso = await acessoNpsDoCliente(clienteId);
  if (acesso === 'indisponivel') {
    throw new FalhaDados('O feedback não está disponível no portal deste cliente.');
  }
  if (acesso === 'sem-acesso') {
    throw new FalhaDados('O acesso ao portal mudou. Confira “Dar acesso” na ficha do cliente.');
  }
  const competencia = `${mes}-01`;
  if (!sb) return abrirPesquisaNpsExemplo(clienteId, competencia);

  const { data, error: erroUsuario } = await sb.auth.getUser();
  if (erroUsuario || !data.user) throw new FalhaDados('Entre novamente para abrir a pesquisa.');
  // Neste módulo, enviada_em marca a abertura no portal. Não aciona mensageria.
  const { error } = await sb.from('nps_pesquisas').insert({
    cliente_id: clienteId, competencia, enviada_em: new Date().toISOString(), criado_por: data.user.id,
  });
  if (error?.code === '23505') throw new FalhaDados('Já existe uma pesquisa para este cliente nesse mês.');
  if (error?.code === '42501') throw new FalhaDados('Seu perfil não pode abrir pesquisas de feedback.');
  if (error) throw new FalhaDados('Não consegui abrir a pesquisa. Tente de novo.');
}

export async function npsResumo(): Promise<ResumoNps> {
  if (!sb) return npsResumoExemplo();
  const { data, error } = await sb.rpc('nps_resumo');
  if (error) throw new FalhaDados(`Não consegui carregar os feedbacks: ${error.message}`);
  return exija(data as ResumoNps | null, 'Os feedbacks');
}

export async function npsDoCliente(clienteId: string): Promise<NpsDoCliente> {
  if (!sb) return npsDoClienteExemplo(clienteId);
  const { data, error } = await sb.rpc('nps_do_cliente', { p_cliente: clienteId });
  if (error) throw new FalhaDados(`Não consegui abrir o feedback: ${error.message}`);
  return exija(data as NpsDoCliente | null, 'O feedback deste cliente');
}

/**
 * A nota do cliente. A função do banco recusa a segunda resposta da mesma
 * pesquisa: responder duas vezes mudaria o NPS do mês com uma opinião só.
 */
export async function responderNps(
  pesquisaId: string,
  nota: number,
  comentario?: string,
): Promise<void> {
  if (nota < 0 || nota > 10 || !Number.isInteger(nota)) {
    throw new FalhaDados('A nota vai de 0 a 10.');
  }
  if (!sb) {
    try {
      responderNpsExemplo(pesquisaId, nota, comentario);
      return;
    } catch (x) {
      throw new FalhaDados(x instanceof Error ? x.message : 'Não consegui registrar a nota.');
    }
  }
  const { error } = await sb.rpc('responder_nps', {
    p_pesquisa: pesquisaId,
    p_nota: nota,
    p_comentario: comentario?.trim() || null,
  });
  if (error) throw new FalhaDados(error.message);
}

// ---------------------------------------------------------------------------
// Comercial
// ---------------------------------------------------------------------------

export async function funil(): Promise<Funil> {
  if (!sb) return funilExemplo();
  const { data, error } = await sb.rpc('funil');
  if (error) throw new FalhaDados(`Não consegui abrir o funil: ${error.message}`);
  return exija(data as Funil | null, 'O funil');
}

export async function moverLead(leadId: string, etapa: EtapaLead, motivo?: string): Promise<void> {
  if (etapa === 'perdido' && !motivo?.trim()) {
    throw new FalhaDados('Escreva o motivo para marcar como perdido.');
  }
  if (!sb) {
    try {
      moverLeadExemplo(leadId, etapa, motivo);
      return;
    } catch (x) {
      throw new FalhaDados(x instanceof Error ? x.message : 'Não consegui mover o lead.');
    }
  }
  const { error } = await sb.rpc('mover_lead', {
    p_lead: leadId,
    p_etapa: etapa,
    p_motivo: motivo?.trim() || null,
  });
  if (error) throw new FalhaDados(error.message);
}

// ---------------------------------------------------------------------------
// Campanhas, ambientes e chamados
// ---------------------------------------------------------------------------

export async function campanhasDoCliente(clienteId: string): Promise<RelatorioDeCampanha[]> {
  if (!sb) return campanhasExemplo(clienteId);
  const { data, error } = await sb.rpc('campanhas_do_cliente', { p_cliente: clienteId });
  if (error) throw new FalhaDados(`Não consegui abrir as campanhas: ${error.message}`);
  return exija(data as RelatorioDeCampanha[] | null, 'As campanhas deste cliente');
}

export async function ambientesDoCliente(clienteId: string): Promise<AmbientesDoCliente> {
  if (!sb) return ambientesExemplo(clienteId);
  const { data, error } = await sb.rpc('ambientes_do_cliente', { p_cliente: clienteId });
  if (error) throw new FalhaDados(`Não consegui abrir o site: ${error.message}`);
  return exija(data as AmbientesDoCliente | null, 'O site deste cliente');
}

export async function abrirChamado(
  clienteId: string,
  titulo: string,
  descricao?: string,
  prioridade: 'baixa' | 'media' | 'alta' | 'urgente' = 'media',
): Promise<void> {
  if (!titulo.trim()) throw new FalhaDados('Diga em uma linha o que está acontecendo.');
  if (!sb) {
    try {
      abrirChamadoExemplo(clienteId, titulo, descricao, prioridade);
      return;
    } catch (x) {
      throw new FalhaDados(x instanceof Error ? x.message : 'Não consegui abrir o chamado.');
    }
  }
  const { error } = await sb.rpc('abrir_chamado', {
    p_cliente: clienteId,
    p_titulo: titulo.trim(),
    p_descricao: descricao?.trim() || null,
    p_prioridade: prioridade,
  });
  if (error) throw new FalhaDados(error.message);
}

// ---------------------------------------------------------------------------
// O que só o admin faz
// ---------------------------------------------------------------------------

/**
 * Troca o papel de alguém da equipe. A função do banco recusa duas coisas que
 * a tela não deve nem tentar: quem não é admin mudando papel, e o último admin
 * se rebaixando — isso trancaria a plataforma para todo mundo.
 */
export async function mudarPapel(userId: string, papel: PapelEquipe): Promise<void> {
  if (!sb) {
    try {
      mudarPapelExemplo(userId, papel);
      return;
    } catch (x) {
      throw new FalhaDados(x instanceof Error ? x.message : 'Não consegui mudar o papel.');
    }
  }
  const { error } = await sb.rpc('mudar_papel', { p_user_id: userId, p_papel: papel });
  if (error) throw new FalhaDados(error.message);
}

/** Tira o cliente do ar: encerra o contrato e fecha o portal dele. Não apaga. */
export async function desativarCliente(clienteId: string): Promise<void> {
  if (!sb) {
    try {
      desativarClienteExemplo(clienteId);
      return;
    } catch (x) {
      throw new FalhaDados(x instanceof Error ? x.message : 'Não consegui tirar do ar.');
    }
  }
  const { error } = await sb.rpc('desativar_cliente', { p_cliente: clienteId });
  if (error) throw new FalhaDados(error.message);
}

export async function reativarCliente(clienteId: string): Promise<void> {
  if (!sb) {
    try {
      reativarClienteExemplo(clienteId);
      return;
    } catch (x) {
      throw new FalhaDados(x instanceof Error ? x.message : 'Não consegui reativar.');
    }
  }
  const { error } = await sb.rpc('reativar_cliente', { p_cliente: clienteId });
  if (error) throw new FalhaDados(error.message);
}

/**
 * Apaga de verdade. Existe para o cliente cadastrado errado: com qualquer
 * histórico, a função do banco recusa e manda tirar do ar.
 */
/**
 * Apaga o cliente de verdade — as linhas E os arquivos (0060).
 *
 * Ate a 0060 isto recusava cliente com qualquer historico e mandava desativar.
 * A dona decidiu o contrario: "pode apagar, nao deixa em historico que
 * sobrecarrega a memoria. apagou apagou".
 *
 * O cascade do banco leva as linhas; os ARQUIVOS nao, porque funcao SQL nao
 * alcanca o Storage. Sem este segundo passo, apagar um cliente deixaria as
 * fotos das galerias e as midias dos posts orfas no balde — a mesma sobrecarga,
 * agora invisivel. Por isso a funcao devolve os caminhos agrupados por balde e
 * quem remove e este navegador, com o JWT de quem clicou.
 *
 * A ordem e linha primeiro, arquivo depois, igual ao resto do projeto: ao
 * contrario, uma falha no meio deixaria tela apontando para arquivo que nao
 * existe. Do jeito certo, deixa arquivo orfao — desperdicio, nao defeito.
 */
export async function removerCliente(clienteId: string): Promise<ResumoDaRemocao> {
  if (!sb) {
    try {
      return removerClienteExemplo(clienteId);
    } catch (x) {
      throw new FalhaDados(x instanceof Error ? x.message : 'Não consegui remover.');
    }
  }

  const { data, error } = await sb.rpc('remover_cliente', { p_cliente: clienteId });
  if (error) throw new FalhaDados(error.message);

  const r = data as {
    nome: string;
    publicacoes: number;
    aprovacoes: number;
    lancamentos: number;
    captacoes: number;
    contas: number;
    documentos: number;
    arquivos: { galerias: string[]; midias: string[]; documentos: string[] };
  };

  let apagados = 0;
  for (const [balde, caminhos] of [
    ['galerias', r.arquivos.galerias],
    ['midias-posts', r.arquivos.midias],
    ['documentos', r.arquivos.documentos],
  ] as const) {
    // Em lotes: `remove` com milhares de caminhos de uma vez estoura o pedido.
    for (let i = 0; i < caminhos.length; i += 100) {
      const lote = caminhos.slice(i, i + 100);
      const { error: e } = await sb.storage.from(balde).remove(lote);
      // Arquivo que nao sai nao desfaz a remocao — a linha ja foi. Conta o que
      // saiu e segue: o resto e lixo no balde, nao defeito na tela.
      if (!e) apagados += lote.length;
    }
  }

  return {
    nome: r.nome,
    publicacoes: r.publicacoes,
    aprovacoes: r.aprovacoes,
    lancamentos: r.lancamentos,
    captacoes: r.captacoes,
    contas: r.contas,
    documentos: r.documentos,
    arquivosApagados: apagados,
  };
}

// ---------------------------------------------------------------------------
// Os links de aprovação (o lado da equipe)
// ---------------------------------------------------------------------------

export async function enviosDoCliente(clienteId: string): Promise<EnvioNaFicha[]> {
  if (!sb) return enviosExemplo(clienteId);
  const { data, error } = await sb.rpc('envios_do_cliente', { p_cliente: clienteId });
  if (error) throw new FalhaDados(`Não consegui carregar os envios: ${error.message}`);
  return exija(data as EnvioNaFicha[] | null, 'Os envios deste cliente');
}

/**
 * Cria o link que o cliente abre sem conta. O token aparece UMA vez, agora:
 * depois disto só existe o hash no banco. Por isso a tela copia na hora.
 */
export async function criarLinkAprovacao(envioId: string): Promise<string> {
  if (!sb) {
    try {
      return criarLinkAprovacaoExemplo(envioId).token;
    } catch (x) {
      throw new FalhaDados(x instanceof Error ? x.message : 'Não consegui criar o link.');
    }
  }
  const { data, error } = await sb.rpc('criar_link_aprovacao', { p_envio_id: envioId });
  if (error) throw new FalhaDados(error.message);
  const linha = (data as { link_id: string; token: string }[] | null)?.[0];
  if (!linha) throw new FalhaDados('O link não voltou do servidor.');
  return linha.token;
}

export async function revogarLinkAprovacao(linkId: string): Promise<void> {
  if (!sb) {
    revogarLinkAprovacaoExemplo(linkId);
    return;
  }
  const { error } = await sb.rpc('revogar_link_aprovacao', { p_link: linkId });
  if (error) throw new FalhaDados(error.message);
}

// ---------------------------------------------------------------------------
// O quadro de tarefas (0065)
//
// Uma chamada para o quadro inteiro: o RLS ja decide quais cartoes entram, e
// filtrar no navegador seria confiar no navegador.
// ---------------------------------------------------------------------------

export async function quadroDeTarefas(
  de?: string | null,
  ate?: string | null,
): Promise<QuadroDeTarefas> {
  if (!sb) {
    const { quadroExemplo } = await import('./mock');
    return quadroExemplo(de ?? null, ate ?? null);
  }
  const { data, error } = await sb.rpc('quadro_de_tarefas', {
    p_de: de ?? null,
    p_ate: ate ?? null,
  });
  if (error) throw new FalhaDados(error.message);
  return exija(data as QuadroDeTarefas | null, 'O quadro');
}

export async function criarTarefa(t: TarefaNova): Promise<string> {
  if (!sb) {
    const { criarTarefaExemplo } = await import('./mock');
    return criarTarefaExemplo(t);
  }
  const { data, error } = await sb.rpc('criar_tarefa', {
    p_titulo: t.titulo,
    p_coluna: t.colunaId ?? null,
    p_responsavel: t.responsavelId ?? null,
    p_cliente: t.clienteId ?? null,
    p_prazo: t.prazo ?? null,
    p_detalhe: t.detalhe ?? null,
  });
  if (error) throw new FalhaDados(error.message);
  return exija(data as string | null, 'A tarefa');
}

/**
 * O arrastar do kanban.
 *
 * `para` e a posicao 1-based dentro da coluna de destino. Quem renumera e o
 * banco: duas pessoas arrastando ao mesmo tempo com a tela decidindo os
 * numeros dariam duas ordens diferentes para o mesmo quadro.
 */
export async function moverTarefa(id: string, colunaId: string, para?: number): Promise<void> {
  if (!sb) {
    const { moverTarefaExemplo } = await import('./mock');
    moverTarefaExemplo(id, colunaId, para ?? null);
    return;
  }
  const { error } = await sb.rpc('mover_tarefa', {
    p_tarefa: id,
    p_coluna: colunaId,
    p_para: para ?? null,
  });
  if (error) throw new FalhaDados(error.message);
}

/**
 * `limpar` existe porque nulo quer dizer "nao mexe neste campo". Sem ele nao
 * haveria como TIRAR o responsavel, o cliente ou o prazo de uma tarefa.
 */
export async function editarTarefa(
  id: string,
  mudanca: Partial<TarefaNova>,
  limpar: ('responsavel' | 'cliente' | 'prazo' | 'detalhe')[] = [],
): Promise<void> {
  if (!sb) {
    const { editarTarefaExemplo } = await import('./mock');
    editarTarefaExemplo(id, mudanca, limpar);
    return;
  }
  const { error } = await sb.rpc('editar_tarefa', {
    p_tarefa: id,
    p_titulo: mudanca.titulo ?? null,
    p_detalhe: mudanca.detalhe ?? null,
    p_responsavel: mudanca.responsavelId ?? null,
    p_cliente: mudanca.clienteId ?? null,
    p_prazo: mudanca.prazo ?? null,
    p_limpar: limpar,
  });
  if (error) throw new FalhaDados(error.message);
}

export async function apagarTarefa(id: string): Promise<void> {
  if (!sb) {
    const { apagarTarefaExemplo } = await import('./mock');
    apagarTarefaExemplo(id);
    return;
  }
  const { data, error } = await sb.rpc('apagar_tarefa', { p_tarefa: id });
  if (error) throw new FalhaDados(error.message);

  // Os anexos saem do balde JUNTO. SQL nao alcanca o storage, entao a funcao
  // devolve os caminhos e quem apaga e o navegador. Sem este trecho, apagar
  // cartao com anexo repetiria exatamente o vazamento das galerias.
  const caminhos = (data as { caminhos?: string[] } | null)?.caminhos ?? [];
  if (caminhos.length > 0) {
    await sb.storage.from('tarefas').remove(caminhos);
  }
}

export async function mencionarNaTarefa(id: string, perfilId: string): Promise<void> {
  if (!sb) {
    const { mencionarExemplo } = await import('./mock');
    mencionarExemplo(id, perfilId, true);
    return;
  }
  const { error } = await sb.rpc('mencionar_na_tarefa', { p_tarefa: id, p_perfil: perfilId });
  if (error) throw new FalhaDados(error.message);
}

export async function tirarMencaoDaTarefa(id: string, perfilId: string): Promise<void> {
  if (!sb) {
    const { mencionarExemplo } = await import('./mock');
    mencionarExemplo(id, perfilId, false);
    return;
  }
  const { error } = await sb.rpc('tirar_mencao_da_tarefa', { p_tarefa: id, p_perfil: perfilId });
  if (error) throw new FalhaDados(error.message);
}

// --- as colunas, que a dona pediu editaveis

export async function criarColunaDeTarefa(nome: string): Promise<string> {
  if (!sb) {
    const { colunaExemplo } = await import('./mock');
    return colunaExemplo('criar', nome);
  }
  const { data, error } = await sb.rpc('criar_coluna_de_tarefa', { p_nome: nome });
  if (error) throw new FalhaDados(error.message);
  return exija(data as string | null, 'A coluna');
}

export async function renomearColunaDeTarefa(id: string, nome: string): Promise<void> {
  if (!sb) {
    const { colunaExemplo } = await import('./mock');
    colunaExemplo('renomear', nome, id);
    return;
  }
  const { error } = await sb.rpc('renomear_coluna_de_tarefa', { p_coluna: id, p_nome: nome });
  if (error) throw new FalhaDados(error.message);
}

export async function moverColunaDeTarefa(id: string, para: number): Promise<void> {
  if (!sb) {
    const { colunaExemplo } = await import('./mock');
    colunaExemplo('mover', String(para), id);
    return;
  }
  const { error } = await sb.rpc('mover_coluna_de_tarefa', { p_coluna: id, p_para: para });
  if (error) throw new FalhaDados(error.message);
}

export async function apagarColunaDeTarefa(id: string): Promise<void> {
  if (!sb) {
    const { colunaExemplo } = await import('./mock');
    colunaExemplo('apagar', '', id);
    return;
  }
  const { error } = await sb.rpc('apagar_coluna_de_tarefa', { p_coluna: id });
  if (error) throw new FalhaDados(error.message);
}

// ---------------------------------------------------------------------------
// Anexo no cartao (0066)
//
// O arquivo vai DIRETO do navegador para o balde, com o JWT de quem esta
// logado — a politica do balde e quem autoriza. Depois a linha. A ordem
// importa: registrar antes deixaria o cartao mostrando anexo cujo arquivo nao
// existe se a subida falhar no meio.
// ---------------------------------------------------------------------------

const BALDE_TAREFAS = 'tarefas';

export async function anexarNaTarefa(
  tarefaId: string,
  arquivo: File,
): Promise<void> {
  if (!sb) {
    const { anexarExemplo } = await import('./mock');
    anexarExemplo(tarefaId, arquivo.name, arquivo.type, arquivo.size);
    return;
  }

  const ponto = arquivo.name.lastIndexOf('.');
  const ext = ponto > 0 ? arquivo.name.slice(ponto + 1).toLowerCase() : 'bin';
  const caminho = `${tarefaId}/${crypto.randomUUID()}.${ext}`;

  const { error: eSubida } = await sb.storage
    .from(BALDE_TAREFAS)
    .upload(caminho, arquivo, { contentType: arquivo.type || undefined });
  if (eSubida) throw new FalhaDados(eSubida.message);

  const { error } = await sb.rpc('registrar_arquivo_da_tarefa', {
    p_tarefa: tarefaId,
    p_nome: arquivo.name,
    p_caminho: caminho,
    p_tipo: arquivo.type || null,
    p_bytes: arquivo.size,
  });
  if (error) {
    // A linha nao entrou: tira o arquivo, senao fica orfao no balde. E a
    // licao dos 175 MB das galerias, no caminho de ida desta vez.
    await sb.storage.from(BALDE_TAREFAS).remove([caminho]);
    throw new FalhaDados(error.message);
  }
}

/** URL de vida curta para abrir o anexo. Balde privado: nada fica solto. */
export async function urlDoAnexo(caminho: string): Promise<string> {
  if (!sb) return caminho;
  const { data, error } = await sb.storage
    .from(BALDE_TAREFAS)
    .createSignedUrl(caminho, 60 * 10);
  if (error) throw new FalhaDados(error.message);
  return exija(data?.signedUrl ?? null, 'O endereço do anexo');
}

export async function tirarAnexoDaTarefa(arquivoId: string): Promise<void> {
  if (!sb) {
    const { tirarAnexoExemplo } = await import('./mock');
    tirarAnexoExemplo(arquivoId);
    return;
  }
  const { data, error } = await sb.rpc('tirar_arquivo_da_tarefa', { p_arquivo: arquivoId });
  if (error) throw new FalhaDados(error.message);
  const caminho = data as string | null;
  if (caminho) await sb.storage.from(BALDE_TAREFAS).remove([caminho]);
}


// ---------------------------------------------------------------------------
// O comercial que deixa trabalhar (0071)
//
// A dona: "eu nao consigo mexer em nada. (...) ela tem que ter um fundamento,
// um objetivo". O objetivo e responder "com quem eu preciso falar hoje, e o
// que eu combinei da ultima vez" — e tudo aqui serve a essa pergunta.
// ---------------------------------------------------------------------------

/** O que vence hoje, o que atrasou, e quem ficou SEM proxima data. */
export async function agendaComercial(): Promise<AgendaComercial> {
  if (!sb) return agendaComercialExemplo();
  const { data, error } = await sb.rpc('agenda_comercial');
  if (error) throw new FalhaDados(`Não consegui abrir a agenda: ${error.message}`);
  return exija(data as AgendaComercial | null, 'A agenda do comercial');
}

/** Pede só o nome. Formulário de dez campos é formulário que não se preenche. */
export async function criarLead(d: {
  nome: string; empresa?: string | null; whatsapp?: string | null;
  origem?: string | null; valorCentavos?: number | null;
  proximoPasso?: string | null; proximoEm?: string | null;
}): Promise<string> {
  if (!sb) return criarLeadExemplo(d);
  const { data, error } = await sb.rpc('criar_lead', {
    p_nome: d.nome,
    p_empresa: d.empresa ?? null,
    p_whatsapp: d.whatsapp ?? null,
    p_origem: d.origem ?? null,
    p_valor_centavos: d.valorCentavos ?? null,
    p_proximo_passo: d.proximoPasso ?? null,
    p_proximo_em: d.proximoEm ?? null,
  });
  if (error) throw new FalhaDados(error.message);
  return data as string;
}

/**
 * Anota o que foi conversado, carimba a data e marca o proximo passo — as tres
 * de uma vez, de proposito. Separadas, a terceira nunca e feita, e lead sem
 * proximo passo e lead esquecido.
 */
export async function registrarInteracaoDoLead(
  leadId: string, oque: string, proximoPasso?: string | null, proximoEm?: string | null,
): Promise<void> {
  if (!sb) { registrarInteracaoExemplo(leadId, oque, proximoPasso, proximoEm); return; }
  const { error } = await sb.rpc('registrar_interacao_do_lead', {
    p_lead: leadId,
    p_oque: oque,
    p_proximo_passo: proximoPasso ?? null,
    p_proximo_em: proximoEm ?? null,
  });
  if (error) throw new FalhaDados(error.message);
}

// ---------------------------------------------------------------------------
// O lead que chega do anuncio (0092)
//
// A dona: "ai chega um lead pra mim, dai ele vai direto pro sistema, o sistema
// registra esse lead". O lead cai no funil sozinho; esta lista e a prova de
// vida do caminho — e a unica forma de distinguir "o Google nao esta mandando"
// de "esta mandando e esta falhando aqui".
// ---------------------------------------------------------------------------

/** As ultimas chegadas de anuncio, com o erro quando houve. */
export async function leadsRecebidos(limite = 20): Promise<LeadRecebido[]> {
  if (!sb) return leadsRecebidosExemplo();
  const { data, error } = await sb.rpc('leads_recebidos_recentes', { p_limite: limite });
  if (error) {
    throw new FalhaDados(`Não consegui ver o que chegou dos anúncios: ${error.message}`);
  }
  // Nulo aqui e "voce nao e da equipe", nao "nao chegou nada": a tela de quem
  // nao pode ver simplesmente nao mostra o bloco.
  return (data as LeadRecebido[] | null) ?? [];
}
