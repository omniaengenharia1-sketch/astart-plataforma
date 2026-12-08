/**
 * O álbum: a entrega como o cliente recebe.
 *
 * Refeito no formato que a dona pediu, olhando o Pixieset ao lado: capa grande
 * com o nome em cima, e embaixo as fotos em fileiras justificadas — sem cartão
 * branco, sem barra de "0 MB · BAIXAR" embaixo de cada uma. A moldura competia
 * com a foto, que é a única coisa que importa aqui.
 *
 * Três defeitos morreram juntos nesta reescrita, todos visíveis na captura que
 * ela mandou:
 *
 *   1. O peso saía "0 MB" em toda foto de menos de meio mega, enquanto o topo
 *      somava 97 MB. `Math.round(0,5)` é 0.
 *   2. Todas as fotos entravam num quadrado 4:3 fixo, então retrato sobrava
 *      branco e paisagem era cortada. Agora a fileira se ajusta à proporção de
 *      cada uma — é o que o Pixieset faz, e é por isso que parece álbum.
 *   3. A grade baixava 77 MB de "miniaturas" que eram PNG do tamanho do
 *      original. Agora pede pelo tamanho em que mostra (ver `dados/imagem.ts`).
 *
 * As fileiras são calculadas aqui, com a largura e a altura que cada item já
 * traz do banco. Sem biblioteca: é uma conta de divisão, e trazer um pacote
 * para isso seria mais código do que a conta.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Botao } from '../componentes/Botao';
import { Carregando, Falhou, Vazio } from '../componentes/Estado';
import { albumDoCliente, definirCapaGaleria, favoritarItem, urlsDosOriginais } from '../dados/api';
import { albumPorToken, baixarArquivo, baixarItem, baixarTudo, favoritarPorToken, verItem } from '../dados/galeria';
import type { FonteAlbum } from '../dados/galeria';
import { LARGURA, noTamanho, previaDaLupa } from '../dados/imagem';
import { diaMes, plural } from '../formato';
import type { Album as Alb, ItemGaleria } from '../dados/tipos';

/**
 * O peso do arquivo em palavra de gente.
 *
 * Era `Math.round(bytes / 1e6) + ' MB'`, e uma foto de 500 KB virava "0 MB" na
 * cara do cliente — em 185 fotos de uma vez, na captura que a dona mandou.
 * Abaixo de um mega a unidade é KB; acima, uma casa decimal.
 */
const peso = (bytes: number | null): string => {
  if (!bytes) return '';
  if (bytes >= 1_000_000_000) return `${(bytes / 1e9).toFixed(1).replace('.', ',')} GB`;
  if (bytes >= 1_000_000) return `${(bytes / 1e6).toFixed(1).replace('.', ',')} MB`;
  return `${Math.max(1, Math.round(bytes / 1000))} KB`;
};

