// Contexto de Mercado V2 (item 285, addendum 46) — ORQUESTRADOR DE ENVIO do boletim, PURO: o envio e a gravação do registro entram por INJEÇÃO.
// Nesta entrega NENHUM código chama isto com um remetente real (a Fase F, ativação do Telegram, depende de aprovação do proprietário):
// existe para PROVAR, com remetente falso, o que acontece em cada falha. Regras:
//   1) A reserva (`pending`) é GRAVADA ANTES de enviar. Se não consegue gravar (conflito de publicação, disco), NÃO envia.
//   2) Envio recusado de forma COMPROVADA (o Telegram respondeu que não): `failed`, pode tentar de novo no próximo ciclo.
//   3) Envio com resultado INCERTO (queda de rede, tempo esgotado, processo morto): fica `pending` e NÃO reenvia sozinho (poderia duplicar).
//   4) Enviado mas a confirmação não pôde ser gravada: o registro remoto segue `pending` (= não reenvia). Mensagem duplicada é pior que mensagem perdida.
//   5) A flag `CONTEXT_V2_TELEGRAM` precisa estar ligada; desligada = nada é reservado nem enviado.
import { canSend, reserveSend, confirmSent, failSend, sentKey } from './contextV2Store.mjs';

/**
 * @param {{ sent: {version:1,items:object}, day:string, slot:string, text:string, hash?:string, nowMs:number, telegramOn:boolean,
 *   send: (text:string)=>Promise<{ok:boolean, definitive?:boolean}>, persist: (sent:object)=>Promise<void> }} p
 * @returns {Promise<{ outcome:string, sent:object }>} outcome: 'flag_off' | 'skipped:<motivo>' | 'ledger_failed_before_send' | 'sent' | 'sent_unrecorded' | 'failed' | 'uncertain'
 */
export async function sendBulletinOnce({ sent, day, slot, text, hash, nowMs, telegramOn, send, persist }) {
  if (!telegramOn) return { outcome: 'flag_off', sent };
  const key = sentKey(day, slot);
  const can = canSend(sent, key);
  if (!can.ok) return { outcome: `skipped:${can.reason}`, sent };
  let state;
  try {
    state = reserveSend(sent, key, nowMs, hash);
    await persist(state);
  } catch {
    return { outcome: 'ledger_failed_before_send', sent }; // não gravou a reserva: não envia
  }
  let result;
  try {
    result = await send(text);
  } catch {
    return { outcome: 'uncertain', sent: state }; // pode ter saído ou não: continua pending
  }
  if (result?.ok === true) {
    const done = confirmSent(state, key, nowMs);
    try { await persist(done); } catch { return { outcome: 'sent_unrecorded', sent: state }; }
    return { outcome: 'sent', sent: done };
  }
  if (result?.definitive === true) {
    const failed = failSend(state, key, nowMs);
    try { await persist(failed); } catch { return { outcome: 'uncertain', sent: state }; }
    return { outcome: 'failed', sent: failed };
  }
  return { outcome: 'uncertain', sent: state };
}
