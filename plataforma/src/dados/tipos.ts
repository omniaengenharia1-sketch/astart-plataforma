// =============================================================================
// Os tipos espelham o schema de supabase/migrations. Quando um divergir, o
// banco esta certo e este arquivo esta errado.
// =============================================================================

export type PapelEquipe = 'admin' | 'operacao' | 'financeiro' | 'leitura';
export type PapelCliente = 'principal' | 'financeiro' | 'leitura';
export type FormatoContrato = 'projeto' | 'recorrente' | 'pontual';
export type StatusServico = 'ativo' | 'pausado' | 'encerrado';

export type EstadoAprovacao =
  | 'produzindo'
  | 'em_aprovacao'
  | 'com_ajustes'
  | 'aprovado'
  | 'declinado';

/** Entregavel sem item ainda nao comecou. A view do banco devolve 'a_fazer'. */
export type EstadoEntregavel = EstadoAprovacao | 'a_fazer';

export type TipoItem = 'peca' | 'entregavel';

export type ChaveServico =
  | 'branding'
  | 'identidade_visual'
  | 'audiovisual'
  | 'website'
  | 'sistemas'
  | 'gestao_digital';

export type ChaveModulo =
  | 'marcos' | 'entregaveis' | 'acervo' | 'galeria'
  | 'calendario' | 'grid' | 'publicacao' | 'campanhas'
  | 'ambientes' | 'manutencao' | 'integracoes'
  | 'financeiro' | 'contrato' | 'nps';

export interface Perfil {
  userId: string;
  nome: string | null;
  email: string;
  papel: PapelEquipe;
  cargo: string | null;
  ativo: boolean;
}

export interface Cliente {
  id: string;
  nome: string;
  slug: string;
  fusoHorario: string;
  ativo: boolean;
}

export interface ServicoContratado {
  id: string;
  clienteId: string;
  servico: ChaveServico;
  servicoNome: string;
  /**
   * O nome que a dona deu a ESTA linha: "Ensaio cortesia", "Aniversário da
   * Zilda" (migration 0090).
   *
   * Existe porque o mesmo serviço pode entrar mais de uma vez no mesmo
   * cliente — ela deu um ensaio de graça para a dona Zilda e depois fez o
   * aniversário por R$ 500, e os dois são audiovisual. Sem um nome por linha,
   * a tela mostraria "Audiovisual" duas vezes e o boleto também.
   *
   * Nulo quer dizer "chame pelo nome do serviço".
   */
  apelido: string | null;
  formato: FormatoContrato;
  status: StatusServico;
  /**
   * Quem cuida — LISTA, desde a 0070.
   *
   * Era um nome so. A dona: "as vezes o cliente e cuidado por mais de uma
   * pessoa". Vazia quer dizer que ninguem foi posto ainda, e a tela diz
   * isso em vez de ficar em branco.
   */
  responsaveis: string[];
  /**
   * Centavos. Nunca float: centavo perdido em cobranca vira ligacao de cliente.
   *
   * Nulo quando quem esta lendo nao cuida do dinheiro (migration 0039). Nulo e
   * "nao te mostro", nao "e zero" — a tela esconde o campo em vez de dizer que
   * o cliente nao paga nada.
   */
  valorCentavos: number | null;
  diaVencimento: number | null;
  parcelas: number | null;
  inicio: string;
  entregaEm: string | null;
  /**
   * Os três abaixo chegaram com a 0075, quando a tela de EDITAR nasceu.
   *
   * Sem eles o formulário abriria vazio e salvaria por cima do que estava
   * valendo. Os ids de quem cuida são ids, e não nomes, porque é o que a
   * `alterar_servico_do_cliente` recebe — e porque duas pessoas podem se
   * chamar igual.
   */
  dataEvento: string | null;
  observacao: string | null;
  responsaveisIds: string[];
  fim: string | null;
}

/** O que a edição de um contrato manda de volta. Nulo = não mexe. */
export interface ContratoEditado {
  /** O nome desta linha do contrato (0090). */
  apelido?: string;
  valorCentavos?: number | null;
  diaVencimento?: number | null;
  parcelas?: number | null;
  entregaEm?: string | null;
  dataEvento?: string | null;
  responsaveis?: string[];
  observacao?: string | null;
}

export interface ServicoDisponivel {
  chave: string;
  nome: string;
  formatos: string[];
}

export interface ItemAprovacao {
  id: string;
  clienteId: string;
  clienteNome: string;
  tipo: TipoItem;
  estado: EstadoAprovacao;
  titulo: string;
  enviadoEm: string | null;
  respondidoEm: string | null;
  respondidoPor: string | null;
}