const duracao = (s: number | null): string => {
  if (!s) return '';
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.round(s % 60)).padStart(2, '0')}`;
};

/** Proporção do item. 3:2 quando o banco não sabe — é o retrato médio de câmera. */
const proporcao = (i: ItemGaleria): number =>
  i.largura && i.altura && i.altura > 0 ? i.largura / i.altura : 3 / 2;

/**
 * Quebra a lista em fileiras que preenchem a largura, como o Pixieset.
 *
 * Enche a fileira até passar da largura, e então acha a altura exata em que
 * aquelas fotos cabem: `altura = (largura - vãos) / soma das proporções`. A
 * última fileira não é esticada — uma foto sozinha ocupando a tela inteira
 * ficaria estranha.
 */
function emFileiras(
  itens: ItemGaleria[],
  largura: number,
  alvo: number,
  vao: number,
): { itens: ItemGaleria[]; altura: number }[] {
  if (largura <= 0) return [];
  const fileiras: { itens: ItemGaleria[]; altura: number }[] = [];
  let atual: ItemGaleria[] = [];
  let soma = 0;

  for (const item of itens) {
    atual.push(item);
    soma += proporcao(item);
    const disponivel = largura - vao * (atual.length - 1);
    if (soma * alvo >= disponivel) {
      fileiras.push({ itens: atual, altura: disponivel / soma });
      atual = [];
      soma = 0;
    }
  }
  if (atual.length > 0) {
    const disponivel = largura - vao * (atual.length - 1);
    fileiras.push({ itens: atual, altura: Math.min(alvo, disponivel / soma) });
  }
  return fileiras;
}

function Coracao({ cheio }: { cheio: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill={cheio ? 'currentColor' : 'none'}>
      <path
        d="M12 20.5s-7.5-4.6-7.5-9.7A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 3.2c0 5.1-7.5 9.7-7.5 9.7Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Os três ícones da lupa, no traço fino da referência que a dona gravou.
 *
 * Traço de 1.6 e nenhum preenchimento: na captura do Pixieset eles são linha
 * pura sobre o fundo, do mesmo peso do texto ao lado. Ícone pesado numa barra
 * limpa chama mais atenção que a foto, que é o contrário do que a tela quer.
 */
function Voltar() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-6" fill="none"
      stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 12H5m0 0 6-6m-6 6 6 6" />
    </svg>
  );
}

function Baixar() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="none"
      stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4v11m0 0 4-4m-4 4-4-4M5 20h14" />
    </svg>
  );
}

function Compartilhar() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="none"
      stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 18c0-5 3.6-7.6 9-7.9V6l7 6-7 6v-4.1c-4.2 0-6.8 1-9 4.1Z" />
    </svg>
  );
}

/**
 * Botão só de ícone, com área de toque de 44px.
 *
 * O ícone tem 20px, mas o dedo não. 44px é o mínimo que a Apple e o Google
 * pedem, e numa barra onde os alvos ficam a 1cm um do outro a diferença é
 * favoritar sem querer uma foto que a cliente não escolheu.
 */
function Acao({
  rotulo, aoTocar, aceso, children, ...resto
}: {
  rotulo: string;
  aoTocar: () => void;
  aceso?: boolean;
  children: React.ReactNode;
} & { 'aria-pressed'?: boolean }) {
  return (
    <button
      type="button"
      onClick={aoTocar}
      aria-label={rotulo}
      title={rotulo}
      className={
        'grid size-11 place-items-center rounded-full transition-colors ' +
        (aceso ? 'text-pink-texto' : 'text-tinta hover:text-tinta-2')
      }
      {...resto}
    >
      {children}
    </button>
  );
}

/** A lupa: o item aberto, com teclado. Esc fecha, setas andam. */
/** Só busca a prévia maior na lupa, mantendo a pequena até decodificar. */
function FotoDaLupa({
  miniatura, original, nome, largura, altura, fonteFalhou,
}: {
  miniatura: string | null; original: string | null; nome: string;
  largura: number | null; altura: number | null; fonteFalhou: boolean;
}) {
  const [carregada, setCarregada] = useState<string | null>(null);
  const [falhou, setFalhou] = useState<string | null>(null);
  // Fixa a faixa durante a exibição: girar/redimensionar não dispara outro download.
  const [tela] = useState(() => ({
    largura: window.innerWidth, altura: window.innerHeight, densidade: window.devicePixelRatio || 1,
  }));
  const previaMaior = previaDaLupa(original, largura, altura, tela);
  const mostrandoMaior = !!previaMaior && carregada === previaMaior && falhou !== previaMaior;
  const tamanho = 'max-h-[calc(100dvh-9rem)] max-w-full object-contain [grid-area:1/1]';
  return (
    <div className="grid min-h-0 w-full place-items-center px-2 sm:px-14">
      {miniatura && !mostrandoMaior && <img src={miniatura} alt={nome} className={tamanho} />}
      {previaMaior && falhou !== previaMaior && (
        <img
          key={previaMaior}
          src={previaMaior}
          alt={mostrandoMaior ? nome : ''}
          aria-hidden={!mostrandoMaior}
          decoding="async"
          fetchPriority="high"
          onLoad={() => setCarregada(previaMaior)}
          onError={() => setFalhou(previaMaior)}
          className={tamanho + (!mostrandoMaior ? ' opacity-0' : '')}
        />
      )}
      {!mostrandoMaior && (fonteFalhou || (previaMaior && falhou === previaMaior) || !miniatura) && (
        <span role="status" className="z-10 self-end rounded-full bg-superficie-2 px-3 py-1 text-xs text-tinta [grid-area:1/1]">
          {fonteFalhou || falhou
            ? miniatura ? 'Mostrando a miniatura. A prévia nítida não carregou.' : 'Não consegui carregar esta foto.'
            : 'Carregando foto…'}
        </span>
      )}
    </div>
  );
}

function Lente({
  itens,
  indice,
  favoritos,
  fonte,
  aoFechar,
  aoAndar,
  aoFavoritar,
  aoBaixar,
  aoUsarDeCapa,
  podeBaixar,
  ehCapa,
}: {
  itens: ItemGaleria[];
  indice: number;
  favoritos: Set<string>;
  fonte: FonteAlbum;
  aoFechar: () => void;
  aoAndar: (passo: number) => void;
  aoFavoritar: (item: ItemGaleria) => void;
  aoBaixar: (item: ItemGaleria) => void;
  /** Só a equipe recebe isto. Pelo link do cliente, vem `null`. */
  aoUsarDeCapa: ((item: ItemGaleria) => void) | null;
  podeBaixar: boolean;
  ehCapa: (item: ItemGaleria) => boolean;
}) {
  const item = itens[indice];

  /**
   * O endereço do ORIGINAL de cada item, pedido sob demanda.
   *
   * A lupa mostrava `item.miniatura`, que tem 640px de lado — numa tela de
   * 1440 ela aparecia pequena no meio do preto, e parecia defeito. Agora ela
   * mostra a miniatura NA HORA (que já está no cache, vinda da grade) e troca
   * pelo original assim que ele chega. Nunca há um quadro vazio.
   *
   * Guardado num mapa porque andar com as setas volta nas mesmas fotos, e
   * assinar de novo a cada passo seria um pedido por seta.
   */
  const [grandes, setGrandes] = useState<Record<string, string>>({});
  const [fonteFalhou, setFonteFalhou] = useState<string | null>(null);
  /** Ocupa a linha do nome do arquivo por alguns segundos, e volta. */
  const [recado, setRecado] = useState<string | null>(null);
  /** Onde o dedo encostou, para saber se arrastou e para que lado. */
  const toque = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!item || item.tipo === 'video' || grandes[item.id]) return;
    let valeu = true;
    void verItem(fonte, item.id)
      .then((url) => {
        if (!valeu) return;
        if (url) {
          setFonteFalhou((falha) => falha === item.id ? null : falha);
          setGrandes((g) => ({ ...g, [item.id]: url }));
        } else {
          setFonteFalhou(item.id);
        }
      })
      .catch(() => { if (valeu) setFonteFalhou(item.id); });
    return () => {
      valeu = false;
    };
  }, [item, fonte, grandes]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') aoFechar();
      if (e.key === 'ArrowRight') aoAndar(1);
      if (e.key === 'ArrowLeft') aoAndar(-1);
    };
    document.addEventListener('keydown', tecla);
    // Enquanto a lupa está aberta a página de trás não rola.
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', tecla);
      document.body.style.overflow = antes;
    };
  }, [aoFechar, aoAndar]);

  if (!item) return null;
  const cheio = favoritos.has(item.id);
  const capa = ehCapa(item);

  /**
   * Compartilhar — o terceiro ícone da referência.
   *
   * No celular abre a folha nativa, que é onde a cliente manda no WhatsApp sem
   * copiar nada. No computador não existe essa folha, então copia o endereço e
   * avisa na linha de baixo.
   *
   * O que vai é o endereço da GALERIA, não da foto: o link é o que dá acesso, e
   * quem recebe precisa poder abrir. Cancelar a folha nativa lança `AbortError`
   * — não é erro, é a pessoa desistindo, e não vira recado.
   */
  async function compartilhar() {
    const onde = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: item?.nome ?? 'Galeria', url: onde });
        return;
      }
      await navigator.clipboard.writeText(onde);
      setRecado('Link da galeria copiado.');
      setTimeout(() => setRecado(null), 3000);
    } catch (x) {
      if (x instanceof Error && x.name === 'AbortError') return;
      setRecado('Não consegui compartilhar. Copie o endereço da barra.');
      setTimeout(() => setRecado(null), 4000);
    }
  }

  // PORTAL PARA O `body`, e não aqui dentro da árvore.
  //
  // `position: fixed` deixa de valer contra a janela quando QUALQUER ancestral
  // tem transform, filter, backdrop-filter, perspective, contain ou
  // will-change. Era o que acontecia: a animação de entrada da tela deixava uma
  // matriz identidade grudada no `<main>` (ver `.entra`, em global.css), a lupa
  // recebia a altura da galeria inteira em vez da altura da janela, e a foto
  // ficava a 4341px do topo — fora da tela, com o fundo escuro cobrindo tudo.
  //
  // O `.entra` está consertado, mas a lição não é essa. É que um modal dentro
  // da árvore depende de ninguém, nunca, pôr um transform acima dele — e essa
  // é uma promessa que ninguém consegue manter. Fora da árvore não há ancestral
  // para quebrar nada.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={item.nome}
      // FUNDO SÓLIDO, do papel da página — não um véu escuro desfocado.
      //
      // Na referência que a dona gravou, a lupa do Pixieset é uma TELA, não uma
      // cortina por cima da grade: fundo limpo, foto no meio, nome embaixo. O
      // véu escuro com desfoque fazia a foto competir com a grade borrada
      // atrás, e foi o que ela chamou de "aparece logo para baixar".
      className="fixed inset-0 z-50 flex flex-col bg-papel"
    >
      {/* A BARRA DE CIMA, como no vídeo: voltar à esquerda, ações à direita.
          Ícones, não botões escritos. "Baixar em alta" em botão rosa grande era
          a tela gritando para a cliente baixar antes de ela ter olhado a foto —
          e olhar a foto é para o que ela abriu a lupa. */}
      <header className="flex items-center justify-between px-2 py-2 sm:px-4">
        <Acao rotulo="Voltar" aoTocar={aoFechar}>
          <Voltar />
        </Acao>

        <div className="flex items-center gap-1 sm:gap-2">
          {/* Só a equipe vê isto; pelo link do cliente `aoUsarDeCapa` é nulo.
              Fica em texto, e não em ícone, porque "usar de capa" não tem
              desenho que se entenda sozinho — e quem usa são duas pessoas que
              podem ler uma palavra. */}
          {aoUsarDeCapa && (
            <Botao
              tamanho="pequeno"
              disabled={capa}
              onClick={() => aoUsarDeCapa(item)}
              title="A primeira coisa que o cliente vê ao abrir o link"
            >
              {capa ? 'É a capa' : 'Usar de capa'}
            </Botao>
          )}

          <Acao
            rotulo={cheio ? 'Tirar das escolhidas' : 'Escolher esta foto'}
            aoTocar={() => aoFavoritar(item)}
            aceso={cheio}
            aria-pressed={cheio}
          >
            <Coracao cheio={cheio} />
          </Acao>

          {podeBaixar && (
            <Acao rotulo="Baixar esta foto" aoTocar={() => aoBaixar(item)}>
              <Baixar />
            </Acao>
          )}

          <Acao rotulo="Compartilhar" aoTocar={() => void compartilhar()}>
            <Compartilhar />
          </Acao>
        </div>
      </header>

      {/* DESLIZAR no celular, SETAS no computador.
          No vídeo da referência não há seta nenhuma sobre a foto: o dedo
          arrasta. Dois círculos translúcidos em cima da foto são dois furos na
          foto — e a foto é a única coisa que a cliente veio ver. No computador
          não há dedo, então as setas ficam, a partir de `sm`. */}
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center"
        onTouchStart={(e) => {
          const t = e.changedTouches[0];
          if (t) toque.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          const t = e.changedTouches[0];
          const inicio = toque.current;
          toque.current = null;
          if (!t || !inicio) return;
          const dx = t.clientX - inicio.x;
          const dy = t.clientY - inicio.y;
          // 48px para não confundir com toque parado, e `|dx| > |dy|` para não
          // trocar de foto quando a pessoa está rolando a página.
          if (Math.abs(dx) < 48 || Math.abs(dx) <= Math.abs(dy)) return;
          aoAndar(dx < 0 ? 1 : -1);
        }}
      >
        <button
          type="button"
          onClick={() => aoAndar(-1)}
          aria-label="Anterior"
          className="absolute left-2 z-10 hidden size-12 rounded-full bg-superficie-2 backdrop-blur-xl sm:grid sm:place-items-center"
        >
          ‹
        </button>

        {item.tipo === 'video' ? (
          <video
            src={item.poster ?? undefined}
            poster={item.poster ?? undefined}
            controls
            playsInline
            className="max-h-full max-w-full rounded-[var(--raio)]"
          />
        ) : (
          <FotoDaLupa
            key={item.id}
            nome={item.nome}
            largura={item.largura}
            altura={item.altura}
            miniatura={item.miniatura}
            fonteFalhou={fonteFalhou === item.id}
            original={grandes[item.id] ?? null}
          />
        )}

        <button
          type="button"
          onClick={() => aoAndar(1)}
          aria-label="Próxima"
          className="absolute right-2 z-10 hidden size-12 rounded-full bg-superficie-2 backdrop-blur-xl sm:grid sm:place-items-center"
        >
          ›
        </button>
      </div>

      {/* O NOME DO ARQUIVO, embaixo da foto, discreto — como no vídeo.
          No lugar de "3 de 185 · 450 KB · carregando em alta…", que era
          informação da ferramenta, não da cliente. O nome serve: é por ele que
          ela diz "quero a DSC08194". */}
      <footer className="px-4 pb-5 pt-3 text-center">
        <p className="truncate text-[15px] text-tinta-3">{recado ?? item.nome}</p>
      </footer>
    </div>,
    document.body,
  );
}

/**
 * `equipe` NAO e `!porToken`.
 *
 * O "usar de capa" era liberado com `porToken ? null : ...`, e isso estava
 * errado: esta tela tambem abre para o CLIENTE LOGADO, que entra pelo
 * `tipo: 'galeria'` e nao por token. Ele via um botao de trocar a capa da
 * propria entrega — que o banco recusa (`definir_capa_galeria` exige
 * `usuario_edita`), mas botao que leva a recusa e botao que nao devia estar
 * la.
 *
 * Hoje os dois lugares que montam esta tela passam `false`: a pagina publica
 * e a aba de entregas do cliente logado. A equipe cuida da galeria na tela de
 * conferencia (`Galeria.tsx`), que tem a grade com capa e tirar.
 */
export function Album({
  fonte, quem, equipe = false,
}: { fonte: FonteAlbum; quem: string; equipe?: boolean }) {
  // Duas portas para a mesma sala. Quem tem o link não tem conta e passa pela
  // Edge Function; quem está logado lê direto, porque o RLS já sabe quem é.
  const porToken = fonte.tipo === 'token';
  const token = porToken ? fonte.token : '';
  const galeriaId = porToken ? '' : fonte.galeriaId;

  const [album, setAlbum] = useState<Alb | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [favoritos, setFavoritos] = useState<Set<string>>(new Set());
  const [soFavoritas, setSoFavoritas] = useState(false);
  const [secaoAtiva, setSecaoAtiva] = useState('todas');
  const [aberto, setAberto] = useState<number | null>(null);
  const [baixando, setBaixando] = useState<string | null>(null);
  const [erroBaixa, setErroBaixa] = useState<string | null>(null);
  const [recado, setRecado] = useState<string | null>(null);

  // A largura real da grade, para calcular as fileiras. Vem do elemento, não
  // da janela: a página tem margem lateral e ela muda com o tamanho da tela.
  const grade = useRef<HTMLDivElement>(null);
  const [larguraGrade, setLarguraGrade] = useState(0);

  useLayoutEffect(() => {
    const el = grade.current;
    if (!el) return;
    const medir = () => setLarguraGrade(el.clientWidth);
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => observador.disconnect();
  }, [album, secaoAtiva, soFavoritas, favoritos]);

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      const a = porToken ? await albumPorToken(token) : await albumDoCliente(galeriaId);
      setAlbum(a);
      setFavoritos(new Set(a.favoritos));
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Não consegui abrir esta galeria.');
    }
  }, [porToken, token, galeriaId]);

  useEffect(() => {
    setSecaoAtiva('todas');
    setAberto(null);
    void carregar();
  }, [carregar]);

  const mostrados = useMemo(
    () => (album ? album.itens.filter((i) =>
      (!soFavoritas || favoritos.has(i.id)) &&
      (secaoAtiva === 'todas' || (secaoAtiva === 'sem-secao' ? !i.secaoId : i.secaoId === secaoAtiva)),
    ) : []),
    [album, soFavoritas, favoritos, secaoAtiva],
  );

  // Fileira mais baixa no celular: com 160px de alvo cabem duas ou três fotos
  // por linha em vez de uma gigante.
  const alvo = larguraGrade < 560 ? 160 : larguraGrade < 1000 ? 230 : 300;
  const fileiras = useMemo(
    () => emFileiras(mostrados, larguraGrade, alvo, 10),
    [mostrados, larguraGrade, alvo],
  );

  async function favoritar(item: ItemGaleria) {
    const ligar = !favoritos.has(item.id);
    // Marca na hora e desfaz se o servidor recusar: escolher 200 fotos com
    // meio segundo de espera por clique é insuportável.
    setFavoritos((f) => {
      const n = new Set(f);
      if (ligar) n.add(item.id);
      else n.delete(item.id);
      return n;
    });
    try {
      if (porToken) await favoritarPorToken(token, item.id, quem, ligar);
      else await favoritarItem(item.id, ligar);
    } catch {
      setFavoritos((f) => {
        const n = new Set(f);
        if (ligar) n.delete(item.id);
        else n.add(item.id);
        return n;
      });
      setErroBaixa('Não salvou a escolha. Tente de novo.');
    }
  }

  async function usarDeCapa(item: ItemGaleria) {
    setErroBaixa(null);
    try {
      await definirCapaGaleria(galeriaId, item.id);
      setRecado('Capa trocada. É o que o cliente vê ao abrir o link.');
      await carregar();
    } catch (x) {
      setErroBaixa(x instanceof Error ? x.message : 'Não consegui trocar a capa.');
    }
  }

  async function baixarUm(item: ItemGaleria) {
    setErroBaixa(null);
    setBaixando(item.id);
    try {
      if (porToken) {
        await baixarItem(token, item.id, item.nome);
      } else {
        const [arquivo] = await urlsDosOriginais(galeriaId, item.id);
        if (!arquivo?.url) throw new Error('Não consegui gerar o link deste arquivo.');
        // `baixarArquivo`, nao um link montado aqui: era a copia que ficou
        // atras. Consertei o download do cliente e a equipe continuou abrindo
        // a foto numa aba, porque quem baixa de verdade e o cabecalho que o
        // `paraBaixar` pede, e so a outra copia pedia.
        baixarArquivo(arquivo.url, item.nome);
      }
    } catch (x) {
      setErroBaixa(x instanceof Error ? x.message : 'Não consegui baixar.');
    } finally {
      setBaixando(null);
    }
  }

  async function baixarTudoAgora() {
    if (!album) return;
    setErroBaixa(null);
    setBaixando('tudo');
    try {
      // Pelo link, as URLs vêm da função; logado, do storage direto. O zip é
      // montado no navegador dos dois jeitos.
      const modo = await baixarTudo(
        porToken ? { tipo: 'token', token } : { tipo: 'galeria', galeriaId },
        album.titulo,
        (feitos, total) => setBaixando(`tudo:${feitos}/${total}`),
      );
      if (modo === 'um-a-um') {
        setErroBaixa(
          'Vieram um a um — seu navegador não monta zip. No Chrome ou no Edge do computador sai tudo junto.',
        );
      }
    } catch (x) {
      const m = x instanceof Error ? x.message : 'Não consegui baixar.';
      if (!/abort/i.test(m)) setErroBaixa(m);
    } finally {
      setBaixando(null);
    }
  }

  if (erro) return <Falhou mensagem={erro} tentar={() => void carregar()} />;
  if (!album) return <Carregando oQue="a galeria" />;

  const nFav = favoritos.size;
  const emLote = baixando?.startsWith('tudo') ?? false;
  const progresso = baixando?.includes('/') ? baixando.split(':')[1] : null;
  const nFotos = album.itens.filter((i) => i.tipo === 'foto').length;
  const nVideos = album.itens.length - nFotos;
  const total = album.itens.reduce((a, i) => a + (i.bytes ?? 0), 0);

  // A capa escolhida, ou a primeira foto. Nunca nada: uma entrega que abre
  // numa parede branca não parece entrega.
  const capa = album.capa ?? album.itens.find((i) => i.tipo === 'foto')?.miniatura ?? null;
  const capaUrl = capa ? noTamanho(capa, LARGURA.capa, 82) : null;
  const contagem = new Map<string, number>();
  for (const i of album.itens) {
    const chave = i.secaoId ?? 'sem-secao';
    contagem.set(chave, (contagem.get(chave) ?? 0) + 1);
  }
  const secoesVisiveis = (album.secoes ?? []).filter((s) => contagem.has(s.id));
  const navegacao = secoesVisiveis.length ? [
    { id: 'todas', nome: 'Todas', total: album.itens.length },
    ...secoesVisiveis.map((s) => ({ ...s, total: contagem.get(s.id) ?? 0 })),
    ...(contagem.has('sem-secao') ? [{ id: 'sem-secao', nome: 'Sem seção', total: contagem.get('sem-secao') ?? 0 }] : []),
  ] : [];

  return (
    <div className="pb-20">
      {/* ---- A capa ------------------------------------------------------ */}
      <header className="relative isolate overflow-hidden bg-[#111117] text-white">
        {capaUrl ? (
          <div className="relative bg-[#111117]">
            {/* Preenche de ponta a ponta mantendo a proporção da foto.
                A âncora ligeiramente abaixo do topo protege o rosto no
                recorte horizontal, em vez de centralizar pelo tronco. */}
            <img
              src={capaUrl}
              alt=""
              aria-hidden
              data-album-capa
              className="block h-[clamp(16rem,55svh,28rem)] w-full object-cover object-[50%_4%] sm:h-[clamp(26rem,70svh,48rem)]"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-[linear-gradient(to_bottom,rgb(0_0_0/0.58),transparent)]"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 bottom-0 h-[72%] bg-[linear-gradient(to_bottom,transparent,rgb(17_17_23/0.52)_58%,#111117)]"
            />
          </div>
        ) : (
          <div className="aurora min-h-28 sm:min-h-32" aria-hidden />
        )}

        <div className={`relative flex flex-wrap items-end justify-between gap-x-8 gap-y-4 px-5 py-5 sm:px-8 sm:py-6 lg:px-12 ${capaUrl ? 'sm:absolute sm:inset-x-0 sm:bottom-0 sm:pb-8' : ''}`}>
          <div className="min-w-0 flex-[1_1_18rem]">
            <div className="rotulo text-[rgb(255_255_255/0.8)]">
              {album.cliente}
              {album.quando ? ` · ${diaMes(album.quando)}` : ''}
            </div>
            <h1 className="titulao mt-2 max-w-4xl break-words text-[clamp(1.75rem,5vw,3.5rem)] text-white">
              {album.titulo}
            </h1>
            <p className="rotulo mt-2 text-[rgb(255_255_255/0.78)]">
              {plural(nFotos, 'foto', 'fotos')}
              {nVideos > 0 ? ` · ${plural(nVideos, 'vídeo', 'vídeos')}` : ''}
              {total > 0 ? ` · ${peso(total)}` : ''}
            </p>
            {album.recado && (
              <p className="mt-3 max-w-xl text-[15px] text-[rgb(255_255_255/0.88)]">{album.recado}</p>
            )}
          </div>
          {album.permiteDownload && (
            <Botao
              variante="primario"
              className="shrink-0"
              disabled={emLote}
              onClick={() => void baixarTudoAgora()}
            >
              {emLote ? `Baixando ${progresso ?? ''}…` : 'Baixar tudo em alta'}
            </Botao>
          )}
        </div>
      </header>

      {navegacao.length > 0 && (
        <nav aria-label="Seções da galeria" className="px-5 pt-5 sm:px-8 lg:px-12">
          <div className="flex flex-wrap gap-2">
            {navegacao.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={secaoAtiva === s.id}
                onClick={() => { setAberto(null); setSecaoAtiva(s.id); }}
                className={`min-h-10 rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${secaoAtiva === s.id
                  ? 'border-[#e89bbb] bg-[#f7a9cb] text-[#23111c]'
                  : porToken ? 'border-white/20 bg-white/5 text-white hover:bg-white/15'
                  : 'border-linha bg-superficie-2 text-tinta hover:bg-superficie-3'}`}
              >
                {s.nome} <span className="ml-1 opacity-70">{s.total}</span>
              </button>
            ))}
          </div>
        </nav>
      )}

      {/* Só ocupa espaço quando há um filtro ou instrução para a equipe. */}
      {(nFav > 0 || (equipe && !porToken)) && (
        <div data-album-acoes className={`sticky top-0 z-20 px-5 py-3 backdrop-blur-xl sm:px-8 lg:px-12 ${porToken ? 'bg-[#111117]/95' : 'border-b border-linha-fraca bg-[rgb(var(--fundo-rgb,3_3_8)/0.72)]'}`}>
          <div className="flex flex-wrap items-center gap-3">
            {nFav > 0 && (
              <Botao
                tamanho="pequeno"
                aria-pressed={soFavoritas}
                onClick={() => setSoFavoritas((v) => !v)}
              >
                <Coracao cheio />
                {soFavoritas ? `Vendo as ${nFav} escolhidas` : `Ver só as ${nFav} escolhidas`}
              </Botao>
            )}
            {equipe && !porToken && <span className="legenda">abra uma foto para escolher a capa</span>}
          </div>
        </div>
      )}

      <div className="px-5 sm:px-8 lg:px-12">
        {(erroBaixa || recado) && (
          <div
            role={erroBaixa ? 'alert' : 'status'}
            className={`bloco mt-5 p-3.5 ${erroBaixa ? 'bg-alerta-fundo' : ''}`}
          >
            <span className="rotulo-forte text-pink-texto">{erroBaixa ? 'atenção' : 'pronto'}</span>
            <p className="mt-1 text-[13.5px]">{erroBaixa ?? recado}</p>
          </div>
        )}

        {mostrados.length === 0 ? (
          <Vazio
            titulo={soFavoritas ? 'Nenhuma escolhida.' : 'Galeria vazia.'}
            explica={
              soFavoritas
                ? 'Marque o coração nas que quiser separar.'
                : 'A gente avisa quando o material subir.'
            }
          />
        ) : (
          // A grade mede a si mesma; as fileiras só aparecem depois da medida.
          <div ref={grade} className="mt-6 flex flex-col gap-2.5">
            {fileiras.map((fileira, nf) => (
              <div key={nf} className="flex gap-2.5">
                {fileira.itens.map((item) => {
                  const cheio = favoritos.has(item.id);
                  const i = mostrados.indexOf(item);
                  return (
                    <figure
                      key={item.id}
                      className="group relative overflow-hidden rounded-[10px] bg-superficie-2"
                      style={{
                        height: `${fileira.altura}px`,
                        width: `${fileira.altura * proporcao(item)}px`,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setAberto(i)}
                        aria-label={`Abrir ${item.nome}`}
                        className="block size-full"
                      >
                        {item.miniatura ? (
                          <img
                            // Já é uma cópia pequena: não recomprimir a prévia.
                            // O original só é solicitado ao abrir a lupa.
                            src={item.miniatura}
                            alt={item.nome}
                            loading="lazy"
                            decoding="async"
                            width={item.largura ?? undefined}
                            height={item.altura ?? undefined}
                            className="size-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                          />
                        ) : (
                          <span className="aurora flex size-full items-center justify-center">
                            <span className="legenda">{item.nome}</span>
                          </span>
                        )}
                      </button>

                      {item.tipo === 'video' && (
                        <span className="rotulo-forte pointer-events-none absolute top-2 left-2 rounded-full bg-[rgb(3_3_8/0.6)] px-2.5 py-1 text-white backdrop-blur-md">
                          vídeo {duracao(item.duracao)}
                        </span>
                      )}

                      {/* O coração só aparece no hover — menos no que já está
                          escolhido, que precisa se ver de longe. Em tela de
                          toque não há hover, e o `focus-within` cobre teclado. */}
                      <button
                        type="button"
                        aria-pressed={cheio}
                        aria-label={`${cheio ? 'Tirar' : 'Escolher'} ${item.nome}`}
                        onClick={() => void favoritar(item)}
                        className={
                          'absolute top-2 right-2 grid size-9 place-items-center rounded-full ' +
                          'backdrop-blur-md transition-all duration-200 ' +
                          (cheio
                            ? 'bg-[linear-gradient(180deg,var(--pink-topo),var(--pink-base))] text-sobre-pink'
                            : 'bg-[rgb(3_3_8/0.45)] text-white opacity-0 group-hover:opacity-100 ' +
                              'focus-visible:opacity-100 max-[768px]:opacity-100')
                        }
                      >
                        <Coracao cheio={cheio} />
                      </button>

                      {album.permiteDownload && (
                        <button
                          type="button"
                          disabled={baixando === item.id}
                          onClick={() => void baixarUm(item)}
                          className={
                            'rotulo-forte absolute right-2 bottom-2 rounded-full bg-[rgb(3_3_8/0.45)] ' +
                            'px-3 py-1.5 text-white backdrop-blur-md transition-opacity duration-200 ' +
                            'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
                          }
                        >
                          {baixando === item.id ? 'baixando…' : 'baixar'}
                        </button>
                      )}
                    </figure>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      {aberto !== null && (
        <Lente
          itens={mostrados}
          indice={Math.min(aberto, mostrados.length - 1)}
          favoritos={favoritos}
          fonte={fonte}
          podeBaixar={album.permiteDownload}
          ehCapa={(item) => album.capaItemId === item.id}
          aoUsarDeCapa={equipe && !porToken ? (item) => void usarDeCapa(item) : null}
          aoFechar={() => setAberto(null)}
          aoAndar={(passo) =>
            setAberto((a) => {
              const n = (a ?? 0) + passo;
              if (n < 0) return mostrados.length - 1;
              if (n >= mostrados.length) return 0;
              return n;
            })
          }
          aoFavoritar={(item) => void favoritar(item)}
          aoBaixar={(item) => void baixarUm(item)}
        />
      )}
    </div>
  );
}
