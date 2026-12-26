// Banco descartável. Não requer Supabase remoto, token Meta nem rede.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
await db.exec(`
create role anon; create role authenticated; create role service_role bypassrls;
create table perfis(user_id uuid primary key, ativo boolean not null);
create table tarefas(id uuid primary key, titulo text not null, responsavel_id uuid, prazo date, criado_em timestamptz not null, concluido_em timestamptz);
create table tarefa_avisos(id uuid primary key, tarefa_id uuid references tarefas, para_id uuid, tipo text, criado_em timestamptz not null);
grant select on perfis, tarefas, tarefa_avisos to service_role;
`);
await db.exec(await readFile(new URL('../migrations/20261219191126_piloto_avisos_whatsapp.sql', import.meta.url), 'utf8'));
const uid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
await db.query('insert into perfis values ($1,true),($2,true)', [uid(1), uid(2)]);
for (const [n, resp, para, tipo, minutes, closed, avisoAge] of [
  [11, 1, 1, 'atribuida', 1, false, 1], [12, 2, 2, 'atribuida', 1, false, 1],
  [13, 1, 1, 'mencionada', 1, false, 1], [14, 1, 1, 'atribuida', 20, false, 20],
  [15, 1, 1, 'atribuida', 1, true, 1], [16, 2, 1, 'atribuida', 1, false, 1],
  [17, 1, 1, 'atribuida', 9, false, 1], [18, 1, 1, 'atribuida', 1, false, 9],
]) {
  await db.query(`insert into tarefas values ($1,'fictícia',$2,current_date,now()-make_interval(mins=>$3),case when $4::boolean then now() end)`, [uid(n),uid(resp),minutes,closed]);
  await db.query(`insert into tarefa_avisos values ($1,$2,$3,$4,now()-make_interval(mins=>$5))`, [uid(n+30),uid(n),uid(para),tipo,avisoAge]);
}
await db.exec('set role authenticated');
await assert.rejects(db.query('select * from reservar_tarefa_whatsapp($1,now())',[uid(1)]), {code:'42501'});
await assert.rejects(db.query('select * from tarefa_whatsapp_envios'), {code:'42501'});
await db.exec('reset role; set role service_role');
const buscar = () => db.query("select * from reservar_tarefa_whatsapp($1,now()-interval '5 minutes')",[uid(1)]);
const primeiro = await buscar();
assert.deepEqual(primeiro.rows.map(a => a.tarefa_id), [uid(11)]);
assert.deepEqual((await buscar()).rows, []);
await db.exec('reset role');
assert.equal((await db.query("select count(*)::integer n from tarefa_avisos")).rows[0].n, 8);
assert.equal((await db.query("select count(*)::integer n from tarefa_whatsapp_envios")).rows[0].n, 1);
await db.close();
console.log('OK: ativação, janela, destinatário único, concluídas, menções, permissão e deduplicação.');