/** Uma linha do "precisa de voce" do Inicio da equipe. */
export interface Pendencia {
  id: string;
  clienteId: string;
  clienteNome: string;
  oQue: string;
  quando: string;
  rota: string;
  acao: string;
  urgente: boolean;
}

export interface SaidaDoDia {
  id: string;
  hora: string;
  clienteNome: string;
  tipo: string;
}

export interface CompromissoDaSemana {
  id: string;
  data: string;
  titulo: string;
  responsavelNome: string | null;
}

export interface PainelEquipe {
  hoje: string;
  pendencias: Pendencia[];
  saiHoje: SaidaDoDia[];
  semana: CompromissoDaSemana[];
  esperandoCliente: number;
  /** Nulo para quem nao cuida do dinheiro. */
  vencidoCentavos: number | null;
}

export interface ResumoRedes {
  publicados: number;
  agendados: number;
  esperandoVoce: number;
  emProducao: number;
}

export interface ResumoProjeto {
  servicoNome: string;
  total: number;
  entregues: number;
  fase: string;
  proximo: string | null;
}

export interface ResumoCaptacao {
  proximaData: string | null;
  proximoTitulo: string | null;
  ultimaTitulo: string | null;
  ultimaFotos: number;
  ultimaVideos: number;
}

export interface Cobranca {
  id: string;
  descricao: string;
  valorCentavos: number;
  vencimento: string | null;
  situacao: 'previsto' | 'atrasado' | 'recebido' | 'pago' | 'cancelado';
}

export interface PainelCliente {
  cliente: Cliente;
  modulos: ChaveModulo[];
  paraAprovar: ItemAprovacao[];
  proximaCobranca: Cobranca | null;
  npsPendente: boolean;
  redes: ResumoRedes | null;
  projeto: ResumoProjeto | null;
  captacao: ResumoCaptacao | null;
}

/** Quem esta logado. A plataforma inteira se decide por este tipo. */
export type Sessao =
  | { tipo: 'anonimo' }
  | { tipo: 'equipe'; perfil: Perfil }
  | { tipo: 'cliente'; nome: string; email: string; clientes: Cliente[]; clienteAtual: Cliente };

// --- as listas de dentro (migration 0027) ------------------------------------

/** Uma linha da tela Clientes. */
export interface ClienteNaLista {
  id: string;
  nome: string;
  slug: string;
  servicos: string[];
  responsaveis: string[];
  /** Itens que voltaram com ajuste: a bola está com a equipe. */
  precisaDeVoce: number;
  /** Itens enviados e sem resposta: a bola está com o cliente. */
  esperandoCliente: number;
  /** Nulos para quem nao cuida do dinheiro: a coluna sai da tabela. */
  mensalCentavos: number | null;
  unicoCentavos: number | null;
}

/** Uma linha da fila de aprovações, de qualquer cliente, dos dois tipos. */
export interface ItemNaFila extends ItemAprovacao {
  /** O último comentário do item, para a fila não precisar abrir o item. */
  comentario: string | null;
}

export interface ContatoCliente {
  userId: string;
  nome: string;
  email: string;
  papel: PapelCliente;
  ativo: boolean;
}

export interface PendenciaCurta {
  id: string;
  tipo: TipoItem;
  titulo: string;
  quando: string | null;
}

export interface Movimento {
  quando: string;
  oQue: string;
}

export interface FichaCliente {
  cliente: Cliente;
  modulos: ChaveModulo[];
  servicos: ServicoContratado[];
  contatos: ContatoCliente[];
  pendencias: PendenciaCurta[];
  movimentos: Movimento[];
  mensalCentavos: number | null;
  unicoCentavos: number | null;
}

/** As três respostas que `responder_item()` aceita. */
export type Decisao = 'aprovado' | 'com_ajustes' | 'declinado';

// --- o cadastro (migration 0028) --------------------------------------------

export interface ModuloDoServico {
  chave: ChaveModulo;
  nome: string;
  /** Opcional = só liga se for marcado no contrato. */
  opcional: boolean;
}

export interface ServicoCatalogo {
  chave: ChaveServico;
  nome: string;
  /** Nulo = o cadastro pergunta o formato. Hoje só o Audiovisual. */
  formatoPadrao: FormatoContrato | null;
  modulos: ModuloDoServico[];
}

export interface MembroEquipe {
  userId: string;
  nome: string | null;
  papel: PapelEquipe;
}

