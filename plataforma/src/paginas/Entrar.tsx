import { useState } from 'react';
import { Botao } from '../componentes/Botao';
import { Logo } from '../componentes/Marca';
import { entrarComoExemplo, pedirLinkDeSenha } from '../dados/api';
import { useSessao } from '../sessao';

const CAMPO =
  'min-h-12 w-full rounded-[var(--raio-p)] border border-linha bg-superficie px-3.5 ' +
  'font-mono text-[14px] text-tinta backdrop-blur-xl focus:outline-none';

export function Entrar() {
  const { entrar, expirou, ligado, recarregar } = useSessao();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [esqueci, setEsqueci] = useState(false);
  const [recado, setRecado] = useState<string | null>(
    // Quem acabou de salvar a senha volta para ca. Sem este recado a tela de
    // entrada parece a mesma de antes, e a pessoa nao sabe se salvou.
    new URLSearchParams(window.location.search).get('senha') === 'trocada'
      ? 'Senha salva. Entre com ela agora.'
      : null,
  );

  // Caiu para fora sem clicar em Sair. Dizer isso e o minimo: sem o recado, a
  // tela de entrada aparecendo do nada parece defeito, e foi o que aconteceu
  // em producao no primeiro dia — o painel trouxe `permission denied for
  // function painel_equipe` e ninguem tinha como saber que era o token.
  const aviso = expirou && !recado ? 'Sua sessão expirou. Entre de novo.' : recado;

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      await entrar(email, senha);
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Não consegui entrar.');
    } finally {
      setEnviando(false);
    }
  }

  async function mandarLink(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setRecado(null);
    setEnviando(true);
    try {
      await pedirLinkDeSenha(email);
      // Mesma frase para e-mail cadastrado e nao cadastrado, no condicional. A
      // tela nao pode responder "essa pessoa trabalha aqui" para quem so ficou
      // chutando enderecos.
      setRecado('Se existe conta com esse e-mail, o link já está a caminho. Confira a caixa de entrada e o spam.');
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Não consegui enviar o link.');
    } finally {
      setEnviando(false);
    }
  }

  async function comoExemplo(persona: 'dono' | 'equipe' | 'cliente') {
    await entrarComoExemplo(persona);
    await recarregar();
  }

  return (
    <div className="grid min-h-dvh place-items-center px-5 py-10 text-tinta">
      <main className="bloco entra w-full max-w-[26rem] p-7 sm:p-9">
        <Logo altura={38} />
        <h1 className="titulao mt-7 text-[clamp(1.8rem,6vw,2.4rem)]">
          {esqueci ? 'Recuperar acesso' : 'Entrar'}
        </h1>
        <p className="mt-2 text-tinta-2">
          {esqueci
            ? 'Diga o seu e-mail e eu mando um link para você criar uma senha nova.'
            : 'Use o e-mail do seu convite.'}
        </p>

        <form
          onSubmit={(e) => void (esqueci ? mandarLink(e) : enviar(e))}
          className="mt-7 flex flex-col gap-4"
          noValidate
        >
          <label className="flex flex-col gap-2">
            <span className="rotulo-forte">E-mail</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
              className={CAMPO}
            />
          </label>

          {!esqueci && (
            <label className="flex flex-col gap-2">
              <span className="rotulo-forte">Senha</span>
              <input
                type="password"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                autoComplete="current-password"
                required
                className={CAMPO}
              />
            </label>
          )}

          {erro && (
            <p
              role="alert"
              className="rounded-[var(--raio-p)] border border-linha bg-alerta-fundo px-3.5 py-2.5 text-[13px]"
            >
              {erro}
            </p>
          )}

          {aviso && (
            <p className="rounded-[var(--raio-p)] border border-linha-fraca px-3.5 py-2.5 text-[13px] text-tinta-2">
              {aviso}
            </p>
          )}

          <Botao type="submit" variante="primario" disabled={enviando} className="mt-2 w-full">
            {enviando
              ? esqueci
                ? 'Enviando…'
                : 'Entrando…'
              : esqueci
                ? 'Mandar link'
                : 'Entrar'}
          </Botao>

          <button
            type="button"
            onClick={() => {
              setEsqueci(!esqueci);
              setErro(null);
              setRecado(null);
            }}
            className="self-start text-[12.5px] text-tinta-3 risca hover:text-pink-texto"
          >
            {esqueci ? 'Voltar para entrar com senha' : 'Esqueci minha senha'}
          </button>
        </form>

        <div className="mt-8 border-t border-linha-fraca pt-5">
          <p className="text-[12.5px] text-tinta-3">
            A plataforma da Astart Studio reúne as entregas de fotos, a aprovação de conteúdo e o acompanhamento dos projetos da agência. O acesso de equipe e clientes é por convite.
          </p>

          <nav aria-label="Informações da plataforma" className="mt-3 flex flex-wrap gap-3 text-[12.5px] text-tinta-3">
            <a className="risca hover:text-pink-texto" href="/privacidade">Política de privacidade</a>
            <a className="risca hover:text-pink-texto" href="/termos">Termos de uso</a>
          </nav>

          {!ligado && (
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="rotulo">modo exemplo</span>
              {/* Três personas, porque o que cada uma vê é diferente: a direção
                  vê o dinheiro, a operação não, o cliente vê só o dele. */}
              <button
                onClick={() => void comoExemplo('dono')}
                className="rotulo risca rounded-full hover:text-pink-texto"
              >
                entrar como direção
              </button>
              <button
                onClick={() => void comoExemplo('equipe')}
                className="rotulo risca rounded-full hover:text-pink-texto"
              >
                entrar como operação
              </button>
              <button
                onClick={() => void comoExemplo('cliente')}
                className="rotulo risca rounded-full hover:text-pink-texto"
              >
                entrar como cliente
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
