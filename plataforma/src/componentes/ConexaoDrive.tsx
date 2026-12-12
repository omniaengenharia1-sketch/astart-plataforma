import {useEffect,useRef,useState} from 'react';
import {chamarConexaoDrive} from '../dados/galeria-drive';
import {Botao} from './Botao';

const retorno='astart-drive-retorno-v1';
export function ConexaoDrive(){
  const [ocupado,setOcupado]=useState(false);
  const [aviso,setAviso]=useState('');
  const consumiu=useRef(false);
  useEffect(()=>{
    if(consumiu.current)return;
    consumiu.current=true;
    const url=new URL(window.location.href);
    if(url.searchParams.get('conectar-drive')!=='retorno')return;
    url.searchParams.delete('conectar-drive');
    window.history.replaceState(null,'',url.pathname+url.search+url.hash);
    let dado;
    try {
      const raw=sessionStorage.getItem(retorno);
      sessionStorage.removeItem(retorno);
      dado=JSON.parse(raw??'null');
    } catch { /* If storage is unavailable, explicitly restart authorization. */ }
    const idade=Date.now()-Number(dado?.recebidoEm);
    if(!dado||dado.cancelado||!Number.isFinite(idade)||idade<0||idade>10*60*1000||
      typeof dado.estado!=='string'||typeof dado.codigo!=='string'){
      setAviso('A conexão não foi concluída. Você pode tentar de novo.');return;
    }
    setOcupado(true);
    void chamarConexaoDrive<{conectado:boolean}>({acao:'confirmar',estado:dado.estado,codigo:dado.codigo})
      .then(r=>setAviso(r.conectado?'Pasta autorizada. Isso não ativa o uso do Drive nas galerias.':'A pasta não foi autorizada.'))
      .catch(e=>setAviso(e instanceof Error?e.message:'A pasta não foi autorizada.'))
      .finally(()=>setOcupado(false));
  },[]);
  async function conectar(){
    setOcupado(true);setAviso('');
    try{
      const {url}=await chamarConexaoDrive<{url:string}>({acao:'iniciar'});
      const google=new URL(url);
      if(google.origin!=='https://accounts.google.com'||google.pathname!=='/o/oauth2/v2/auth')throw new Error('Não consegui abrir o Google.');
      window.location.assign(google.href);
    }catch(e){
      setAviso(e instanceof Error?e.message:'Não consegui abrir o Google.');
      setOcupado(false);
    }
  }
  return <section className="bloco mt-7 p-4 sm:p-5">
    <h2 className="rotulo-forte">Armazenamento das galerias</h2>
    <p className="legenda mt-1.5">Autorize a pasta privada da Astart. Seus clientes continuam vendo e baixando as fotos pela galeria.</p>
    <div className="mt-3"><Botao onClick={conectar} disabled={ocupado}>{ocupado?'Conectando…':'Autorizar Google Drive'}</Botao></div>
    {aviso&&<p className="legenda mt-2" role="status">{aviso}</p>}
  </section>;
}