export interface Catalogo {
  servicos: ServicoCatalogo[];
  modulosSempre: { chave: ChaveModulo; nome: string }[];
  equipe: MembroEquipe[];
}

/** Uma linha do contrato, do jeito que `criar_cliente()` espera. */
export interface ServicoEscolhido {
  servico: ChaveServico;
  /** O nome desta linha, se a dona quis dar um (0090). */
  apelido: string;
  formato: FormatoContrato | null;
  valorCentavos: number;
  diaVencimento: number | null;
  parcelas: number | null;
  inicio: string;
  entregaEm: string | null;
  /** Quem cuida. Lista desde a 0070: um serviço pode ter mais de um. */
  responsaveisIds: string[];
  /** Só os módulos OPCIONAIS que ficam ligados. */
  modulos: ChaveModulo[];
}

export interface ClienteNovo {
  id: string;
  slug: string;
  nome: string;
}

/**
 * O que a cobrança precisa saber de um cliente (migrations 0081, 0086 e 0087).
 * Só dígitos, como mora no banco: a máscara é coisa de tela.
 */
export interface DadosDeCobranca {
  nome: string;
  cnpjCpf: string | null;
  email: string | null;
  telefone: string | null;
  /** Já tem cadastro na Asaas. Trocar o documento aqui não renomeia o de lá. */
  naAsaas: boolean;
  ambiente: string | null;
}

// --- o projeto (migration 0029) ---------------------------------------------

export interface EntregavelNoProjeto {
  id: string;
  itemId: string | null;
  fase: string;
  titulo: string;
  ordem: number;
  estado: EstadoEntregavel;
  prazo: string | null;
  versaoAtual: number | null;
  enviadoEm: string | null;
  respondidoEm: string | null;
  responsavelNome: string | null;
}

export interface MarcoNoProjeto {
  id: string;
  titulo: string;
  prazo: string;
  concluidoEm: string | null;
}

export interface ServicoNoProjeto {
  clienteServicoId: string;
  servico: ChaveServico;
  servicoNome: string;
  entregaEm: string | null;
  entregaveis: EntregavelNoProjeto[];
  marcos: MarcoNoProjeto[];
}

// --- o calendario (migration 0030) ------------------------------------------

/**
 * Os mesmos valores do enum `status_post` do banco — TODOS eles.
 *
 * `publicado_parcial` faltava aqui, e o banco manda o status cru. Uma peça que
 * saiu numa conta e falhou na outra chegava com um valor que o tipo dizia não
 * existir, caía em todos os `if` e aparecia como **rascunho** — o pior rótulo
 * possível para algo que já está no ar pela metade. Lista de valores que não
 * espelha o enum é mentira que o TypeScript não pega.
 */
export type StatusPublicacao =
  | 'rascunho' | 'aguardando_aprovacao' | 'aprovado' | 'agendado'
  | 'publicando' | 'publicado' | 'publicado_parcial' | 'falhou' | 'cancelado';

export type TipoPeca = 'imagem' | 'carrossel' | 'reel' | 'story';

export interface PecaNoMes {
  id: string;
  itemId: string | null;
  titulo: string;
  tipo: TipoPeca;
  legenda: string;
  /** Dia e hora JÁ no fuso do cliente: quem converte é o banco. */
  dia: string;
  hora: string;
  statusPublicacao: StatusPublicacao;
  estadoAprovacao: EstadoAprovacao;
  erro: string | null;
  contas: string[];
}

export interface PlanoDeConteudo {
  clienteServicoId: string;
  /** 0 = domingo … 6 = sábado, como o `extract(dow)` do Postgres. */
  diasSemana: number[];
  horario: string;
  postsPorMes: number;
  reelsPorMes: number;
  cota: number;
}

export interface MesDeConteudo {
  mes: string;
  fusoHorario: string;
  pecas: PecaNoMes[];
  plano: PlanoDeConteudo | null;
  noMes: number;
  esperandoCliente: number;
  comAjustes: number;
  publicadas: number;
  falhas: number;
}

// --- acessos (migration 0031 + Edge Function `convidar`) ---------------------

export interface PessoaDaEquipe {
  userId: string;
  nome: string | null;
  email: string | null;
  papel: PapelEquipe;
  cargo: string | null;
  ativo: boolean;
  desativadoEm: string | null;
}

export interface ConviteAberto {
  id: string;
  destino: 'equipe' | 'cliente';
  email: string;
  nome: string | null;
  papel: PapelEquipe | null;
  cargo: string | null;
  clienteId: string | null;
  clienteNome: string | null;
  papelCliente: PapelCliente | null;
  criadoEm: string;
}

export interface EquipeEConvites {
  pessoas: PessoaDaEquipe[];
  convites: ConviteAberto[];
  souAdmin: boolean;
}

/** O corpo que a Edge Function `convidar` espera. */
export type PedidoDeConvite =
  | { destino: 'equipe'; email: string; nome?: string; papel: PapelEquipe; cargo?: string }
  | {
      destino: 'cliente';
      email: string;
      nome?: string;
      clienteId: string;
      papelCliente: PapelCliente;
    };

// --- compositor (migration 0046) -------------------------------------------

export interface PublicacaoNova {
  clienteId: string;
  titulo: string;
  tipo: TipoPeca;
  legenda: string;
  hashtags: string;
  /** Hashtags no primeiro comentário, para a legenda ficar limpa no feed. */
  noComentario: boolean;
  /** Vazio = todas as contas ativas do cliente, que é o caso da maioria. */
  contas: string[];
}

export interface Publicacao extends PublicacaoNova {
  id: string;
  quando: string | null;
  status: StatusPublicacao;
  erro: string | null;
  midias: MidiaDaPeca[];
}

// --- mídia da peça (migration 0045) ----------------------------------------

export interface MidiaDaPeca {
  id: string;
  ordem: number;
  /** O caminho no bucket privado. Endereço assinado vem em `url`. */
  caminho: string;
  mime: string;
  bytes: number | null;
  /** Nulo quando a assinatura falhou: a tela mostra o lugar, não um ícone roto. */
  url?: string | null;
}

// --- contas sociais (migration 0044) ---------------------------------------

export interface ContaSocial {
  id: string;
  plataforma: 'instagram' | 'facebook';
  nome: string;
  igUserId: string | null;
  pageId: string | null;
  ativo: boolean;
  acessoParceiro: 'concedido' | 'pendente' | 'expirado';
  tokenProprio: boolean;
  /** A única pergunta que importa na tela: dá para publicar nesta conta? */
  prontaParaPublicar: boolean;
}

/**
 * Um canal: UMA conta em UM formato (migration 0055).
 *
 * É a unidade da escolha no compositor, e existe porque perguntar "formato?" e
 * "onde publica?" separado deixava montar combinação impossível — Reel numa
 * Página do Facebook, que não tem adaptador. O banco responde a pergunta
 * inteira, com o motivo quando o canal não publica.
 */
export interface Canal {
  contaId: string;
  conta: string;
  plataforma: 'instagram' | 'facebook';
  tipo: TipoPeca;
  publicavel: boolean;
  /** Preenchido sempre que `publicavel` é falso: chip apagado sem motivo é o pior. */
  motivo: string | null;
  minimo: number;
  maximo: number;
  natureza: 'imagem' | 'video' | 'imagem_ou_video';
}

/**
 * O que saiu junto quando um cliente é apagado (0060).
 *
 * Serve para a tela confirmar com número. "Cliente apagado" sem contagem não
 * dá para conferir — e apagar cliente não tem desfazer.
 */
export interface ResumoDaRemocao {
  nome: string;
  publicacoes: number;
  aprovacoes: number;
  lancamentos: number;
  captacoes: number;
  contas: number;
  documentos: number;
  /** Arquivos que saíram dos baldes, não linhas do banco. */
  arquivosApagados: number;
}

/** O que a Meta devolve quando perguntamos o que o token alcança. */
export interface ContaDescoberta {
  pageId: string;
  pageName: string;
  igUserId: string | null;
  igUsername: string | null;
}

/**
 * A saúde do token da Meta, perguntada a ela (migration 0048).
 *
 * Existe porque "chave cadastrada" e "chave que funciona" são coisas
 * diferentes, e a plataforma só sabia a primeira. O token de usuário que o
 * Graph API Explorer entrega vive uma ou duas horas: funciona no teste e morre
 * antes do primeiro post agendado.
 */
export interface SaudeDoToken {
  valido: boolean;
  /** Como a Meta chama: USER, SYSTEM_USER, PAGE… O que se quer é SYSTEM_USER. */
  tipo: string | null;
  /** Nulo quando o token não expira — que é o certo. */
  expiraEm: string | null;
  jaExpirou: boolean;
  escopos: string[];
  escoposFaltando: string[];
  appId: string | null;
  /**
   * Como a pergunta foi feita. `so_a_data` quer dizer que a Meta nem aceitou a
   * pergunta — o diagnóstico saiu do que o banco sabe, e não dela.
   */
  conferidoCom: 'app_token' | 'proprio_token' | 'so_a_data';
  /** Quando a chave entrou no Vault (0049). É metadado, nunca o valor. */
  cadastradaEm: string | null;
  /**
   * Sinalizadores de formato (0050) — nunca o valor nem parte dele. Separam
   * "o texto do token está quebrado" de "o token está morto": duas coisas com
   * dois consertos diferentes, que antes davam a mesma mensagem.
   */
  formato: FormatoDoToken | null;
  diagnostico: string;
  oQueFazer: string | null;
}

// --- arquivos do cliente (migrations 0053/0054) -----------------------------

export type TipoDocumento = 'proposta' | 'contrato' | 'outro';

export interface DocumentoDoCliente {
  id: string;
  tipo: TipoDocumento;
  nome: string;
  /** Caminho no bucket privado. Nunca URL pública. */
  caminho: string;
  /**
   * Contrato nasce visível; proposta e outro nascem fechados. Quem decide o
   * padrão é a função do banco, que sabe o tipo.
   */
  visivelAoCliente: boolean;
  enviadoEm: string;
  /** Endereço assinado, de validade curta. Nulo quando não deu para assinar. */
  url?: string | null;
}

export interface FormatoDoToken {
  cadastrada: boolean;
  tamanho?: number;
  pontasSujas?: boolean;
  temQuebraDeLinha?: boolean;
  temAspas?: boolean;
  /** Os sinais `<` e `>` do marcador de lugar ficaram no valor (0051). */
  temSinaisDeMarcador?: boolean;
  soCaracteresEsperados?: boolean;
  comecaComEAA?: boolean;
}

// --- conectores (migration 0043) --------------------------------------------

/**
 * Onde a chave mora. `vault` dá para conferir a presença pelo banco; `funcao`
 * vive nos secrets da Edge Function, fora do alcance de qualquer consulta —
 * e por isso `presente` vem nulo, não falso.
 */
export type OndeMoraChave = 'vault' | 'funcao';

export interface ChaveDeConector {
  chave: string;
  onde: OndeMoraChave;
  obrigatoria: boolean;
  paraQue: string;
  /** Nulo quando não dá para conferir daqui. Nunca traz o valor. */
  presente: boolean | null;
  /**
   * Quando a chave foi cadastrada ou trocada (0049). Data não é segredo, e é
   * o que separa "está lá" de "está lá desde quando" — uma chave trocada hoje
   * e já recusada pela Meta conta uma história que o `●` sozinho não conta.
   */
  atualizadaEm?: string | null;
}

export interface Conector {
  id: string;
  nome: string;
  paraQue: string;
  /** Falso enquanto só existe o schema: o que falta é código, não chave. */
  construida: boolean;
  ordem: number;
  chaves: ChaveDeConector[];
  faltando: string[];
  agendador: { publicar: boolean; renovar: boolean } | null;
}

// --- galeria própria (migrations 0034/0035) ---------------------------------

export type TipoMidia = 'foto' | 'video';

export interface ItemGaleria {
  id: string;
  tipo: TipoMidia;
  nome: string;
  /** URL assinada da miniatura. Curta: a página pede de novo quando recarrega. */
  miniatura: string | null;
  poster: string | null;
  largura: number | null;
  altura: number | null;
  duracao: number | null;
  bytes: number | null;
  /** A seção em que a foto está (0094). Nula = fora de qualquer seção. */
  secaoId: string | null;
}

/**
 * Uma seção da galeria (0094): "Festa", "Buffet", "Decoração". É o "set" do
 * Pixieset — a entrega continua sendo uma, com um link, dividida por dentro.
 */
export interface SecaoGaleria {
  id: string;
  nome: string;
  ordem: number;
}

/** O que a página do link sem conta recebe. */
export interface Album {
  titulo: string;
  recado: string | null;
  cliente: string | null;
  quando: string | null;
  permiteDownload: boolean;
  /** URL assinada da capa escolhida (0057). Nula cai na primeira foto. */
  capa: string | null;
  /** Para a equipe saber qual foto está marcada como capa hoje. */
  capaItemId: string | null;
  favoritos: string[];
  /** Na ordem em que a cliente navega. Vazio = galeria sem divisão. */
  secoes: SecaoGaleria[];
  itens: ItemGaleria[];
}

export interface LinkGaleria {
  id: string;
  criadoEm: string;
  acessos: number;
  ultimoAcessoEm: string | null;
}

export interface GaleriaNaLista {
  id: string;
  titulo: string;
  sessaoId: string;
  quando: string;
  local: string | null;
  provedor: 'drive' | 'pixieset' | 'storage' | 'outro';
  url: string | null;
  permiteDownload: boolean;
  publicadaEm: string | null;
  /** Preenchido = fora do ar: o link não abre e o cliente não vê (0058). */
  arquivadaEm: string | null;
  capa: string | null;
  capaItemId: string | null;
  fotos: number;
  videos: number;
  bytes: number;
  favoritos: number;
  baixou: boolean;
  links: LinkGaleria[];
}

/** Um arquivo subindo, do jeito que a tela mostra. */
export interface EnvioEmCurso {
  id: string;
  nome: string;
  bytes: number;
  tipo: TipoMidia;
  progresso: number;
  erro: string | null;
  pronto: boolean;
}

// --- as telas que faltavam (migrations 0036/0037) ---------------------------

export type SituacaoLancamento = 'previsto' | 'atrasado' | 'recebido' | 'pago' | 'cancelado';

export interface LancamentoNaLista {
  id: string;
  descricao: string;
  clienteNome: string | null;
  clienteId: string | null;
  natureza: 'receita' | 'custo' | 'investimento' | 'imposto';
  grupo: string;
  categoria: string;
  subcategoria: string;
  valorCentavos: number;
  vencimento: string | null;
  situacao: SituacaoLancamento;
  forma: string | null;
  /** Só aparece enquanto ninguém confirmou a sugestão da IA. */
  sugestao: string | null;
}

/** Uma folha da arvore grupo > categoria > subcategoria, com o rotulo pronto. */
export interface CategoriaFinanceira {
  id: string;
  natureza: string;
  grupo: string;
  categoria: string;
  subcategoria: string;
  /** "Custo · Freela · Design" — montado no banco, para nao remontar em cada tela. */
  rotulo: string;
}

/** O que a tela manda ao criar ou corrigir um lançamento. */
export interface LancamentoNovo {
  descricao: string;
  subcategoriaId: string;
  valorCentavos: number;
  vencimento: string | null;
  competencia: string | null;
  clienteId: string | null;
  contraparte: string | null;
  forma: string | null;
  /** Preenchido quando o dinheiro JÁ andou: nasce liquidado, num passo só. */
  liquidadoEm: string | null;
}

export interface PainelFinanceiro {
  mes: string;
  receitaCentavos: number;
  custoCentavos: number;
  recebidoCentavos: number;
  atrasadoCentavos: number;
  lancamentos: LancamentoNaLista[];
  porCliente: { clienteId: string; clienteNome: string; receitaCentavos: number; atrasadoCentavos: number }[];
}

/**
 * O que uma rodada de cobranca fez, linha por linha.
 *
 * Existe porque a rodada pode dar certo pela metade: um contrato de cortesia
 * (valor zero) e recusado pela tabela de lancamentos enquanto os outros sete
 * passam. Resultado que so diz "pronto" esconderia isso.
 */
export interface RodadaDeCobranca {
  /** MM/AAAA, como a tela mostra. */
  competencia: string;
  contratos: number;
  criadas: number;
  jaExistiam: number;
  erros: number;
  linhas: {
    cliente: string;
    servico: string;
    formato: string;
    competencia: string;
    criadas: number;
    erro: string | null;
  }[];
}

export interface ContaDoCliente {
  id: string;
  descricao: string;
  valorCentavos: number;
  vencimento: string | null;
  competencia: string;
  situacao: SituacaoLancamento;
  boletoUrl: string | null;
  pix: string | null;
}

export interface FinanceiroDoCliente {
  aVencerCentavos: number;
  atrasadoCentavos: number;
  pagoNoAnoCentavos: number;
  lancamentos: ContaDoCliente[];
}

export interface AlvoDaPeca {
  conta: string;
  plataforma: string;
  estado: string;
  erro: string | null;
  tentativas: number;
}

export interface PecaNaFila {
  id: string;
  clienteId: string;
  clienteNome: string;
  titulo: string;
  tipo: TipoPeca;
  status: StatusPublicacao;
  quando: string | null;
  erro: string | null;
  alvos: AlvoDaPeca[];
}

export interface EventoNaAgenda {
  tipo: 'publicacao' | 'captacao' | 'marco' | 'cobranca' | 'compromisso';
  /** O dia, já no fuso de quem é o evento — nunca o do navegador. */
  quando: string;
  /** "14:00", ou nulo quando o evento não tem hora (dia inteiro, prazo). */
  hora: string | null;
  id: string;
  /**
   * Só o compromisso. Os outros quatro pertencem ao módulo que os criou:
   * editar uma peça agendada daqui seria mentir sobre o que o botão faz.
   */
  editavel: boolean;
  clienteId: string | null;
  clienteNome: string | null;
  oQue: string;
  detalhe: string;
}

/** O estado da ponte com o Google, na tela de Ajustes de cada pessoa. */
export interface AgendaGoogle {
  ligada: boolean;
  calendarId?: string;
  ligadoEm?: string;
  ultimaEm?: string | null;
  ultimoErro?: string | null;
  erroEm?: string | null;
  /** Quantos compromissos desta pessoa já têm par no Google. */
  quantos?: number;
}

/** A ficha de um compromisso, como o formulário precisa dela. */
export interface CompromissoNaFicha {
  id: string;
  titulo: string;
  /** AAAA-MM-DD no fuso do compromisso. */
  dia: string;
  hora: string | null;
  horaFim: string | null;
  diaInteiro: boolean;
  fuso: string;
  clienteId: string | null;
  /** A primeira de `pessoasIds`. Mantido para o que ainda lê o campo antigo. */
  responsavelId: string | null;
  /** Quem vai — lista desde a 0091: "às vezes na captação vai eu e a Raquel". */
  pessoasIds: string[];
  /** Se o contato principal do cliente recebe o convite por e-mail. */
  convidarCliente: boolean;
  local: string | null;
  observacao: string | null;
  origem: string;
  /** Já tem par no Google Agenda (fase 2 da integração). */
  noGoogle: boolean;
}

export interface CompromissoNovo {
  titulo: string;
  dia: string;
  hora: string | null;
  horaFim: string | null;
  diaInteiro: boolean;
  clienteId: string | null;
  /** Quem vai (0091). Lista: a captação costuma ter mais de uma pessoa. */
  pessoasIds: string[];
  /** Manda convite de calendário para o contato principal do cliente. */
  convidarCliente: boolean;
  local: string | null;
  observacao: string | null;
}

/** O contato que recebe o convite, para a tela dizer antes de salvar (0091). */
export interface ContatoDeAgenda {
  nome: string;
  email: string;
}

export interface ItemDoGrid {
  id: string;
  titulo: string;
  tipo: TipoPeca;
  status: StatusPublicacao;
  estado: EstadoAprovacao;
  quando: string | null;
  capa: string | null;
}

export interface ResumoNps {
  respostas: number;
  promotores: number;
  neutros: number;
  detratores: number;
  nps: number | null;
  ultimas: {
    nota: number; comentario: string | null; quem: string | null;
    quando: string; clienteNome: string | null; clienteId: string | null;
  }[];
  semResposta: { clienteNome: string; competencia: string }[];
}

export interface NpsDoCliente {
  pendente: { id: string; competencia: string } | null;
  respondidas: { competencia: string; nota: number; comentario: string | null; quando: string }[];
}

/**
 * Seis etapas, e cada uma significa uma AÇÃO diferente sua (0071).
 *
 * Eram treze. Duas (`aguardando_aprovacao`, `aguardando_edicao`) eram de
 * aprovação de conteúdo e tinham vindo parar no módulo errado, e vários pares
 * ninguém distinguia na prática. Etapa que não muda o que você faz não é
 * etapa: é decoração que atrasa o cadastro.
 */
export type EtapaLead =
  | 'novo' | 'conversando' | 'reuniao' | 'proposta' | 'fechado' | 'perdido';

export interface LeadNoFunil {
  id: string;
  nome: string;
  empresa: string | null;
  etapa: EtapaLead;
  /** Só dígitos ou como foi digitado; a tela monta o link do WhatsApp. */
  whatsapp?: string | null;
  notas?: string | null;
  /** Append, uma linha por conversa, com data e quem falou. Nunca sobrescrito. */
  historico?: string | null;
  motivo?: string | null;
  clienteId?: string | null;
  convertidoEm?: string | null;
  reuniaoEm?: string | null;
  valorCentavos: number | null;
  origem: string | null;
  proximoPasso: string | null;
  proximoEm: string | null;
  responsavelNome: string | null;
  ultimaEm: string | null;
}

export interface Funil {
  abertos: number;
  valorAbertoCentavos: number;
  fechadosNoMes: number;
  leads: LeadNoFunil[];
}

export interface RelatorioDeCampanha {
  id: string;
  de: string;
  ate: string;
  /** O nome que aparece na tela. */
  arquivo: string | null;
  /**
   * O caminho no bucket (0054). Serve para a URL assinada e nada mais — sem
   * ele o relatório era um texto que ninguém conseguia abrir.
   */
  arquivoCaminho?: string | null;
  metricas: { rotulo: string; valor: number }[];
  campanhas: {
    nome: string; plataforma: string; objetivo: string | null;
    verbaCentavos: number | null; resultadoRotulo: string | null; resultadoValor: number | null;
  }[];
}

export interface AmbientesDoCliente {
  ambientes: {
    id: string; nome: string; url: string | null; hospedagem: string | null;
    sslRenovaEm: string | null; noAr: boolean;
  }[];
  dominios: { dominio: string; registrador: string | null; titular: string | null; venceEm: string | null }[];
  chamados: { id: string; titulo: string; prioridade: string; status: string; abertoEm: string }[];
}

// --- aprovar sem conta (migration 0041) -------------------------------------

export interface ItemDoLote {
  id: string;
  tipo: TipoItem;
  titulo: string;
  estado: EstadoAprovacao;
  respondidoPor: string | null;
  respondidoEm: string | null;
  comentario: string | null;
}

/** O que a página do link mostra. Nada aqui depende de ter conta. */
export interface LoteDoLink {
  cliente: string;
  mensagem: string | null;
  quando: string;
  /** Todos os itens respondidos: o link vira leitura, sem botão nenhum. */
  fechado: boolean;
  itens: ItemDoLote[];
}

export interface LinkDeAprovacao {
  id: string;
  criadoEm: string;
  acessos: number;
  ultimoAcessoEm: string | null;
}

/** Um lote enviado, do lado da equipe: quantos responderam e se abriram. */
export interface EnvioNaFicha {
  id: string;
  mensagem: string | null;
  quando: string;
  fechadoEm: string | null;
  itens: number;
  respondidos: number;
  links: LinkDeAprovacao[];
}

// ---------------------------------------------------------------------------
// O quadro de tarefas (0065)
// ---------------------------------------------------------------------------

export interface ColunaDeTarefa {
  id: string;
  nome: string;
  ordem: number;
  /** A coluna que significa "acabou". É dela que sai o `concluidoEm`. */
  final: boolean;
}

export interface Mencionado {
  id: string;
  nome: string;
}

export interface ArquivoDaTarefa {
  id: string;
  nome: string;
  /** CAMINHO no balde privado, não URL: quem assina é a tela, na hora de abrir. */
  caminho: string;
  tipo: string | null;
  bytes: number | null;
}

export interface Tarefa {
  id: string;
  titulo: string;
  detalhe: string | null;
  colunaId: string;
  ordem: number;
  prazo: string | null;
  concluidoEm: string | null;
  responsavelId: string | null;
  responsavel: string | null;
  criadoPor: string;
  criadoPorNome: string | null;
  clienteId: string | null;
  cliente: string | null;
  mencionados: Mencionado[];
  arquivos: ArquivoDaTarefa[];
}

export interface QuadroDeTarefas {
  colunas: ColunaDeTarefa[];
  tarefas: Tarefa[];
}

/** O que a tela manda ao criar ou editar um cartão. */
export interface TarefaNova {
  titulo: string;
  colunaId?: string | null;
  responsavelId?: string | null;
  clienteId?: string | null;
  prazo?: string | null;
  detalhe?: string | null;
}


/**
 * "Com quem eu preciso falar hoje" — a pergunta que o comercial existe para
 * responder (0071).
 *
 * `semFollowup` é a lista que ninguém pensa em fazer, e é exatamente onde o
 * lead morre: sem ninguém decidir que morreu.
 */
export interface AgendaComercial {
  atrasados: LeadNoFunil[];
  hoje: LeadNoFunil[];
  semana: LeadNoFunil[];
  semFollowup: LeadNoFunil[];
}

/**
 * Uma linha da caixa de entrada dos leads de anúncio (0092).
 *
 * Existe para responder a pergunta que, sem ela, não tem resposta: "o Google
 * está mandando lead e não aparece no funil, ou não está mandando?". `erro`
 * preenchido é o primeiro caso, e é o que ninguém descobriria sozinho.
 */
export interface LeadRecebido {
  id: string;
  origem: 'google' | 'meta';
  teste: boolean;
  quando: string;
  erro: string | null;
  leadId: string | null;
  leadNome: string | null;
}
